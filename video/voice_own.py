#!/usr/bin/env python3
"""Ritesh's own recording -> work/narration.wav + work/timeline.json (same shape as before). Editing only, no speech is generated:
high-pass and FFT noise filter, cuts listed in own-voice.json, long pauses shortened, per-sentence level matching, light EQ and compression.
Word times: median of several Whisper passes over the cleaned audio, matched to the script text, snapped to voice onsets.
Usage: VOICE_FILE=<recording> python video/voice_own.py"""
import difflib, json, os, re, subprocess, sys
import numpy as np, soundfile as sf
HERE = os.path.dirname(os.path.abspath(__file__)); W = os.path.join(HERE, "work"); D = os.path.join(W, "ritesh"); os.makedirs(D, exist_ok=True)
C = json.load(open(os.path.join(HERE, "own-voice.json"))); A, T = C["audio"], C["timing"]; S = json.load(open(os.path.join(HERE, "script.json")))
ff = lambda *a: subprocess.run(["ffmpeg", "-y", "-loglevel", "error", *a], check=True)
clean = os.path.join(D, "clean.wav"); ff("-i", os.environ["VOICE_FILE"], "-ac", "1", "-ar", "48000", "-af", A["pre"], "-c:a", "pcm_f32le", clean)
x, SR = sf.read(clean, dtype="float32"); H = int(.01 * SR)
db = lambda v: 20 * np.log10(np.sqrt(np.mean(v ** 2)) + 1e-9)

def units(text):
    out, i = [], 0
    for m in re.finditer(r"\[([^\]]+)\]\(([^)]+)\)([,.:;!?]*)", text):
        out += [(w, w) for w in text[i:m.start()].split()]; out.append((m[1] + m[3], m[1] if m[2].startswith("/") else m[2])); i = m.end()
    return out + [(w, w) for w in text[i:].split()]

def regions(a):
    lv = np.array([db(a[k:k + H]) for k in range(0, len(a) - H, H)]); thr = A["speech_db"] + np.percentile(lv, 95) + 30 - 5  # relative to this voice's level
    on = lv > thr; r, k = [], 0
    while k < len(on):
        if on[k]:
            j = k
            while j < len(on) and on[j:j + 22].any(): j += 1
            if on[k:j].sum() * .01 >= A["min_region"]: r.append([k * .01, j * .01])
            k = j
        k += 1
    return r

pieces, timeline, t = [], [], 0.0
def put(a):
    global t
    pieces.append(a.astype(np.float32)); t += len(a) / SR
sil = lambda s: np.zeros(int(round(s * SR)), np.float32)
for sc in S["scenes"]:
    c = C["scenes"][sc["id"]]; s, e = c["range"]; a = []; p = s; f = int(.012 * SR)
    for cs, ce in c.get("cuts", []) + [[e, None]]:
        seg = x[int(p * SR):int(cs * SR)].copy(); seg[:f] *= np.linspace(0, 1, f); seg[-f:] *= np.linspace(1, 0, f); a.append(seg); p = ce
    a = np.concatenate(a); start = t; put(sil(T["sceneLead"])); regs = regions(a); out = []
    for i, (rs, re_) in enumerate(regs):
        prev = regs[i - 1][1] if i else 0; nxt = regs[i + 1][0] if i + 1 < len(regs) else len(a) / SR
        lo = max(rs - A["pad_in"], (prev + rs) / 2 if i else 0); hi = min(re_ + A["pad_out"], (re_ + nxt) / 2)
        v = a[int(lo * SR):int(hi * SR)].copy(); sp = a[int(rs * SR):int(re_ * SR)]; fr = np.array([db(sp[k:k + H]) for k in range(0, len(sp) - H, H)]); act = fr[fr > fr.max() - 22]
        g = np.clip(A["level_db"] - 10 * np.log10(np.mean(10 ** (act / 10))), None, None); out.append([v, g, (rs - prev if i else 0) - (lo_prev if i else 0) - (rs - lo)]); lo_prev = hi - re_
    med = np.median([o[1] for o in out])
    for v, g, gap in out:
        n = int(.02 * SR); v = v * 10 ** (np.clip(g, med - A["level_clip"], med + A["level_clip"]) / 20); v[:n] *= np.linspace(0, 1, n); v[-n:] *= np.linspace(1, 0, n)
        if gap > 0: put(sil(min(gap, A["max_gap"] - .1)))
        put(v)
    narr_end = t; hold = sc.get("hold", 0); put(sil(hold + T["sceneTail"])); timeline.append({"id": sc["id"], "start": start, "narr_end": narr_end, "end": t, "phrases": [], "slot": 0, "hold": hold, "level_gain": round(float(med), 1)})
dry = os.path.join(D, "dry.wav"); sf.write(dry, np.concatenate(pieces), SR, subtype="FLOAT"); nar = os.path.join(W, "narration.wav"); ff("-i", dry, "-af", A["post"], "-ar", "48000", "-c:a", "pcm_s24le", nar)

