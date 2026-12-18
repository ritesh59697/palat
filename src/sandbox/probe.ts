import { GAME, PROBE } from "../engine/config.ts";
import { createWorld, restore, snapshot, step } from "../engine/engine.ts";
import type { Hooks, HookSources, Input, Kind, World } from "../engine/types.ts";
import { compileHooks } from "./compile.ts";

/** What the probe measured: which entity kinds behave differently, whether the player does, and why. */
export interface ProbeResult {
  kinds: Kind[];
  player: boolean;
  notes: string[];
}

const idle = (): Input => ({ left: false, right: false, jumpPressed: false, jumpHeld: false });
const near = (a: number, b: number): boolean => Math.abs(a - b) <= PROBE.epsilon;

function num(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return Object.is(rounded, -0) ? "0" : String(rounded);
}

interface TouchState {
  kind: Kind; dead: boolean; w: number; h: number;
  vx: number; vy: number; score: number; lives: number; py: number; pvy: number;
}

/** State after a touch, falling back to the untouched geometry if the entity has been removed. */
function readState(w: World, id: number, fallback: { kind: Kind; w: number; h: number }): TouchState {
  const e = w.entities.find((x) => x.id === id);
  const p = w.player;
  return {
    kind: e?.kind ?? fallback.kind,
    dead: e ? !!e.dead : true,
    w: e?.w ?? fallback.w,
    h: e?.h ?? fallback.h,
    vx: e?.vx ?? 0,
    vy: e?.vy ?? 0,
    score: p.score,
    lives: p.lives,
    py: p.y,
    pvy: p.vy,
  };
}

/** One honest sentence for the first field that differs, built from the two real states. */
function touchNote(kind: Kind, before: TouchState, after: TouchState): string | null {
  const line = (field: string) => `touching a ${kind} now: ${field}`;
  if (!near(before.pvy, after.pvy)) return line(`player vy ${num(after.pvy)} (was ${num(before.pvy)})`);
  if (!near(before.py, after.py)) return line(`player y ${num(after.py)} (was ${num(before.py)})`);
  if (before.lives !== after.lives) return line(`player lives ${after.lives} (was ${before.lives})`);
  if (before.score !== after.score) return line(`score ${after.score} (was ${before.score})`);
  if (!near(before.vx, after.vx)) return line(`its vx ${num(after.vx)} (was ${num(before.vx)})`);
  if (!near(before.vy, after.vy)) return line(`its vy ${num(after.vy)} (was ${num(before.vy)})`);
  if (before.dead !== after.dead) return line(after.dead ? "it is gone (was still there)" : "it is still there (was gone)");
  if (before.kind !== after.kind) return line(`it is a ${after.kind} (was a ${before.kind})`);
  if (!near(before.w, after.w) || !near(before.h, after.h)) {
    return line(`its size ${num(after.w)}x${num(after.h)} (was ${num(before.w)}x${num(before.h)})`);
  }
  return null;
}

/** Touch the first entity of `kind` under both rule sets, then let both worlds run 10 idle ticks. */
function compareTouch(kind: Kind, oldHooks: Hooks, newHooks: Hooks): { changed: boolean; notes: string[] } {
  const base = createWorld();
  const target = base.entities.find((e) => e.kind === kind);
  if (!target) return { changed: false, notes: [] };
  base.player.x = target.x + target.w / 2 - base.player.w / 2;
  base.player.y = target.y + target.h / 2 - base.player.h / 2;
  base.player.vx = 0;
  base.player.vy = 0;
  const snap = snapshot(base);
  const fallback = { kind, w: target.w, h: target.h };
  const run = (hooks: Hooks) => {
    const w = restore(snap);
    const entity = w.entities.find((x) => x.id === target.id);
    if (entity) hooks.onTouch(w, entity);
    const touched = readState(w, target.id, fallback);
    for (let t = 0; t < PROBE.touchTicks; t++) step(w, hooks, idle(), GAME.tickSeconds);
    return { touched, after: readState(w, target.id, fallback) };
  };
  const oldRun = run(oldHooks);
  const newRun = run(newHooks);
  const afterTouch = touchNote(kind, oldRun.touched, newRun.touched);
  const afterTicks = touchNote(kind, oldRun.after, newRun.after);
  const notes: string[] = [];
  if (afterTouch) notes.push(afterTouch);
  if (afterTicks && afterTicks !== afterTouch) notes.push(afterTicks);
  return { changed: notes.length > 0, notes };
}

