import type { Entity, Look, Player, Snapshot } from "./engine/types.ts";

interface Palette {
  sunken: string; panel: string; ink: string; accent: string;
  line: string;
  mono: string;
  pad: number; s1: number; s2: number; s3: number; s6: number;
  label: number; ui: number; hud: number; rInner: number;
}

let cached: Palette | null = null;

/** Colours and sizes are read from the CSS token block once, at startup. */
function palette(): Palette {
  if (cached) return cached;
  const cs = getComputedStyle(document.documentElement);
  const v = (name: string) => cs.getPropertyValue(name).trim();
  const px = (name: string) => Number.parseFloat(v(name)) || 0;
  cached = {
    sunken: v("--sunken"), panel: v("--panel"), ink: v("--ink"), accent: v("--accent"),
    line: v("--line"),
    mono: v("--mono"),
    pad: px("--s4"), s1: px("--s1"), s2: px("--s2"), s3: px("--s3"), s6: px("--s6"),
    label: px("--label"), ui: px("--ui"), hud: px("--hud"), rInner: px("--r-inner"),
  };
  return cached;
}

/** A colour written by a rule is used only if the browser accepts it as a CSS colour. */
function ruleColor(value: unknown): string | null {
  return typeof value === "string" && CSS.supports("color", value) ? value : null;
}

function ruleAlpha(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 1;
}

