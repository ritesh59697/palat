import type { Cfg } from "./config.ts";

export type Kind = "coin" | "walker" | "flyer" | "spike" | "spring" | "flag";
/** Optional look a rule may set: any CSS colour, and alpha from 0 (invisible) to 1. */
export interface Look { color?: string; alpha?: number }
export interface Rect { x: number; y: number; w: number; h: number }
export interface Entity extends Rect, Look {
  id: number; kind: Kind; vx: number; vy: number; dead?: boolean;
  [extra: string]: unknown;
}
export interface Player extends Rect, Look {
  vx: number; vy: number; onGround: boolean; jumps: number; facing: 1 | -1;
  lives: number; score: number; invuln: number; [extra: string]: unknown;
}
export interface Input { left: boolean; right: boolean; jumpPressed: boolean; jumpHeld: boolean }
export interface Api {
  spawn(kind: Kind, x: number, y: number, props?: Record<string, unknown>): Entity | null;
  hurt(): void;
  respawn(): void;
  log(msg: string): void;
}
export interface World {
  tick: number; time: number; status: "playing" | "won" | "lost";
  cfg: Cfg; player: Player; entities: Entity[]; platforms: Rect[];
  nextId: number; spawn: { x: number; y: number }; events: string[];
  /** Optional CSS colour for the sky, set by a rule. */
  background?: string;
  api: Api;
}
/** What crosses the worker boundary: the world without functions. */
export type Snapshot = Omit<World, "api">;

export const HOOK_NAMES = ["playerControl", "entityUpdate", "onTouch", "onTick", "onFall"] as const;
export type HookName = (typeof HOOK_NAMES)[number];
export interface Hooks {
  playerControl(w: World, input: Input, dt: number): void;
  entityUpdate(w: World, e: Entity, dt: number): void;
  onTouch(w: World, e: Entity): void;
  onTick(w: World, dt: number): void;
  onFall(w: World): void;
}
export type HookSources = Record<HookName, string>;
