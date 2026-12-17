#!/usr/bin/env python3
"""Final sound: the cleaned voice, softer than before, over a quiet original tune written by this script (no samples, no AI music).
Word times do not change, so the picture and burned-in captions are copied as they are. Settings: "mix" and "music" in own-voice.json.
Usage: python video/mix.py <video with captions> <output.mp4>   (run after voice_own.py and assemble.py)"""
import json, os, re, subprocess, sys
import numpy as np, soundfile as sf
HERE = os.path.dirname(os.path.abspath(__file__)); W = os.path.join(HERE, "work"); D = os.path.join(W, "ritesh")
C = json.load(open(os.path.join(HERE, "own-voice.json"))); M, U = C["mix"], C["music"]; TL = json.load(open(os.path.join(W, "timeline.json"))); SR = 48000
ff = lambda *a: subprocess.run(["ffmpeg", "-y", "-loglevel", "error", *a], check=True)
def lufs(f):  # always as heard on two speakers: a mono file is doubled first, it meters 3 dB lower than it sounds
    ch = sf.info(f).channels; pre = "pan=stereo|c0=c0|c1=c0," if ch == 1 else ""
    e = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", f, "-af", pre + "ebur128", "-f", "null", "-"], capture_output=True, text=True).stderr
    return float(re.findall(r"I:\s+(-?[\d.]+) LUFS", e)[-1])
gain = lambda a, d: a * 10 ** (d / 20)
vsrc, out = sys.argv[1], sys.argv[2]
voice = os.path.join(D, "voice-soft.wav"); ff("-i", os.path.join(D, "dry.wav"), "-af", M["voice_post"], "-ar", str(SR), "-ac", "1", "-c:a", "pcm_f32le", voice)
v, _ = sf.read(voice, dtype="float32"); v = gain(v, M["voice_lufs"] - lufs(voice)); n = len(v)

rng = np.random.default_rng(U["seed"]); hz = lambda m: 440 * 2 ** ((m - 69) / 12); beat = 60 / U["bpm"]; bar = 4 * beat
mus = np.zeros((n + SR * 8, 2))
def add(t, a, pan):
    i = int(t * SR); k = min(len(a), len(mus) - i)
    if k > 0: mus[i:i + k, 0] += a[:k] * np.cos(pan * np.pi / 2); mus[i:i + k, 1] += a[:k] * np.sin(pan * np.pi / 2)
def pluck(f, vel, d=2.4):
    x = np.arange(int(d * SR)) / SR; a = sum(h * np.sin(2 * np.pi * f * k * x) * np.exp(-x * (1.7 + 1.5 * k)) for k, h in ((1, 1), (2, .28), (3, .10), (4, .05)))
    return a * vel * np.minimum(1, x / .006) * np.minimum(1, (d - x) / .1)
def pad(f, d):
    x = np.arange(int(d * SR)) / SR; a = sum(h * np.sin(2 * np.pi * f * k * (1 + c) * x + k) for k, h in ((1, 1), (2, .3), (3, .12)) for c in (-.0016, .0016)) / 2
    return a * np.clip(x / 1.3, 0, 1) * np.clip((d - x) / 1.3, 0, 1) * (1 + .08 * np.sin(2 * np.pi * .23 * x))
total = n / SR; last = total - 3.6; t, b = 0.0, 0
while t < last - .1:  # whole bars, then one held closing chord
    ch = U["chords"][b % len(U["chords"])]; d = min(bar, last - t)
    for i, m in enumerate(ch): add(t, U["pad"] * pad(hz(m), d + 1.3), .25 + .5 * i / 3)
    add(t, U["bass"] * pluck(hz(ch[0] - (12 if ch[0] > 45 else 0)), 1, 3.0), .5)
    order = [0, 2, 3, 1, 2, 3, 2, 1] if b % 2 == 0 else [0, 3, 2, 1, 3, 2, 1, 2]
    for q, o in enumerate(order):
        if q * beat / 2 < d - .05 and (q in (0, 3) or rng.random() < .68): add(t + q * beat / 2 + rng.uniform(0, .012), U["pluck"] * pluck(hz(ch[o] + 12), rng.uniform(.6, 1) * (1 if q % 4 == 0 else .8)), rng.uniform(.3, .7))
    t += bar; b += 1
for i, m in enumerate(U["end_chord"]): add(last + i * .07, U["pluck"] * pluck(hz(m + 12 * (i > 1)), .9, 4.5), .3 + .1 * i); add(last, U["pad"] * pad(hz(m), 4.5), .5)
L = len(mus); nf = 2 ** int(np.ceil(np.log2(L + 2 * SR))); ir = rng.standard_normal((int(1.8 * SR), 2)) * np.exp(-np.arange(int(1.8 * SR)) / SR * 3.6)[:, None]; ir /= np.sqrt((ir ** 2).sum(0))
F = np.fft.rfftfreq(nf, 1 / SR); lp = 1 / np.sqrt(1 + (F / U["lowpass_hz"]) ** 4)
S = np.fft.rfft(mus, nf, axis=0); mus = np.fft.irfft((S + U["reverb"] * S * np.fft.rfft(ir, nf, axis=0)) * lp[:, None], nf, axis=0)[:n]
mf = os.path.join(D, "music.wav"); sf.write(mf, (mus / np.abs(mus).max() * .5).astype(np.float32), SR, subtype="FLOAT"); mus, _ = sf.read(mf); mus = gain(mus, M["voice_lufs"] - lufs(mf))

# music level: down while a phrase is spoken, up a little only in real gaps
ph = [(p["s"], p["words"][-1]["e"]) for s in TL["scenes"] for p in s["phrases"]]; edges = [(0, ph[0][0])] + [(a[1], b_[0]) for a, b_ in zip(ph, ph[1:])] + [(ph[-1][1], total)]
x = np.arange(n) / SR; env = np.full(n, float(M["music_under_voice_db"])); rise = M["music_in_gaps_db"] - M["music_under_voice_db"]
for s, e in edges:
    if e - s < M["min_gap"]: continue
    up = np.ones(n) if s == 0 else np.clip((x - s) / M["fade_up"], 0, 1); dn = np.ones(n) if e >= total else np.clip((e - x) / M["fade_down"], 0, 1); k = np.minimum(up, dn)
    env = np.maximum(env, M["music_under_voice_db"] + rise * k * k * (3 - 2 * k))
mus *= (10 ** (env / 20) * np.clip(x / M["fade_in"], 0, 1) * np.clip((total - x) / M["fade_out"], 0, 1))[:, None]
mix = v[:, None] + mus; pk = 10 ** (M["true_peak_db"] / 20)
wav = os.path.join(W, "mix.wav"); sf.write(os.path.join(D, "mix-raw.wav"), mix.astype(np.float32), SR, subtype="FLOAT"); ff("-i", os.path.join(D, "mix-raw.wav"), "-af", f"alimiter=limit={pk:.4f}:attack=3:release=60:level=disabled", "-c:a", "pcm_s24le", wav)
sf.write(os.path.join(D, "music-in-mix.wav"), mus.astype(np.float32), SR, subtype="FLOAT")
ff("-i", vsrc, "-i", wav, "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", out)
print("length %.2f  mix %.1f LUFS  music alone %.1f LUFS  raw peak %.1f dB" % (total, lufs(wav), lufs(os.path.join(D, "music-in-mix.wav")), 20 * np.log10(np.abs(mix).max())))
