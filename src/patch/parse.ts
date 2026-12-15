import { HOOK_NAMES } from "../engine/types.ts";

export class PatchParseError extends Error { override name = "PatchParseError"; }
export interface ParsedPatch { summary: string; hooks: Record<string, string> }

/**
 * Model reply format (no JSON escaping of code):
 *   SUMMARY: one line
 *   @@ hookName
 *   function (...) { ... }
 */
export function parsePatch(text: string): ParsedPatch {
  const clean = text.replace(/```[a-zA-Z]*\n?/g, "").replace(/```/g, "");
  const lines = clean.split(/\r?\n/);
  let summary = "";
  const hooks: Record<string, string> = {};
  let cur: string | null = null;
  let buf: string[] = [];
  const flush = () => { if (cur) hooks[cur] = buf.join("\n").trim(); buf = []; };
  for (const line of lines) {
    const head = /^@@\s*([A-Za-z_]\w*)\s*$/.exec(line);
    if (head) {
      flush();
      cur = head[1];
      if (!(HOOK_NAMES as readonly string[]).includes(cur)) throw new PatchParseError(`unknown hook "${cur}"`);
      if (cur in hooks) throw new PatchParseError(`hook "${cur}" appears twice`);
      continue;
    }
    const sum = /^SUMMARY:\s*(.*)$/.exec(line);
    if (sum && !cur) { summary = sum[1].trim(); continue; }
    if (cur) buf.push(line);
  }
  flush();
  if (!Object.keys(hooks).length) throw new PatchParseError("reply contained no @@ hook sections");
  for (const [k, v] of Object.entries(hooks)) if (!v) throw new PatchParseError(`hook "${k}" is empty`);
  return { summary, hooks };
}

export interface DiffLine { op: " " | "+" | "-"; text: string }
/** Line diff (LCS) for the patch card. Inputs are small, so O(n*m) is fine. */
export function lineDiff(a: string, b: string): DiffLine[] {
  const x = a.split("\n"), y = b.split("\n");
  const dp = Array.from({ length: x.length + 1 }, () => new Array<number>(y.length + 1).fill(0));
  for (let i = x.length - 1; i >= 0; i--)
    for (let j = y.length - 1; j >= 0; j--)
      dp[i][j] = x[i] === y[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out: DiffLine[] = [];
  let i = 0, j = 0;
  while (i < x.length && j < y.length) {
    if (x[i] === y[j]) { out.push({ op: " ", text: x[i] }); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) out.push({ op: "-", text: x[i++] });
    else out.push({ op: "+", text: y[j++] });
  }
  while (i < x.length) out.push({ op: "-", text: x[i++] });
  while (j < y.length) out.push({ op: "+", text: y[j++] });
  return out;
}
