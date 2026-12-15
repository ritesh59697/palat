import { test } from "node:test";
import assert from "node:assert/strict";
import { cspFor } from "../server/csp.ts";

test("only the sandbox worker may compile code, and it has no network", () => {
  const worker = cspFor("/assets/worker-4M5ObzhR.js");
  assert.match(worker, /script-src 'self' 'unsafe-eval'/);
  assert.match(worker, /connect-src 'none'/);
  for (const path of ["/", "/index.html", "/assets/index-CJlYTY7M.js", "/worker-x.js", "/assets/worker-x.js/../index.html"]) {
    assert.doesNotMatch(cspFor(path), /unsafe-eval/, path);
  }
});
