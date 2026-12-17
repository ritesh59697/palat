#!/usr/bin/env python3
"""Build video: per-scene segments (clip or card, held to the narration length), concat, add narration, burn captions after the merge.
Captions: one transparent PNG per word state (current word highlighted), laid out with a concat list into an alpha .mov and overlaid once
(this ffmpeg has no libass/drawtext)."""
import json, os, subprocess, sys
from PIL import Image, ImageDraw, ImageFont
HERE = os.path.dirname(os.path.abspath(__file__)); W = os.path.join(HERE, "work"); RAW = os.path.join(HERE, "raw")
S = json.load(open(os.path.join(HERE, "script.json"))); TL = json.load(open(os.path.join(W, "timeline.json")))
FPS, CW, CH, STRIP = 30, 1920, 1080, 180
INK, ACC, PAPER, PANEL = (26, 22, 48), (232, 83, 29), "#F2EADB", (251, 246, 234)
FONT = os.environ["CAPTION_FONT"]  # path to a bold .ttf, e.g. Poppins-Bold.ttf
run = lambda *a: subprocess.run(["ffmpeg", "-y", "-loglevel", "error", *a], check=True)

segs = []
for sc, tl in zip(S["scenes"], TL["scenes"]):
    D = tl["end"] - tl["start"]; out = os.path.join(W, f"seg-{sc['id']}.mp4"); v = sc["visual"]
    if "clip" in v:
        clip = os.path.join(RAW, v["clip"] + ".webm")
        if not os.path.exists(clip): sys.exit(f"missing clip {clip}")
        chain = f"fps={FPS},pad={CW}:{CH}:{(CW-1440)//2}:0:color={PAPER},tpad=stop_mode=clone:stop_duration=40,trim=duration={D:.3f},setpts=PTS-STARTPTS"
        z = v.get("zoom")
        if z:
            ev = json.load(open(os.path.join(RAW, v["clip"] + ".json")))["events"]
            ready = next(e["t"] for e in ev if e["name"] == z["ready"]) - v["start"]
            ph = tl["phrases"]; t_in = max(ph[z["in_phrase"]]["s"] - tl["start"] - 0.35, ready + 0.2)
            t_out = ph[z["out_phrase"]]["s"] - tl["start"] - 0.1 if z.get("out_phrase") is not None else tl["narr_end"] - tl["start"]
            r = 0.7; P = f"(clip((t-{t_in:.3f})/{r},0,1)-clip((t-{t_out:.3f})/{r},0,1))"; E = f"({P}*{P}*(3-2*{P}))"
            Z = f"(1+({z['z']}-1)*{E})"; cx, cy = z["center"]
            if v.get("freeze_zoom"):  # hold the result card still while it is being read, then let the game go on from the same moment
                k = t_in + r + 0.05; hold = max(0.0, t_out - 0.05 - k); src = v["start"] + k
                chain = (f"fps={FPS},split[a][b];[a]trim=duration={k:.3f},setpts=PTS-STARTPTS,tpad=stop_mode=clone:stop_duration={hold:.3f}[a1];[b]trim=start={k:.3f},setpts=PTS-STARTPTS[b1];[a1][b1]concat=n=2:v=1,"
                         + chain.split(",", 1)[1])
            chain += (f",format=yuv444p,scale=w='{CW}*{Z}':h='{CH}*{Z}':eval=frame:flags=bicubic,"
                      f"crop={CW}:{CH}:x='max(0,min({CW}*({Z}-1),({CW/2}+({cx}-{CW/2})*{E})*{Z}-{CW/2}))':y='max(0,min({CH}*({Z}-1),({CH/2}+({cy}-{CH/2})*{E})*{Z}-{CH/2}))',setsar=1")
        run("-ss", str(v["start"]), "-i", clip, "-vf", chain + ",format=yuv420p", "-an", "-c:v", "libx264", "-crf", "17", "-r", str(FPS), out)
    elif v.get("states"):  # same card with different rows highlighted, switched on the phrase that mentions them
        marks = [(0.0, v["card"])] + [(tl["phrases"][i]["s"] - tl["start"], n) for i, n in v["states"]]; ends = [m[0] for m in marks[1:]] + [D]
        args, f = [], ""
        for i, ((b, n), e) in enumerate(zip(marks, ends)): args += ["-loop", "1", "-framerate", str(FPS), "-t", f"{e - b:.3f}", "-i", os.path.join(W, f"card-{n}.png")]; f += f"[{i}]"
        run(*args, "-filter_complex", f + f"concat=n={len(marks)}:v=1,format=yuv420p[o]", "-map", "[o]", "-c:v", "libx264", "-crf", "17", "-r", str(FPS), out)
    else:
        run("-loop", "1", "-framerate", str(FPS), "-t", f"{D:.3f}", "-i", os.path.join(W, f"card-{v['card']}.png"), "-vf", "format=yuv420p", "-c:v", "libx264", "-crf", "17", "-r", str(FPS), out)
    segs.append(out)
