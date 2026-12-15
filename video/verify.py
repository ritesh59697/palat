#!/usr/bin/env python3
"""Transcribe the FINAL mp4's audio with Whisper (word timestamps) and compare with the narration and caption timings."""
import json, os, re, subprocess, sys
from faster_whisper import WhisperModel
HERE = os.path.dirname(os.path.abspath(__file__)); W = os.path.join(HERE, "work")
final = os.path.join(W, "final.mp4"); wav = os.path.join(W, "final-audio.wav")
subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", final, "-ac", "1", "-ar", "16000", wav], check=True)
segs, _ = WhisperModel("medium", compute_type="int8").transcribe(wav, language="en", word_timestamps=True, vad_filter=False)
ONES = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(); TENS = "x x twenty thirty forty fifty sixty seventy eighty ninety".split()
def num(n): return ONES[n] if n < 20 else TENS[n // 10] + ("" if n % 10 == 0 else ONES[n % 10])
def norm(t):
    t = t.lower().replace("…", "")
    t = re.sub(r"(\d)\.(\d)", lambda m: f"{num(int(m.group(1)))} point {num(int(m.group(2)))}", t)
    t = re.sub(r"\d+", lambda m: num(int(m.group(0))) if int(m.group(0)) < 100 else m.group(0), t)
    return re.sub(r"[^a-z0-9 ]", "", t)
heard = [(x, w.start, w.end) for s in segs for w in s.words for x in norm(w.word).split()]
TL = json.load(open(os.path.join(W, "timeline.json")))
S = json.load(open(os.path.join(HERE, "script.json")))
# expected spoken words (what Kokoro was asked to say)
def spoken(ph):
    out, i = [], 0
    for m in re.finditer(r"\[([^\]]+)\]\(([^)]+)\)([,.:;!?]*)", ph):
        out += ph[i:m.start()].split(); out += m.group(2).split(); i = m.end()
    return out + ph[i:].split()
exp = []
def units(ph):
    out, i = [], 0
    for m in re.finditer(r"\[([^\]]+)\]\(([^)]+)\)([,.:;!?]*)", ph):
        out += [(w, w) for w in ph[i:m.start()].split()]; out.append((m.group(1), m.group(2) if not m.group(2).startswith("/") else m.group(1))); i = m.end()
    return out + [(w, w) for w in ph[i:].split()]
for sc, tl in zip(S["scenes"], TL["scenes"]):
    for ph, tph in zip([p.strip() for p in sc["narration"].split("|")], tl["phrases"]):
        for (cap, sp), cw in zip(units(ph), tph["words"]):
            for x in norm(sp).split(): exp.append((x, cw))
import difflib, statistics as st
hw = [h[0] for h in heard]; ew = [e[0] for e in exp]
sm = difflib.SequenceMatcher(None, ew, hw, autojunk=False)
offs, diffs, matched = [], [], 0
for tag, i1, i2, j1, j2 in sm.get_opcodes():
    if tag == "equal":
        for a_, b_ in zip(range(i1, i2), range(j1, j2)):
            offs.append(heard[b_][1] - exp[a_][1]["s"]); matched += 1
            if abs(offs[-1]) > 0.4: print("   large offset:", ew[a_], round(exp[a_][1]["s"], 2), round(offs[-1], 2))
    else: diffs.append((tag, ew[i1:i2], hw[j1:j2], round(exp[i1][1]["s"], 1) if i1 < len(exp) else None))
print(f"expected {len(exp)} spoken words, Whisper heard {len(heard)}; identical words in order: {matched} ({100*matched/len(exp):.0f}%)")
print("caption start vs audio start (Whisper minus caption), s: median %.3f, p95 %.3f, max %.3f" % (st.median(offs), sorted(map(abs, offs))[int(len(offs) * .95)], max(map(abs, offs))))
print("differences:"); [print("  ", d) for d in diffs]
open(os.path.join(W, "transcript.txt"), "w").write(" ".join(hw))