/** Mean |vx| and |vy| of the first entity of `kind` over 60 ticks, player parked 40 px away. */
function meanSpeed(kind: Kind, hooks: Hooks): { vx: number; vy: number } | null {
  const base = createWorld();
  const target = base.entities.find((e) => e.kind === kind);
  if (!target) return null;
  base.player.x = target.x + target.w + PROBE.motionOffsetPx;
  base.player.y = target.y;
  base.player.vx = 0;
  base.player.vy = 0;
  const w = restore(snapshot(base));
  let sx = 0;
  let sy = 0;
  let n = 0;
  for (let t = 0; t < PROBE.motionTicks; t++) {
    step(w, hooks, idle(), GAME.tickSeconds);
    const e = w.entities.find((x) => x.id === target.id);
    if (!e || e.dead) continue;
    sx += Math.abs(e.vx);
    sy += Math.abs(e.vy);
    n += 1;
  }
  return n ? { vx: sx / n, vy: sy / n } : { vx: 0, vy: 0 };
}

function compareMotion(kind: Kind, oldHooks: Hooks, newHooks: Hooks): { changed: boolean; notes: string[] } {
  const before = meanSpeed(kind, oldHooks);
  const after = meanSpeed(kind, newHooks);
  if (!before || !after) return { changed: false, notes: [] };
  const notes: string[] = [];
  if (!near(before.vx, after.vx)) notes.push(`${kind} motion: mean |vx| ${num(after.vx)} (was ${num(before.vx)})`);
  if (!near(before.vy, after.vy)) notes.push(`${kind} motion: mean |vy| ${num(after.vy)} (was ${num(before.vy)})`);
  return { changed: notes.length > 0, notes };
}

/** 90 ticks holding right with jumps at the configured ticks; returns peak height and final x. */
function playerRun(hooks: Hooks, w: World = createWorld()): { peak: number; x: number } {
  const startY = w.player.y;
  let peak = 0;
  for (let t = 0; t < PROBE.playerTicks; t++) {
    const jumpPressed = PROBE.jumpTicks.some((jumpTick) => jumpTick === t);
    step(w, hooks, { left: false, right: true, jumpPressed, jumpHeld: t >= PROBE.jumpTicks[0] }, GAME.tickSeconds);
    peak = Math.max(peak, startY - w.player.y);
  }
  return { peak, x: w.player.x };
}

/** Looks and size a rule gives the player standing still, then running, plus the sky. */
function playerLooks(hooks: Hooks): Record<string, string> {
  const w = createWorld();
  const look = () => `${w.player.color ?? "default colour"}, alpha ${num(Number(w.player.alpha ?? 1))}`;
  for (let t = 0; t < PROBE.motionTicks; t++) step(w, hooks, idle(), GAME.tickSeconds);
  const still = look();
  for (let t = 0; t < PROBE.touchTicks; t++) step(w, hooks, { ...idle(), right: true }, GAME.tickSeconds);
  return {
    "player standing still": still,
    "player running": look(),
    "player size": `${num(w.player.w)}x${num(w.player.h)}`,
    sky: String(w.background ?? "default colour"),
  };
}

/** Jump peak after touching one coin, for rules that reward collecting. */
function peakAfterCoin(hooks: Hooks): number {
  const w = createWorld();
  const coin = w.entities.find((e) => e.kind === "coin");
  if (coin) hooks.onTouch(w, coin);
  // Keep only the ground, so a platform overhead cannot cap the jump and hide the difference.
  w.platforms = w.platforms.filter((p) => p.y > w.player.y);
  return playerRun(hooks, w).peak;
}

/** Player look a few ticks in, with or without a coin touched first. */
function lookAroundCoin(hooks: Hooks, touch: boolean): string {
  const w = createWorld();
  const coin = w.entities.find((e) => e.kind === "coin");
  if (coin && touch) hooks.onTouch(w, coin);
  for (let t = 0; t < PROBE.touchTicks; t++) step(w, hooks, idle(), GAME.tickSeconds);
  return `${w.player.color ?? "default colour"}, alpha ${num(Number(w.player.alpha ?? 1))}`;
}

