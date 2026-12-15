# Palat UI brief v2 (changes on top of DESIGN-BRIEF.md; where they conflict, v2 wins)

The level in src/engine/level.ts is already denser and the player now starts at x=120 next to coins, a spring, a walker and a spike. Do not edit src/engine.

## 1. Play loop in the first screen (1440x900, no scroll)
Replace the hero + separate #play with ONE hero stage, two columns at >=1100px:
- Left column (~5/12): mono eyebrow, H1 (two lines, clamp so it is about 56px at 1440; keep ink + 60% ink), lead (shorter: "Type a change. A model patches one rule, a sandbox tests it, the game swaps it in. A bad patch rolls back."), then the prompt form (input + solid "Patch" pill), the six starter chips, then the patch card IN FLOW (not floating, not over the game). Remove the "Play now"/"How it is checked" CTAs and the three mono facts move to one small mono line under the card.
- Right column (~7/12): the game window (title bar + canvas, canvas fills the width, aspect 16:10, never taller than 100vh - 150px). `public/hero-coins.png` sits behind the window, larger than it and offset so roughly 40% of the art stays visible beyond the window's top and right edges (do not crop the coins' faces off; the art may be scaled up). Window gets --shadow-hero.
- Nav stays a floating pill. Add `scroll-margin-top: 96px` to every anchored section so the sticky nav never covers a title bar. The nav link "Play" scrolls to the stage.
- Below 1100px: stack (text, prompt, chips, window, card).
Everything (headline, input, chips, window, card) must be visible together at 1440x900 and at 1280x800.

## 2. Make the rule visible without touching anything
After a patch is APPLIED, if the player gives no input for 800 ms, the page injects a short scripted input sequence into the same input path the keyboard uses: right 600ms, jump, 350ms later jump again, right 800ms. Any real key/touch cancels it immediately. The card shows a mono line "AUTO-DEMO: the page pressed keys for you; the rule that moves things is the live patch". This is input only; never set world state from the UI.
Also highlight what the patch changed, derived from real state: capture entity {id, kind, w, h, |vx|, |vy|} just before the swap; 400 ms after APPLIED compare to the current snapshot; entities whose kind/size changed or whose speed changed by more than 25% (and the player if its parameters differ) get a saffron halo ring drawn in render.ts for 2.5 s. If nothing differs, show no halo (never fake it).

## 3. Touch
For `(pointer: coarse)` show three large controls under the window: left, right, jump (hold and release, pointer events, multi-touch capable, prevent scrolling on them). They feed the same input state as the keyboard. Hide the keyboard hint on touch.

## 4. Honest copy (check each claim against the code)
- Replace "THE GAME NEVER PAUSES" with "THE GAME KEEPS RUNNING WHILE IT PATCHES".
- The Measured band must say exactly where the numbers come from: "20 direct API calls from scripts/bench.mjs, one fixed prompt, model `auto`, reasoning off, <date from the rows' `at` field>", and note that a patch in the game also includes the sim gate, so its end-to-end time is longer; the "This session" table shows those. Compute the date range from the data, not text.
- Hero lead must not promise a time. No "before you land".

## 5. Constraints
Same as DESIGN-BRIEF.md hard constraints (edit only index.html, src/style.css, src/main.ts, src/render.ts, src/ui/*, src/data/*, scripts/summarize-bench.mjs). Keep tsc and npm test green. Never read .env.
