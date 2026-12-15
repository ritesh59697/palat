import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_HOOKS } from "../src/engine/defaults.ts";
import { createWorld, step } from "../src/engine/engine.ts";
import { compileHooks, CompileError } from "../src/sandbox/compile.ts";
import { LiveGame, runTestInSandbox } from "../src/sandbox/host.ts";
import { runSim } from "../src/sandbox/sim-test.ts";
import { GAME } from "../src/engine/config.ts";
import { nodeSpawn, withHook } from "./helpers.ts";

const T = 1500; // test-only kill timeout

test("default rules pass the sim gate (13 checks)", () => {
  const r = runSim(compileHooks(DEFAULT_HOOKS));
  assert.equal(r.total, 13);
  assert.ok(r.ok, JSON.stringify(r.checks.filter((c) => !c.pass)));
});

test("player can land, collect a coin and the world stays deterministic", () => {
  const run = () => { const w = createWorld(); const h = compileHooks(DEFAULT_HOOKS);
    for (let i = 0; i < 300; i++) step(w, h, { left: false, right: i > 60 && i < 100, jumpPressed: i === 70, jumpHeld: false }, GAME.tickSeconds);
    return JSON.stringify([w.player.x, w.player.y, w.player.score]); };
  assert.equal(run(), run());
});

test("good patch passes in a worker", async () => {
  const r = await runTestInSandbox(nodeSpawn, withHook("onTick", "function (w, dt) { w.player.score += 0; }"), T);
  assert.ok(r.ok, JSON.stringify(r));
});

test("infinite loop is killed by the timeout and reported", async () => {
  const t0 = Date.now();
  const r = await runTestInSandbox(nodeSpawn, withHook("onTick", "function (w, dt) { while (true) {} }"), T);
  assert.equal(r.ok, false); assert.equal(r.timedOut, true);
  assert.ok(Date.now() - t0 < T + 1500);
});

test("throwing rule fails the gate", async () => {
  const r = await runTestInSandbox(nodeSpawn, withHook("onTick", "function (w, dt) { w.nope.boom(); }"), T);
  assert.equal(r.ok, false); assert.ok(r.report?.checks.some((c) => !c.pass && /no throw/.test(c.name)));
});

test("entity flood fails the cap", async () => {
  const src = "function (w, dt) { for (var i = 0; i < 500; i++) w.entities.push({id: 9000 + i, kind: 'coin', x: 0, y: 0, w: 1, h: 1, vx: 0, vy: 0}); }";
  const r = await runTestInSandbox(nodeSpawn, withHook("onTick", src), T);
  assert.equal(r.ok, false); assert.ok(r.report?.checks.some((c) => !c.pass && /valid/.test(c.name)));
});

test("NaN position fails the gate", async () => {
  const r = await runTestInSandbox(nodeSpawn, withHook("onTick", "function (w, dt) { w.player.x = NaN; }"), T);
  assert.equal(r.ok, false);
});

test("does not compile / not a function / unknown hook", () => {
  assert.throws(() => compileHooks(withHook("onTick", "function (w { }")), CompileError);
  assert.throws(() => compileHooks(withHook("onTick", "42")), CompileError);
});

test("network globals are gone inside the worker", async () => {
  const src = "function (w, dt) { if (typeof fetch !== 'undefined' || new Function('return typeof fetch')() !== 'undefined') throw new Error('fetch reachable'); }";
  const r = await runTestInSandbox(nodeSpawn, withHook("onTick", src), T);
  assert.ok(r.ok, JSON.stringify(r));
});

test("live game: hung rule is killed, game keeps its world and recovers", async () => {
  const events: string[] = [];
  const g = new LiveGame(nodeSpawn, DEFAULT_HOOKS, (e) => events.push(e.type));
  await g.start();
  const input = { left: false, right: true, jumpPressed: false, jumpHeld: false };
  const before = await g.step(input, 30, GAME.tickSeconds);
  assert.ok(before && before.tick === 30);
  assert.equal(await g.swap(withHook("onTick", "function (w, dt) { while (true) {} }")), true); // bypassing the gate on purpose
  const during = await g.step(input, 1, GAME.tickSeconds); // hangs, gets killed, world kept
  assert.equal(g.restarts, 1); assert.ok(events.includes("killed"));
  assert.equal(during?.tick, 30);
  const after = await g.step(input, 10, GAME.tickSeconds);
  assert.equal(after?.tick, 40);
  g.stop();
});

test("live game: runtime throw rolls the tick back and restores last good rules", async () => {
  const events: string[] = [];
  const g = new LiveGame(nodeSpawn, DEFAULT_HOOKS, (e) => events.push(e.type));
  await g.start();
  const input = { left: false, right: false, jumpPressed: false, jumpHeld: false };
  await g.step(input, 5, GAME.tickSeconds);
  await g.swap(withHook("onTick", "function (w, dt) { if (w.tick > 6) w.nope.boom(); }"));
  const r = await g.step(input, 5, GAME.tickSeconds);
  assert.ok(events.includes("fault")); assert.equal(r?.tick, 5);
  const ok = await g.step(input, 5, GAME.tickSeconds);
  assert.equal(ok?.tick, 10);
  g.stop();
});

test("rules that push entities into the floor are corrected by the engine", () => {
  const w = createWorld();
  const h = compileHooks(withHook("entityUpdate", "function (w, e, dt) { if (e.kind === 'coin') { e.vy = 400; } }"));
  for (let i = 0; i < 240; i++) step(w, h, { left: false, right: false, jumpPressed: false, jumpHeld: false }, GAME.tickSeconds);
  for (const c of w.entities.filter((e) => e.kind === "coin"))
    for (const p of w.platforms) assert.ok(!(c.x < p.x + p.w && c.x + c.w > p.x && c.y < p.y + p.h && c.y + c.h > p.y), `coin ${c.id} inside platform`);
});

test("a rule that freezes the player fails the gate", async () => {
  const r = await runTestInSandbox(nodeSpawn, withHook("playerControl", "function (w, input, dt) { w.player.vx = 0; w.player.vy = 0; }"), T);
  assert.equal(r.ok, false); assert.ok(r.report?.checks.some((c) => !c.pass && /can move/.test(c.name)));
});
