#!/usr/bin/env python3
"""Render a strip of one coin mid-flip as grayscale shading, original art for the hero.
Output goes through ~/Claude projects/_design/tools/dither.py (halftone) in the brand colours."""
import math, sys
import numpy as np
from PIL import Image

W, H = int(sys.argv[2]) if len(sys.argv) > 2 else 1600, int(sys.argv[3]) if len(sys.argv) > 3 else 1000
out = sys.argv[1]
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
img = np.full((H, W), 1.0, np.float32)           # 1 = paper
light = np.array([-0.55, -0.7, 0.45]); light /= np.linalg.norm(light)

def coin(cx, cy, R, ang):
    """Shade a coin of radius R tilted `ang` radians about the vertical axis."""
    global img
    c, s = math.cos(ang), math.sin(ang)
    thick = R * 0.16
    # face ellipse: x scaled by |cos|
    ex = (xx - cx) / max(abs(c) * R, 1e-3)
    ey = (yy - cy) / R
    r2 = ex * ex + ey * ey
    face = r2 <= 1.0
    # rim (extruded side): face shifted along x by thickness*sin
    sh = thick * s
    ex2 = (xx - cx - sh) / max(abs(c) * R, 1e-3)
    back = (ex2 * ex2 + ey * ey) <= 1.0
    rimmask = (back | face) & ~face if False else None
    # side band = union of ellipses swept between face and shifted face
    sweep = np.zeros_like(face)
    for t in np.linspace(0, 1, 14):
        e3 = (xx - cx - sh * t) / max(abs(c) * R, 1e-3)
        sweep |= (e3 * e3 + ey * ey) <= 1.0
    side = sweep & ~face
    # side shading: reeded edge stripes
    stripes = 0.55 + 0.25 * np.sin((yy - cy) / R * 70)
    img = np.where(side, np.clip(stripes * 0.75, 0, 1), img)
    # face normal tilted; shading from dot with light
    nz = c if c != 0 else 1e-3
    n = np.array([s, 0, abs(c)]) if c >= 0 else np.array([-s, 0, abs(c)])
    base = float(np.clip(np.dot(n / np.linalg.norm(n), light), 0.15, 1)) * 0.55 + 0.4
    rr = np.sqrt(np.clip(r2, 0, 1))
    shade = base * (0.82 + 0.5 * (-ex * light[0] - ey * light[1]) * 0.5) + 0.06 * (ey < -0.2)
    ring = (np.abs(rr - 0.86) < 0.025) | (np.abs(rr - 0.62) < 0.012)
    dia = (np.abs(ex) + np.abs(ey)) < 0.34                       # embossed diamond
    tone = np.where(ring, shade * 0.5, shade)
    tone = np.where(dia, shade * 0.62 + 0.18 * (ey < 0), tone)
    tone = np.where(rr > 0.94, shade * 0.5, tone)                # outer lip
    img = np.where(face, np.clip(tone, 0, 1), img)

# flip strip along a parabolic arc
trio = len(sys.argv) > 4 and sys.argv[4] == 'trio'
steps = [(0.17, 0.62, 0.35), (0.50, 0.34, 1.45), (0.83, 0.60, 2.55)] if trio else [(0.12, 0.62, 0.0), (0.29, 0.40, 0.55), (0.48, 0.26, 1.35), (0.67, 0.38, 2.1), (0.84, 0.60, 2.75)]
for fx, fy, a in steps:
    coin(fx * W, fy * H, H * (0.30 if trio else 0.17), a)
# soft contact shadow ellipses
Image.fromarray((np.clip(img, 0, 1) * 255).astype(np.uint8)).save(out)