lst = os.path.join(W, "segs.txt"); open(lst, "w").write("".join(f"file '{p}'\n" for p in segs))
silent, merged, final = (os.path.join(W, n) for n in ("silent.mp4", "merged.mp4", "final.mp4"))
run("-f", "concat", "-safe", "0", "-i", lst, "-c", "copy", silent)
import re as _re
nin = os.path.join(W, "narration.wav"); nout = os.path.join(W, "narration-norm.wav")
LUFS, TP = -16.0, -1.5
m1 = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", nin, "-af", f"loudnorm=I={LUFS}:TP={TP}:LRA=11:print_format=json", "-f", "null", "-"], capture_output=True, text=True).stderr
st = json.loads(m1[m1.rindex("{"):m1.rindex("}") + 1])
run("-i", nin, "-af", f"loudnorm=I={LUFS}:TP={TP}:LRA=11:measured_I={st['input_i']}:measured_TP={st['input_tp']}:measured_LRA={st['input_lra']}:measured_thresh={st['input_thresh']}:offset={st['target_offset']}:linear=true,aresample=48000", "-ar", "48000", nout)
run("-i", silent, "-i", nout, "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-shortest", merged)

# captions
font = ImageFont.truetype(FONT, 50); cap_dir = os.path.join(W, "caps"); os.makedirs(cap_dir, exist_ok=True)
def state_png(words, active, name):
    img = Image.new("RGBA", (CW, STRIP), (0, 0, 0, 0)); d = ImageDraw.Draw(img)
    sp = d.textlength(" ", font=font); widths = [d.textlength(w, font=font) for w in words]; total = sum(widths) + sp * (len(words) - 1)
    pad = 34; x0 = (CW - total) / 2; y = (STRIP - 50) / 2 - 6
    d.rounded_rectangle([x0 - pad, y - 14, x0 + total + pad, y + 50 + 22], radius=30, fill=PANEL + (235,), outline=INK + (30,), width=1)
    x = x0
    for i, (w, wd) in enumerate(zip(words, widths)):
        d.text((x, y), w, font=font, fill=ACC if i == active else INK); x += wd + sp
    img.save(os.path.join(cap_dir, name)); return name
blank = os.path.join(cap_dir, "blank.png"); Image.new("RGBA", (CW, STRIP), (0, 0, 0, 0)).save(blank)
events, k = [], 0
for sc in TL["scenes"]:
    for ph in sc["phrases"]:
        caps = [w["cap"] for w in ph["words"]]
        for i, w in enumerate(ph["words"]):
            start = w["s"] if i else ph["s"]; end = ph["words"][i + 1]["s"] if i + 1 < len(ph["words"]) else ph["e"] + 0.15
            events.append((start, end, state_png(caps, i, f"s{k:04d}.png"))); k += 1
events.sort(); lines, cur = [], 0.0
for s, e, name in events:
    if s > cur + 1e-3: lines.append(("blank.png", s - cur))
    lines.append((name, e - s)); cur = e
lines.append(("blank.png", max(0.5, TL["total"] - cur + 0.5)))
with open(os.path.join(cap_dir, "list.txt"), "w") as f:
    for n, d in lines: f.write(f"file '{n}'\nduration {d:.4f}\n")
    f.write(f"file '{lines[-1][0]}'\n")
caps = os.path.join(W, "caps.mov")
run("-f", "concat", "-safe", "0", "-i", os.path.join(cap_dir, "list.txt"), "-vf", f"fps={FPS},format=argb", "-c:v", "qtrle", caps)
run("-i", merged, "-i", caps, "-filter_complex", f"[0:v][1:v]overlay=0:{CH-STRIP}:eof_action=pass,format=yuv420p[v]", "-map", "[v]", "-map", "0:a", "-c:v", "libx264", "-crf", "17", "-c:a", "copy", final)
print("final", final)
