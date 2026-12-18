import { test } from "node:test";
import assert from "node:assert/strict";
import { GAME } from "../src/engine/config.ts";
import { DEFAULT_HOOKS } from "../src/engine/defaults.ts";
import { LiveGame } from "../src/sandbox/host.ts";
import { nodeSpawn, withHook } from "./helpers.ts";

const idle = { left: false, right: false, jumpPressed: false, jumpHeld: false };

test("a swap that lands during a game step is kept, and the worker is not killed", async () => {
  const game = new LiveGame(nodeSpawn, DEFAULT_HOOKS);
  await game.start();
  const next = withHook("onTick", "function (w, dt) { w.player.score = 777; }");
  const stepping = game.step(idle, 1, GAME.tickSeconds);
  const swapped = await game.swap(next);
  await stepping;
  const world = await game.step(idle, 1, GAME.tickSeconds);
  game.stop();
  assert.equal(swapped, true);
  assert.equal(game.restarts, 0);
  assert.equal(world?.player.score, 777);
});

test("reset restarts the level, so a giant player does not stay giant", async () => {
  const game = new LiveGame(nodeSpawn, withHook("onTick", "function (w, dt) { w.player.w = 60; w.player.h = 80; }"));
  await game.start();
  const big = await game.step(idle, 1, GAME.tickSeconds);
  assert.equal(big?.player.h, 80);
  assert.equal(await game.reset(DEFAULT_HOOKS), true);
  const world = await game.step(idle, 1, GAME.tickSeconds);
  game.stop();
  assert.equal(world?.player.h, 32);
});
