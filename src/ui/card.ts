import type { PatchResult } from "../patch/loop.ts";
import { esc, fmtInt } from "./dom.ts";

function pulse(card: HTMLElement): void {
  card.classList.remove("card-in");
  void card.offsetWidth;
  card.classList.add("card-in");
}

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
export function showPatching(card: HTMLElement, request: string): () => void {
  card.hidden = false;
  card.innerHTML = `
    <div class="card-head">
      <span class="chip chip-patching mono">Patching</span>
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
  const flag = r.fallback
    ? `<p class="card-flag mono">FALLBACK: canned reply, model unavailable</p>`
    : r.stub
      ? `<p class="card-flag mono">STUB: no model call</p>`
      : "";
  const diff = diffHtml(r.diff);
  const details = diff
    ? `<details class="card-diff"><summary>Diff</summary><pre>${diff}</pre></details>`
    : "";

  card.innerHTML = `
    <div class="card-head">
      ${chip}
      <span class="card-clock mono">${fmtInt(r.totalMs)} ms</span>
    </div>
    <p class="card-summary">${summary}</p>
    ${reason}
    <p class="card-note mono">model ${esc(r.model.id)} · model ${fmtInt(r.upstreamMs)} ms · end to end ${fmtInt(r.totalMs)} ms · sim ${r.passed}/${r.total} · attempt ${r.attempts}</p>
    ${flag}
    ${details}`;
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
