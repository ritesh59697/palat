import { test } from "node:test";
import assert from "node:assert/strict";
import { ConfigError, loadServerConfig } from "../server/config.ts";
import { createPatchHandler } from "../server/patch-handler.ts";
import { DEFAULT_HOOKS } from "../src/engine/defaults.ts";

const ENV: Record<string, string> = {
  FIREWORKS_API_KEY: "test-key-not-real", FIREWORKS_BASE_URL: "https://example.invalid/v1",
  MODELS_JSON: JSON.stringify([{ label: "auto", id: "m-auto", inPerM: 1, outPerM: 4 }, { label: "fast", id: "m-fast", inPerM: 1, outPerM: 4 }]),
  PATCH_MAX_OUTPUT_TOKENS: "700", PATCH_TEMPERATURE: "0.2", PATCH_MAX_REQUEST_CHARS: "300", PATCH_MAX_SOURCE_CHARS: "8000",
  SPEND_CAP_USD: "0.01", RATE_LIMIT_MAX: "3", RATE_LIMIT_WINDOW_MS: "60000", UPSTREAM_TIMEOUT_MS: "500",
  PROOF_DIR: "proof", PORT: "1",
};
const body = (over: Record<string, unknown> = {}) => ({ request: "gravity is weaker", hooks: DEFAULT_HOOKS, model: "auto", ...over });
const okFetch = (calls: unknown[]) => (async (_u: string, init: RequestInit) => {
  calls.push(JSON.parse(String(init.body)));
  return new Response(JSON.stringify({ model: "served-model", choices: [{ message: { content: "SUMMARY: x\n@@ onTick\nfunction (w, dt) {}" } }], usage: { prompt_tokens: 500, completion_tokens: 50 } }));
}) as unknown as typeof fetch;
const make = (env = ENV, f: typeof fetch = okFetch([]), logs: Record<string, unknown>[] = []) =>
  createPatchHandler({ cfg: loadServerConfig(env), fetchImpl: f, now: () => Date.now(), log: (r) => logs.push(r) });

test("config reports missing names, never values", () => {
  try { loadServerConfig({ ...ENV, FIREWORKS_API_KEY: "", SPEND_CAP_USD: "" }); assert.fail("should throw"); }
  catch (e) { assert.ok(e instanceof ConfigError); assert.deepEqual(e.missing.sort(), ["FIREWORKS_API_KEY", "SPEND_CAP_USD"]); }
});
test("happy path calls upstream with the env model id and logs timing without the key", async () => {
  const calls: any[] = []; const logs: Record<string, unknown>[] = [];
  const r = await make(ENV, okFetch(calls), logs).patch(body({ model: "fast" }), "1.1.1.1");
  assert.equal(r.status, 200); assert.equal(calls[0].model, "m-fast"); assert.equal(calls[0].max_tokens, 700);
  assert.ok(!JSON.stringify([r.body, logs]).includes("test-key-not-real"));
  assert.equal(logs[0].promptTokens, 500);
});
test("rate limit per ip", async () => {
  const h = make();
  for (let i = 0; i < 3; i++) assert.equal((await h.patch(body(), "a")).status, 200);
  assert.equal((await h.patch(body(), "a")).status, 429);
  assert.equal((await h.patch(body(), "b")).status, 200);
});
test("spend cap blocks before calling upstream", async () => {
  const calls: unknown[] = []; const h = make({ ...ENV, SPEND_CAP_USD: "0.0001" }, okFetch(calls));
  const r = await h.patch(body(), "x");
  assert.equal(r.status, 429); assert.equal(r.body.error, "spend_cap_reached"); assert.equal(calls.length, 0);
});
test("spend accumulates from real usage", async () => {
  const h = make({ ...ENV, SPEND_CAP_USD: "1" });
  await h.patch(body(), "x");
  assert.ok(h.stats().spentUsd > 0);
});
test("validates input", async () => {
  const h = make({ ...ENV, RATE_LIMIT_MAX: "100" });
  assert.equal((await h.patch(body({ request: "" }), "x")).status, 400);
  assert.equal((await h.patch(body({ request: "z".repeat(301) }), "x")).status, 400);
  assert.equal((await h.patch(body({ model: "gpt" }), "x")).status, 400);
  assert.equal((await h.patch(body({ hooks: { onTick: "x" } }), "x")).status, 400);
});
test("upstream error and timeout map to 502/504", async () => {
  const bad = (async () => new Response("no", { status: 401 })) as unknown as typeof fetch;
  assert.equal((await make(ENV, bad).patch(body(), "x")).status, 502);
  const slow = ((_u: string, init: RequestInit) => new Promise((_, rej) => init.signal!.addEventListener("abort", () => rej(Object.assign(new Error("a"), { name: "AbortError" }))))) as unknown as typeof fetch;
  assert.equal((await make(ENV, slow).patch(body(), "x")).status, 504);
});
test("stub mode makes no upstream call and is labelled stub", async () => {
  const calls: unknown[] = []; const h = make({ ...ENV, PATCH_STUB: "1" }, okFetch(calls));
  const r = await h.patch(body({ request: "coins run away from me" }), "x");
  assert.equal(r.status, 200); assert.equal(r.body.stub, true); assert.equal(calls.length, 0);
  assert.match(String(r.body.text), /\[stub\]/);
});

test("fallback answers canned and labelled when upstream fails, never silently", async () => {
  const bad = (async () => new Response("no", { status: 403 })) as unknown as typeof fetch;
  const r = await make({ ...ENV, PATCH_FALLBACK: "1" }, bad).patch(body({ request: "coins run away" }), "x");
  assert.equal(r.status, 200); assert.equal(r.body.fallback, true); assert.equal(r.body.stub, true); assert.equal(r.body.why, "upstream_403");
});
test("truncated model reply is flagged", async () => {
  const f = (async () => new Response(JSON.stringify({ choices: [{ message: { content: "SUMMARY: x" }, finish_reason: "length" }], usage: { prompt_tokens: 1, completion_tokens: 700 } }))) as unknown as typeof fetch;
  const r = await make(ENV, f).patch(body(), "x");
  assert.equal(r.body.truncated, true);
});
