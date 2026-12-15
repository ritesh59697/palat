import { SANDBOX } from "../engine/config.ts";
import { mergeHooks, CompileError } from "../sandbox/compile.ts";
import { runTestInSandbox, type LiveGame, type Spawn, type TestOutcome } from "../sandbox/host.ts";
import type { HookSources } from "../engine/types.ts";
import { FIXTURE_ID, FIXTURE_MODEL, type Fixture } from "./fixtures.ts";
import { lineDiff, parsePatch, PatchParseError, type DiffLine } from "./parse.ts";

export interface PatchResult {
  id: string; result: "applied" | "rolled_back"; reason?: string; summary: string;
  model: { label: string; id: string }; stub: boolean; fallback: boolean; upstreamMs: number; totalMs: number;
  attempts: number; passed: number; total: number; diff: Record<string, DiffLine[]>;
  usage: { prompt: number; completion: number } | null;
  /** True when the reply came from a fixed fixture instead of the model. */
  fixture?: boolean;
}

interface ApiOk { id: string; text: string; stub?: boolean; fallback?: boolean; truncated?: boolean; why?: string; model: { label: string; id: string }; upstreamMs: number; usage: { prompt: number; completion: number } | null }

async function callApi(request: string, hooks: HookSources, model: string, failure?: string): Promise<ApiOk> {
  const res = await fetch("/api/patch", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ request, hooks, model, failure }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error ?? `http ${res.status}`);
  return body as ApiOk;
}

/** Why the sim gate said no, in the same words the repair request carries. */
function failureReason(test: TestOutcome): string {
  if (test.timedOut) return "the rules did not finish within the time limit (infinite loop?)";
  if (test.error) return test.error;
  const failed = test.report?.checks.filter((c) => !c.pass).map((c) => `${c.name}: ${c.detail ?? "failed"}`).join("; ");
  return failed || "swap failed";
}

/**
 * request -> model -> parse -> sim gate in a throwaway worker -> hot swap, or roll back. One repair retry.
 * With a fixture the model is skipped: the canned reply goes through the same parse -> sim gate ->
 * swap-or-rollback path once, and no outcome is reported.
 */
export async function applyRequest(
  game: LiveGame, spawn: Spawn, request: string, model: string, fixture?: Fixture,
): Promise<PatchResult> {
  const t0 = performance.now();
  if (fixture) return applyFixture(game, spawn, fixture, t0);
  const base = game.lastGood;
  let failure: string | undefined;
  let last: Partial<PatchResult> = {};
  for (let attempt = 1; attempt <= 2; attempt++) {
    const r = await callApi(request, base, model, failure);
    const common = { id: r.id, model: r.model, stub: !!r.stub, fallback: !!r.fallback, upstreamMs: r.upstreamMs, usage: r.usage, attempts: attempt };
    try {
      if (r.truncated) throw new CompileError("reply was cut off at the token limit; return a shorter patch touching fewer rules");
      const parsed = parsePatch(r.text);
      const next = mergeHooks(base, parsed.hooks);
      const diff = Object.fromEntries(Object.keys(parsed.hooks).map((k) => [k, lineDiff(base[k as keyof HookSources], parsed.hooks[k])]));
      const test = await runTestInSandbox(spawn, next, SANDBOX.testTimeoutMs);
      const passed = test.report?.passed ?? 0, total = test.report?.total ?? 0;
      last = { ...common, summary: parsed.summary, diff, passed, total };
      if (test.ok && (await game.swap(next))) {
        return finish({ ...last, result: "applied" } as PatchResult, t0);
      }
      failure = failureReason(test);
    } catch (err) {
      failure = (err as Error).message;
      last = { ...common, summary: "", diff: {}, passed: 0, total: 0 };
      if (!(err instanceof CompileError) && !(err instanceof PatchParseError)) throw err;
    }
  }
  return finish({ ...last, result: "rolled_back", reason: failure } as PatchResult, t0);
}

/** The fixture path: one attempt, the same sandbox gate, and the live game is swapped only if it passes. */
async function applyFixture(game: LiveGame, spawn: Spawn, fixture: Fixture, t0: number): Promise<PatchResult> {
  const base = game.lastGood;
  const common = {
    id: FIXTURE_ID, model: { label: FIXTURE_MODEL, id: FIXTURE_ID },
    stub: false, fallback: false, upstreamMs: 0, usage: null, attempts: 1, fixture: true,
  };
  try {
    const parsed = parsePatch(fixture.reply);
    const next = mergeHooks(base, parsed.hooks);
    const diff = Object.fromEntries(Object.keys(parsed.hooks).map((k) => [k, lineDiff(base[k as keyof HookSources], parsed.hooks[k])]));
    const test = await runTestInSandbox(spawn, next, SANDBOX.testTimeoutMs);
    const passed = test.report?.passed ?? 0, total = test.report?.total ?? 0;
    const partial = { ...common, summary: parsed.summary, diff, passed, total };
    if (test.ok && (await game.swap(next))) return finish({ ...partial, result: "applied" } as PatchResult, t0, false);
    return finish({ ...partial, result: "rolled_back", reason: failureReason(test) } as PatchResult, t0, false);
  } catch (err) {
    return finish({
      ...common, summary: "", diff: {}, passed: 0, total: 0,
      result: "rolled_back", reason: (err as Error).message,
    } as PatchResult, t0, false);
  }
}

function finish(r: PatchResult, t0: number, post = true): PatchResult {
  r.totalMs = Math.round(performance.now() - t0);
  if (post) void fetch("/api/outcome", { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ id: r.id, result: r.result, passed: r.passed, total: r.total, attempts: r.attempts, totalMs: r.totalMs }) }).catch(() => {});
  return r;
}
