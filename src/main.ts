import "@fontsource/instrument-serif/400.css";
import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";

import { GAME } from "./engine/config.ts";
import { DEFAULT_HOOKS } from "./engine/defaults.ts";
import type { HookSources } from "./engine/types.ts";
import { browserSpawn, LiveGame } from "./sandbox/host.ts";
import { applyRequest } from "./patch/loop.ts";
import { draw, type Halo } from "./render.ts";
import {
  AUTO_DEMO,
  AutoDemo,
  capturePreSwap,
  compareHalos,
  SpeedTracker,
  type PreSwap,
} from "./ui/autodemo.ts";
import { showAutoDemoNote, showEmptyCard, showError, showPatching, showResult } from "./ui/card.ts";
import { mountHow } from "./ui/how.ts";
import { createInput, type InputFlags } from "./ui/input.ts";
import { addSessionRow, mountMeasured } from "./ui/measured.ts";
import { STARTERS } from "./ui/starters.ts";

const canvas = document.querySelector<HTMLCanvasElement>("#game")!;
const ctx = canvas.getContext("2d")!;
const form = document.querySelector<HTMLFormElement>("#ask")!;
const reqEl = document.querySelector<HTMLInputElement>("#req")!;
const patchBtn = document.querySelector<HTMLButtonElement>("#patch-btn")!;
const card = document.querySelector<HTMLElement>("#card")!;
const rulesChip = document.querySelector<HTMLElement>("#rules-chip")!;
const startersEl = document.querySelector<HTMLElement>("#starters")!;

const LOGICAL_W = canvas.width;
const LOGICAL_H = canvas.height;

function fitCanvas(): void {
  const dpr = window.devicePixelRatio || 1;
  const width = Math.round(LOGICAL_W * dpr);
  const height = Math.round(LOGICAL_H * dpr);
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

// One input path: keyboard, touch and the scripted demo all feed these flags.
const scripted: InputFlags = { left: false, right: false, jumpQueued: false, jumpHeld: false };
const input = createInput(scripted);
const demo = new AutoDemo();

// Halo bookkeeping: top speeds around the swap, then a real before/after compare.
const preTracker = new SpeedTracker();
const postTracker = new SpeedTracker();
let preCaptureActive = false;
let preSwap: PreSwap | null = null;
let appliedAt = 0;
let idleSince = 0;
let demoArmed = false;
let haloPending = false;
let halo: Halo | null = null;

input.onRealInput(() => {
  idleSince = performance.now();
  demo.cancel();
});

let applied = 0;
let modelLabel = "";
let busy = false;

function updateRulesChip(): void {
  rulesChip.textContent = `rules v${applied + 1} live`;
  rulesChip.title = `${applied} applied patch${applied === 1 ? "" : "es"}`;
}

function setBusy(value: boolean): void {
  patchBtn.disabled = value;
  for (const button of startersEl.querySelectorAll<HTMLButtonElement>("button")) button.disabled = value;
}

function renderStarters(onPick: (text: string) => void): void {
  startersEl.replaceChildren();
  for (const starter of STARTERS) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "starter";
    button.dataset.prompt = starter.text;
    button.append(document.createTextNode(starter.text));
    if (starter.tag) {
      const tag = document.createElement("span");
      tag.className = "tag mono";
      tag.textContent = starter.tag;
      button.append(tag);
    }
    button.addEventListener("click", () => {
      reqEl.value = starter.text;
      onPick(starter.text);
    });
    startersEl.append(button);
  }
}

async function boot(): Promise<void> {
  updateRulesChip();
  showEmptyCard(card);
  try { mountHow(); } catch (err) { console.error("how-it-works fragment", err); }
  mountMeasured();

  const health = (await fetch("/api/health")
    .then((res) => (res.ok ? res.json() : null))
    .catch(() => null)) as { models?: string[]; stub?: boolean } | null;
  modelLabel = health?.models?.[0] ?? "";
  if (health?.stub) document.title = "Palat (STUB model)";

  const game = new LiveGame(browserSpawn, DEFAULT_HOOKS, (e) => console.info("sandbox", e.type, e.detail ?? ""));
  try {
    await game.start();
  } catch (err) {
    showError(card, `sandbox: ${(err as Error).message}`);
    return;
  }

  // The patch loop swaps through this method; wrap it to photograph the world just before.
  const swapNow = game.swap.bind(game);
  game.swap = (hooks: HookSources): Promise<boolean> => {
    preSwap = capturePreSwap(game.world, preTracker.snapshot());
    preCaptureActive = false;
    return swapNow(hooks);
  };

  async function submit(text: string): Promise<void> {
    if (busy || !text) return;
    busy = true;
    setBusy(true);
    demoArmed = false;
    demo.cancel();
    preTracker.reset();
    preCaptureActive = true;
    const started = performance.now();
    const stopTicker = showPatching(card, text);
    try {
      if (!modelLabel) throw new Error("service_unreachable");
      const result = await applyRequest(game, browserSpawn, text, modelLabel);
      stopTicker();
      showResult(card, result);
      if (result.result === "applied") {
        applied += 1;
        updateRulesChip();
        appliedAt = performance.now();
        idleSince = appliedAt;
        demoArmed = true;
        haloPending = true;
        halo = null;
        postTracker.reset();
      }
      addSessionRow({ at: new Date(), request: text, modelId: result.model.id, ms: result.totalMs, result: result.result });
    } catch (err) {
      stopTicker();
      const message = (err as Error).message;
      showError(card, message);
      addSessionRow({ at: new Date(), request: text, modelId: null, ms: performance.now() - started, result: "failed" });
    } finally {
      preCaptureActive = false;
      busy = false;
      setBusy(false);
    }
  }

  form.addEventListener("submit", (ev) => {
    ev.preventDefault();
    const text = reqEl.value.trim();
    if (text) void submit(text);
  });
  renderStarters((text) => void submit(text));

  addEventListener("resize", fitCanvas);

  let last = performance.now();
  let acc = 0;
  const frame = async (now: number) => {
    const holding = input.manual.left || input.manual.right || input.manual.jumpHeld;
    if (demoArmed && !holding && now - idleSince >= AUTO_DEMO.idleMs) {
      demoArmed = false;
      demo.start(now);
      showAutoDemoNote(card);
    }
    demo.update(now, scripted);

    acc = Math.min(acc + (now - last) / 1000, GAME.tickSeconds * GAME.maxTicksPerFrame);
    last = now;
    const ticks = Math.floor(acc / GAME.tickSeconds);
    acc -= ticks * GAME.tickSeconds;
    if (ticks > 0) await game.step(input.read(ticks), ticks, GAME.tickSeconds);
    if (game.world) {
      if (preCaptureActive) preTracker.observe(game.world);
      if (haloPending) {
        postTracker.observe(game.world);
        if (preSwap && now - appliedAt >= AUTO_DEMO.haloDelayMs) {
          const diff = compareHalos(preSwap, postTracker.snapshot(), game.world);
          halo = diff.ids.size > 0 || diff.player
            ? { ids: diff.ids, player: diff.player, start: game.world.time, seconds: AUTO_DEMO.haloSeconds }
            : null;
          haloPending = false;
        }
      }
      fitCanvas();
      draw(ctx, game.world, LOGICAL_W, LOGICAL_H, halo ?? undefined);
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

void boot();