# word times
asr = os.path.join(D, "nar16.wav"); ff("-i", nar, "-ar", "16000", asr); y, sr = sf.read(asr, dtype="float32"); y = y / np.abs(y).max() * .8
from faster_whisper import WhisperModel
ONES = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split()
def norm(w):
    w = re.sub(r"(\d+)", lambda m: " " + ("twenty" if m[1] == "20" else ONES[int(m[1])] if int(m[1]) < 20 else m[1]) + " ", w.lower().replace(".", " point " if re.search(r"^\.?\d|\d\.\d", w) else " "))
    return re.sub(r"[^a-z ]", "", w).split()
runs = []
for mn in ("medium", "small"):
    m = WhisperModel(mn, compute_type="int8")
    for sc in timeline:
        o = sc["start"]; segs, _ = m.transcribe(y[int(o * sr):int(sc["end"] * sr)], language="en", word_timestamps=True, condition_on_previous_text=False); r = []
        for g in segs:
            for w in g.words:
                k = norm(w.word); r += [(q, o + w.start + (w.end - w.start) * i / len(k), o + w.start + (w.end - w.start) * (i + 1) / len(k)) for i, q in enumerate(k)]
        runs.append((mn, sc["id"], r)); print(mn, sc["id"], " ".join(q[0] for q in r))
lv = np.array([db(y[k:k + 160]) for k in range(0, len(y) - 160, 160)]); loud = lv > np.percentile(lv, 95) - 24
for sc in timeline:
    phr = [p.strip() for p in C["scenes"][sc["id"]]["text"].split("|")]; toks = []
    for pi, p in enumerate(phr):
        for ui, (cap, sp) in enumerate(units(p)): toks += [(q, pi, ui, cap) for q in (norm(sp) or [""])]
    st = [[] for _ in toks]; en = [[] for _ in toks]
    for mn, sid, r in runs:
        if sid != sc["id"]: continue
        for tag, i1, i2, j1, j2 in difflib.SequenceMatcher(None, [q[0] for q in toks], [q[0] for q in r], autojunk=False).get_opcodes():
            if tag == "equal" or (tag == "replace" and i2 - i1 == j2 - j1):
                for i, j in zip(range(i1, i2), range(j1, j2)): st[i].append(r[j][1]); en[i].append(r[j][2])
            elif tag == "replace":
                a0, b0 = r[j1][1], r[j2 - 1][2]; wt = np.cumsum([0] + [len(toks[i][0]) + 1 for i in range(i1, i2)]); wt = wt / wt[-1]
                for n, i in enumerate(range(i1, i2)): st[i].append(a0 + (b0 - a0) * wt[n]); en[i].append(a0 + (b0 - a0) * wt[n + 1])
    miss = [toks[i][0] for i in range(len(toks)) if not st[i]]
    if miss: print("UNTIMED", sc["id"], miss)
    s_ = [float(np.median(v)) if v else None for v in st]; e_ = [float(np.median(v)) if v else None for v in en]
    for i in range(len(toks)):
        if s_[i] is None: s_[i] = e_[i - 1] if i and e_[i - 1] else sc["start"] + T["sceneLead"]; e_[i] = s_[i] + .15
    # snap a word that follows a pause to the real voice onset
    k0, k1 = int(sc["start"] * 100), int(sc["end"] * 100); ons = [k * .01 for k in range(k0 + 1, min(k1, len(loud))) if loud[k] and not loud[max(k0, k - 24):k].any()]
    for o in ons:  # the word after a pause is the first one whose middle lies past the start of that pause
        k = int(round(o * 100)) - 1
        while k > k0 and not loud[k]: k -= 1
        i = next((q for q in range(len(toks)) if (s_[q] + e_[q]) / 2 > k * .01 + .02), None)
        if i is not None and abs(s_[i] - o) < .7: s_[i] = o; e_[i] = max(e_[i], o + .08)
    if ons: s_[0] = ons[0]  # nothing is spoken before the first onset of a scene
    for i in range(1, len(toks)): s_[i] = max(s_[i], s_[i - 1] + .04)
    for pi, p in enumerate(phr):
        ws = []
        for ui, (cap, _) in enumerate(units(p)):
            ix = [i for i, q in enumerate(toks) if q[1] == pi and q[2] == ui]; ws.append({"cap": cap, "s": s_[ix[0]], "e": max(e_[ix[-1]], s_[ix[0]] + .05)})
        sc["phrases"].append({"text": " ".join(w["cap"] for w in ws), "s": ws[0]["s"], "e": ws[-1]["e"], "words": ws, "method": "whisper-median"})
flat = [p for sc in timeline for p in sc["phrases"]]
for p, q in zip(flat, flat[1:]): p["e"] = min(p["e"], q["s"] - .16) if q["s"] - .16 > p["words"][-1]["s"] + .1 else q["s"] - .151
json.dump({"total": t, "scenes": timeline}, open(os.path.join(W, "timeline.json"), "w"), indent=1)
print("total %.1fs" % t); [print(sc["id"], round(sc["start"], 2), round(sc["end"], 2), sc["level_gain"], [(p["text"], round(p["s"] - sc["start"], 2)) for p in sc["phrases"]]) for sc in timeline]
