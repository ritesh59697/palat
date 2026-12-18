# Deploy notes (live: https://palat-h67c.onrender.com in Render workspace "ritesh", kept awake by UptimeRobot on /api/health; old copy https://palat.onrender.com in "My Workspace" stays up because the video shows it. Render Blueprint in render.yaml)

## Host: any Node host that runs a long-lived process
The server keeps the rate limit and spend cap in memory, so it must be one persistent process. Serverless hosts (Vercel/Netlify functions) would reset the cap on every cold start, so avoid them for the API. Candidates: Render web service (git-based, simplest), Fly.io (deploys from the laptop with `fly deploy`, no GitHub needed), Railway. Recommendation: Render, because the repo has to be public for judging anyway. Free-tier services sleep when idle, so the first visit is slow: wake it before the demo and during judging, or use the cheapest always-on plan.

Settings (Render): runtime Node 24 (`.node-version` is in the repo), build `npm ci && npm run build`, start `npm start`, health check path `/api/health`. `npm start` runs `node --env-file-if-exists=.env server/index.ts`, so a host without a .env file works with real environment variables.

## Environment variables Ritesh enters himself in the host dashboard
Secret (never in the repo or chat): `FIREWORKS_API_KEY`.
Non-secret, copy the values from `.env.example`: `FIREWORKS_BASE_URL`, `MODELS_JSON`, `PATCH_MAX_OUTPUT_TOKENS`, `PATCH_TEMPERATURE`, `PATCH_REASONING_EFFORT`, `PATCH_MAX_REQUEST_CHARS`, `PATCH_MAX_SOURCE_CHARS`, `SPEND_CAP_USD`, `RATE_LIMIT_MAX`, `RATE_LIMIT_WINDOW_MS`, `UPSTREAM_TIMEOUT_MS`, `PROOF_DIR`.
Host-specific: `PORT` (Render sets it), `PATCH_STUB=0`, `PATCH_FALLBACK=1`, `TRUST_PROXY=1` and `TRUST_PROXY_HOPS=1` (set the hop count to the real number of proxies in front, or every visitor shares one rate-limit bucket / the limit can be spoofed).
`proof/patch-latency.jsonl` is written to the host's disk, which is ephemeral on most plans; the server log is not a proof file. Judges' proof is the committed `proof/` files from local runs.

## What one visitor can cost
Measured per patch request: about 950 prompt tokens and 230-300 completion tokens (reasoning off), so roughly 1.2-1.3K tokens. A failed first attempt triggers one repair retry, so a patch costs 1-2 calls: up to about 2.6K tokens. A visitor trying all six chips once is about 8-16K tokens. The rate limit (default 12 per minute per IP) bounds one visitor to about 30K tokens a minute.
The spend cap is in dollars computed from `MODELS_JSON` prices, and those prices are placeholders (the Nexus plan bills included usage, not per-token dollars). So the cap does NOT yet equal a Nexus token budget. Before deploying: read the plan's included usage on the Nexus dashboard, pick a token budget you accept spending on judges (for example 500K tokens is about 400 patches), and set `SPEND_CAP_USD` so that tokens x placeholder price (1.2 in / 4.8 out per M) hits that budget. When the cap is reached the page keeps working with the labelled canned FALLBACK.
Also: the plan's access ends at its end date even if cancelled on Dec 21; after that the model calls fail and the FALLBACK answers (labelled).

## Order of operations (each step needs Ritesh's yes)
1. Make the GitHub repo public (check `git log` and `.gitignore` first: no .env, no PLAN.md, no .claude-nexus).
2. Create the Render service from the repo, enter the env vars above.
3. Open the live URL, patch once with the real model, confirm the served model on the card, then wake-check before submission.

## What is live and what it taught us
- **Host:** Render free web service from `render.yaml` (one long-running Node process, so the in-memory rate limit and spend cap hold). `FIREWORKS_API_KEY` is entered by hand in the Render dashboard; every other variable is in `render.yaml`.
- **Content-Security-Policy:** the page is strict (`default-src 'self'`, no eval). Rules are compiled with `new Function` only inside the sandbox worker, whose own response (`/assets/worker-*.js`, see `server/csp.ts`) allows `'unsafe-eval'` but `connect-src 'none'`. The dev server sends no CSP, which once hid a blank-page bug in production: test UI changes with `npm run build && npm start`.
- **Client address for the rate limit:** behind Render, `X-Forwarded-For` reads `<whatever the visitor sent>, <visitor>, <Cloudflare>, <Render>`, so the visitor is third from the right (`TRUST_PROXY_HOPS=3`); the two proxy entries rotate, which is why a count of 1 spread one machine over many buckets. `CLIENT_IP_HEADER=true-client-ip` is preferred: a public header probe ([johnbeynon/header-test](https://github.com/johnbeynon/header-test)) reports Render's edge overwrites it with the real client address. That began as a third-party observation and was then verified on the live URL (Dec 15, commit d030cd0): a browser and curl from one machine shared one bucket and were cut off at 12, and a faked `X-Forwarded-For` or `True-Client-IP` did not reset the count. Logic and header cases are in `tests/client-ip.test.ts`.
- **Free plan:** the instance sleeps when idle; wake it before judging. The in-memory spend cap resets on every restart or redeploy.
