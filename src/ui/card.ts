import { SAFETY_NET_FIXTURE } from "../patch/fixtures.ts";
import type { PatchResult } from "../patch/loop.ts";
import type { ProbeResult } from "../sandbox/probe.ts";
import { esc, fmtInt } from "./dom.ts";
import type { SurvivalReport } from "./survival.ts";

function pulse(card: HTMLElement): void {
  card.classList.remove("card-in");
  void card.offsetWidth;
  card.classList.add("card-in");
}

const simText = (r: { passed: number; total: number }) => (r.total === 0 ? "sim test timed out" : `sim ${r.passed}/${r.total}`);

export function showEmptyCard(card: HTMLElement): void {
  card.hidden = false;
  card.innerHTML = `<p class="card-empty">No patches yet. Pick a chip or type your own.</p>`;
}

/** Added to the card while the page is driving the game with scripted input. */
export function showAutoDemoNote(card: HTMLElement): void {
  if (card.querySelector("[data-autodemo]")) return;
  const note = document.createElement("p");
  note.className = "card-note mono";
  note.dataset.autodemo = "";
  note.textContent = "AUTO-DEMO: the page pressed keys for you; the rule that moves things is the live patch";
  card.append(note);
}

/** Shows a live millisecond ticker while the request is in flight; returns a stop function. */
export function showPatching(card: HTMLElement, request: string, chipLabel = "Patching"): () => void {
  card.hidden = false;
  card.innerHTML = `
    <div class="card-head">
      <span class="chip chip-patching mono">${esc(chipLabel)}</span>
      <span class="card-clock mono" data-ticker>0 ms</span>
    </div>
    <p class="card-summary">${esc(request)}</p>
    <p class="card-note mono">the game keeps running</p>`;
  pulse(card);

  const started = performance.now();
  const ticker = card.querySelector<HTMLElement>("[data-ticker]");
  const id = window.setInterval(() => {
    if (ticker) ticker.textContent = `${fmtInt(performance.now() - started)} ms`;
  }, 50);
  return () => window.clearInterval(id);
}

function diffHtml(diff: PatchResult["diff"]): string {
  const blocks: string[] = [];
  for (const [hook, lines] of Object.entries(diff)) {
    if (!lines.some((line) => line.op !== " ")) continue;
    const body = lines
      .map((line) => {
        const cls = line.op === "+" ? "dl-add" : line.op === "-" ? "dl-del" : "dl-ctx";
        return `<span class="dl-line ${cls}">${esc(`${line.op} ${line.text}`)}</span>`;
      })
      .join("");
    blocks.push(`<span class="dl-hook">@@ ${esc(hook)}</span>${body}`);
  }
  return blocks.join("");
}

export function showResult(card: HTMLElement, r: PatchResult): void {
  card.hidden = false;
  const applied = r.result === "applied";
  const chip = applied ? `<span class="chip chip-ok mono">Applied</span>` : `<span class="chip chip-bad mono">Rolled back</span>`;
  const summary = r.summary ? esc(r.summary) : "No summary returned.";
  const reason = r.reason ? `<p class="card-reason">${esc(r.reason)}</p>` : "";
  const fixtureLabel = r.fixture ? `<p class="card-flag mono">${esc(SAFETY_NET_FIXTURE.label)}</p>` : "";
  const flag = r.fallback
    ? `<p class="card-flag mono">FALLBACK: canned reply, model unavailable</p>`
    : r.stub
      ? `<p class="card-flag mono">STUB: no model call</p>`
      : "";
  const note = r.fixture
    ? `<p class="card-note mono">no model call · end to end ${fmtInt(r.totalMs)} ms · ${simText(r)} · attempt ${r.attempts}</p>`
    : `<p class="card-note mono">model ${esc(r.model.id)} · model ${fmtInt(r.upstreamMs)} ms · end to end ${fmtInt(r.totalMs)} ms · ${simText(r)} · attempt ${r.attempts}</p>`;
  const diff = diffHtml(r.diff);
  const details = diff
    ? `<details class="card-diff"><summary>Diff</summary><pre>${diff}</pre></details>`
    : "";

  card.innerHTML = `
    <div class="card-head">
      ${chip}
      <span class="card-clock mono">${fmtInt(r.totalMs)} ms</span>
    </div>
    ${fixtureLabel}
    <p class="card-summary">${summary}</p>
    ${reason}
    ${note}
    ${flag}
    ${details}`;
  pulse(card);
}

/** Appends the measured probe result: which kinds and the player changed, with the notes on demand. */
export function showProbe(card: HTMLElement, probe: ProbeResult): void {
  const line = document.createElement("p");
  line.className = "card-note mono card-probe-line";
  line.dataset.probe = "";
  if (probe.kinds.length === 0 && !probe.player) {
    line.textContent = "The automatic check saw no change. Some rules only show while you play, so try it.";
  } else {
    const parts: string[] = [...probe.kinds];
    if (probe.player) parts.push("player");
    line.textContent = `CHANGED (measured): ${parts.join(", ")}`;
  }
  card.append(line);
  if (probe.notes.length > 0) {
    const details = document.createElement("details");
    details.className = "card-probe";
    details.innerHTML = `<summary>What changed</summary><ul class="probe-notes mono">${probe.notes
      .map((note) => `<li>${esc(note)}</li>`)
      .join("")}</ul>`;
    card.append(details);
  }
}

/** Appends the measured survival check for earlier rules, one mono line each. */
export function showSurvival(card: HTMLElement, report: SurvivalReport): void {
  const block = document.createElement("div");
  block.className = "card-survival";
  block.dataset.survival = "";
  const lines = report.rules
    .map((rule) => `<p class="card-survival-line mono">${esc(rule.line)}</p>`)
    .join("");
  const warn = report.warning ? `<p class="card-warn">${esc(report.warning)}</p>` : "";
  block.innerHTML = `<p class="card-note mono">earlier rules, checked against the defaults:</p>${lines}${warn}`;
  card.append(block);
}

/** Shown after the rules are swapped back to the defaults. */
export function showReset(card: HTMLElement): void {
  card.hidden = false;
  card.innerHTML = `
    <div class="card-head"><span class="chip chip-ok mono">Reset</span></div>
    <p class="card-summary">The level restarted with the default rules.</p>`;
  pulse(card);
}

function calmSentence(raw: string): string {
  const m = raw.toLowerCase();
  if (m.includes("rate")) return "Too many patches from this tab. Wait a few seconds, then try again.";
  if (m.includes("spend")) return "This demo has reached its spend cap. The game keeps running; try again later.";
  if (m.includes("timeout") || m.includes("timed out")) return "The model took too long. The game keeps running; try again.";
  if (m.includes("upstream")) return "The model did not answer. The game keeps running; try again.";
  if (m.includes("fetch") || m.includes("network") || m.includes("unreachable") || m.includes("service")) {
    return "The patch service could not be reached. Check your connection, then try again.";
  }
  if (m.includes("too long") || m.includes("longer")) return "That request is longer than this demo accepts. Shorten it and try again.";
  return "That patch could not be completed. The game keeps running; try again.";
}

export function showError(card: HTMLElement, raw: string): void {
  card.hidden = false;
  card.innerHTML = `
    <div class="card-head"><span class="chip chip-error mono">No patch</span></div>
    <p class="card-summary">${esc(calmSentence(raw))}</p>
    <p class="card-note mono">${esc(raw)}</p>`;
  pulse(card);
}
