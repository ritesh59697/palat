import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { createApi } from "./http.ts";
import { loadServerConfig } from "./config.ts";

const cfg = loadServerConfig(process.env);
const api = createApi(process.env);
const root = join(process.cwd(), "dist");
const types: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".woff2": "font/woff2", ".json": "application/json" };
const csp = "default-src 'self'; connect-src 'self'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'";

createServer((req, res) => {
  api(req, res, async () => {
    const path = normalize((req.url ?? "/").split("?")[0]).replace(/^(\.\.[/\\])+/, "");
    const file = join(root, path === "/" ? "index.html" : path);
    if (!file.startsWith(root)) { res.statusCode = 403; return res.end(); }
    try {
      const data = await readFile(file);
      res.setHeader("content-type", types[extname(file)] ?? "application/octet-stream");
      res.setHeader("content-security-policy", csp);
      res.end(data);
    } catch { res.statusCode = 404; res.end("not found"); }
  });
}).listen(cfg.port, () => console.log(`palat on :${cfg.port}${cfg.stub ? " (STUB model replies)" : ""}`));
