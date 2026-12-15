# Palat UI brief (for the implementer)

Goal: replace the placeholder page with a designed one that a judge reads as a real product in 10 seconds. The game stays the hero. All values come from `brand/tokens.css` (copy its `:root` into `src/style.css`; use only these variables, no raw hex or px outside the token block, except 1px borders and layout widths).

## Look
- Ground paper (001), panels cream (002), ink (003), ONE accent saffron (004). Status chips may use --ok/--warn/--bad.
- Display: Instrument Serif 400 (headings, tight: letter-spacing var(--h1-ls), 2 lines max at 1440). UI/body: Geist 13-15px. Anything machine (model ids, ms, diffs, token counts, labels): Geist Mono, labels 11px uppercase +.06em.
- Self-hosted fonts only, via npm packages already installed: `@fontsource/instrument-serif`, `@fontsource-variable/geist`, `@fontsource-variable/geist-mono` (import in src/main.ts). CSP forbids external resources.
- Hairlines (1px var(--line)), radius pill/12/8, near-invisible shadows. No gradients, glass, glow, emoji, 2px outlines. Inline SVG line icons (1.5px stroke) only.
- Art: `public/hero-coins.png` (halftone coin flip strip, 1600x1000, paper background). Use it full-bleed behind the top of the game window; do not recolour or crop faces off.

## Page (1440 wide, centred, container ~1120)
1. Sticky floating pill nav: mark (`public/favicon.svg`) + "Palat" wordmark in Instrument Serif; links Play, How it works, Measured; right: ghost pill "Verify in 2 minutes" anchoring to #measured.
2. Hero: mono eyebrow "A GAME YOU REWRITE WHILE YOU PLAY". H1 two lines: line 1 "Say a rule." in ink, line 2 "The game rewrites itself." at 60% ink. Lead (18px, muted, max 52ch): "Type what you want to change. A model patches one rule, a sandbox tests it, and the game swaps it in without pausing. A bad patch rolls back." CTAs: solid ink pill "Play now" (arrow in small circle, scrolls to #play), ghost pill "How it is checked". Under them three mono check facts: TESTED IN A SANDBOX FIRST, BAD PATCHES ROLL BACK, THE GAME NEVER PAUSES.
3. #play: the game inside a window frame (title bar with three dots in --line colour, mono title `palat / level 1`, right side mono status chip: `rules v3 live` showing the count of applied patches). The canvas (keep 960x600 logical size, scale to container, draw at devicePixelRatio) sits over the hero art, which rises from behind the frame. Controls hint under it in mono: ARROWS OR A/D MOVE, SPACE JUMP (twice for double jump).
   - Prompt bar under the window: one input (placeholder "coins run away from me"), solid ink "Patch" pill, a mono helper "Enter to send". Remove the model select (only `auto` exists); show the served model on the card instead.
   - Six starter chips (pills): "coins run away from me", "gravity is half as strong", "walkers move twice as fast", "spikes turn into springs", "double jump goes higher", "make the game hang" (the last one labelled with a small mono tag TRY TO BREAK IT; it will be rejected and rolled back).
   - Patch card floating over the window's lower-right edge like a toast: header chip (APPLIED green / ROLLED BACK red / PATCHING live), summary text, mono row `model <served id> · model 2,091 ms · end to end 2,914 ms · sim 12/12 · attempt 1`, a live ms ticker while patching (updates every 50ms), a collapsible diff (+ lines in --ok, - lines in --bad, mono 12px), and a clear label when `fallback` or `stub` is true: "FALLBACK: canned reply, model unavailable" / "STUB: no model call". Empty state: "No patches yet. Pick a chip or type your own."
   - Error state when the request fails (rate limited, spend cap, network): one calm sentence and what to do.
4. #how: "Three steps. No pause." H2 + a 3-column numbered text row (no cards). Each column holds a real fragment, not an icon: (1) the player's request as a chip, (2) a tiny diff of the real default rule `entityUpdate` vs the patched one (use the real stub text in server/stub.ts for the coin rule, label it "example"), (3) the 12 sim checks rendered as a mono list of the real check names produced by `src/sandbox/sim-test.ts` (idle/run-right/jump-spam/random x no throw/world valid/frame budget).
5. #measured: dark band (ink ground, cream text) titled "Measured, not claimed". Real data only, from `src/data/bench.json`, which you generate with `scripts/summarize-bench.mjs` from `proof/latency-bench.jsonl` (one JSON row per call with fields at, model, served, status, ms, tokens, finish). Show: call count, median / fastest / slowest ms, share of calls by served model id, count of truncated replies (finish "length"), and a strip chart of the individual call times (inline SVG, no library). Under it a table "This session": every patch you made in this tab (time, request, served model, ms, result), empty state until the first patch. Footnote in mono: "Latency is for one patch request. Run `npm run bench` to reproduce."
6. Footer: mark, one line "Built for the Fireworks Ultra-fast Buildathon. Code written with Claude Code via Fireworks Nexus and Claude; see AI disclosure in the README.", GitHub link omitted until the repo is public.

Mobile (390): single column, nav collapses to mark + "Play now", H1 clamps, window scales, chips wrap, patch card docks under the window instead of floating, strip chart scrolls inside its own box. `document.documentElement.scrollWidth <= 390` must hold.

Motion: 120-180ms var(--ease) on hovers; cards fade in 300ms; the game canvas never pauses for UI. Respect prefers-reduced-motion.

## Game art (src/render.ts)
Redraw in the brand: background --sunken with a faint dot grid parallax; platforms ink with a 2px cream top edge; coins saffron discs with an inner ring; player an ink rounded body with a saffron scarf that trails opposite to motion; walkers cream-with-ink-outline blobs; flyers ink diamonds; spikes ink triangles; springs ink zigzag on saffron pad; flag saffron pennant on ink pole; HUD in Geist Mono (score, lives as small coin icons). Read colours from CSS variables at startup (getComputedStyle), do not hardcode.

## Hard constraints
- Edit only: index.html, src/style.css, src/main.ts, src/render.ts, new files under src/ui/ and src/data/, scripts/summarize-bench.mjs, package.json (scripts only). Do NOT touch src/engine, src/sandbox, src/patch, server, tests, brand, public.
- Keep `npx tsc --noEmit` and `npm test` green. Keep all behaviour in src/main.ts working (game loop, patch submit, jump edge handling).
- No invented numbers or rows anywhere: every figure comes from bench.json, the live patch result, or the sim check names.
- No hardcoded model ids in the UI: show what the API returned.
- Never read or print `.env`. No network calls to other origins.
