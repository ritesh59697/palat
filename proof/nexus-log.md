# Nexus build log (honest record)

Built BEFORE Nexus routing (plain Claude Code, Dec 15): engine, sandbox worker, sim gate, patch proxy, client, 22 tests, real-model wiring.
Routing approved for Palat only on Dec 15 via scripts/nexus-claude.sh (isolated config dir, model `auto`).

| # | Task | Served model | Result | Corrections |
|---|------|--------------|--------|-------------|
| 1 | tests/http.test.ts (HTTP-level API tests) | deepseek-v4p1-flash-1017-ultrafast (6 responses, ~113.9K in / 2.7K out tokens) | 25/25 tests pass | none needed after review |
| 2 | Designed UI per DESIGN-BRIEF.md (index.html, style.css, main.ts, render.ts, src/ui/*, bench summary script + data) | deepseek-v4p1-flash-1017-ultrafast, 62 responses (from the session transcript) | tsc and 25 tests pass; reviewed in browser at 1440 and 375 (no horizontal scroll) | Nexus could not run the browser; I did the visual check. Still open: touch controls, blind-judge pass, window height |
| 3 | tests/loop.test.ts (client patch loop, 6 scenarios) | deepseek-v4p1-flash-1017-ultrafast, 10 responses (from the session transcript) | 31 tests pass; found a real bug (parse errors skipped the repair retry); I fixed it in src/patch | test worked around the bug first; I removed the workaround |
| 4 | UI v2: one-screen stage, auto-demo input injection, change halos, touch controls, honest copy | deepseek-v4p1-flash-1017-ultrafast 51 responses + glm-5p3 5 (from the session transcript) | tsc + 31 tests pass; I visually checked 1440/1280/375 and widened the game column | Nexus had no browser; layout check and column width fix were mine |
| 5 | Polish v3: measured change probe (src/sandbox/probe.ts, host/core message, tests/probe.test.ts), rules-in-effect list + reset, one grid, HUD, trio coin-flip art placement, anchors, touch multi-pointer | deepseek-v4p1-flash-1017-ultrafast 25 responses + glm-5p3 20 (session transcript 3619cd2e) | tsc + 36 tests pass; build ok; I checked 1440 render, anchors, real-model spike patch, synthetic touch events | Engine floor-collision fix, prompt changes, deploy prep were mine (found by reproducing with the real model) |
| 6 | v4: fixed safety-net chip (fixture through the real sandbox, no model call) and measured earlier-rule survival (src/ui/survival.ts + tests) | deepseek-v4p1-flash-1017-ultrafast 43 responses (session transcript 65ec252b) | tsc, 50 tests, build pass; I checked it in the production build with the real model (spike patch then 'earlier rules still showing'; fixture ROLLED BACK in 3.0 s) | Client IP logic (server/client-ip.ts), 13th sim check, chain experiment and docs were mine |

Dashboard check: Analytics shows usage under deepseek-v4p1-flash-1017 and glm-5p3 on Dec 15 (164.92K tokens, includes runtime calls, bench and tests).
