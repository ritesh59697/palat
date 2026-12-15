import benchRaw from "../data/bench.json?raw";
import { esc, fmtInt } from "./dom.ts";

interface BenchCall {
  at: string | null;
  served: string | null;
  ms: number;
  finish: string | null;
}

interface BenchSummary {
  source: string;
  latestAt: string | null;
  requestedModels: string[];
  rows: number;
  calls: number;
  failed: number;
  medianMs: number | null;
  fastestMs: number | null;
  slowestMs: number | null;
  truncated: number;
  byModel: { served: string; count: number }[];
  callTimes: BenchCall[];
}

export interface SessionRow {
  at: Date;
  request: string;
  modelId: string | null;
  ms: number;
  result: "applied" | "rolled_back" | "failed";
  /** True for the fixed test patch, which never reaches the model. */
  fixture?: boolean;
}

const bench = JSON.parse(benchRaw) as BenchSummary;
const session: SessionRow[] = [];
let sessionBody: HTMLElement | null = null;

const DATE = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric" });

/** Where the numbers come from, with the date range computed from the rows themselves. */
function renderProvenance(): void {
  const node = document.querySelector<HTMLElement>("[data-bench-provenance]");
  if (!node) return;
  const ats = bench.callTimes
    .map((call) => call.at)
    .filter((at): at is string => !!at)
    .sort();
  const first = ats.length ? new Date(ats[0]) : null;
  const last = ats.length ? new Date(ats[ats.length - 1]) : null;
  const range =
    first && last
      ? first.toDateString() === last.toDateString()
        ? DATE.format(first)
        : `${DATE.format(first)} to ${DATE.format(last)}`
      : "dates not logged";
  const models = bench.requestedModels.length ? bench.requestedModels.join(", ") : "auto";
  node.textContent =
    `${fmtInt(bench.calls)} direct API calls from scripts/bench.mjs, one fixed prompt, model ${models}, reasoning off, ${range}. ` +
    "A patch in the game also includes the sim gate, so its end-to-end time is longer; the “This session” table shows those.";
}

function stat(key: string, value: string, unit?: string): void {
  const node = document.querySelector<HTMLElement>(`[data-stat="${key}"]`);
  if (!node) return;
  node.innerHTML = unit ? `${value}<span class="stat-unit">${unit}</span>` : value;
}

function renderModels(): void {
  const node = document.querySelector<HTMLElement>("[data-bench-models]");
  if (!node) return;
  if (!bench.byModel.length) {
    node.innerHTML = `<p class="band-lead">No served model reported.</p>`;
    return;
  }
  const total = bench.calls || 1;
  node.innerHTML = bench.byModel
    .map((row) => {
      const share = (row.count / total) * 100;
      return `
        <div class="model-row">
          <span class="model-id">${esc(row.served)}</span>
          <span class="model-share">${fmtInt(row.count)} calls · ${share.toFixed(0)}%</span>
          <span class="model-bar"><span style="--share:${share.toFixed(2)}%"></span></span>
        </div>`;
    })
    .join("");
}

function renderChart(): void {
  const node = document.querySelector<HTMLElement>("[data-bench-chart]");
  if (!node) return;
  const calls = bench.callTimes;
  if (!calls.length) {
    node.innerHTML = `<p class="band-lead">No calls logged yet.</p>`;
    return;
  }
  const max = Math.max(...calls.map((call) => call.ms), 1);
  const min = Math.min(...calls.map((call) => call.ms));
  const scale = 100 / max;
  const bars = calls
    .map((call, i) => {
      const height = Math.max(2, call.ms * scale);
      const label = `${fmtInt(call.ms)} ms · ${call.served ?? "served model unreported"}`;
      return `<rect class="bar" x="${i + 0.2}" y="${(100 - height).toFixed(2)}" width="0.6" height="${height.toFixed(2)}"><title>${esc(label)}</title></rect>`;
    })
    .join("");
  const median =
    bench.medianMs == null
      ? ""
      : `<line class="median-line" x1="0" x2="${calls.length}" y1="${(100 - bench.medianMs * scale).toFixed(2)}" y2="${(100 - bench.medianMs * scale).toFixed(2)}" />`;
  node.innerHTML = `
    <svg viewBox="0 0 ${calls.length} 100" preserveAspectRatio="none" role="img" aria-label="Call times for ${calls.length} calls, ${fmtInt(min)} to ${fmtInt(max)} milliseconds">
      ${bars}${median}
    </svg>
    <div class="chart-axis mono"><span>0 ms</span><span>${fmtInt(max)} ms</span></div>`;
}

function renderSession(): void {
  if (!sessionBody) return;
  if (!session.length) {
    sessionBody.innerHTML = `<tr class="empty"><td colspan="5">No patches yet in this tab.</td></tr>`;
    return;
  }
  sessionBody.innerHTML = session
    .map((row) => {
      const time = row.at.toLocaleTimeString("en-GB", { hour12: false });
      const cls = row.result === "applied" ? "res-applied" : row.result === "rolled_back" ? "res-rolled" : "res-failed";
      const label = row.result === "applied" ? "Applied" : row.result === "rolled_back" ? "Rolled back" : "Failed";
      const mark = row.fixture ? ` <span class="row-fixture mono">fixture</span>` : "";
      const model = row.modelId ? esc(row.modelId) : "—";
      return `<tr>
        <td class="cell-mono">${esc(time)}</td>
        <td>${esc(row.request)}</td>
        <td class="cell-mono">${model}</td>
        <td class="cell-mono">${fmtInt(row.ms)}</td>
        <td class="${cls}">${label}${mark}</td>
      </tr>`;
    })
    .join("");
}

export function mountMeasured(): void {
  const source = document.querySelector<HTMLElement>("[data-bench-source]");
  if (source) source.textContent = bench.source;
  renderProvenance();

  stat("calls", fmtInt(bench.calls));
  stat("median", bench.medianMs == null ? "—" : fmtInt(bench.medianMs), bench.medianMs == null ? undefined : "ms");
  stat("fastest", bench.fastestMs == null ? "—" : fmtInt(bench.fastestMs), bench.fastestMs == null ? undefined : "ms");
  stat("slowest", bench.slowestMs == null ? "—" : fmtInt(bench.slowestMs), bench.slowestMs == null ? undefined : "ms");
  stat("truncated", fmtInt(bench.truncated));

  renderModels();
  renderChart();
  sessionBody = document.querySelector<HTMLElement>("[data-session-body]");
  renderSession();
}

export function addSessionRow(row: SessionRow): void {
  session.push(row);
  renderSession();
}
