// All server tunables come from the environment (see .env.example). Missing names are reported, values never are.
export interface ModelCfg { label: string; id: string; inPerM: number; outPerM: number }
export interface ServerCfg {
  apiKey: string; baseUrl: string; models: ModelCfg[];
  maxOutputTokens: number; temperature: number; maxRequestChars: number; maxSourceChars: number;
  spendCapUsd: number; rateMax: number; rateWindowMs: number; upstreamTimeoutMs: number;
  reasoningEffort: string; stub: boolean; fallback: boolean; trustProxy: boolean; proxyHops: number; clientIpHeader: string; proofDir: string; port: number;
}
type Env = Record<string, string | undefined>;

export class ConfigError extends Error { missing: string[]; constructor(missing: string[]) { super(`missing or invalid env: ${missing.join(", ")}`); this.missing = missing; } }

export function loadServerConfig(env: Env): ServerCfg {
  const bad: string[] = [];
  const str = (k: string, optional = false) => { const v = env[k]?.trim(); if (!v && !optional) bad.push(k); return v ?? ""; };
  const num = (k: string) => { const n = Number(env[k]); if (!env[k]?.trim() || !Number.isFinite(n) || n < 0) { bad.push(k); return 0; } return n; };
  const stub = env.PATCH_STUB === "1";
  const apiKey = str("FIREWORKS_API_KEY", stub);
  const baseUrl = str("FIREWORKS_BASE_URL", stub);
  let models: ModelCfg[] = [];
  try {
    const raw = JSON.parse(env.MODELS_JSON ?? "[]");
    models = raw.map((m: ModelCfg) => ({ label: String(m.label), id: String(m.id), inPerM: Number(m.inPerM), outPerM: Number(m.outPerM) }));
    if (!models.length || models.some((m) => !m.label || !m.id || !Number.isFinite(m.inPerM) || !Number.isFinite(m.outPerM))) bad.push("MODELS_JSON");
  } catch { bad.push("MODELS_JSON"); }
  const cfg: ServerCfg = {
    apiKey, baseUrl, models,
    maxOutputTokens: num("PATCH_MAX_OUTPUT_TOKENS"), temperature: num("PATCH_TEMPERATURE"),
    maxRequestChars: num("PATCH_MAX_REQUEST_CHARS"), maxSourceChars: num("PATCH_MAX_SOURCE_CHARS"),
    spendCapUsd: num("SPEND_CAP_USD"), rateMax: num("RATE_LIMIT_MAX"), rateWindowMs: num("RATE_LIMIT_WINDOW_MS"),
    upstreamTimeoutMs: num("UPSTREAM_TIMEOUT_MS"), reasoningEffort: str("PATCH_REASONING_EFFORT", true), stub, fallback: env.PATCH_FALLBACK === "1", trustProxy: env.TRUST_PROXY === "1", proxyHops: env.TRUST_PROXY === "1" ? num("TRUST_PROXY_HOPS") : 0,
    clientIpHeader: env.TRUST_PROXY === "1" ? str("CLIENT_IP_HEADER", true).toLowerCase() : "",
    proofDir: str("PROOF_DIR"), port: num("PORT"),
  };
  if (bad.length) throw new ConfigError([...new Set(bad)]);
  return cfg;
}
