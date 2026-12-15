import type { Entity, Kind, Rect } from "./types.ts";
import { GAME } from "./config.ts";

const ground = GAME.worldH - 60;
const R = (x: number, y: number, w: number, h: number): Rect => ({ x, y, w, h });

export const PLATFORMS: Rect[] = [
  R(0, ground, 700, 60), R(820, ground, 680, 60), R(1620, ground, 780, 60),
  R(300, 430, 120, 16), R(520, 340, 120, 16), R(900, 430, 140, 16), R(1100, 350, 120, 16),
  R(1300, 430, 120, 16), R(1700, 420, 140, 16), R(1900, 330, 120, 16), R(2100, 430, 140, 16),
];

type Spec = [Kind, number, number, number, number, Record<string, unknown>?];
const SPECS: Spec[] = [
  ["coin", 330, 400, 16, 16], ["coin", 360, 400, 16, 16], ["coin", 550, 310, 16, 16],
  ["coin", 930, 400, 16, 16], ["coin", 1130, 320, 16, 16], ["coin", 1330, 400, 16, 16],
  ["coin", 1730, 390, 16, 16], ["coin", 1930, 300, 16, 16], ["coin", 2130, 400, 16, 16],
  ["spring", 600, ground - 14, 28, 14],
  ["walker", 1000, ground - 28, 28, 28, { vx: 60, minX: 840, maxX: 1460 }],
  ["spike", 1400, ground - 20, 24, 20],
  ["flyer", 1200, 250, 28, 20],
  ["walker", 1800, ground - 28, 28, 28, { vx: 70, minX: 1640, maxX: 2300 }],
  ["flag", 2330, ground - 80, 20, 80],
];

export function levelEntities(): Entity[] {
  return SPECS.map(([kind, x, y, w, h, extra], i) => ({
    id: i + 1, kind, x, y, w, h, vx: 0, vy: 0, ...(extra ?? {}),
  }));
}
export const PLAYER_START = { x: 60, y: ground - 40 };
