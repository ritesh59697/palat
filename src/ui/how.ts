import { DEFAULT_HOOKS } from "../engine/defaults.ts";
import { lineDiff, parsePatch } from "../patch/parse.ts";
import { compileHooks } from "../sandbox/compile.ts";
import { runSim } from "../sandbox/sim-test.ts";
import { stubReply } from "../../server/stub.ts";
import { esc } from "./dom.ts";
import { STARTERS } from "./starters.ts";

/** Renders the three real fragments: the request, a real stub diff, and the real sim check names. */
export function mountHow(): void {
  const request = STARTERS[0].text;
  const requestSlot = document.querySelector<HTMLElement>("[data-how-request]");
  if (requestSlot) requestSlot.textContent = request;

  const diffSlot = document.querySelector<HTMLElement>("[data-how-diff]");
  if (diffSlot) {
    const parsed = parsePatch(stubReply(request));
    const hook = Object.keys(parsed.hooks)[0] ?? "";
    const lines = lineDiff(DEFAULT_HOOKS.entityUpdate, parsed.hooks.entityUpdate).filter((line) => line.op !== " ");
    const body = lines
      .map((line) => {
        const cls = line.op === "+" ? "dl-add" : line.op === "-" ? "dl-del" : "dl-ctx";
        return `<span class="dl-line ${cls}">${esc(`${line.op} ${line.text}`)}</span>`;
      })
      .join("");
    diffSlot.innerHTML = `<span class="dl-hook">@@ ${esc(hook)}</span>${body}`;
  }

  const report = runSim(compileHooks(DEFAULT_HOOKS));
  const countSlot = document.querySelector<HTMLElement>("[data-how-count]");
  if (countSlot) countSlot.textContent = `${report.total} checks`;
  const listSlot = document.querySelector<HTMLElement>("[data-how-checks]");
  if (listSlot) listSlot.innerHTML = report.checks.map((check) => `<li>${esc(check.name)}</li>`).join("");
}