/** Looks of the first entity of `kind` after a few idle ticks. */
function entityLook(kind: Kind, hooks: Hooks): string {
  const w = createWorld();
  const id = w.entities.find((e) => e.kind === kind)?.id;
  for (let t = 0; t < PROBE.touchTicks; t++) step(w, hooks, idle(), GAME.tickSeconds);
  const e = w.entities.find((x) => x.id === id);
  return e ? `${e.color ?? "default colour"}, alpha ${num(Number(e.alpha ?? 1))}` : "gone";
}

/** How many entities of each kind exist after a second of standing still. */
function census(hooks: Hooks): Map<Kind, number> {
  const w = createWorld();
  for (let t = 0; t < PROBE.motionTicks; t++) step(w, hooks, idle(), GAME.tickSeconds);
  const counts = new Map<Kind, number>();
  for (const e of w.entities) counts.set(e.kind, (counts.get(e.kind) ?? 0) + 1);
  return counts;
}

function comparePlayer(oldHooks: Hooks, newHooks: Hooks): { changed: boolean; notes: string[] } {
  const before = playerRun(oldHooks);
  const after = playerRun(newHooks);
  const notes: string[] = [];
  if (!near(before.peak, after.peak)) notes.push(`jump peak ${num(after.peak)} px (was ${num(before.peak)} px)`);
  if (!near(before.x, after.x)) notes.push(`player x ${num(after.x)} px (was ${num(before.x)} px)`);
  if (near(before.peak, after.peak)) {
    const oldPeak = peakAfterCoin(oldHooks);
    const newPeak = peakAfterCoin(newHooks);
    if (!near(oldPeak, newPeak)) notes.push(`after a coin: jump peak ${num(newPeak)} px (was ${num(oldPeak)} px)`);
  }
  const touched = lookAroundCoin(newHooks, true);
  const untouched = lookAroundCoin(newHooks, false);
  if (touched !== untouched && touched !== lookAroundCoin(oldHooks, true)) {
    notes.push(`player after a coin: ${touched} (without one: ${untouched})`);
  }
  const oldLooks = playerLooks(oldHooks);
  for (const [what, value] of Object.entries(playerLooks(newHooks))) {
    if (value !== oldLooks[what]) notes.push(`${what}: ${value} (was ${oldLooks[what]})`);
  }
  return { changed: notes.length > 0, notes };
}

/**
 * Worker-side: runs both rule sets side by side on fresh worlds and reports only measured differences.
 * Throws only if a hook set does not compile; a hook that never returns is killed by the host timeout.
 */
export function runProbe(oldSources: HookSources, newSources: HookSources): ProbeResult {
  const oldHooks = compileHooks(oldSources);
  const newHooks = compileHooks(newSources);
  const kinds: Kind[] = [];
  const notes: string[] = [];
  const present = [...new Set(createWorld().entities.map((e) => e.kind))];
  for (const kind of present) {
    const touch = compareTouch(kind, oldHooks, newHooks);
    const motion = compareMotion(kind, oldHooks, newHooks);
    const oldLook = entityLook(kind, oldHooks);
    const newLook = entityLook(kind, newHooks);
    const lookNotes = oldLook === newLook ? [] : [`${kind} look: ${newLook} (was ${oldLook})`];
    if (touch.changed || motion.changed || lookNotes.length > 0) kinds.push(kind);
    notes.push(...touch.notes, ...motion.notes, ...lookNotes);
  }
  const oldCount = census(oldHooks);
  const newCount = census(newHooks);
  for (const kind of new Set([...oldCount.keys(), ...newCount.keys()])) {
    const before = oldCount.get(kind) ?? 0;
    const after = newCount.get(kind) ?? 0;
    if (before === after) continue;
    if (!kinds.includes(kind)) kinds.push(kind);
    notes.push(`${kind} count after one second: ${after} (was ${before})`);
  }
  const player = comparePlayer(oldHooks, newHooks);
  notes.push(...player.notes);
  return { kinds, player: player.changed, notes };
}
