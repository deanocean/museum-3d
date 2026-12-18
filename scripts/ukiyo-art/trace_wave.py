"""
The Great Wave's painted cards, traced from Hokusai's print (public domain) and re-coloured in
flat woodblock colours (Dean 12/18: trace the original's shapes rather than draw them by program).

  /opt/bpyenv/bin/python scripts/ukiyo-art/trace_wave.py      (needs numpy, opencv, scipy, Pillow)

Reads public/paintings/great-wave@full.jpg and writes public/textures/ukiyo/wave-*.png:

  wave-main   the great wave and the far wave at the left edge, with the spray flung from its lip;
              cut off along the sea line, and filled deep blue where the front swell hides it
  wave-front  the cream swell in front (the one that echoes Fuji) and the clawed wave low at left

The sky is found by flood fill from the open sky, held back by the ink outlines; the boats (no
figures in the floating world, Dean 12/18), Fuji (the room has its own) and the cartouche are
painted out. Colours are snapped to a few flat blocks, the edges smoothed, so the card stays
crisp when large. Coordinates below are in the 1000-pixel-wide print (y down).
"""
import os

import cv2
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

SRC = os.path.join("public", "paintings", "great-wave@full.jpg")
OUT = os.path.join("public", "textures", "ukiyo")
os.makedirs(OUT, exist_ok=True)

img = np.asarray(Image.open(SRC).convert("RGB"))
H, W = img.shape[:2]
S = W / 1000.0


def poly_mask(pts, dilate=0):
    m = np.zeros((H, W), np.uint8)
    cv2.fillPoly(m, [np.array([[x * S, y * S] for x, y in pts], np.int32)], 1)
    if dilate:
        m = cv2.dilate(m, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * dilate + 1, 2 * dilate + 1)))
    return m.astype(bool)


f = img.astype(np.float32)
r, g, b = f[..., 0], f[..., 1], f[..., 2]
lum = 0.3 * r + 0.59 * g + 0.11 * b
blue = (b - r)  # the wave's blues are bluer than red; paper and cream are the other way round

# ---- what is painted out ------------------------------------------------------------------------

# The boats with their crews, Fuji, the cartouche and signature.
LEFT_BOAT = [(20, 318), (40, 322), (75, 365), (100, 392), (150, 410), (205, 430), (250, 447), (252, 470), (230, 492), (180, 490), (130, 470), (95, 440), (60, 395), (28, 345)]
BOTTOM_BOAT = [(392, 500), (410, 508), (450, 545), (500, 580), (600, 602), (700, 600), (765, 585), (790, 600), (785, 640), (700, 652), (560, 650), (470, 628), (420, 585), (398, 540)]
RIGHT_BOAT = [(548, 458), (600, 470), (700, 470), (800, 440), (880, 360), (905, 355), (910, 380), (870, 440), (790, 490), (690, 512), (600, 505), (552, 478)]
FUJI = [(575, 492), (610, 455), (632, 432), (650, 432), (672, 455), (705, 492)]
CARTOUCHE = [(0, 30), (125, 30), (125, 185), (100, 200), (60, 222), (0, 228)]
# The cream back of the wave, inside its outline: the flood leaks in between the claws at the
# crest, so this is held as foam whatever the fill finds.
BACK = [(0, 236), (60, 236), (96, 232), (122, 200), (150, 165), (176, 143), (200, 125), (225, 112), (250, 100), (275, 85),
        (300, 72), (325, 67), (350, 61), (375, 59), (400, 66), (425, 74), (448, 86), (462, 98), (478, 140), (495, 157),
        (520, 164), (540, 170), (560, 180), (575, 190), (586, 204), (570, 216), (520, 216), (470, 212), (440, 212),
        # down the hollow face, just inside it, to the sea
        (422, 212), (396, 250), (386, 280), (386, 325), (398, 370), (416, 409), (437, 445), (458, 484), (480, 520), (500, 580),
        (0, 580)]
# Right of the wave's hollow face, below the lip: the far trough and the grey sky (the room's own sea and sky show there).
TROUGH = [(432, 372), (625, 372), (625, 680), (560, 680), (480, 520), (452, 470), (436, 420)]
paint_out = poly_mask(LEFT_BOAT, 4) | poly_mask(BOTTOM_BOAT, 4) | poly_mask(RIGHT_BOAT, 4)

# ---- the sky ------------------------------------------------------------------------------------

