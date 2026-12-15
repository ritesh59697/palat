// Summarises the real benchmark log into src/data/bench.json.
// Every figure in the UI comes from these rows; nothing is estimated here.
// Run: node scripts/summarize-bench.mjs
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const source = process.env.BENCH_SOURCE ? resolve(process.env.BENCH_SOURCE) : resolve(root, "proof/latency-bench.jsonl");
const out = process.env.BENCH_SUMMARY_OUT ? resolve(process.env.BENCH_SUMMARY_OUT) : resolve(root, "src/data/bench.json");

const rows = readFileSync(source, "utf8")
  .split("\n")
  .filter((line) => line.trim())
  .map((line, i) => {
    try { return JSON.parse(line); }
    catch { throw new Error(`bad JSON on line ${i + 1} of ${source}`); }
  });

const ok = rows.filter((r) => r.status === 200 && Number.isFinite(r.ms));
const times = ok.map((r) => r.ms).sort((a, b) => a - b);
const median = times.length
  ? times.length % 2
    ? times[(times.length - 1) / 2]
    : (times[times.length / 2 - 1] + times[times.length / 2]) / 2
  : null;

const counts = new Map();
for (const r of ok) if (r.served) counts.set(r.served, (counts.get(r.served) ?? 0) + 1);

// The model id that was requested (not served) comes from the log rows too.
const requestedModels = [...new Set(ok.map((r) => r.model).filter(Boolean))];

const summary = {
  source: "proof/latency-bench.jsonl",
  latestAt: rows.reduce((latest, r) => (r.at && (!latest || r.at > latest) ? r.at : latest), null),
  requestedModels,
  rows: rows.length,
  calls: ok.length,
  failed: rows.length - ok.length,
  medianMs: median,
  fastestMs: times[0] ?? null,
  slowestMs: times[times.length - 1] ?? null,
  truncated: ok.filter((r) => r.finish === "length").length,
  byModel: [...counts].map(([served, count]) => ({ served, count })).sort((a, b) => b.count - a.count),
  callTimes: ok.map((r) => ({ at: r.at ?? null, served: r.served ?? null, ms: r.ms, finish: r.finish ?? null })),
};

mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, `${JSON.stringify(summary, null, 2)}\n`);
console.log(`bench: ${summary.calls} calls, median ${summary.medianMs} ms, slowest ${summary.slowestMs} ms -> ${out}`);
