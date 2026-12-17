# Palat: Fireworks Ultra-fast Buildathon (Indie, solo)

Research and week plan are kept locally (not in the repo).

- **Deadline:** 2026-12-21 04:59 UTC (10:29 IST), moved earlier by the organizers (checked Dec 17). Submit by Dec 20 from the Fireworks buildathon dashboard.
- **Judging (Indie):** Nexus use (required), originality, ambition, works end to end. Weights pending.
- **Prizes (rechecked Dec 15):** $90K project prizes, split by track **and** model category. Indie: $11K / $4K / $3K in each of "open-weight only" and "open + closed". Plus $10K extra prizes.
- **Deliverables:** public repo, demo video, redacted Nexus dashboard screenshot, working link, AI-assistance disclosure.

## Build constraints
- Model-written rules run only in a sandboxed worker (test and live play), with a timeout kill.
- Model ids, caps, thresholds and game constants come from env or config.
- The API key stays server-side; the host must support server functions.