dark = lum < 150
skyish = (blue < 8) & ~dark
sealed = skyish & ~cv2.dilate(dark.astype(np.uint8), np.ones((7, 7), np.uint8)).astype(bool)
lab, n = ndi.label(sealed)
seeds = [(900, 60), (700, 120), (500, 30), (300, 40), (760, 260), (640, 380), (520, 420), (980, 200), (60, 80)]
ids = {lab[int(y * S), int(x * S)] for x, y in seeds} - {0}
sky = np.isin(lab, list(ids))
# Grow back to the ink, then take the cartouche and Fuji into the sky too.
grow = cv2.dilate(sky.astype(np.uint8), np.ones((9, 9), np.uint8)).astype(bool)
sky = sky | (grow & ~dark & (blue < 8))
sky |= poly_mask(CARTOUCHE)
sky |= poly_mask(FUJI, 6)

# Spray: dots in the sky whiter than the paper round them.
local = cv2.medianBlur(lum.astype(np.uint8), 41).astype(np.float32)
spray = (sky | poly_mask(TROUGH)) & (lum - local > 10) & (lum > 200) & poly_mask([(380, 200), (640, 200), (720, 470), (380, 470)])
spray = cv2.morphologyEx(spray.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)).astype(bool)
sky &= ~spray
sky |= poly_mask(TROUGH) & ~spray
held = poly_mask(BACK) & sky
sky &= ~held

# ---- flat colours -------------------------------------------------------------------------------

