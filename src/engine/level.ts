import type { Entity, Kind, Rect } from "./types.ts";
import { GAME } from "./config.ts";

const ground = GAME.worldH - 60;
const R = (x: number, y: number, w: number, h: number): Rect => ({ x, y, w, h });

export const PLATFORMS: Rect[] = [
  R(0, ground, 900, 60), R(1020, ground, 600, 60), R(1740, ground, 660, 60),
  R(190, 440, 130, 16), R(360, 350, 130, 16), R(540, 260, 130, 16), R(700, 400, 120, 16),
  R(930, 430, 110, 16), R(1100, 340, 130, 16), R(1290, 250, 120, 16), R(1360, 440, 130, 16),
  R(1700, 420, 120, 16), R(1880, 330, 140, 16), R(2060, 240, 120, 16), R(2150, 420, 140, 16),
];

type Spec = [Kind, number, number, number, number, Record<string, unknown>?];
const coinRow = (x: number, y: number, n: number, gap = 34): Spec[] =>
  Array.from({ length: n }, (_, i) => ["coin", x + i * gap, y, 16, 16] as Spec);
const SPECS: Spec[] = [
  ...coinRow(230, 410, 3), ...coinRow(400, 320, 3), ...coinRow(570, 230, 3), ...coinRow(260, 500, 4),
  ...coinRow(730, 370, 2), ...coinRow(960, 400, 2), ...coinRow(1130, 310, 3), ...coinRow(1320, 220, 2),
  ...coinRow(1390, 410, 3), ...coinRow(1730, 390, 2), ...coinRow(1910, 300, 3), ...coinRow(2090, 210, 2), ...coinRow(2180, 390, 3),
  ["spring", 470, ground - 14, 28, 14],
  ["walker", 640, ground - 28, 28, 28, { vx: 60, minX: 560, maxX: 880 }],
  ["walker", 1200, ground - 28, 28, 28, { vx: 70, minX: 1040, maxX: 1590 }],
  ["walker", 1950, ground - 28, 28, 28, { vx: 70, minX: 1760, maxX: 2370 }],
  ["spike", 800, ground - 20, 24, 20], ["spike", 1500, ground - 20, 24, 20], ["spike", 1830, ground - 20, 24, 20],
  ["flyer", 450, 200, 28, 20], ["flyer", 1250, 170, 28, 20], ["flyer", 2000, 160, 28, 20],
  ["flag", 2340, ground - 80, 20, 80],
];

export function levelEntities(): Entity[] {
  return SPECS.map(([kind, x, y, w, h, extra], i) => ({
    id: i + 1, kind, x, y, w, h, vx: 0, vy: 0, ...(extra ?? {}),
  }));
}
export const PLAYER_START = { x: 120, y: ground - 40 };
