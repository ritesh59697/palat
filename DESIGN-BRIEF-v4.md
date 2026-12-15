# Round v4 (two focused changes; v4 wins over earlier briefs)

Editable: src/main.ts, src/ui/*, src/patch/loop.ts, src/patch/fixtures.ts (new), index.html, src/style.css, src/render.ts, tests/loop.test.ts, tests/ui-*.test.ts (new, node-only, no DOM). Do not edit src/engine, src/sandbox, server, brand, public, README, DEPLOY.

## A. Honest safety-net demo chip (replace "make the game hang")
The model is free to answer "make the game hang" any way it likes (it once froze every entity and was APPLIED), so that chip cannot promise a rollback. Replace it:
- Chip label "Test the safety net", tag "FIXED TEST PATCH". It does NOT call the model.
- Add src/patch/fixtures.ts exporting one fixture: reply text in the normal model reply format (SUMMARY + `@@ onTick` with `function (w, dt) { while (true) {} }`), plus its label text.
- `applyRequest` takes an optional `fixture` argument; when given it skips the API call, runs the SAME parse -> sim gate in the throwaway worker -> swap-or-rollback path, makes exactly one attempt (no repair retry), does not post /api/outcome, and returns `fixture: true` in the result. Expected result: ROLLED BACK with the time-limit reason, game keeps running (the live worker is never touched).
- The card shows a clear label "FIXED TEST PATCH: a deliberately broken rule (an infinite loop) sent through the real sandbox. No model call." next to the ROLLED BACK chip. It must not appear in "Rules in effect". It may appear in the "This session" table marked `fixture`.
- tests/loop.test.ts: add tests: fixture -> rolled_back, `fetch` is never called, reason mentions the time limit, game still steps afterwards.

## B. Replace the generic "earlier rule may have stopped working" warning with a measurement
Today the card warns whenever a patch rewrites a function an earlier patch also changed. Replace with a measured check:
- For every applied patch remember its own probe result (kinds, player) from `probeChange` (already computed in main.ts).
- After each new APPLIED patch, run `probeChange(spawn, DEFAULT_HOOKS, currentHooks)` (cumulative, default rules vs. what is live now).
- For each earlier rule in "Rules in effect": it is "still showing" if all of its kinds are in the cumulative result's kinds and (if it changed the player) the cumulative player flag is true. Show per rule a mono line `coins run away from me — still showing` or `... — no longer measurable (a later patch may have overwritten it)`. Rules whose own probe measured no change show `no visible change was measured for this rule`.
- Show the warning text only when at least one earlier rule is "no longer measurable". If the probe times out, say "could not check earlier rules" (never claim they survive).
- Add a node-only test for the pure comparison function (put it in src/ui/survival.ts and test in tests/ui-survival.test.ts): survives / lost / no-change / player-flag cases.

## Constraints
Keep `npx tsc --noEmit`, `npm test` and `npm run build` green. Never read .env. No hardcoded numbers outside tokens/config. All UI text must be true to what the code does. Reply with a short summary and what you could not verify.
