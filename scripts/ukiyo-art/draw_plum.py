"""
The plum garden's painted things, drawn after Hiroshige's *Plum Park in Kameido*: every line
is a brush-shaped ink stroke, every flower a paper-white cup with its outline, as in the print.
(They were first cut out of the print itself: at a metre's distance its scan is all paper grain
and broken twigs, so the trees are redrawn here in its manner.)

  /opt/bpyenv/bin/python scripts/ukiyo-art/draw_plum.py

Writes public/textures/ukiyo/
  blossom.png      four sprites side by side: flower full face, flower from the side, half-open bud, red bud
  grove-{1,2,3}.png   three trees of the grove beyond the fence, clear round them (the page lays the mist)
"""
import math
import os
import random

import numpy as np
from PIL import Image, ImageDraw

OUT = os.path.join("public", "textures", "ukiyo")
os.makedirs(OUT, exist_ok=True)

INK = (58, 52, 50)
BARK = (112, 105, 98)
PAPER = (250, 245, 232)
BUD = (150, 58, 48)
GREEN = (178, 182, 96)
SS = 3  # drawn this many times larger, then brought down


def bleed(img):
    """Give clear pixels the colour of what stands nearest, so no pale or dark fringe shows when the picture is filtered."""
    a = np.asarray(img).astype(np.float32)
    alpha = a[..., 3:] / 255
    rgb = a[..., :3] * alpha
    out, done = a[..., :3].copy(), a[..., 3] > 0
    h, w = done.shape
    # Averages over ever wider blocks; each clear pixel takes the narrowest that holds any paint.
    n = 2
    while not done.all() and n <= max(h, w) * 2:
        ph, pw = -h % n, -w % n
        pad = lambda m: np.pad(m, ((0, ph), (0, pw), (0, 0))).reshape((h + ph) // n, n, (w + pw) // n, n, -1).sum((1, 3))
        c, k = pad(rgb), pad(alpha)
        up = lambda m: m.repeat(n, 0).repeat(n, 1)[:h, :w]
        fill = ~done & (up(k)[..., 0] > 0)
        out[fill] = up(c / np.maximum(k, 1e-6))[fill]
        done |= fill
        n *= 2
    a[..., :3] = out
    return Image.fromarray(a.round().clip(0, 255).astype(np.uint8), "RGBA")


# ---- flowers --------------------------------------------------------------------------------


def petal(cx, cy, r, a, wide=0.62, n=26):
    """A round petal standing out from (cx, cy) toward angle a."""
    pts = []
    for i in range(n):
        t = 2 * math.pi * i / n
        x = r * 0.56 + math.cos(t) * r * 0.46
        y = math.sin(t) * r * wide * (0.82 + 0.18 * math.cos(t))
        pts.append((cx + x * math.cos(a) - y * math.sin(a), cy + x * math.sin(a) + y * math.cos(a)))
    return pts


def blossom_sheet(cell=256):
    S = cell * SS
    sheet = Image.new("RGBA", (S * 4, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(sheet)
    line = int(S * 0.02)

    def shape(pts, fill):
        d.polygon(pts, fill=fill + (255,))
        d.line(pts + pts[:2], fill=INK + (255,), width=line, joint="curve")

    # Full face: five overlapping cups, stamens fanning from a green heart.
    c = (S * 0.5, S * 0.5)
    R = S * 0.45
    for k in (0, 2, 4, 1, 3):
        shape(petal(*c, R, math.radians(-90 + 72 * k + 4), 0.6), PAPER)
    rnd = random.Random(3)
    for k in range(17):
        a = 2 * math.pi * k / 17 + rnd.uniform(-0.1, 0.1)
        rr = R * rnd.uniform(0.3, 0.46)
        e = (c[0] + math.cos(a) * rr, c[1] + math.sin(a) * rr)
        d.line([c, e], fill=GREEN + (255,), width=int(line * 0.6))
        d.ellipse([e[0] - line * 0.7, e[1] - line * 0.7, e[0] + line * 0.7, e[1] + line * 0.7], fill=(150, 128, 60, 255))
    d.ellipse([c[0] - R * 0.1, c[1] - R * 0.1, c[0] + R * 0.1, c[1] + R * 0.1], fill=GREEN + (255,))

    # From the side: a cup of three petals over a dark red calyx.
    c = (S * 1.5, S * 0.74)
    for a, r in ((-150, 0.4), (-30, 0.4), (-118, 0.5), (-62, 0.5), (-90, 0.54)):
        shape(petal(*c, S * r, math.radians(a), 0.5), PAPER)
    for a in (-160, -125, -90, -55, -20):
        q = petal(*c, S * 0.17, math.radians(a), 0.5)
        d.polygon(q, fill=BUD + (255,))
        d.line(q + q[:2], fill=INK + (255,), width=int(line * 0.7))
    # Half open: a round white bud in its calyx.
    c = (S * 2.5, S * 0.5)
    r = S * 0.27
    ring = [(c[0] + math.cos(2 * math.pi * i / 40) * r, c[1] - S * 0.06 + math.sin(2 * math.pi * i / 40) * r) for i in range(40)]
    shape(ring, PAPER)
    d.arc([c[0] - r * 0.9, c[1] - S * 0.06 - r * 1.2, c[0] + r * 0.4, c[1] - S * 0.06 + r * 0.8], -10, 100, fill=INK + (255,), width=int(line * 0.8))
    for a in (40, 90, 140):
        q = petal(c[0], c[1] + r * 0.95, S * 0.17, math.radians(a - 180), 0.55)
        d.polygon(q, fill=BUD + (255,))
        d.line(q + q[:2], fill=INK + (255,), width=int(line * 0.7))
    # A red bud, small and shut.
    c = (S * 3.5, S * 0.5)
    q = [(c[0] + math.cos(2 * math.pi * i / 30) * S * 0.2, c[1] + math.sin(2 * math.pi * i / 30) * S * 0.25) for i in range(30)]
    shape(q, BUD)
    img = sheet.resize((cell * 4, cell), Image.LANCZOS)
    img = bleed(img)
    img.save(os.path.join(OUT, "blossom.png"))
    print("  blossom.png", img.size)


# ---- the grove ------------------------------------------------------------------------------


def stroke(d, pts, widths, colour):
    """A brush stroke: the outline of a line whose width changes along it, with round joints."""
    for (x0, y0), (x1, y1), w0, w1 in zip(pts, pts[1:], widths, widths[1:]):
        L = math.hypot(x1 - x0, y1 - y0) or 1
        nx, ny = -(y1 - y0) / L, (x1 - x0) / L
        d.polygon([(x0 + nx * w0 / 2, y0 + ny * w0 / 2), (x1 + nx * w1 / 2, y1 + ny * w1 / 2), (x1 - nx * w1 / 2, y1 - ny * w1 / 2), (x0 - nx * w0 / 2, y0 - ny * w0 / 2)], fill=colour)
        d.ellipse([x1 - w1 / 2, y1 - w1 / 2, x1 + w1 / 2, y1 + w1 / 2], fill=colour)


def grove_tree(name, seed, w=1152, h=1024):
    """An old, low tree: a bent trunk, elbows, and a thicket of straight shoots standing up out of it."""
    r = random.Random(seed)
    S = SS
    img = Image.new("RGBA", (w * S, h * S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    u = h * S / 100.0  # a hundredth of the height
    cx = w * S / 2
    limbs, shoots = [], []

    def limb(p, a, L, width, depth):
        pts, ws = [p], [width]
        n = max(4, int(L / (5.5 * u)))
        lean = a
        for i in range(n):
            # Straight a while, then an elbow back across the way it leans.
            if r.random() < 0.6:
                a = lean + r.uniform(-0.75, 0.75)
            p = (p[0] + math.cos(a) * L / n, p[1] + math.sin(a) * L / n)
            pts.append(p)
            ws.append(width * (1 - 0.6 * (i + 1) / n))
        limbs.append((pts, ws))
        if depth > 0:
            first = max(1, n // 2) if depth == 3 else 1
            side = r.choice((-1, 1))
            for k in range(first, len(pts)):
                if depth == 3 or r.random() < 0.6:
                    limb(pts[k], -math.pi / 2 + side * r.uniform(0.6, 1.3), L * r.uniform(0.6, 0.85), ws[k] * 0.66, depth - 1)
                    side = -side
        if depth < 3:
            for k in range(1, len(pts)):
                for _ in range(r.choice((0, 1, 1, 2))):
                    a2 = -math.pi / 2 + r.uniform(-0.6, 0.6)
                    shoots.append((pts[k], a2, r.uniform(9, 30) * u, max(0.34 * u, min(ws[k] * 0.4, 0.62 * u))))

    base = (cx + r.uniform(-4, 4) * u, 101 * u)
    limb(base, -math.pi / 2 + r.choice((-1, 1)) * r.uniform(0.1, 0.3), 34 * u, 6.0 * u, 3)

    ink = INK + (255,)
    flowers, buds = [], []
    # Shoots first, behind the wood; each with its side twigs, buds and flowers.
    for p, a, L, wd in shoots:
        e = (p[0] + math.cos(a) * L, p[1] + math.sin(a) * L)
        tone = tuple(int(v + (150 - v) * r.uniform(0, 0.35)) for v in INK) + (255,)
        stroke(d, [p, e], [wd, wd * 0.45], tone)
        n = int(L / (3.6 * u))
        for i in range(1, n + 1):
            t = i / (n + 0.3)
            q = (p[0] + (e[0] - p[0]) * t, p[1] + (e[1] - p[1]) * t)
            side = r.choice((-1, 1))
            b = a + side * r.uniform(0.6, 1.1)
            l2 = r.uniform(1.0, 4.2) * u
            q2 = (q[0] + math.cos(b) * l2, q[1] + math.sin(b) * l2)
            if r.random() < 0.55:
                stroke(d, [q, q2], [wd * 0.55, wd * 0.35], tone)
                (flowers if r.random() < 0.5 else buds).append(q2)
            elif r.random() < 0.35:
                buds.append(q)
        if r.random() < 0.7:
            buds.append(e)
    # The old wood: grey, its edge drawn in ink, darker down one side.
    for pts, ws in limbs:
        stroke(d, pts, [x + 0.9 * u for x in ws], ink)
    for pts, ws in limbs:
        stroke(d, pts, ws, BARK + (255,))
    for pts, ws in limbs:
        if ws[0] > 2 * u:
            off = [(x + w_ * 0.24, y) for (x, y), w_ in zip(pts, ws)]
            stroke(d, off, [w_ * 0.36 for w_ in ws], (86, 80, 76, 255))
    for x, y in buds:
        k = r.uniform(0.36, 0.55) * u
        d.ellipse([x - k, y - k, x + k, y + k], fill=BUD + (255,))
    # Flowers: small five-lobed cups, some turned aside.
    for x, y in flowers:
        R = r.uniform(1.0, 1.6) * u
        rot = r.uniform(0, 6.3)
        sq = r.uniform(0.6, 1.0)
        pts = []
        for i in range(30):
            t = 2 * math.pi * i / 30
            rr = R * (0.8 + 0.2 * abs(math.cos(2.5 * t)))
            px, py = math.cos(t) * rr, math.sin(t) * rr * sq
            pts.append((x + px * math.cos(rot) - py * math.sin(rot), y + px * math.sin(rot) + py * math.cos(rot)))
        d.polygon(pts, fill=PAPER + (255,))
        d.line(pts + pts[:2], fill=(104, 94, 86, 255), width=max(1, int(0.28 * u)), joint="curve")
        d.ellipse([x - 0.3 * u, y - 0.3 * u, x + 0.3 * u, y + 0.3 * u], fill=(170, 150, 90, 255))
    img = img.resize((w, h), Image.LANCZOS)
    img = bleed(img)
    img.save(os.path.join(OUT, f"{name}.png"))
    a = np.asarray(img)[..., 3]
    print(f"  {name}.png {img.size}, {100 * (a > 0).mean():.0f}% covered, edges {a[:, 0].max()} {a[:, -1].max()} {a[0].max()}")


blossom_sheet()
for i, seed in enumerate((11, 28, 47), 1):
    grove_tree(f"grove-{i}", seed)
