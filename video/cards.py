#!/usr/bin/env python3
"""Render static cards (problem, nexus, favorite, end) to 1920x1080 PNGs using the site's fonts and tokens."""
import html, os, re, sys
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
FONTS = os.path.join(ROOT, "node_modules")
tokens = open(os.path.join(ROOT, "brand/tokens.css")).read()
mark = open(os.path.join(ROOT, "brand/mark.svg")).read()

def log_rows():
    rows = []
    for line in open(os.path.join(ROOT, "proof/nexus-log.md"), encoding="utf-8"):
        c = [x.strip() for x in line.strip().strip("|").split("|")]
        if len(c) == 5 and c[0].isdigit(): rows.append(c)
    return rows

def page(body):
    return f"""<html><head><style>
@font-face{{font-family:'Instrument Serif';src:url('file://{FONTS}/@fontsource/instrument-serif/files/instrument-serif-latin-400-normal.woff2')}}
@font-face{{font-family:'Geist Variable';src:url('file://{FONTS}/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2');font-weight:100 900}}
@font-face{{font-family:'Geist Mono Variable';src:url('file://{FONTS}/@fontsource-variable/geist-mono/files/geist-mono-latin-wght-normal.woff2');font-weight:100 900}}
{tokens}
html,body{{margin:0;width:1920px;height:1080px;background:var(--ground);color:var(--ink);font-family:var(--sans)}}
.wrap{{box-sizing:border-box;padding:110px 150px 230px;height:1080px;display:flex;flex-direction:column;justify-content:center}}
.eyebrow{{font-family:var(--mono);font-size:20px;letter-spacing:.06em;text-transform:uppercase;color:var(--muted);margin-bottom:28px}}
h1{{font-family:var(--display);font-weight:400;font-size:132px;letter-spacing:-.035em;line-height:.98;margin:0}}
h1 .dim{{color:var(--muted)}}
p.lead{{font-size:30px;line-height:1.4;color:var(--muted);max-width:1100px;margin-top:36px}}
svg.mark{{width:72px;height:72px}}
table{{border-collapse:collapse;width:100%;font-size:36px}}
th{{font-family:var(--mono);font-weight:500;font-size:21px;letter-spacing:.06em;text-transform:uppercase;color:var(--muted);text-align:left;padding:10px 12px;border-bottom:1px solid var(--line-strong)}}
td{{padding:17px 12px;border-bottom:1px solid var(--line);vertical-align:top;line-height:1.35}}
tr.on td{{background:var(--panel);color:var(--accent);box-shadow:inset 0 0 0 100vmax rgba(232,83,29,.07)}} td.n{{font-family:var(--mono);color:var(--muted);width:56px}} td.m{{font-family:var(--mono);font-size:28px}}
.pill{{display:inline-block;font-family:var(--mono);font-size:22px;border:1px solid var(--line-strong);border-radius:999px;padding:10px 22px;margin-right:14px;background:var(--panel)}}
</style></head><body>{body}</body></html>"""

CARDS = {}
CARDS["problem"] = lambda: page(f"""<div class="wrap"><div class="eyebrow">The user (persona)</div>
<h1>Meera, 12.<br><span class="dim">Coding club, Pune.</span></h1>
<p class="lead">She can describe a rule: “coins run away from me.” She can’t write it yet. On a hard task an agent can take close to a minute (Fireworks’ own comparison: 56 s vs 12 s on Ultra-fast). By then she has stopped watching.</p></div>""")
def nexus(on=()):
    # (label, transcript-derived served-by). Counts come from the .claude-nexus session transcripts (see proof/nexus-log.md).
    rows = [("HTTP API tests", "Ultra-fast DeepSeek, 6 responses"),
            ("Designed interface", "Ultra-fast DeepSeek, 62 responses"),
            ("Client patch-loop tests", "Ultra-fast DeepSeek, 10 responses"),
            ("Interface v2: one-screen stage, touch, auto-demo", "Ultra-fast DeepSeek 51, glm-5p3 5"),
            ("Change probe, rules in effect, polish", "Ultra-fast DeepSeek 25, glm-5p3 20"),
            ("Safety-net chip, earlier-rule check", "Ultra-fast DeepSeek, 43 responses")]
    body = "".join(f"<tr class='{'on' if i+1 in on else ''}'><td class='n'>{i+1}</td><td>{html.escape(a)}</td><td class='m'>{html.escape(b)}</td></tr>" for i, (a, b) in enumerate(rows))
    return page(f"""<div class="wrap" style="justify-content:flex-start;padding-top:56px"><div class="eyebrow">proof/nexus-log.md, one row per task</div>
<h1 style="font-size:76px">Built with Claude Code through Nexus.</h1>
<p class="lead" style="font-size:27px;margin:14px 0 22px">Before routing: engine, sandbox, sim gate, proxy, first client. After: the six tasks below, each with the model that served it.</p>
<table><tr><th>#</th><th>Task Nexus wrote</th><th>Served by</th></tr>{body}</table></div>""")
CARDS["nexus"] = nexus
CARDS["nexus-ui"] = lambda: nexus((2, 4)); CARDS["nexus-check"] = lambda: nexus((5,)); CARDS["nexus-tests"] = lambda: nexus((1, 3))
CARDS["favorite"] = lambda: page("""<div class="wrap"><div class="eyebrow">Fireworks Nexus</div>
<h1>My favorite feature<br>about Fireworks Nexus is<br><span style="color:var(--accent)">Auto.</span></h1>
<p class="lead" style="font-size:32px;color:var(--ink);margin-top:44px">I didn’t have to choose a model.</p>
<div style="margin-top:26px;border:1px solid var(--line-strong);border-radius:18px;background:var(--panel);padding:26px 34px;max-width:1240px">
<div class="eyebrow" style="margin-bottom:12px">Example from this build · “coins run away from me”</div>
<div style="font-family:var(--mono);font-size:28px;line-height:1.5">deepseek-v4p1-flash-1017-ultrafast<br>model 786 ms · end to end 1,429 ms · sim 13/13 · picked by Auto</div></div></div>""")
CARDS["end"] = lambda: page(f"""<div class="wrap" style="align-items:flex-start"><div style="display:flex;align-items:center;gap:22px;margin-bottom:40px">{mark.replace('<svg','<svg class="mark"',1)}<span style="font-family:var(--display);font-size:64px;letter-spacing:-.03em">Palat</span></div>
<h1>Say a rule.<br><span class="dim">The game rewrites itself.</span></h1>
<p style="margin-top:50px"><span class="pill">palat.onrender.com</span><span class="pill">github.com/ritesh59697/palat</span><span class="pill">Verify in 2 minutes</span></p></div>""")

with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={"width": 1920, "height": 1080})
    for name, fn in CARDS.items():
        path = os.path.join(HERE, "work", f"card-{name}.html"); open(path, "w", encoding="utf-8").write(fn())
        pg.goto("file://" + path); pg.wait_for_timeout(400); pg.evaluate("document.fonts.ready"); pg.wait_for_timeout(300)
        pg.screenshot(path=os.path.join(HERE, "work", f"card-{name}.png")); print("card", name)
    b.close()
