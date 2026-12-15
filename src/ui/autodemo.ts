import type { Snapshot } from "../engine/types.ts";
import type { InputFlags } from "./input.ts";

// Scripted demo and halo tunables. No pixel or timing value lives anywhere else.
export const AUTO_DEMO = {
  idleMs: 800, // no real input for this long after APPLIED, then the demo runs
  firstRightMs: 600,
  jumpGapMs: 350,
  secondRightMs: 800,
  haloDelayMs: 400, // compare the world this long after APPLIED
  haloSeconds: 2.5,
  speedChangeRatio: 0.25,
  minFlagSpeed: 8, // px/s; below this a speed is treated as standing still
} as const;

/** Writes the scripted sequence into the same input flags the keyboard writes to. */
export class AutoDemo {
  private startedAt = 0;
  private fired: [boolean, boolean] = [false, false];
  running = false;

  start(now: number): void {
    this.startedAt = now;
    this.fired = [false, false];
    this.running = true;
  }

  cancel(): void {
    this.running = false;
  }

  update(now: number, flags: InputFlags): void {
    flags.left = false;
    flags.right = false;
    flags.jumpHeld = false;
    if (!this.running) return;
    const t = now - this.startedAt;
    const firstJump = AUTO_DEMO.firstRightMs;
    const secondJump = firstJump + AUTO_DEMO.jumpGapMs;
    const end = secondJump + AUTO_DEMO.secondRightMs;
    if (t >= end) {
      this.running = false;
      return;
    }
    flags.right = t < firstJump || t >= secondJump;
    if (t >= firstJump) flags.jumpHeld = true;
    if (t >= firstJump && !this.fired[0]) {
      this.fired[0] = true;
      flags.jumpQueued = true;
    }
    if (t >= secondJump && !this.fired[1]) {
      this.fired[1] = true;
      flags.jumpQueued = true;
    }
  }
}

/** Running top speed per entity, so oscillating motion is not mistaken for a rule change. */
export class SpeedTracker {
  private max = new Map<number, number>();

  reset(): void {
    this.max.clear();
  }

  observe(world: Snapshot | null): void {
    if (!world) return;
    for (const e of world.entities) {
      if (e.dead) continue;
      const speed = Math.hypot(e.vx, e.vy);
      if (speed > (this.max.get(e.id) ?? 0)) this.max.set(e.id, speed);
    }
  }

  snapshot(): Map<number, number> {
    return new Map(this.max);
  }
}

export interface PreEntity {
  kind: string;
  w: number;
  h: number;
}

export interface PreSwap {
  entities: Map<number, PreEntity>;
  player: { w: number; h: number };
  cfg: Record<string, number>;
  maxima: Map<number, number>;
}

/** Structural state taken from the live world just before the swap. */
export function capturePreSwap(world: Snapshot | null, maxima: Map<number, number>): PreSwap {
  const entities = new Map<number, PreEntity>();
  if (world) {
    for (const e of world.entities) {
      if (e.dead) continue;
      entities.set(e.id, { kind: e.kind, w: e.w, h: e.h });
    }
  }
  return {
    entities,
    player: { w: world?.player.w ?? 0, h: world?.player.h ?? 0 },
    cfg: { ...(world?.cfg as unknown as Record<string, number> | undefined) },
    maxima,
  };
}

function speedChanged(before: number, after: number): boolean {
  if (before >= AUTO_DEMO.minFlagSpeed) return Math.abs(after - before) > AUTO_DEMO.speedChangeRatio * before;
  return after >= AUTO_DEMO.minFlagSpeed;
}

/** Entities the patch observably changed. Empty means no halo is drawn. */
export function compareHalos(pre: PreSwap, post: Map<number, number>, world: Snapshot): { ids: Set<number>; player: boolean } {
  const ids = new Set<number>();
  for (const e of world.entities) {
    if (e.dead) continue;
    const before = pre.entities.get(e.id);
    if (!before) continue;
    if (e.kind !== before.kind || e.w !== before.w || e.h !== before.h) {
      ids.add(e.id);
      continue;
    }
    if (speedChanged(pre.maxima.get(e.id) ?? 0, post.get(e.id) ?? 0)) ids.add(e.id);
  }
  // The player counts as changed if its size or any of its parameters moved.
  const cfg = world.cfg as unknown as Record<string, number>;
  const cfgChanged = Object.keys(pre.cfg).some((key) => cfg[key] !== pre.cfg[key]);
  const player = world.player.w !== pre.player.w || world.player.h !== pre.player.h || cfgChanged;
  return { ids, player };
}
