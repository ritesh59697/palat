# Demo video pipeline (outputs are git-ignored)

**Current cut: `video/palat-demo-own-voice.mp4`** (2:04), narrated by Ritesh in his own voice. The earlier cuts below used an AI voice and must not be submitted.

`VOICE_FILE=<recording> python video/voice_own.py` replaces step 3. It only edits the recording: noise filter, one repeated phrase cut, pauses shortened, volume matched, light EQ and compression. No speech is generated. Settings and caption text are in `own-voice.json`; word times come from Whisper, snapped to voice onsets. Then run steps 4 and 5. The opening uses clip open-2.

`python video/mix.py video/work/final.mp4 <output.mp4>` then makes the final sound: a softer voice over a quiet original tune written by the script. Picture, captions and word times do not change.

## Earlier AI-voice cuts (history)

Draft v2: `video/palat-demo-v2.mp4` (v1 kept as `palat-demo-draft.mp4`), 1920x1080, 30 fps, about 1:45 including a 12 s slot for Ritesh's own line.
Buildathon asks for: the problem, a walkthrough incl. how Nexus + coding agent/model option were used, a working demo with a real input, and "My favorite feature about Fireworks Nexus is…" with an example from the build. Length limit is still "pending" on their pages.

Steps (venv with Kokoro, faster-whisper and Playwright: `~/Claude projects/explainer-videos/.venv`):
1. `PALAT_URL=https://palat.onrender.com REC_W=1440 REC_H=900 python video/record.py <open|coins|spikes|safety|measured> <take>` records real calls from the live site into `video/raw/` (all takes kept, with event logs). Chosen (v2): coins-8, spikes-2, safety-4 (player keeps running and jumping while the broken patch is tested), measured-1, open-1. Draft v1 used coins-5 and safety-2.
2. `python video/cards.py` renders the title/persona/Nexus/slot/end cards (Nexus table = per-task served-by counts parsed from the `.claude-nexus` session transcripts).
3. `python video/voice.py` Kokoro per phrase with word times -> `work/narration.wav`, `work/timeline.json`.
4. `python video/assemble.py` segments + audio + word-highlighted captions burned in after the merge (PNG per word state -> alpha .mov -> one overlay).
5. `python video/verify.py` Whisper on the final mp4 vs the narration and caption times.

Re-cut when numbers change: edit `script.json` (narration numbers must match the chosen take's card), re-run 3 to 5. To replace the slot: record Ritesh's line, cut it into the `favorite` scene (12 s of room), re-run assemble.

v2 additions: smooth zoom to the result card (per-scene `zoom` in script.json: phrase range, centre, factor), then back to the game for a `hold`; narration loudness-normalised (loudnorm two-pass, -16 LUFS, true peak under -1 dB); bigger Nexus table.

Before running `assemble.py`, set `CAPTION_FONT` to the path of a bold .ttf (the published cut uses Poppins Bold).

Final: `video/palat-demo-final.mp4` (v1 and v2 kept). Favourite-feature scene uses Ritesh's line (via hub) in Kokoro voice with captions; spikes phrase `1.3 seconds` waits for APPLIED (`phrase_after` in script.json). Run assemble.py with CAPTION_FONT set.
