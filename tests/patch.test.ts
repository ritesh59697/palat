import { test } from "node:test";
import assert from "node:assert/strict";
import { lineDiff, parsePatch, PatchParseError } from "../src/patch/parse.ts";
import { DEFAULT_HOOKS } from "../src/engine/defaults.ts";

test("parses summary and hook sections, tolerates code fences", () => {
  const p = parsePatch("```js\nSUMMARY: weaker gravity\n@@ playerControl\nfunction (w, i, dt) { w.player.vy += 1; }\n@@ onTick\nfunction (w, dt) {}\n```");
  assert.equal(p.summary, "weaker gravity");
  assert.deepEqual(Object.keys(p.hooks), ["playerControl", "onTick"]);
});
test("rejects unknown hook, duplicates, empty and no sections", () => {
  assert.throws(() => parsePatch("@@ hack\nfunction(){}"), PatchParseError);
  assert.throws(() => parsePatch("@@ onTick\nfunction(){}\n@@ onTick\nfunction(){}"), PatchParseError);
  assert.throws(() => parsePatch("@@ onTick\n"), PatchParseError);
  assert.throws(() => parsePatch("just prose"), PatchParseError);
});
test("line diff marks added and removed lines", () => {
  const d = lineDiff(DEFAULT_HOOKS.onTick, "function (w, dt) {\n  w.api.log('x');\n}");
  assert.ok(d.some((l) => l.op === "+" && l.text.includes("log")));
});
