import type { Snapshot } from "./engine/types.ts";

const colors: Record<string, string> = { coin: "#e0a800", walker: "#7a3b2e", flyer: "#5a3e9a", spike: "#444", spring: "#2a8", flag: "#c22" };

export function draw(ctx: CanvasRenderingContext2D, w: Snapshot, viewW: number): void {
  const { height } = ctx.canvas;
  ctx.clearRect(0, 0, viewW, height);
  const cam = Math.max(0, Math.min(w.cfg.worldW - viewW, w.player.x - viewW / 2));
  ctx.save(); ctx.translate(-cam, 0);
  ctx.fillStyle = "#3b3b3b";
  for (const p of w.platforms) ctx.fillRect(p.x, p.y, p.w, p.h);
  for (const e of w.entities) { ctx.fillStyle = colors[e.kind] ?? "#f0f"; ctx.fillRect(e.x, e.y, e.w, e.h); }
  const p = w.player;
  ctx.fillStyle = p.invuln > 0 && Math.floor(w.time * 10) % 2 ? "#9bb" : "#1b6ac9";
  ctx.fillRect(p.x, p.y, p.w, p.h);
  ctx.restore();
  ctx.fillStyle = "#1b1b1b"; ctx.font = "14px system-ui";
  ctx.fillText(`score ${p.score}   lives ${p.lives}${w.status !== "playing" ? "   " + w.status.toUpperCase() : ""}`, 12, 22);
}
