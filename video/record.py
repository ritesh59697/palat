#!/usr/bin/env python3
"""Record real scenes from the live site. Usage: record.py <scene> [take]. Each take is kept in video/raw/<scene>-<take>.webm + .json."""
import json, os, sys, time
from playwright.sync_api import sync_playwright

URL = os.environ["PALAT_URL"]
OUT = os.path.join(os.path.dirname(__file__), "raw")
W, H = int(os.environ["REC_W"]), int(os.environ["REC_H"])
scene, take = sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else "1"

def card_info(page):
    return page.evaluate("""() => { const c = document.querySelector('#card'); const t = c.innerText;
      return { text: t, chip: (c.querySelector('.chip')||{}).innerText||'', note: [...c.querySelectorAll('.card-note')].map(n=>n.innerText) } }""")

def wait_done(page, timeout=30000):
    page.wait_for_function("() => { const c = document.querySelector('#card .chip'); return c && /applied|rolled back/i.test(c.innerText) }", timeout=timeout)

def type_request(page, text):
    page.click("#req"); page.type("#req", text, delay=70); page.wait_for_timeout(400); page.keyboard.press("Enter")

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={"width": W, "height": H}, record_video_dir=OUT, record_video_size={"width": W, "height": H}, color_scheme="light")
    page = ctx.new_page(); t0 = time.time(); log = {"scene": scene, "take": take, "events": []}
    ev = lambda name, **k: log["events"].append({"t": round(time.time() - t0, 2), "name": name, **k})
    page.goto(URL, wait_until="networkidle"); page.wait_for_timeout(1500); ev("loaded")
    if scene == "open":
        page.keyboard.down("ArrowRight"); page.wait_for_timeout(900); page.keyboard.press("Space"); page.wait_for_timeout(500); page.keyboard.press("Space"); page.wait_for_timeout(600); page.keyboard.up("ArrowRight"); page.wait_for_timeout(1500)
    elif scene in ("coins", "spikes"):
        text = {"coins": "coins run away from me", "spikes": "spikes turn into springs"}[scene]
        page.wait_for_timeout(800); ev("typing", text=text); type_request(page, text); ev("submitted"); wait_done(page); ev("done", **card_info(page))
        page.wait_for_timeout(int(os.environ.get("REC_TAIL","5500"))); ev("after", **card_info(page))
    elif scene == "safety":
        # the player keeps patrolling and jumping the whole time, so "the game never stopped" is visible
        state = {"dir": "ArrowRight", "last": 0.0}
        def play_tick(page):
            now = time.time()
            if now - state["last"] > 0.65:
                page.keyboard.press("Space"); state["last"] = now
            if int(now * 10) % 24 == 0:
                page.keyboard.up(state["dir"]); state["dir"] = "ArrowLeft" if state["dir"] == "ArrowRight" else "ArrowRight"; page.keyboard.down(state["dir"])
        page.keyboard.down(state["dir"]); clicked = False; t_click = time.time() + 2.6
        while True:
            play_tick(page); page.wait_for_timeout(120)
            if not clicked and time.time() >= t_click:
                page.click("text=Test the safety net"); ev("submitted"); clicked = True
            if clicked and page.evaluate("() => { const c = document.querySelector('#card .chip'); return !!c && /applied|rolled back/i.test(c.innerText) }"): break
        ev("done", **card_info(page)); end = time.time() + int(os.environ.get("REC_TAIL","3500"))/1000
        while time.time() < end: play_tick(page); page.wait_for_timeout(120)
        page.keyboard.up(state["dir"])
    elif scene == "measured":
        page.evaluate("document.documentElement.style.scrollBehavior='auto'"); page.evaluate("document.querySelector('#measured').scrollIntoView()"); page.wait_for_timeout(2500)
        ev("measured", text=page.evaluate("document.querySelector('#measured').innerText"))
        page.mouse.wheel(0, 380); page.wait_for_timeout(2500)
    ctx.close(); b.close()
vid = [f for f in os.listdir(OUT) if f.endswith(".webm")]
newest = max((os.path.join(OUT, f) for f in vid), key=os.path.getmtime)
os.replace(newest, os.path.join(OUT, f"{scene}-{take}.webm"))
json.dump(log, open(os.path.join(OUT, f"{scene}-{take}.json"), "w"), indent=1)
print(scene, take, "ok")
