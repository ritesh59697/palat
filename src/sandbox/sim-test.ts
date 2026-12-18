import { createWorld, step } from "../engine/engine.ts";
import { GAME, SANDBOX } from "../engine/config.ts";
import type { Hooks, Input, World } from "../engine/types.ts";

export interface Check { name: string; pass: boolean; detail?: string }
export interface SimReport { ok: boolean; passed: number; total: number; checks: Check[]; ms: number }

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const none = (): Input => ({ left: false, right: false, jumpPressed: false, jumpHeld: false });
type Scenario = { name: string; input: (tick: number, r: () => number) => Input };
const SCENARIOS: Scenario[] = [
  { name: "idle", input: () => none() },
  { name: "run-right", input: () => ({ ...none(), right: true }) },
  { name: "jump-spam", input: (t) => ({ ...none(), right: true, jumpPressed: t % 20 === 0, jumpHeld: true }) },
  { name: "random", input: (_t, r) => ({ left: r() < 0.3, right: r() < 0.6, jumpPressed: r() < 0.05, jumpHeld: r() < 0.2 }) },
];

const finite = (...n: unknown[]) => n.every((v) => typeof v === "number" && Number.isFinite(v));

function invariants(w: World): string | null {
  const p = w.player;
  if (!p || typeof p !== "object") return "player missing";
  if (!finite(p.x, p.y, p.vx, p.vy, p.score, p.lives)) return "player has a non-finite number";
  if (!finite(p.w, p.h)) return "player has a non-finite size";
  const runaway = (t: { vx: number; vy: number; w: number; h: number }): string | null => {
    const speed = Math.max(Math.abs(t.vx), Math.abs(t.vy));
    if (speed > SANDBOX.maxSpeed) return `speed ${speed.toExponential(1)} px/s is over ${SANDBOX.maxSpeed}; the rule runs every tick, so set a fixed value instead of multiplying the last one`;
    if (Math.max(t.w, t.h) > SANDBOX.maxSize) return `size is over ${SANDBOX.maxSize} px; the rule runs every tick, so set a fixed size instead of growing the last one`;
    return null;
  };
  const fast = runaway(p);
  if (fast) return `player ${fast}`;
  if (Math.abs(p.y) > GAME.worldH * 10 || Math.abs(p.x) > GAME.worldW * 10) return "player left the world";
  if (!Array.isArray(w.entities)) return "entities is not a list";
  if (w.entities.length > GAME.maxEntities) return `entity count ${w.entities.length} over cap ${GAME.maxEntities}`;
  for (const e of w.entities) if (!finite(e.x, e.y, e.vx, e.vy, e.w, e.h)) return `entity ${e.id} (${e.kind}) has a non-finite number`;
  for (const e of w.entities) { const bad = runaway(e); if (bad) return `${e.kind} ${bad}`; }
  if (!["playing", "won", "lost"].includes(w.status)) return `bad status "${String(w.status)}"`;
  return null;
}

export function runSim(hooks: Hooks): SimReport {
  const t0 = performance.now();
  const checks: Check[] = [];
  for (const sc of SCENARIOS) {
    const w = createWorld();
    const r = rng(SANDBOX.simSeed);
    const startX = w.player.x;
    let threw: string | null = null;
    let bad: string | null = null;
    const s0 = performance.now();
    let ran = 0;
    try {
      for (let t = 0; t < SANDBOX.simTicks && w.status === "playing"; t++) {
        step(w, hooks, sc.input(t, r), GAME.tickSeconds);
        ran++;
        bad = bad ?? invariants(w);
        if (bad) break;
      }
    } catch (err) { threw = (err as Error)?.message ?? String(err); }
    const perTick = (performance.now() - s0) / Math.max(1, ran);
    bad = bad ?? invariants(w);
    checks.push({ name: `${sc.name}: no throw`, pass: !threw, detail: threw ?? undefined });
    checks.push({ name: `${sc.name}: world valid`, pass: !bad, detail: bad ?? undefined });
    if (sc.name === "run-right") {
      const moved = w.player.x - startX;
      checks.push({ name: "run-right: player can move", pass: moved >= SANDBOX.minRunDistance || w.status !== "playing",
        detail: `moved ${moved.toFixed(0)} px, needs ${SANDBOX.minRunDistance}` });
    }
    checks.push({ name: `${sc.name}: frame budget`, pass: perTick <= SANDBOX.frameBudgetMs,
      detail: `${perTick.toFixed(3)} ms/tick, limit ${SANDBOX.frameBudgetMs}` });
  }
  const passed = checks.filter((c) => c.pass).length;
  return { ok: passed === checks.length, passed, total: checks.length, checks, ms: performance.now() - t0 };
}