# Paint the boats out from what surrounds them (at a quarter size; the result is snapped to the blocks anyway).
q = 4
small = cv2.resize(img, (W // q, H // q), interpolation=cv2.INTER_AREA)
hole = cv2.resize(paint_out.astype(np.uint8), (W // q, H // q), interpolation=cv2.INTER_NEAREST)
filled = cv2.inpaint(cv2.cvtColor(small, cv2.COLOR_RGB2BGR), hole, 9, cv2.INPAINT_TELEA)
filled = cv2.resize(cv2.cvtColor(filled, cv2.COLOR_BGR2RGB), (W, H), interpolation=cv2.INTER_CUBIC)
work = np.where(paint_out[..., None], filled, img)

# The blocks: ink, Prussian blue, the middle blue, the light blue, the pale foam-shadow blue, cream.
PALETTE = np.array([
    [30, 42, 72],     # ink / the deepest blue
    [36, 70, 120],    # Prussian blue
    [62, 112, 166],   # middle blue
    [138, 176, 200],  # light blue
    [190, 211, 218],  # pale foam shadow
    [240, 233, 214],  # cream foam
], np.float32)
FILL = np.array([
    [29, 40, 70],
    [30, 64, 116],
    [58, 108, 164],
    [126, 168, 199],
    [176, 202, 216],
    [243, 237, 220],
], np.uint8)


def to_lab(a):
    return cv2.cvtColor(a.astype(np.uint8)[None] if a.ndim == 2 else a.astype(np.uint8), cv2.COLOR_RGB2LAB).astype(np.float32)


wl = cv2.cvtColor(cv2.GaussianBlur(work, (0, 0), 1.2), cv2.COLOR_RGB2LAB).astype(np.float32)
pl = cv2.cvtColor(PALETTE.astype(np.uint8)[None], cv2.COLOR_RGB2LAB).astype(np.float32)[0]
d = ((wl[..., None, :] - pl[None, None]) ** 2 * np.array([1.0, 1.4, 1.4], np.float32)).sum(-1)
label = d.argmin(-1)
label[spray | held] = 5
# Smooth the blocks' edges: blur each block's coverage and take the strongest.
cover = np.stack([cv2.GaussianBlur((label == k).astype(np.float32), (0, 0), 1.6) for k in range(len(PALETTE))], -1)
label = cover.argmax(-1)
alpha = cv2.GaussianBlur((~sky).astype(np.float32), (0, 0), 1.4)
rgb = FILL[label]

# ---- the cards ----------------------------------------------------------------------------------

# The front swell: its outline from the left edge, up over its cream peak, down its right flank to the sea.
FRONT = [(0, 507), (60, 507), (120, 506), (165, 501), (185, 493), (210, 471), (240, 453), (270, 438), (300, 415), (318, 398), (345, 377), (375, 391), (411, 429), (450, 480), (492, 540), (528, 594), (558, 639), (560, 672), (0, 672)]
front = poly_mask(FRONT)
EXTEND_MAIN = 300  # the back carried on to the left, past the print's edge
EXTEND_FRONT = 180
SEA_MAIN = 572  # where the sea meets the main card (22 m off, eye 2.2 m above the water)


def write(name, x0, y0, x1, y1, keep, fill_deep=None, extend=0, top=None, exclude=None, band=0, deep_top=None, spray_only=False):
    """Cut a card. `extend` print units more on the left: a back that falls from `top` (where the
    wave meets the print's edge) to the sea, inked, so the card's left end is a wave and not a cut."""
    a = (alpha * keep).clip(0, 1)
    c = rgb.copy()
    if fill_deep is not None:
        c[fill_deep] = FILL[1]
        a = np.maximum(a, fill_deep.astype(np.float32))
    if exclude is not None:
        a = a * (1 - exclude)
    X0, Y0, X1, Y1 = int(x0 * S), int(y0 * S), int(x1 * S), int(y1 * S)
    out = np.dstack([c, (a * 255).astype(np.uint8)])[Y0:Y1, X0:X1]
    if extend:
        # Painted, not copied: the back's cream under its outline, the far wave's blue band just
        # under the line (where the print has one), the body's deep blue rising from the sea.
        E = int(extend * S)
        h = out.shape[0]
        u = np.linspace(0, 1, E)[None, :]  # 0 far left .. 1 at the print's edge
        rows = np.arange(h)[:, None].astype(np.float32)
        sea, tp = (y1 - y0) * S, (top - y0) * S
        yc = tp + (sea - tp) * (0.5 + 0.5 * np.cos(np.pi * u))
        d = rows - yc
        strip = np.zeros((h, E, 4), np.uint8)
        strip[..., :3] = FILL[5]
        if band:
            bw = band * S * (0.35 + 0.65 * u)
            strip[(d > 3) & (d < bw)] = (*FILL[1], 0)
            strip[(d > bw * 0.55) & (d < bw)] = (*FILL[2], 0)
        if deep_top is not None:
            dt = (deep_top - y0) * S + (yc - tp) * 0.85
            strip[(rows > dt - 14 * S) & (rows <= dt)] = (*FILL[4], 0)
            strip[rows > dt] = (*FILL[1], 0)
        strip[..., 3] = (np.clip(d / 2.0 + 0.5, 0, 1) * 255).astype(np.uint8)
        line = np.clip(1.0 - np.abs(d - 1.5) / 2.6, 0, 1) * (rows < sea - 4)
        for k in range(3):
            strip[..., k] = (strip[..., k] * (1 - line) + INK_RGB[k] * line).astype(np.uint8)
        strip[..., 3] = np.maximum(strip[..., 3], (line * 255).astype(np.uint8))
        if spray_only:
            strip[..., 3] = 0
        out = np.concatenate([strip, out], 1)
    Image.fromarray(out, "RGBA").save(os.path.join(OUT, f"{name}.png"), optimize=True)
    print(f"  {name}: {out.shape[1]}×{out.shape[0]}")


INK_RGB = (36, 52, 90)
yy, xx = np.mgrid[0:H, 0:W]
# Main: everything but the front swell, as far as the sea line; behind the front swell, deep blue
# (below the sea line round the wave's foot, too, where the trough was). The spray goes on a
# card of its own (drawn without depth, so the ink pass rings no fleck of it).
main_keep = (~front).astype(np.float32)
behind = front & (xx < 600 * S) & ~sky
behind |= front & (yy > 470 * S) & (xx < 600 * S)
spray_f = cv2.GaussianBlur(spray.astype(np.float32), (0, 0), 1.0)
write("wave-main", 0, 40, 610, SEA_MAIN, main_keep, fill_deep=behind, extend=EXTEND_MAIN, top=236, band=38, deep_top=505, exclude=spray_f * (~poly_mask(BACK)))
rgb_keep = rgb
rgb = np.where(spray[..., None], FILL[5], rgb)
alpha_keep = alpha
alpha = spray_f
write("wave-spray", 0, 40, 610, SEA_MAIN, np.ones((H, W), np.float32), extend=EXTEND_MAIN, top=SEA_MAIN, spray_only=True)
rgb, alpha = rgb_keep, alpha_keep
write("wave-front", 0, 360, 600, 672, front.astype(np.float32), extend=EXTEND_FRONT, top=508, deep_top=540)
