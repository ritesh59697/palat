import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_HOOKS } from "../src/engine/defaults.ts";
import { GAME } from "../src/engine/config.ts";
import { LiveGame } from "../src/sandbox/host.ts";
import { applyRequest } from "../src/patch/loop.ts";
import { SAFETY_NET_FIXTURE } from "../src/patch/fixtures.ts";
import { nodeSpawn } from "./helpers.ts";

// The patch loop calls global fetch for /api/patch and /api/outcome. These tests replace it with a
// queue of canned replies shaped like the real API body, and restore the original afterwards.
type Canned = Record<string, unknown> & { httpStatus?: number };

const reply = (over: Canned = {}): Canned => ({
  id: "req-1",
  text: "",
  model: { label: "test-model", id: "test-model-id" },
  upstreamMs: 7,
  usage: { prompt: 3, completion: 5 },
  ...over,
});

const badReply = (httpStatus: number, body: Record<string, unknown>) => ({ httpStatus, body });

function installFetch(replies: Canned[]) {
  const original = globalThis.fetch;
  const patch: Record<string, unknown>[] = [];
  const outcome: Record<string, unknown>[] = [];
  let n = 0;
  const fake = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.pathname : input.url;
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    if (url === "/api/patch") {
      patch.push(body);
      const r = replies[Math.min(n++, replies.length - 1)];
      if (typeof r.httpStatus === "number") {
        return { ok: false, status: r.httpStatus, json: async () => r.body ?? {} } as Response;
      }
      return { ok: true, status: 200, json: async () => r } as Response;
    }
    if (url === "/api/outcome") {
      outcome.push(body);
      return { ok: true, status: 200, json: async () => ({ ok: true }) } as Response;
    }
    throw new Error(`unexpected fetch ${url}`);
  };
  globalThis.fetch = fake as typeof fetch;
  return { patch, outcome, restore: () => { globalThis.fetch = original; } };
}

const GOOD_HOOK = "function (w, dt) { w.player.score += 0; }";
const GOOD_TEXT = `SUMMARY: tick does nothing extra\n@@ onTick\n${GOOD_HOOK}`;
const LOOP_HOOK = "function (w, dt) { while (true) {} }";
const LOOP_TEXT = `SUMMARY: hangs forever\n@@ onTick\n${LOOP_HOOK}`;
const INPUT = { left: false, right: false, jumpPressed: false, jumpHeld: false };

async function startedGame(): Promise<LiveGame> {
  const g = new LiveGame(nodeSpawn, DEFAULT_HOOKS);
  await g.start();
  return g;
}

test("a good patch is applied, passes the full sim gate, swaps rules and posts the outcome", async () => {
  const f = installFetch([reply({ id: "good-1", text: GOOD_TEXT })]);
  const g = await startedGame();
  try {
    const r = await applyRequest(g, nodeSpawn, "make the tick do nothing extra", "test-model");
    assert.equal(r.result, "applied");
    assert.equal(r.attempts, 1);
    assert.equal(r.passed, 13);
    assert.equal(r.total, 13);
    assert.equal(r.id, "good-1");
    assert.equal(g.lastGood.onTick, GOOD_HOOK, "live rules should be the patched onTick");
    assert.equal(f.outcome.length, 1);
    assert.equal(f.outcome[0].id, "good-1");
    assert.equal(f.outcome[0].result, "applied");
    assert.equal(f.outcome[0].passed, 13);
    assert.equal(f.outcome[0].total, 13);
  } finally { g.stop(); f.restore(); }
});

test("an unparsable reply is retried and attempt 2 applies the good patch", async () => {
  const f = installFetch([reply({ id: "bad-1", text: "I could not produce a patch." }), reply({ id: "good-2", text: GOOD_TEXT })]);
  const g = await startedGame();
  try {
    const r = await applyRequest(g, nodeSpawn, "change the tick", "test-model");
    assert.equal(r.result, "applied");
    assert.equal(r.attempts, 2);
    assert.equal(r.id, "good-2");
    assert.equal(f.patch.length, 2);
    assert.match(String(f.patch[1].failure), /no @@ hook sections/);
    assert.equal(g.lastGood.onTick, GOOD_HOOK);
  } finally { g.stop(); f.restore(); }
});

test("an infinite loop twice rolls back with a time-limit reason and the game still steps", { timeout: 20000 }, async () => {
  const f = installFetch([reply({ id: "loop-1", text: LOOP_TEXT }), reply({ id: "loop-2", text: LOOP_TEXT })]);
  const g = await startedGame();
  try {
    const r = await applyRequest(g, nodeSpawn, "make the tick hang", "test-model");
    assert.equal(r.result, "rolled_back");
    assert.equal(r.attempts, 2);
    assert.match(String(r.reason), /time limit/);
    assert.equal(g.lastGood.onTick, DEFAULT_HOOKS.onTick, "live rules must not change after rollback");
    const before = g.world?.tick ?? 0;
    const after = await g.step(INPUT, 5, GAME.tickSeconds);
    assert.equal(after?.tick, before + 5);
  } finally { g.stop(); f.restore(); }
});

test("a truncated reply fails, and the retry request carries that failure text", async () => {
  const f = installFetch([reply({ id: "trunc-1", text: "SUMMARY: partial", truncated: true }), reply({ id: "good-3", text: GOOD_TEXT })]);
  const g = await startedGame();
  try {
    const r = await applyRequest(g, nodeSpawn, "change the tick", "test-model");
    assert.equal(r.result, "applied");
    assert.equal(r.attempts, 2);
    assert.equal(f.patch.length, 2);
    assert.match(String(f.patch[1].failure), /cut off at the token limit/);
  } finally { g.stop(); f.restore(); }
});

test("stub and fallback flags are carried onto the result", async () => {
  const f = installFetch([reply({ id: "stub-1", text: GOOD_TEXT, stub: true, fallback: true })]);
  const g = await startedGame();
  try {
    const r = await applyRequest(g, nodeSpawn, "change the tick", "test-model");
    assert.equal(r.result, "applied");
    assert.equal(r.stub, true);
    assert.equal(r.fallback, true);
  } finally { g.stop(); f.restore(); }
});

test("a non-200 patch response makes applyRequest throw and posts no outcome", async () => {
  const f = installFetch([badReply(500, { error: "upstream_error" })]);
  const g = await startedGame();
  try {
    await assert.rejects(() => applyRequest(g, nodeSpawn, "change the tick", "test-model"), /upstream_error/);
    assert.equal(f.outcome.length, 0);
  } finally { g.stop(); f.restore(); }
});

test("the fixed test patch rolls back on the time limit with no fetch and the game still steps", { timeout: 20000 }, async () => {
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (async () => { calls += 1; throw new Error("fetch must not be called for a fixture"); }) as typeof fetch;
  const g = await startedGame();
  try {
    const r = await applyRequest(g, nodeSpawn, SAFETY_NET_FIXTURE.label, "test-model", SAFETY_NET_FIXTURE);
    assert.equal(r.result, "rolled_back");
    assert.equal(r.fixture, true);
    assert.equal(r.attempts, 1);
    assert.match(String(r.reason), /time limit/);
    assert.equal(calls, 0, "a fixture must never call the API or post an outcome");
    assert.equal(g.lastGood.onTick, DEFAULT_HOOKS.onTick, "live rules must not change after a fixture rollback");
    const before = g.world?.tick ?? 0;
    const after = await g.step(INPUT, 5, GAME.tickSeconds);
    assert.equal(after?.tick, before + 5);
  } finally { g.stop(); globalThis.fetch = original; }
});
