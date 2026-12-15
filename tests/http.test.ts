import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApi } from "../server/http.ts";
import { DEFAULT_HOOKS } from "../src/engine/defaults.ts";

const ENV: Record<string, string> = {
  FIREWORKS_API_KEY: "test-key-not-real", FIREWORKS_BASE_URL: "https://example.invalid/v1",
  MODELS_JSON: JSON.stringify([{ label: "auto", id: "m-auto", inPerM: 1, outPerM: 4 }, { label: "fast", id: "m-fast", inPerM: 1, outPerM: 4 }]),
  PATCH_MAX_OUTPUT_TOKENS: "700", PATCH_TEMPERATURE: "0.2", PATCH_MAX_REQUEST_CHARS: "300", PATCH_MAX_SOURCE_CHARS: "8000",
  SPEND_CAP_USD: "0.01", RATE_LIMIT_MAX: "1000", RATE_LIMIT_WINDOW_MS: "60000", UPSTREAM_TIMEOUT_MS: "500",
  PROOF_DIR: "proof", PORT: "1",
};
const body = (over: Record<string, unknown> = {}) => ({ request: "gravity is weaker", hooks: DEFAULT_HOOKS, model: "auto", ...over });

test("http api health, patch, outcome, and error paths", async () => {
  const proofDir = mkdtempSync(join(tmpdir(), "palat-http-"));
  const api = createApi({ ...ENV, PATCH_STUB: "1", PROOF_DIR: proofDir });
  const server = createServer((req, res) => api(req, res, () => { res.statusCode = 404; res.end(); }));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as { port: number };
  const base = `http://127.0.0.1:${port}`;
  const post = (path: string, payload: string) =>
    fetch(`${base}${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: payload });
  const logFile = join(proofDir, "patch-latency.jsonl");

  try {
    const health = await fetch(`${base}/api/health`);
    assert.equal(health.status, 200);
    const h = await health.json() as { ok: boolean; stub: boolean };
    assert.equal(h.ok, true); assert.equal(h.stub, true);

    const patched = await post("/api/patch", JSON.stringify(body()));
    assert.equal(patched.status, 200);
    const p = await patched.json() as { stub: boolean };
    assert.equal(p.stub, true);

    const before = readFileSync(logFile, "utf8").trim().split("\n").filter(Boolean).length;
    const outcomeId = "outcome-1";
    const outcome = await post("/api/outcome", JSON.stringify({ id: outcomeId, result: "applied" }));
    assert.equal(outcome.status, 200);
    const lines = readFileSync(logFile, "utf8").trim().split("\n").filter(Boolean);
    assert.equal(lines.length, before + 1);
    const row = JSON.parse(lines[lines.length - 1]) as { id: string; outcome: string };
    assert.equal(row.id, outcomeId); assert.equal(row.outcome, "applied");

    const malformed = await post("/api/patch", "{not json");
    assert.equal(malformed.status, 400);
    assert.equal((await malformed.json() as { error: string }).error, "bad_json");

    const wrongMethod = await fetch(`${base}/api/patch`);
    assert.equal(wrongMethod.status, 405);

    const maxBody = (Number(ENV.PATCH_MAX_SOURCE_CHARS) + Number(ENV.PATCH_MAX_REQUEST_CHARS)) * 4;
    const tooBig = await post("/api/patch", JSON.stringify({ request: "z".repeat(maxBody) }));
    assert.equal(tooBig.status, 400);
    assert.equal((await tooBig.json() as { error: string }).error, "body_too_large");
  } finally {
    await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
    rmSync(proofDir, { recursive: true, force: true });
  }
});
