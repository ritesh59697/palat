# Palat

A platformer you rewrite while you play. Type a rule ("coins run away from me"); a model patches one rule function, a sandbox tests the patch, and the running game swaps it in. A bad patch is rejected and the old rules stay.

Built for the Fireworks Ultra-fast Buildathon (project started Dec 15, 2026). Persona: a 12-year-old at a coding club who can say a rule but cannot code it yet.

![brand](brand/hero-coins.png)

## Verify in 2 minutes

1. `npm install` then `cp .env.example .env`. Set `FIREWORKS_API_KEY` (your own key) in `.env`, or set `PATCH_STUB=1` to run with canned replies (every stub reply is labelled STUB on screen).
2. `npm test` : 37 tests, about 10 s. They cover the engine, the sandbox kill on an infinite loop, the sim gate, the patch parser, the proxy's spend cap and rate limit, the HTTP API and the client patch loop.
3. `npm run dev`, open the page, click "coins run away from me". The card shows the served model id, model time, end-to-end time and `13/13` sim checks. Click "Test the safety net": a fixed, deliberately broken rule (an infinite loop, no model call) goes through the real sandbox and must show ROLLED BACK while the game keeps moving. (Free-text requests like "make the game hang" go to the model, which may answer in some other way; the page labels what it did.)
4. `npm run bench` times 20 direct calls (needs a real key). The page's Measured band is generated from `proof/latency-bench.jsonl` by `npm run bench:summary`.

Live: https://palat.onrender.com (free Render instance, so the first visit after idle takes a while to wake). Check any UI change against the production build (`npm run build && npm start`), because the dev server does not send the production security headers.

## How it works

- `src/engine/`: a small deterministic platformer. Game rules live in five hook functions stored as source text (`src/engine/defaults.ts`): `playerControl`, `entityUpdate`, `onTouch`, `onTick`, `onFall`. Tunables are in `src/engine/config.ts`.
- `src/sandbox/`: the game itself runs in a Web Worker. Model-written rules are compiled only there, with network globals removed. Each patch is first run through a 13-check sim gate (4 scripted scenarios x no throw / valid world / frame budget, plus "the player can still move") in a throwaway worker with a hard kill timeout. If a live step hangs, the worker is killed and rebuilt from the last good state and rules; if a rule throws, that tick is rolled back and the previous rules return.
- `server/`: `/api/patch` holds the key server-side, enforces a per-IP rate limit and a spend cap (reserved before each call, from env), logs timing rows to `proof/patch-latency.jsonl`, and can answer with a labelled canned FALLBACK if the model call fails.
- `src/patch/`: request, parse, test, swap or roll back, one repair retry that sends the failed check back to the model.

## Models and speed

Runtime calls use model `auto` through the Fireworks API. What `auto` served is shown on every patch card and recorded in `proof/`. The 20-call benchmark (one fixed prompt, reasoning off) is in `proof/latency-bench.jsonl`. A patch in the game takes longer than one call because it includes the sim gate. No claim here is made beyond those files.

## AI disclosure

Written with AI assistance. Before routing, the engine, sandbox, proxy, client and first tests were written with Claude Code (Claude). Later on Dec 15, coding tasks were handed to Claude Code routed through Fireworks Nexus (`scripts/nexus-claude.sh`), which wrote most of the UI and several test files. Planning, briefs, review and some fixes stayed in a regular Claude Code session. `proof/nexus-log.md` records each task, the model that served it and what was corrected. Hero art is an original render (`tools/render_coins.py`) processed with a halftone filter; no stock or generated imagery.

## Honest limits

- The sandbox is defence in depth, not a proof: a hostile rule can still reach the worker's own internals; it has no DOM, cookies or network.
- Spend cap and rate limit are in memory per server process.
- Only the level-1 game exists; voice input and accounts are not built.
- The canned FALLBACK covers a handful of requests so the page stays playable if the model key stops working.
