# Palat polish round v3 (on top of v1 and v2 briefs; v3 wins)

You may edit: index.html, src/style.css, src/main.ts, src/render.ts, src/ui/*, src/data/*, plus these exceptions: src/sandbox/probe.ts (new), src/sandbox/core.ts and src/sandbox/host.ts (add one message type and one host function, nothing else), src/engine/config.ts (add tunables only), tests/probe.test.ts (new). Never touch other engine files, server/, brand/, public/.

## A. Measured "what changed" probe (real behaviour, nothing faked)
A model patch may change behaviour that does not change how anything looks (e.g. spike touch now bounces the player). Add `probeChange(spawn, oldHooks, newHooks)` in src/sandbox/host.ts that runs in a throwaway worker (same kill-on-timeout pattern as runTestInSandbox) and returns `{ kinds: Kind[]; player: boolean; notes: string[] }`:
- For each entity kind present in createWorld(): build a world, move the player so it overlaps the first entity of that kind, snapshot it twice, call `onTouch` with the old hooks on one copy and the new hooks on the other, then step both 10 ticks with idle input. If entity or player state differs (kind, dead, size, vx, vy, score, lives, player vy/y beyond an epsilon from src/engine/config.ts) the kind is "changed". Add a note like "touching a spike now: player vy -900 (was 0)" built from the real numbers.
- Player: from fresh worlds run 90 ticks with scripted input (hold right, jump at tick 10 and 25) under old and new hooks; if the peak height or final x differs beyond epsilon, player=true with a note like "jump peak 142 px (was 96 px)".
- Entity motion: also compare, for each kind, mean |vx| and |vy| over 60 ticks with the player placed 40 px away; changed beyond epsilon marks the kind.
Core message type `probe` { oldHooks, newHooks } -> `probeResult`. Cover with tests/probe.test.ts using nodeSpawn from tests/helpers.ts: identical hooks -> nothing changed; a patch that changes spike onTouch -> kinds includes 'spike'; a gravity patch -> player true; an infinite loop in the new hooks -> the probe times out and returns a safe empty result (never throws).
In src/main.ts call it after a patch is applied (old = hooks before swap). Draw saffron halos for every entity of a changed kind and for the player when player=true, for 2.5 s (keep the existing speed-based halos too). On the patch card show a mono line "CHANGED (measured): spike, player" plus the notes (collapsible). If nothing changed show "No visible change measured" instead of nothing.

## B. Rules in effect and reset
Under the card keep a list "Rules in effect": the request text of every APPLIED patch this session in order, and a ghost pill "Reset rules" that swaps DEFAULT_HOOKS back (via the same LiveGame swap path), clears the list and the halos. Say on the card when a patch rewrote a hook that an earlier patch also changed: "this patch rewrote entityUpdate, which an earlier rule also changed; check that earlier rule still works".

## C. Layout and polish
1. One grid: the nav pill and the stage text must share the same left and right edges (use one width variable for nav inner, stage container and the measured band). No element should start at a different x from its neighbours.
2. Game HUD: SCORE and lives must be readable at the rendered size: draw them at about 22px logical in Geist Mono on a cream rounded chip with a hairline border, top-left; lives as coin icons top-right on a chip.
3. Art: replace `public/hero-coins.png` usage with `public/hero-coin-flip.png` (1500x600, three coins: face, edge-on, face). Place it so all three coins are fully visible, never cut by the window: above the game window's right part, window below it, art about 150-180px tall at 1440. It must not push the prompt, chips and card out of the first 900px screen at 1440x900 or 1280x800. Remove the old fragments.
4. Section anchors: clicking nav links Play / How it works / Measured must land with the section heading and the window title bar fully visible below the sticky nav; verify by reading getBoundingClientRect after navigation in code review (set scroll-margin-top from the nav's real height via a CSS variable).
5. Touch buttons: make left/right/jump work with pointer events and multi-touch (hold right while pressing jump); releasing, pointercancel and leaving the button must release the key; add `touch-action: none`. Add a unit-style test only if you can do it without a browser; otherwise list what you could not verify.

## D. Constraints
Keep `npx tsc --noEmit` and `npm test` green. No hardcoded numbers outside tokens/config. Never read .env. All UI text must be true to what the code does.
