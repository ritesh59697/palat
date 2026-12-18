import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_HOOKS } from "../src/engine/defaults.ts";
import { clearLooks, createWorld, step } from "../src/engine/engine.ts";
import { compileHooks } from "../src/sandbox/compile.ts";
import { runSim } from "../src/sandbox/sim-test.ts";
import { runProbe } from "../src/sandbox/probe.ts";
import { withHook } from "./helpers.ts";

test("a colour and sky patch: the probe reports the new looks", () => {
  const r = runProbe(DEFAULT_HOOKS, withHook("onTick", `function (w, dt) {
  w.player.color = 'green'; w.background = 'navy';
  for (const e of w.entities) if (e.kind === 'coin') e.color = 'blue';
}`));
  assert.equal(r.player, true);
  assert.deepEqual(r.kinds, ["coin"]);
  assert.ok(r.notes.some((n) => n.startsWith("sky: navy")), JSON.stringify(r.notes));
});

test("invisible while standing still: the probe sees it only at rest", () => {
  const r = runProbe(DEFAULT_HOOKS, withHook("onTick", "function (w, dt) { w.player.alpha = w.player.vx === 0 ? 0 : 1; }"));
  assert.ok(r.notes.some((n) => n.startsWith("player standing still") && n.includes("alpha 0 ")), JSON.stringify(r.notes));
  assert.ok(!r.notes.some((n) => n.startsWith("player running")), JSON.stringify(r.notes));
});

test("a coin reward patch: the probe measures the jump after a coin", () => {
  const hooks = withHook("onTouch", DEFAULT_HOOKS.onTouch.replace("e.dead = true;", "e.dead = true; p.boost = (p.boost || 0) + 100;"));
  hooks.playerControl = hooks.playerControl.replace("-c.jumpSpeed", "-c.jumpSpeed - (p.boost || 0)");
  const r = runProbe(DEFAULT_HOOKS, hooks);
  assert.ok(r.notes.some((n) => n.startsWith("after a coin: jump peak")), JSON.stringify(r.notes));
});

test("a red flash after a coin: the probe compares it with no coin", () => {
  const hooks = withHook("onTouch", DEFAULT_HOOKS.onTouch.replace("e.dead = true;", "e.dead = true; p.red = true;"));
  hooks.onTick = "function (w, dt) { w.player.color = w.player.red ? 'red' : undefined; }";
  const r = runProbe(DEFAULT_HOOKS, hooks);
  assert.equal(r.player, true);
  assert.ok(r.notes.some((n) => n.startsWith("player after a coin: red")), JSON.stringify(r.notes));
});

test("swapping rules clears the looks the old rules set", () => {
  const w = createWorld();
  step(w, compileHooks(withHook("onTick", "function (w) { w.player.color = 'red'; w.background = 'black'; }")), { left: false, right: false, jumpPressed: false, jumpHeld: false }, 1 / 60);
  assert.equal(w.player.color, "red");
  clearLooks(w);
  assert.equal(w.player.color, undefined);
  assert.equal(w.background, undefined);
});

test("spawned coins: the probe counts them", () => {
  const r = runProbe(DEFAULT_HOOKS, withHook("onTick", "function (w, dt) { if (w.tick % 20 === 0) w.api.spawn('coin', 900, 10, { vy: 60 }); }"));
  assert.deepEqual(r.kinds, ["coin"]);
  assert.ok(r.notes.some((n) => n.startsWith("coin count after one second")), JSON.stringify(r.notes));
});

test("a rule that doubles speed every tick fails the gate with a useful reason", () => {
  const rules = withHook("entityUpdate", "function (w, e, dt) { if (e.kind === 'walker') e.vx *= 2; }");
  const report = runSim(compileHooks(rules));
  assert.equal(report.ok, false);
  assert.ok(report.checks.some((c) => !c.pass && c.detail?.includes("runs every tick")), JSON.stringify(report.checks));
});
