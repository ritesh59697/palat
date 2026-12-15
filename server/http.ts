import type { IncomingMessage, ServerResponse } from "node:http";
import { appendFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { loadServerConfig } from "./config.ts";
import { createPatchHandler } from "./patch-handler.ts";

type Env = Record<string, string | undefined>;

async function readJson(req: IncomingMessage, maxBytes: number): Promise<unknown> {
  const chunks: Buffer[] = [];
  let n = 0;
  for await (const c of req) { n += (c as Buffer).length; if (n > maxBytes) throw new Error("body_too_large"); chunks.push(c as Buffer); }
  return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
}

/** Connect-style middleware for /api/*; shared by the Vite dev server and the production server. */
export function createApi(env: Env) {
  const cfg = loadServerConfig(env);
  mkdirSync(cfg.proofDir, { recursive: true });
  const file = join(cfg.proofDir, "patch-latency.jsonl");
  const handler = createPatchHandler({
    cfg, fetchImpl: fetch, now: () => Date.now(),
    log: (row) => appendFileSync(file, JSON.stringify(row) + "\n"),
  });
  const maxBody = (cfg.maxSourceChars + cfg.maxRequestChars) * 4;
  // Behind N trusted proxies each one appends the address it saw, so the client is N entries from the right.
  const ipOf = (req: IncomingMessage) => {
    if (cfg.trustProxy) {
      const hops = String(req.headers["x-forwarded-for"] ?? "").split(",").map((x) => x.trim()).filter(Boolean);
      const ip = hops[hops.length - cfg.proxyHops];
      if (ip) return ip;
    }
    return req.socket.remoteAddress || "unknown";
  };

  return async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const url = (req.url ?? "").split("?")[0];
    if (!url.startsWith("/api/")) return next();
    const send = (status: number, body: unknown) => { res.statusCode = status; res.setHeader("content-type", "application/json"); res.end(JSON.stringify(body)); };
    try {
      if (url === "/api/health" && req.method === "GET") return send(200, { ok: true, stub: cfg.stub, models: cfg.models.map((m) => m.label), ...handler.stats() });
      if (req.method !== "POST") return send(405, { error: "method_not_allowed" });
      const body = await readJson(req, maxBody);
      if (url === "/api/patch") { const r = await handler.patch(body, ipOf(req)); return send(r.status, r.body); }
      if (url === "/api/outcome") { const r = handler.outcome(body); return send(r.status, r.body); }
      return send(404, { error: "not_found" });
    } catch (err) {
      return send(400, { error: (err as Error).message === "body_too_large" ? "body_too_large" : "bad_json" });
    }
  };
}