/** True when a rule painted the sky dark, so ink shapes need the cream colour to stay readable. */
function isDark(ctx: CanvasRenderingContext2D, color: string): boolean {
  ctx.save();
  ctx.fillStyle = color;
  const hex = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(String(ctx.fillStyle));
  ctx.restore();
  if (!hex) return false;
  const [r, g, b] = hex.slice(1).map((part) => Number.parseInt(part, 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.35;
}

function dotGrid(ctx: CanvasRenderingContext2D, cam: number, viewW: number, viewH: number, c: Palette): void {
  const gap = c.s6;
  const offset = (cam * 0.22) % gap;
  const r = Math.max(0.75, gap / 32);
  ctx.fillStyle = c.line;
  for (let x = -offset; x < viewW + gap; x += gap) {
    for (let y = gap / 2; y < viewH + gap; y += gap) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawCoin(ctx: CanvasRenderingContext2D, e: Entity, c: Palette): void {
  const cx = e.x + e.w / 2;
  const cy = e.y + e.h / 2;
  const r = Math.min(e.w, e.h) / 2;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = c.accent;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.56, 0, Math.PI * 2);
  ctx.strokeStyle = c.ink;
  ctx.lineWidth = Math.max(1, r * 0.14);
  ctx.stroke();
}

function drawWalker(ctx: CanvasRenderingContext2D, e: Entity, c: Palette): void {
  const cx = e.x + e.w / 2;
  const cy = e.y + e.h / 2;
  ctx.beginPath();
  ctx.ellipse(cx, cy, e.w / 2, e.h / 2, 0, 0, Math.PI * 2);
  ctx.fillStyle = c.panel;
  ctx.fill();
  ctx.strokeStyle = c.ink;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  const dir = e.vx < 0 ? -1 : 1;
  const eye = Math.max(1, e.w * 0.07);
  ctx.fillStyle = c.ink;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(cx + dir * e.w * 0.14 + side * e.w * 0.12, cy - e.h * 0.08, eye, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawFlyer(ctx: CanvasRenderingContext2D, e: Entity, c: Palette): void {
  const cx = e.x + e.w / 2;
  const cy = e.y + e.h / 2;
  ctx.beginPath();
  ctx.moveTo(cx, e.y);
  ctx.lineTo(e.x + e.w, cy);
  ctx.lineTo(cx, e.y + e.h);
  ctx.lineTo(e.x, cy);
  ctx.closePath();
  ctx.fillStyle = c.ink;
  ctx.fill();
}

function drawSpike(ctx: CanvasRenderingContext2D, e: Entity, c: Palette): void {
  const count = 3;
  const step = e.w / count;
  ctx.fillStyle = c.ink;
  for (let i = 0; i < count; i++) {
    ctx.beginPath();
    ctx.moveTo(e.x + i * step, e.y + e.h);
    ctx.lineTo(e.x + i * step + step / 2, e.y);
    ctx.lineTo(e.x + (i + 1) * step, e.y + e.h);
    ctx.closePath();
    ctx.fill();
  }
}

function drawSpring(ctx: CanvasRenderingContext2D, e: Entity, c: Palette): void {
  const padH = Math.max(e.h * 0.38, 4);
  ctx.beginPath();
  ctx.roundRect(e.x, e.y + e.h - padH, e.w, padH, padH / 2);
  ctx.fillStyle = c.accent;
  ctx.fill();
  ctx.beginPath();
  const top = e.y + 2;
  const bottom = e.y + e.h - padH;
  const teeth = 4;
  const step = e.w / teeth;
  ctx.moveTo(e.x, bottom);
  for (let i = 0; i < teeth; i++) {
    ctx.lineTo(e.x + step * (i + 0.5), top);
    ctx.lineTo(e.x + step * (i + 1), bottom);
  }
  ctx.strokeStyle = c.ink;
  ctx.lineWidth = 1.5;
  ctx.lineJoin = "round";
  ctx.stroke();
}

function drawFlag(ctx: CanvasRenderingContext2D, e: Entity, c: Palette): void {
  const poleW = Math.max(2, e.w * 0.1);
  ctx.fillStyle = c.ink;
  ctx.fillRect(e.x, e.y, poleW, e.h);
  ctx.beginPath();
  ctx.moveTo(e.x + poleW, e.y + e.h * 0.04);
  ctx.lineTo(e.x + e.w, e.y + e.h * 0.22);
  ctx.lineTo(e.x + poleW, e.y + e.h * 0.42);
  ctx.closePath();
  ctx.fillStyle = c.accent;
  ctx.fill();
}

function drawShape(ctx: CanvasRenderingContext2D, e: Entity, c: Palette): void {
  switch (e.kind) {
    case "coin": return drawCoin(ctx, e, c);
    case "walker": return drawWalker(ctx, e, c);
    case "flyer": return drawFlyer(ctx, e, c);
    case "spike": return drawSpike(ctx, e, c);
    case "spring": return drawSpring(ctx, e, c);
    case "flag": return drawFlag(ctx, e, c);
  }
}

/** Each kind has one main colour; a rule's colour replaces that one and keeps the line work. */
const MAIN_COLOR: Record<Entity["kind"], "accent" | "panel" | "ink"> = {
  coin: "accent", walker: "panel", flyer: "ink", spike: "ink", spring: "accent", flag: "accent",
};

function drawEntity(ctx: CanvasRenderingContext2D, e: Entity & Look, c: Palette): void {
  const color = ruleColor(e.color);
  ctx.save();
  ctx.globalAlpha = ruleAlpha(e.alpha);
  drawShape(ctx, e, color ? { ...c, [MAIN_COLOR[e.kind]]: color } : c);
  ctx.restore();
}

function drawPlayer(ctx: CanvasRenderingContext2D, p: Player, time: number, moveSpeed: number, c: Palette): void {
  ctx.save();
  const blink = p.invuln > 0 && Math.floor(time * 10) % 2 === 0 ? 0.35 : 1;
  ctx.globalAlpha = ruleAlpha(p.alpha) * blink;

  const radius = Math.min(p.w, p.h) * 0.25;
  ctx.beginPath();
  ctx.roundRect(p.x, p.y, p.w, p.h, radius);
  ctx.fillStyle = ruleColor(p.color) ?? c.ink;
  ctx.fill();

  // Scarf: trails opposite to motion, waves a little with time.
  const dir = p.facing === 1 ? -1 : 1;
  const backX = p.facing === 1 ? p.x + p.w * 0.18 : p.x + p.w * 0.82;
  const speed = Math.min(1, Math.abs(p.vx) / Math.max(1, moveSpeed));
  const reach = p.w * (0.45 + speed * 0.55);
  const sway = Math.sin(time * 12) * p.h * 0.06;
  ctx.beginPath();
  ctx.moveTo(backX, p.y + p.h * 0.28);
  ctx.quadraticCurveTo(backX + dir * reach * 0.55, p.y + p.h * 0.18 + sway, backX + dir * reach, p.y + p.h * 0.42 - sway);
  ctx.strokeStyle = c.accent;
  ctx.lineWidth = Math.max(2, p.w * 0.12);
  ctx.lineCap = "round";
  ctx.stroke();

  // A small cream eye so facing reads at a glance.
  ctx.fillStyle = c.panel;
  ctx.beginPath();
  ctx.arc(p.x + p.w * (p.facing === 1 ? 0.68 : 0.32), p.y + p.h * 0.3, Math.max(1, p.w * 0.07), 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

/** A cream chip with a hairline border, the HUD's backing plate. */
function chip(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, c: Palette): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, Math.min(c.rInner, h / 2));
  ctx.fillStyle = c.panel;
  ctx.fill();
  ctx.strokeStyle = c.line;
  ctx.lineWidth = 1;
  ctx.stroke();
}

function drawHud(ctx: CanvasRenderingContext2D, w: Snapshot, viewW: number, viewH: number, c: Palette): void {
  ctx.save();
  ctx.textBaseline = "middle";
  const chipH = Math.round(c.hud * 1.7);
  const inset = c.s3;
  const y = c.pad;

  // Score, top-left, on a cream chip.
  ctx.font = `${c.hud}px ${c.mono}`;
  const scoreText = `SCORE ${w.player.score}`;
  const scoreW = ctx.measureText(scoreText).width + inset * 2;
  chip(ctx, c.pad, y, scoreW, chipH, c);
  ctx.fillStyle = c.ink;
  ctx.textAlign = "left";
  ctx.fillText(scoreText, c.pad + inset, y + chipH / 2);

  // Lives, top-right, as coin icons on their own chip.
  const coinR = c.hud * 0.32;
  const gap = c.s2;
  const slots = Math.max(1, w.player.lives);
  const livesW = slots * (coinR * 2) + (slots - 1) * gap + inset * 2;
  const livesX = viewW - c.pad - livesW;
  chip(ctx, livesX, y, livesW, chipH, c);
  for (let i = 0; i < w.player.lives; i++) {
    const cx = livesX + inset + coinR + i * (coinR * 2 + gap);
    const cy = y + chipH / 2;
    ctx.beginPath();
    ctx.arc(cx, cy, coinR, 0, Math.PI * 2);
    ctx.fillStyle = c.accent;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, cy, coinR * 0.55, 0, Math.PI * 2);
    ctx.strokeStyle = c.ink;
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  if (w.status !== "playing") {
    ctx.textAlign = "center";
    ctx.font = `${c.hud}px ${c.mono}`;
    ctx.fillStyle = c.ink;
    ctx.fillText(w.status.toUpperCase(), viewW / 2, viewH / 2);
  }
  ctx.restore();
}

/** Saffron rings around the entities the newest patch observably changed. */
export interface Halo {
  ids: ReadonlySet<number>;
  player: boolean;
  /** Entity kinds the measured probe found changed; every live entity of the kind is ringed. */
  kinds?: ReadonlySet<string>;
  start: number;
  seconds: number;
}

function drawHalos(ctx: CanvasRenderingContext2D, w: Snapshot, halo: Halo, c: Palette): void {
  const left = halo.start + halo.seconds - w.time;
  const empty = halo.ids.size === 0 && !halo.player && !halo.kinds?.size;
  if (left <= 0 || empty) return;
  ctx.save();
  ctx.globalAlpha = Math.min(1, left / (halo.seconds / 4));
  ctx.strokeStyle = c.accent;
  ctx.lineWidth = 1.5;
  const pad = c.s2;
  const ring = (x: number, y: number, width: number, height: number) => {
    const radius = Math.min(width, height) / 2 + pad;
    ctx.beginPath();
    ctx.roundRect(x - pad, y - pad, width + 2 * pad, height + 2 * pad, radius);
    ctx.stroke();
  };
  for (const e of w.entities) {
    if (!e.dead && (halo.ids.has(e.id) || halo.kinds?.has(e.kind))) ring(e.x, e.y, e.w, e.h);
  }
  if (halo.player) ring(w.player.x, w.player.y, w.player.w, w.player.h);
  ctx.restore();
}

export function draw(
  ctx: CanvasRenderingContext2D,
  w: Snapshot,
  viewW: number,
  viewH: number,
  halo?: Halo | readonly Halo[],
): void {
  const c = palette();
  const cam = Math.max(0, Math.min(w.cfg.worldW - viewW, w.player.x - viewW / 2));

  ctx.clearRect(0, 0, viewW, viewH);
  const sky = ruleColor(w.background);
  ctx.fillStyle = sky ?? c.sunken;
  ctx.fillRect(0, 0, viewW, viewH);
  dotGrid(ctx, cam, viewW, viewH, c);

  ctx.save();
  ctx.translate(-cam, 0);

  for (const p of w.platforms) {
    ctx.fillStyle = c.ink;
    ctx.fillRect(p.x, p.y, p.w, p.h);
    ctx.fillStyle = c.panel;
    ctx.fillRect(p.x, p.y, p.w, 2);
  }
  // Coins and walkers carry their own light fill; the other shapes swap ink for cream on a dark sky.
  const flipped: Palette = sky && isDark(ctx, sky) ? { ...c, ink: c.panel, panel: c.ink } : c;
  for (const e of w.entities) drawEntity(ctx, e, e.kind === "coin" || e.kind === "walker" ? c : flipped);
  drawPlayer(ctx, w.player, w.time, w.cfg.moveSpeed, flipped);
  if (halo != null) {
    const list: readonly Halo[] = Array.isArray(halo) ? halo : [halo as Halo];
    for (const h of list) drawHalos(ctx, w, h, c);
  }

  ctx.restore();
  drawHud(ctx, w, viewW, viewH, c);
}
