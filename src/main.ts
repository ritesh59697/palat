import "@fontsource/instrument-serif/400.css";
import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";

import { GAME } from "./engine/config.ts";
import { DEFAULT_HOOKS } from "./engine/defaults.ts";
import type { HookSources } from "./engine/types.ts";
import { browserSpawn, LiveGame, probeChange } from "./sandbox/host.ts";
import { applyRequest, type PatchResult } from "./patch/loop.ts";
import { draw, type Halo } from "./render.ts";
import {
  AUTO_DEMO,
  AutoDemo,
  capturePreSwap,
  compareHalos,
  SpeedTracker,
  type PreSwap,
} from "./ui/autodemo.ts";
import {
  showAutoDemoNote,
  showEmptyCard,
  showError,
  showPatching,
  showProbe,
  showReset,
  showResult,
} from "./ui/card.ts";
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
const rulesEl = document.querySelector<HTMLElement>("#rules-in-effect")!;
const rulesList = document.querySelector<HTMLElement>("[data-rules-list]")!;
const resetBtn = document.querySelector<HTMLButtonElement>("#reset-rules")!;
const navShell = document.querySelector<HTMLElement>(".nav-shell");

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
let halos: Halo[] = [];

// The newest swap, so the probe can compare the rules before and after it.
let lastSwap: { old: HookSources; next: HookSources } | null = null;
// Every submit bumps this; late probe answers from an older patch are dropped.
let patchSeq = 0;
// Request text of every applied patch this session, in order, and the hooks earlier rules rewrote.
const appliedRules: string[] = [];
const rewrittenByEarlier = new Set<string>();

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
  resetBtn.disabled = value;
  for (const button of startersEl.querySelectorAll<HTMLButtonElement>("button")) button.disabled = value;
}

/** Hooks a patch actually rewrote (diff lines beyond context). */
function rewrittenHooks(diff: PatchResult["diff"]): string[] {
  return Object.entries(diff)
    .filter(([, lines]) => lines.some((line) => line.op !== " "))
    .map(([hook]) => hook);
}

function overlapWarning(hooks: string[]): string {
  if (hooks.length === 1) {
    return `this patch rewrote ${hooks[0]}, which an earlier rule also changed; check that earlier rule still works`;
  }
  const list = hooks.join(", ");
  return `this patch rewrote ${list}, which earlier rules also changed; check that those earlier rules still work`;
}

function renderRules(): void {
  rulesEl.hidden = appliedRules.length === 0;
  rulesList.replaceChildren();
  for (const text of appliedRules) {
    const item = document.createElement("li");
    item.textContent = text;
    rulesList.append(item);
  }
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

/** Anchors land below the sticky nav: its real height is the scroll margin, not a guess. */
function syncNavHeight(): void {
  const height = navShell?.getBoundingClientRect().height ?? 0;
  document.documentElement.style.setProperty("--nav-h", `${Math.round(height)}px`);
}

async function boot(): Promise<void> {
  updateRulesChip();
  renderRules();
  syncNavHeight();
  addEventListener("resize", syncNavHeight);
  if (navShell && "ResizeObserver" in window) new ResizeObserver(syncNavHeight).observe(navShell);
  void document.fonts?.ready.then(syncNavHeight).catch(() => {});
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

  // The patch loop swaps through this method; wrap it to photograph the world and the old rules.
  const swapNow = game.swap.bind(game);
  game.swap = (hooks: HookSources): Promise<boolean> => {
    lastSwap = { old: game.lastGood, next: hooks };
    preSwap = capturePreSwap(game.world, preTracker.snapshot());
    preCaptureActive = false;
    return swapNow(hooks);
  };

  /** Swap the defaults back in through the same path, then clear every trace of the session's rules. */
  async function resetRules(): Promise<void> {
    if (busy) return;
    busy = true;
    patchSeq += 1; // any probe answer still in flight belongs to rules we just removed
    setBusy(true);
    const ok = await game.swap(DEFAULT_HOOKS);
    busy = false;
    setBusy(false);
    if (!ok) {
      showError(card, "reset failed");
      return;
    }
    applied = 0;
    appliedRules.length = 0;
    rewrittenByEarlier.clear();
    halos = [];
    preSwap = null;
    haloPending = false;
    demoArmed = false;
    demo.cancel();
    updateRulesChip();
    renderRules();
    showReset(card);
  }
  resetBtn.addEventListener("click", () => void resetRules());

  async function submit(text: string): Promise<void> {
    if (busy || !text) return;
    busy = true;
    const seq = ++patchSeq;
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
      const swap = lastSwap;
      const rewritten = result.result === "applied" ? rewrittenHooks(result.diff) : [];
      const overlap = rewritten.filter((hook) => rewrittenByEarlier.has(hook));
      showResult(card, result, overlap.length ? overlapWarning(overlap) : undefined);
      if (result.result === "applied") {
        applied += 1;
        updateRulesChip();
        appliedAt = performance.now();
        idleSince = appliedAt;
        demoArmed = true;
        haloPending = true;
        postTracker.reset();
        appliedRules.push(text);
        for (const hook of rewritten) rewrittenByEarlier.add(hook);
        renderRules();
        // Measured "what changed": run both rule sets in a throwaway worker, then ring what differs.
        if (swap && swap.next === game.lastGood) {
          const { old: before, next: after } = swap;
          void probeChange(browserSpawn, before, after).then((probe) => {
            if (seq !== patchSeq) return;
            const world = game.world;
            if (world) {
              halos.push({
                ids: new Set<number>(),
                player: probe.player,
                kinds: new Set<string>(probe.kinds),
                start: world.time,
                seconds: AUTO_DEMO.haloSeconds,
              });
            }
            showProbe(card, probe);
          });
        }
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
    const world = game.world;
    if (world) {
      if (preCaptureActive) preTracker.observe(world);
      if (haloPending) {
        postTracker.observe(world);
        if (preSwap && now - appliedAt >= AUTO_DEMO.haloDelayMs) {
          const diff = compareHalos(preSwap, postTracker.snapshot(), world);
          if (diff.ids.size > 0 || diff.player) {
            halos.push({ ids: diff.ids, player: diff.player, start: world.time, seconds: AUTO_DEMO.haloSeconds });
          }
          haloPending = false;
        }
      }
      halos = halos.filter((item) => item.start + item.seconds > world.time);
      fitCanvas();
      draw(ctx, world, LOGICAL_W, LOGICAL_H, halos);
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

void boot();
