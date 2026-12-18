import { GAME } from "./config.ts";
import { levelEntities, PLATFORMS, PLAYER_START } from "./level.ts";
import type { Api, Entity, Hooks, Input, Kind, Rect, Snapshot, World } from "./types.ts";

const overlap = (a: Rect, b: Rect) =>
  a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

function makeApi(w: World): Api {
  return {
    spawn(kind: Kind, x: number, y: number, props: Record<string, unknown> = {}) {
      if (w.entities.length >= w.cfg.maxEntities) return null;
      const e: Entity = { id: w.nextId++, kind, x, y, w: 16, h: 16, vx: 0, vy: 0, ...props };
      w.entities.push(e);
      return e;
    },
    hurt() {
      const p = w.player;
      if (p.invuln > 0) return;
      p.lives -= 1;
      if (p.lives <= 0) { w.status = "lost"; return; }
      p.invuln = w.cfg.invulnSeconds;
      w.api.respawn();
    },
    respawn() {
      const p = w.player;
      p.x = w.spawn.x; p.y = w.spawn.y; p.vx = 0; p.vy = 0;
    },
    log(msg: string) { if (w.events.length < 20) w.events.push(String(msg).slice(0, 120)); },
  };
}

function attach(w: Omit<World, "api">): World {
  const full = w as World;
  Object.defineProperty(full, "api", { value: makeApi(full), enumerable: false, writable: true });
  return full;
}

export function createWorld(): World {
  return attach({
    tick: 0, time: 0, status: "playing", cfg: GAME,
    player: {
      ...PLAYER_START, w: 24, h: 32, vx: 0, vy: 0, onGround: false, jumps: 0,
      facing: 1, lives: GAME.lives, score: 0, invuln: 0,
    },
    entities: levelEntities(), platforms: PLATFORMS.map((p) => ({ ...p })),
    nextId: 1000, spawn: { ...PLAYER_START }, events: [],
  });
}

export function snapshot(w: World): Snapshot {
  const { api: _api, ...rest } = w;
  return structuredClone(rest);
}
export function restore(s: Snapshot): World { return attach(structuredClone(s)); }

/** Drop every look the old rules set, so a removed rule leaves no paint behind. */
export function clearLooks(w: World): void {
  delete w.background;
  for (const thing of [w.player, ...w.entities]) { delete thing.color; delete thing.alpha; }
}

/** Rules can push entities anywhere; the engine keeps them in the world and out of the floor and platforms. */
function keepOutOfSolids(w: World, e: Entity): void {
  e.x = Math.max(0, Math.min(w.cfg.worldW - e.w, e.x));
  for (const s of w.platforms) {
    if (!overlap(e, s)) continue;
    const left = e.x + e.w - s.x, right = s.x + s.w - e.x, up = e.y + e.h - s.y, down = s.y + s.h - e.y;
    const m = Math.min(left, right, up, down);
    if (m === up) { e.y = s.y - e.h; if (e.vy > 0) e.vy = 0; }
    else if (m === down) { e.y = s.y + s.h; if (e.vy < 0) e.vy = 0; }
    else if (m === left) { e.x = s.x - e.w; if (e.vx > 0) e.vx = 0; }
    else { e.x = s.x + s.w; if (e.vx < 0) e.vx = 0; }
  }
}

export function step(w: World, hooks: Hooks, input: Input, dt: number): void {
  if (w.status !== "playing") return;
  const p = w.player;
  w.events.length = 0;
  hooks.playerControl(w, input, dt);

  p.x += p.vx * dt;
  for (const s of w.platforms) {
    if (!overlap(p, s)) continue;
    if (p.vx > 0) p.x = s.x - p.w; else if (p.vx < 0) p.x = s.x + s.w;
  }
  p.x = Math.max(0, Math.min(w.cfg.worldW - p.w, p.x));

  p.y += p.vy * dt;
  p.onGround = false;
  for (const s of w.platforms) {
    if (!overlap(p, s)) continue;
    if (p.vy >= 0) p.y = s.y - p.h; else p.y = s.y + s.h;
    p.vy = 0; p.onGround = true; p.jumps = 0;
  }

  if (p.y > w.cfg.worldH + w.cfg.fallMargin || p.y < -w.cfg.fallMargin * 3) hooks.onFall(w);
  if (p.invuln > 0) p.invuln = Math.max(0, p.invuln - dt);

  for (const e of w.entities.slice()) {
    hooks.entityUpdate(w, e, dt);
    e.x += e.vx * dt; e.y += e.vy * dt;
    if (e.kind !== "flag") keepOutOfSolids(w, e);
  }
  for (const e of w.entities.slice()) {
    if (!e.dead && overlap(p, e)) hooks.onTouch(w, e);
  }
  hooks.onTick(w, dt);
  w.entities = w.entities.filter((e) => !e.dead);
  w.tick += 1; w.time += dt;
}
