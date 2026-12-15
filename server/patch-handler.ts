import { randomUUID } from "node:crypto";
import { HOOK_NAMES } from "../src/engine/types.ts";
import type { ServerCfg } from "./config.ts";
import { SYSTEM_PROMPT, userPrompt } from "./prompt.ts";
import { stubReply } from "./stub.ts";

export interface HandlerDeps {
  cfg: ServerCfg;
  fetchImpl: typeof fetch;
  now: () => number;
  log: (row: Record<string, unknown>) => void;
}
export interface HandlerResult { status: number; body: Record<string, unknown> }

/** In-memory guards. On a serverless host these reset per instance; the cap is per process. */
export function createPatchHandler(deps: HandlerDeps) {
  const { cfg, fetchImpl, now, log } = deps;
  const hits = new Map<string, number[]>();
  let spent = 0;
  let reserved = 0;

  const limited = (ip: string): boolean => {
    const t = now();
    const recent = (hits.get(ip) ?? []).filter((x) => t - x < cfg.rateWindowMs);
    if (recent.length >= cfg.rateMax) { hits.set(ip, recent); return true; }
    recent.push(t); hits.set(ip, recent);
    return false;
  };
  const fail = (status: number, error: string, extra: Record<string, unknown> = {}): HandlerResult => ({ status, body: { error, ...extra } });

  const fallback = (id: string, request: string, modelLabel: string, t0: number, why: string): HandlerResult => {
    log({ id, ts: t0, label: modelLabel, fallback: true, why, ms: now() - t0 });
    return { status: 200, body: { id, stub: true, fallback: true, why, text: stubReply(request), model: { label: modelLabel, id: "fallback-canned" }, upstreamMs: now() - t0, usage: null } };
  };

  async function patch(rawBody: unknown, ip: string): Promise<HandlerResult> {
    if (limited(ip)) return fail(429, "rate_limited");
    const b = rawBody as { request?: unknown; hooks?: unknown; model?: unknown; failure?: unknown; attempt?: unknown };
    if (typeof b?.request !== "string" || !b.request.trim()) return fail(400, "request_required");
    if (b.request.length > cfg.maxRequestChars) return fail(400, "request_too_long", { max: cfg.maxRequestChars });
    const hooks = b.hooks as Record<string, unknown> | undefined;
    if (!hooks || typeof hooks !== "object") return fail(400, "hooks_required");
    let size = 0;
    const clean: Record<string, string> = {};
    for (const n of HOOK_NAMES) {
      const v = hooks[n];
      if (typeof v !== "string") return fail(400, "hooks_invalid", { hook: n });
      size += v.length; clean[n] = v;
    }
    if (size > cfg.maxSourceChars) return fail(400, "hooks_too_long", { max: cfg.maxSourceChars });
    const failure = typeof b.failure === "string" ? b.failure.slice(0, cfg.maxRequestChars) : undefined;
    const model = cfg.models.find((m) => m.label === b.model);
    if (!model) return fail(400, "unknown_model", { allowed: cfg.models.map((m) => m.label) });

    const id = randomUUID();
    const t0 = now();
    if (cfg.stub) {
      const text = stubReply(b.request);
      log({ id, ts: t0, label: model.label, model: model.id, stub: true, ms: now() - t0 });
      return { status: 200, body: { id, stub: true, text, model: { label: model.label, id: "stub" }, upstreamMs: now() - t0, usage: null } };
    }

    const messages = [{ role: "system", content: SYSTEM_PROMPT }, { role: "user", content: userPrompt(b.request, clean, failure) }];
    const estIn = Math.ceil(JSON.stringify(messages).length / 3);
    const hold = (estIn * model.inPerM + cfg.maxOutputTokens * model.outPerM) / 1e6;
    if (spent + reserved + hold > cfg.spendCapUsd) return cfg.fallback ? fallback(id, b.request, model.label, t0, "spend_cap_reached") : fail(429, "spend_cap_reached");
    reserved += hold;

    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), cfg.upstreamTimeoutMs);
    try {
      const res = await fetchImpl(`${cfg.baseUrl}/chat/completions`, {
        method: "POST", signal: ctl.signal,
        headers: { "content-type": "application/json", authorization: `Bearer ${cfg.apiKey}` },
        body: JSON.stringify({ model: model.id, messages, max_tokens: cfg.maxOutputTokens, temperature: cfg.temperature, ...(cfg.reasoningEffort ? { reasoning_effort: cfg.reasoningEffort } : {}) }),
      });
      const ms = now() - t0;
      if (!res.ok) {
        log({ id, ts: t0, label: model.label, model: model.id, status: res.status, ms });
        return cfg.fallback ? fallback(id, b.request, model.label, t0, `upstream_${res.status}`) : fail(502, "upstream_error", { upstreamStatus: res.status });
      }
      const data = (await res.json()) as { choices?: { message?: { content?: string }; finish_reason?: string }[]; usage?: { prompt_tokens?: number; completion_tokens?: number }; model?: string };
      const text = data.choices?.[0]?.message?.content ?? "";
      const truncated = data.choices?.[0]?.finish_reason === "length";
      const pin = data.usage?.prompt_tokens ?? 0, pout = data.usage?.completion_tokens ?? 0;
      spent += (pin * model.inPerM + pout * model.outPerM) / 1e6;
      log({ id, ts: t0, label: model.label, model: model.id, served: data.model, ms, promptTokens: pin, completionTokens: pout, truncated, tokensPerSec: pout && ms ? +(pout / (ms / 1000)).toFixed(1) : null });
      return { status: 200, body: { id, text, model: { label: model.label, id: data.model ?? model.id }, upstreamMs: ms, truncated, usage: { prompt: pin, completion: pout } } };
    } catch (err) {
      const aborted = (err as Error)?.name === "AbortError";
      log({ id, ts: t0, label: model.label, model: model.id, error: aborted ? "timeout" : "network", ms: now() - t0 });
      return cfg.fallback ? fallback(id, b.request, model.label, t0, aborted ? "upstream_timeout" : "upstream_unreachable") : fail(504, aborted ? "upstream_timeout" : "upstream_unreachable");
    } finally { clearTimeout(timer); reserved -= hold; }
  }

  function outcome(rawBody: unknown): HandlerResult {
    const b = rawBody as { id?: unknown; result?: unknown; passed?: unknown; total?: unknown; attempts?: unknown; totalMs?: unknown };
    if (typeof b?.id !== "string" || !["applied", "rolled_back"].includes(String(b.result))) return fail(400, "bad_outcome");
    log({ id: b.id, outcome: b.result, passed: Number(b.passed) || 0, total: Number(b.total) || 0, attempts: Number(b.attempts) || 1, endToEndMs: Number(b.totalMs) || null });
    return { status: 200, body: { ok: true } };
  }

  return { patch, outcome, stats: () => ({ spentUsd: spent, capUsd: cfg.spendCapUsd }) };
}
