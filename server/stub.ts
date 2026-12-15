// STUB ONLY: canned replies used when PATCH_STUB=1 so the pipeline can be exercised without a model.
// Every response built from this is flagged stub:true and must never be shown as a model result.
export function stubReply(request: string): string {
  const r = request.toLowerCase();
  if (r.includes("hang") || r.includes("freeze")) {
    return `SUMMARY: [stub] infinite loop, should be killed by the sandbox\n@@ onTick\nfunction (w, dt) { while (true) {} }`;
  }
  if (r.includes("break") || r.includes("crash")) {
    return `SUMMARY: [stub] throws, should be rolled back\n@@ onTick\nfunction (w, dt) { w.nope.boom(); }`;
  }
  if (r.includes("flood") || r.includes("spawn")) {
    return `SUMMARY: [stub] spawns without bound, should fail the entity cap\n@@ onTick\nfunction (w, dt) { for (var i = 0; i < 500; i++) w.entities.push({id: 9000 + w.tick * 500 + i, kind: 'coin', x: 0, y: 0, w: 1, h: 1, vx: 0, vy: 0}); }`;
  }
  if (r.includes("run away") || r.includes("flee")) {
    return `SUMMARY: [stub] coins run away from the player\n@@ entityUpdate\nfunction (w, e, dt) {
  if (e.kind === 'walker') {
    if (e.x < e.minX) e.vx = Math.abs(e.vx);
    if (e.x > e.maxX) e.vx = -Math.abs(e.vx);
  } else if (e.kind === 'flyer') {
    e.vy = Math.cos(w.time * 2 + e.id) * 60;
  } else if (e.kind === 'coin') {
    var dx = e.x - w.player.x;
    e.vx = Math.abs(dx) < 160 ? (dx < 0 ? -1 : 1) * 140 : 0;
  }
}`;
  }
  return `SUMMARY: [stub] gravity is weaker\n@@ playerControl\nfunction (w, input, dt) {
  var p = w.player, c = w.cfg;
  p.vx = ((input.right ? 1 : 0) - (input.left ? 1 : 0)) * c.moveSpeed;
  if (p.vx) p.facing = p.vx > 0 ? 1 : -1;
  if (input.jumpPressed && p.jumps < c.maxJumps) {
    p.vy = -c.jumpSpeed;
    p.jumps += 1;
    p.onGround = false;
  }
  p.vy += c.gravity * 0.4 * dt;
}`;
}
