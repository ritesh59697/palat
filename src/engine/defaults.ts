import type { HookSources } from "./types.ts";

// The game's rules, as source text. A model patch replaces one or more of these.
export const DEFAULT_HOOKS: HookSources = {
  playerControl: `function (w, input, dt) {
  var p = w.player, c = w.cfg;
  p.vx = ((input.right ? 1 : 0) - (input.left ? 1 : 0)) * c.moveSpeed;
  if (p.vx) p.facing = p.vx > 0 ? 1 : -1;
  if (input.jumpPressed && p.jumps < c.maxJumps) {
    p.vy = -c.jumpSpeed;
    p.jumps += 1;
    p.onGround = false;
  }
  p.vy += c.gravity * dt;
}`,
  entityUpdate: `function (w, e, dt) {
  if (e.kind === 'walker') {
    if (e.x < e.minX) e.vx = Math.abs(e.vx);
    if (e.x > e.maxX) e.vx = -Math.abs(e.vx);
  } else if (e.kind === 'flyer') {
    e.vy = Math.cos(w.time * 2 + e.id) * 60;
  }
}`,
  onTouch: `function (w, e) {
  var p = w.player;
  if (e.kind === 'coin') {
    e.dead = true;
    p.score += w.cfg.coinValue;
  } else if (e.kind === 'walker') {
    if (p.vy > 0 && p.y + p.h - e.y < w.cfg.stompWindow) {
      e.dead = true;
      p.vy = -w.cfg.jumpSpeed * 0.6;
      p.score += w.cfg.coinValue;
    } else {
      w.api.hurt();
    }
  } else if (e.kind === 'spike' || e.kind === 'flyer') {
    w.api.hurt();
  } else if (e.kind === 'spring') {
    p.vy = -w.cfg.springSpeed;
    p.onGround = false;
  } else if (e.kind === 'flag') {
    w.status = 'won';
  }
}`,
  onTick: `function (w, dt) {
}`,
  onFall: `function (w) {
  w.api.hurt();
}`,
};
