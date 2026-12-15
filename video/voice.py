#!/usr/bin/env python3
"""Kokoro per phrase -> narration.wav + timeline.json (scene/phrase/word times in the final timeline, from Kokoro token times).
Cache per phrase in work/voice-cache so re-cuts are cheap. Slot scenes get silence after the narration."""
import hashlib, json, os, re, sys
import numpy as np, soundfile as sf
HERE = os.path.dirname(os.path.abspath(__file__)); CACHE = os.path.join(HERE, "work", "voice-cache"); os.makedirs(CACHE, exist_ok=True)
S = json.load(open(os.path.join(HERE, "script.json"))); V, T = S["voice"], S["timing"]
SR = 24000; TRIM_DB, PAD_MS = -45, 60

def parse(phrase):
    """'[caption](spoken)' units give caption word(s) different from the spoken words; returns [(caption, spoken)]."""
    units, i = [], 0
    for m in re.finditer(r"\[([^\]]+)\]\(([^)]+)\)([,.:;!?]*)", phrase):
        for w in phrase[i:m.start()].split(): units.append((w, w))
        units.append((m.group(1) + m.group(3), m.group(2) + m.group(3))); i = m.end()
    for w in phrase[i:].split(): units.append((w, w))
    return units

_pipe = None
def synth(units):
    global _pipe
    text = " ".join((f"[{u[0].rstrip(',.:;!?')}]({u[1].rstrip(',.:;!?')})" + (u[1][-1] if u[1][-1] in ",.:;!?" else "")) if u[1].startswith("/") else u[1] for u in units)
    key = hashlib.sha256(json.dumps([V, text]).encode()).hexdigest()[:20]
    wav, meta = os.path.join(CACHE, key + ".wav"), os.path.join(CACHE, key + ".json")
    if os.path.exists(wav) and os.path.exists(meta): return sf.read(wav, dtype="float32")[0], json.load(open(meta))
    if _pipe is None:
        from kokoro import KPipeline
        _pipe = KPipeline(lang_code=V["lang"], repo_id=V["repo"])
    chunks, toks, off = [], [], 0.0
    for r in _pipe(text, voice=V["voice"], speed=V["speed"]):
        a = r.audio.numpy() if hasattr(r.audio, "numpy") else np.asarray(r.audio)
        for t in (r.tokens or []):
            if t.start_ts is not None and t.end_ts is not None and re.search(r"\w", t.text): toks.append((t.text, off + t.start_ts, off + t.end_ts))
        chunks.append(a); off += len(a) / SR
    audio = np.concatenate(chunks)
    idx = np.where(np.abs(audio) > 10 ** (TRIM_DB / 20))[0]
    pad = int(SR * PAD_MS / 1000); s0 = max(0, idx[0] - pad); e0 = min(len(audio), idx[-1] + pad)
    lead = s0 / SR; audio = audio[s0:e0]; dur = len(audio) / SR
    n_spoken = sum(len(u[1].split()) if not u[1].startswith("/") else 1 for u in units); spans = []
    if len(toks) == n_spoken:
        i = 0
        for cap, sp in units:
            n = 1 if sp.startswith("/") else len(sp.split()); seg = toks[i:i + n]; i += n
            spans.append([max(0.0, seg[0][1] - lead), min(dur, seg[-1][2] - lead)])
        method = "kokoro-tokens"
    else:  # token count mismatch: spread by letter count (reported in timeline.json so verify can look closer)
        w = np.array([max(1, len(u[1])) for u in units], float); c = np.cumsum(w) / w.sum() * dur; st = np.concatenate([[0], c[:-1]])
        spans = [[float(a), float(b)] for a, b in zip(st, c)]; method = "proportional"
    sf.write(wav, audio, SR); meta_d = {"dur": dur, "spans": spans, "method": method}; json.dump(meta_d, open(meta, "w"))
    return audio, meta_d

timeline, pieces, t = [], [], 0.0
def add_silence(sec):
    global t
    pieces.append(np.zeros(int(SR * sec), np.float32)); t += sec
for sc in S["scenes"]:
    start = t; add_silence(T["sceneLead"]); phrases = []
    for pi, ph in enumerate([p.strip() for p in sc["narration"].split("|")]):
        pa = sc.get("phrase_after")
        if pa and pa["phrase"] == pi:
            ev = json.load(open(os.path.join(HERE, "raw", sc["visual"]["clip"] + ".json")))["events"]
            ready = next(e["t"] for e in ev if e["name"] == pa["event"]) - sc["visual"]["start"] + pa.get("pad", 0)
            if t - start < ready: add_silence(ready - (t - start))
        units = parse(ph); audio, m = synth(units)
        words = [{"cap": u[0], "s": t + sp[0], "e": t + sp[1]} for u, sp in zip(units, m["spans"])]
        phrases.append({"text": " ".join(u[0] for u in units), "s": t, "e": t + m["dur"], "words": words, "method": m["method"]})
        pieces.append(audio); t += m["dur"]; add_silence(T["phraseGap"])
    narr_end = t
    if sc.get("slot"): add_silence(sc["slot"])
    if sc.get("hold"): add_silence(sc["hold"])
    add_silence(T["sceneTail"])
    timeline.append({"id": sc["id"], "start": start, "narr_end": narr_end, "end": t, "phrases": phrases, "slot": sc.get("slot", 0), "hold": sc.get("hold", 0)})
sf.write(os.path.join(HERE, "work", "narration.wav"), np.concatenate(pieces), SR)
json.dump({"total": t, "scenes": timeline}, open(os.path.join(HERE, "work", "timeline.json"), "w"), indent=1)
bad = [(s["id"], p["text"]) for s in timeline for p in s["phrases"] if p["method"] != "kokoro-tokens"]
print("total %.1fs" % t, "| scene ends:", [(s["id"], round(s["end"], 1)) for s in timeline]); print("proportional phrases:", bad)
