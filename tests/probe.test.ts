import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_HOOKS } from "../src/engine/defaults.ts";
import { probeChange } from "../src/sandbox/host.ts";
import { nodeSpawn, withHook } from "./helpers.ts";

const T = 1500; // test-only kill timeout

test("identical rules: the probe measures no change", async () => {
  const r = await probeChange(nodeSpawn, DEFAULT_HOOKS, DEFAULT_HOOKS, T);
  assert.deepEqual(r.kinds, []);
  assert.equal(r.player, false);
  assert.deepEqual(r.notes, []);
});

test("a spike-touch patch: the probe flags the spike kind with a real note", async () => {
  const bounce = withHook("onTouch", `function (w, e) {
  if (e.kind === 'spike') {
    w.player.vy = -w.cfg.jumpSpeed;
  }
}`);
  const r = await probeChange(nodeSpawn, DEFAULT_HOOKS, bounce, T);
  assert.ok(r.kinds.includes("spike"), JSON.stringify(r));
  assert.ok(r.notes.some((n) => n.startsWith("touching a spike now: player vy")), JSON.stringify(r.notes));
});

test("a gravity patch: the probe flags the player", async () => {
  const half = withHook("playerControl", DEFAULT_HOOKS.playerControl.replace("c.gravity", "c.gravity * 2"));
  const r = await probeChange(nodeSpawn, DEFAULT_HOOKS, half, T);
  assert.equal(r.player, true);
  assert.ok(r.notes.some((n) => n.startsWith("jump peak")), JSON.stringify(r.notes));
});

test("a hanging patch: the probe times out and answers empty, never throws", async () => {
  const hang = withHook("onTick", "function (w, dt) { while (true) {} }");
  const t0 = Date.now();
  const r = await probeChange(nodeSpawn, DEFAULT_HOOKS, hang, 800);
  assert.deepEqual(r, { kinds: [], player: false, notes: [] });
  assert.ok(Date.now() - t0 < T + 1500);
});
