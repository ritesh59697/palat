import { SANDBOX } from "../engine/config.ts";
import { mergeHooks, CompileError } from "../sandbox/compile.ts";
import { runTestInSandbox, type LiveGame, type Spawn } from "../sandbox/host.ts";
import type { HookSources } from "../engine/types.ts";
import { lineDiff, parsePatch, PatchParseError, type DiffLine } from "./parse.ts";

export interface PatchResult {
  id: string; result: "applied" | "rolled_back"; reason?: string; summary: string;
  model: { label: string; id: string }; stub: boolean; fallback: boolean; upstreamMs: number; totalMs: number;
  attempts: number; passed: number; total: number; diff: Record<string, DiffLine[]>;
  usage: { prompt: number; completion: number } | null;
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

/** request -> model -> parse -> sim gate in a throwaway worker -> hot swap, or roll back. One repair retry. */
export async function applyRequest(game: LiveGame, spawn: Spawn, request: string, model: string): Promise<PatchResult> {
  const t0 = performance.now();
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
      failure = test.timedOut ? "the rules did not finish within the time limit (infinite loop?)"
        : test.error ?? test.report?.checks.filter((c) => !c.pass).map((c) => `${c.name}: ${c.detail ?? "failed"}`).join("; ") ?? "swap failed";
    } catch (err) {
      failure = (err as Error).message;
      last = { ...common, summary: "", diff: {}, passed: 0, total: 0 };
      if (!(err instanceof CompileError) && !(err instanceof PatchParseError)) throw err;
    }
  }
  return finish({ ...last, result: "rolled_back", reason: failure } as PatchResult, t0);
}

function finish(r: PatchResult, t0: number): PatchResult {
  r.totalMs = Math.round(performance.now() - t0);
  void fetch("/api/outcome", { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ id: r.id, result: r.result, passed: r.passed, total: r.total, attempts: r.attempts, totalMs: r.totalMs }) }).catch(() => {});
  return r;
}
