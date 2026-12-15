import { GAME } from "./engine/config.ts";
import { DEFAULT_HOOKS } from "./engine/defaults.ts";
import type { Input } from "./engine/types.ts";
import { browserSpawn, LiveGame } from "./sandbox/host.ts";
import { applyRequest, type PatchResult } from "./patch/loop.ts";
import { draw } from "./render.ts";

const canvas = document.querySelector<HTMLCanvasElement>("#game")!;
const ctx = canvas.getContext("2d")!;
const form = document.querySelector<HTMLFormElement>("#ask")!;
const reqEl = document.querySelector<HTMLInputElement>("#req")!;
const modelEl = document.querySelector<HTMLSelectElement>("#model")!;
const card = document.querySelector<HTMLDivElement>("#card")!;

const keys = new Set<string>();
let jumpQueued = false;
addEventListener("keydown", (e) => {
  if (e.target instanceof HTMLInputElement) return;
  if (e.code === "Space" || e.code === "ArrowUp" || e.code === "KeyW") { if (!keys.has("jump")) jumpQueued = true; keys.add("jump"); e.preventDefault(); }
  else keys.add(e.code);
});
addEventListener("keyup", (e) => { if (["Space", "ArrowUp", "KeyW"].includes(e.code)) keys.delete("jump"); keys.delete(e.code); });

function esc(s: string) { return s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!); }
function showCard(r: PatchResult | { error: string }) {
  card.hidden = false;
  if ("error" in r) { card.innerHTML = `<p>Request failed: ${esc(r.error)}</p>`; return; }
  const diff = Object.entries(r.diff).map(([k, d]) => `<b>${k}</b>\n` + d.filter((l) => l.op !== " ")
    .map((l) => `<span class="${l.op === "+" ? "add" : "del"}">${l.op} ${esc(l.text)}</span>`).join("\n")).join("\n");
  card.innerHTML = `<p><b>${r.result === "applied" ? "Applied" : "Rolled back"}</b> ${r.fallback ? '<span class="stub">FALLBACK: canned reply, model unavailable</span>' : r.stub ? '<span class="stub">STUB, no model call</span>' : ""}
    ${esc(r.summary)}${r.reason ? ` — ${esc(r.reason)}` : ""}<br>
    model ${esc(r.model.label)} (${esc(r.model.id)}) · model ${r.upstreamMs} ms · total ${r.totalMs} ms · sim ${r.passed}/${r.total} · attempts ${r.attempts}</p><pre>${diff}</pre>`;
}

async function boot() {
  const health = await fetch("/api/health").then((r) => r.json()).catch(() => null);
  for (const label of (health?.models as string[] | undefined) ?? []) modelEl.add(new Option(label, label));
  if (health?.stub) document.title = "Palat (STUB model)";

  const game = new LiveGame(browserSpawn, DEFAULT_HOOKS, (e) => console.info("sandbox", e.type, e.detail ?? ""));
  await game.start();

  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const text = reqEl.value.trim();
    if (!text) return;
    card.hidden = false; card.textContent = "Patching… the game keeps running.";
    try { showCard(await applyRequest(game, browserSpawn, text, modelEl.value)); } catch (err) { showCard({ error: (err as Error).message }); }
  });

  let last = performance.now(), acc = 0;
  const frame = async (now: number) => {
    acc = Math.min(acc + (now - last) / 1000, GAME.tickSeconds * GAME.maxTicksPerFrame); last = now;
    const ticks = Math.floor(acc / GAME.tickSeconds);
    acc -= ticks * GAME.tickSeconds;
    const input: Input = { left: keys.has("ArrowLeft") || keys.has("KeyA"), right: keys.has("ArrowRight") || keys.has("KeyD"), jumpPressed: jumpQueued, jumpHeld: keys.has("jump") };
    if (ticks > 0) { jumpQueued = false; await game.step(input, ticks, GAME.tickSeconds); }
    if (game.world) draw(ctx, game.world, canvas.width);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
void boot();
