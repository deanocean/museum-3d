"""
The plum grove behind the island, traced from Hiroshige's *Plum Park in Kameido* (public domain):
the band of trees beyond the old plum, grey twigs and small white flowers with red buds over a pale
evening mist (Dean 12/18: the garden was too far from the print; it stands at Fuji's foot).

  /opt/bpyenv/bin/python scripts/ukiyo-art/trace_plum.py

Writes public/textures/ukiyo/grove-{a,b}.png: two stretches of the band, each a card's picture.
The mist the trees stand in is kept opaque at the foot (a cream that is the room's horizon colour at
the plum station, so it runs into the sky and Fuji's misted foot); higher up only the trees are
kept, flowers filled, the sky between them cut away. Coordinates are in the print read 700 wide.
"""
import os

import cv2
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

SRC = os.path.join("public", "paintings", "plum-kameido@full.jpg")
OUT = os.path.join("public", "textures", "ukiyo")
os.makedirs(OUT, exist_ok=True)

img = np.asarray(Image.open(SRC).convert("RGB"))
H, W = img.shape[:2]
S = W / 700.0
MIST = np.array([243, 234, 212], np.float32)  # the plum station's horizon colour (rooms/ukiyo.ts)


def cut(name, x0, y0, x1, y1, mist_from=0.6, flip=False):
    X0, Y0, X1, Y1 = int(x0 * S), int(y0 * S), int(x1 * S), int(y1 * S)
    c = img[Y0:Y1, X0:X1].astype(np.float32)
    h, w = c.shape[:2]
    lum = c @ np.array([0.3, 0.59, 0.11], np.float32)
    # The paper behind the trees: its colour row by row (the sky's wash runs top to bottom).
    bright = lum > np.percentile(lum, 55)
    paper = np.array([np.median(c[r][bright[r]], 0) if bright[r].sum() > 20 else MIST for r in range(h)], np.float32)
    plum = paper @ np.array([0.3, 0.59, 0.11], np.float32)
    # What is drawn: darker than the paper (twigs, trunks, outlines, buds), and the flowers inside their outlines.
    ink = (plum[:, None] - lum) > 22
    ink = cv2.morphologyEx(ink.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8)).astype(bool)
    # Fill only the small closed shapes (the flowers), not the sky that crossing twigs close round.
    holes, n = ndi.label(ndi.binary_fill_holes(ink) & ~ink)
    sizes = ndi.sum(np.ones_like(holes), holes, index=np.arange(1, n + 1))
    small = np.isin(holes, np.nonzero(sizes < (9 * S) ** 2)[0] + 1)
    drawn = small | cv2.dilate(ink.astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool)
    # Mist: opaque at the foot, fading out up the band, its top edge wandering (so the cards'
    # mists don't line up into one level line) and its sides drawn in (so no card shows a square end).
    rng = np.random.default_rng(len(name) * 7 + x0)
    t = np.linspace(0, 1, h)[:, None]
    xs = np.linspace(0, 1, w)[None, :]
    wander = sum(rng.uniform(0.02, 0.05) * np.sin(2 * np.pi * (k * xs + rng.uniform())) for k in (1, 2, 3, 5))
    side = np.clip(np.minimum(xs, 1 - xs) / 0.16, 0, 1)
    mist = np.clip((t - mist_from - wander) / 0.18, 0, 1) * np.clip(side * 1.6, 0, 1)
    # The trees thin out toward the card's sides, so twigs end before its edge does.
    keep_tree = np.clip(np.minimum(xs, 1 - xs) / 0.06, 0, 1)
    tree = cv2.GaussianBlur(drawn.astype(np.float32), (0, 0), 0.7) * keep_tree
    alpha = np.maximum(tree, mist)
    # The paper itself goes to the room's mist colour, so the card's ground is the sky's.
    shift = MIST - paper
    col = np.clip(c + shift[:, None, :] * np.clip((lum - plum[:, None] + 40) / 40, 0, 1)[..., None], 0, 255)
    out = np.dstack([col, alpha * 255]).astype(np.uint8)
    if flip:
        out = out[:, ::-1]
    Image.fromarray(out, "RGBA").save(os.path.join(OUT, f"{name}.png"), optimize=True)
    print(f"  {name}: {w}×{h}")


# Two stretches of the grove to the left of the old trunk, above the fence and its blossom-viewers.
cut("grove-a", 58, 450, 162, 576)
cut("grove-b", 150, 456, 268, 576)
