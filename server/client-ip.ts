import { isIP } from "node:net";
import type { IncomingMessage } from "node:http";

export interface ClientIpCfg { trustProxy: boolean; proxyHops: number; clientIpHeader: string }

const one = (v: string | string[] | undefined): string => (Array.isArray(v) ? v[0] : v ?? "").trim();

/**
 * Who is the visitor, for rate limiting only.
 * 1. CLIENT_IP_HEADER (e.g. true-client-ip): used when the edge overwrites it with the real client address.
 *    Only set it on a host whose edge does that, otherwise a visitor can pick their own bucket.
 * 2. Otherwise X-Forwarded-For counted from the right: every trusted proxy appends the address it saw,
 *    so the client is `proxyHops` entries from the right. Entries to the left are visitor-controlled.
 * 3. Otherwise the socket address.
 */
export function clientIp(req: Pick<IncomingMessage, "headers" | "socket">, cfg: ClientIpCfg): string {
  if (cfg.trustProxy) {
    if (cfg.clientIpHeader) {
      const v = one(req.headers[cfg.clientIpHeader.toLowerCase()]);
      if (isIP(v)) return v;
    }
    const chain = one(req.headers["x-forwarded-for"]).split(",").map((x) => x.trim()).filter(Boolean);
    const v = chain[chain.length - cfg.proxyHops];
    if (v && isIP(v)) return v;
  }
  return req.socket.remoteAddress || "unknown";
}
