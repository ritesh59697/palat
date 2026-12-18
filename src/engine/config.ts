// Single place for game and sandbox tunables. Nothing else in src/ carries magic numbers.
export const GAME = {
  tickSeconds: 1 / 60,
  gravity: 1800,
  moveSpeed: 260,
  jumpSpeed: 640,
  maxJumps: 2,
  springSpeed: 900,
  coinValue: 10,
  lives: 3,
  invulnSeconds: 1.2,
  stompWindow: 14,
  worldW: 2400,
  worldH: 600,
  fallMargin: 200,
  maxEntities: 120,
  maxTicksPerFrame: 4,
} as const;

// The measured before/after probe: how far apart two rule sets must be to count as a change.
export const PROBE = {
  epsilon: 0.5,
  touchTicks: 10,
  motionTicks: 60,
  motionOffsetPx: 40,
  playerTicks: 90,
  jumpTicks: [10, 25],
  timeoutMs: 3000,
} as const;

export const SANDBOX = {
  simTicks: 600,
  simSeed: 20261215,
  frameBudgetMs: 2,
  testTimeoutMs: 3000,
  stepTimeoutMs: 250,
  maxHookChars: 4000,
  minRunDistance: 120,
  maxSpeed: 6000, // px/s; faster than this means a rule compounds every tick
  maxSize: 1200, // px; same idea for a width or height
} as const;

export type Cfg = typeof GAME;
