#!/usr/bin/env python3
"""
Cuts The Milkmaid into the layers its painted world is built from:

  public/worlds/milkmaid/figure.png   the maid (with jug and milk) on transparency
  public/worlds/milkmaid/plate.jpg    the painting with the maid painted out of the
                                      wall and floor behind her (a "clean plate")

The figure is found with GrabCut, seeded by hand-placed strokes below; the hole
she leaves is filled row by row from the wall on either side, with the wall's
own grain copied in so the fill does not read as a smear.

Run from the repo root after the painting is fetched:
  pip install opencv-python-headless numpy
  python3 scripts/worlds/milkmaid_layers.py
"""
import os
import cv2
import numpy as np

SRC = 'public/paintings/milkmaid@full.jpg'
OUT = 'public/worlds/milkmaid'

img = cv2.imread(SRC)
H, W = img.shape[:2]
# Seeds are written for the 1827 x 2048 room image; scale to this file.
k = W / 1827.0
P = lambda pts: (np.array(pts, np.float32) * k).astype(np.int32)

mask = np.full((H, W), cv2.GC_BGD, np.uint8)
# Probably the figure: a generous outline around cap, body, arms, jug and skirt.
cv2.fillPoly(mask, [P([(860, 300), (1240, 300), (1250, 620), (1330, 760), (1340, 1060), (1300, 1180),
                       (1345, 1500), (1345, 2048), (960, 2048), (930, 1420), (760, 1300),
                       (690, 1160), (520, 1160), (515, 980), (640, 900), (760, 820), (850, 620)])], cv2.GC_PR_FGD)
# Surely the figure: strokes well inside cap, face, bodice, apron, skirt, arms and jug.
for poly in ([(990, 400), (1160, 380), (1170, 560), (1000, 600)],
             [(915, 470), (955, 470), (955, 570), (915, 570)],
             [(960, 720), (1210, 720), (1230, 990), (930, 990)],
             [(840, 1040), (1230, 1040), (1280, 1600), (1010, 1600)],
             [(1080, 1650), (1290, 1650), (1290, 2040), (1100, 2040)],
             [(570, 1010), (670, 1010), (690, 1140), (580, 1140)],
             [(745, 880), (820, 870), (830, 960), (750, 960)],
             # The white cap and collar read like the wall to GrabCut: mark them outright.
             [(970, 400), (1170, 385), (1175, 440), (975, 450)],
             [(1190, 420), (1230, 430), (1245, 620), (1205, 630)],
             [(940, 650), (1060, 650), (1060, 720), (940, 720)],
             [(1275, 840), (1310, 840), (1312, 1050), (1280, 1050)],
             [(1010, 352), (1140, 345), (1150, 392), (1010, 402)]):
    cv2.fillPoly(mask, [P(poly)], cv2.GC_FGD)
# Surely not: the wall to her right and left, and the table in front of her.
for poly in ([(1380, 300), (1827, 300), (1827, 1600), (1380, 1600)],
             [(700, 300), (840, 300), (840, 700), (700, 700)],
             [(0, 1560), (900, 1560), (900, 2048), (0, 2048)]):
    cv2.fillPoly(mask, [P(poly)], cv2.GC_BGD)

bgd = np.zeros((1, 65), np.float64)
fgd = np.zeros((1, 65), np.float64)
cv2.grabCut(img, mask, None, bgd, fgd, 6, cv2.GC_INIT_WITH_MASK)
fg = np.where((mask == cv2.GC_FGD) | (mask == cv2.GC_PR_FGD), 255, 0).astype(np.uint8)
# Keep the largest piece and close small holes.
n, labels, stats, _ = cv2.connectedComponentsWithStats(fg)
if n > 1:
    biggest = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
    fg = np.where(labels == biggest, 255, 0).astype(np.uint8)
fg = cv2.morphologyEx(fg, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
# Below the table top the figure stands behind the table; let it run straight down so no gap opens.
alpha = cv2.GaussianBlur(fg, (0, 0), 1.2 * k)

os.makedirs(OUT, exist_ok=True)
rgba = np.dstack([img, alpha])
# Clear the colour where nothing shows: it cuts the file from ~34 MB to ~7 MB.
rgba[alpha == 0, :3] = 0
cv2.imwrite(f'{OUT}/figure.png', rgba, [cv2.IMWRITE_PNG_COMPRESSION, 9])

# Clean plate. Only the back wall, its tiles and the floor are drawn from it
# (everything nearer uses the painting itself), so only those are rebuilt:
# each as a smooth fit of its own visible colour, plus grain copied from it.
hole = cv2.dilate(fg, np.ones((int(27 * k), int(27 * k)), np.uint8)) > 0
src = img.astype(np.float32)
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
X, Y = xx / W, yy / H

def fit_fill(region, sample, degree=2):
    """Least-squares polynomial of colour over `sample` pixels, evaluated over `region`."""
    terms = lambda x, y: np.stack([x ** i * y ** j for i in range(degree + 1) for j in range(degree + 1 - i)], -1)
    A = terms(X[sample], Y[sample])
    coef, *_ = np.linalg.lstsq(A, src[sample], rcond=None)
    out = np.zeros_like(src)
    out[region] = terms(X[region], Y[region]) @ coef
    return out

def grain_of(y0, y1, x0, x1, sigma):
    patch = src[int(y0 * k):int(y1 * k), int(x0 * k):int(x1 * k)]
    g = patch - cv2.GaussianBlur(patch, (0, 0), sigma * k)
    gh, gw = g.shape[:2]
    return g[np.arange(H)[:, None] % gh, np.arange(W)[None, :] % gw]

WALL_BOTTOM, TILE_BOTTOM = int(1662 * k), int(1748 * k)
band = lambda a, b: (yy >= a) & (yy < b)
right_of_corner = xx > 330 * k
wall = band(0, WALL_BOTTOM) & right_of_corner
floor = band(TILE_BOTTOM, H) & right_of_corner
warmer = (xx > 1400 * k) & (xx < 1690 * k) & (yy > 1715 * k) & (yy < 1915 * k)
plate = src.copy()
wall_fill = fit_fill(wall & hole, wall & ~hole & ((xx > 1330 * k) | ((xx > 560 * k) & (yy < 1150 * k)))) + grain_of(300, 1600, 1400, 1800, 5)
floor_fill = fit_fill(floor & hole, floor & ~hole & ~warmer & (xx > 1330 * k)) + grain_of(1920, 2040, 1350, 1800, 4)
# The tile skirting: its colour fitted from the tiles to the right, grain from a plain stretch of them.
tile_band = band(WALL_BOTTOM, TILE_BOTTOM) & right_of_corner
tiles = fit_fill(tile_band & hole, tile_band & ~hole & ~warmer & (xx > 1330 * k), degree=1) + grain_of(1665, 1710, 1700, 1820, 3)
for region, fill in ((wall & hole, wall_fill), (floor & hole, floor_fill), (band(WALL_BOTTOM, TILE_BOTTOM) & hole & right_of_corner, tiles)):
    plate[region] = fill[region]
plate = np.clip(plate, 0, 255)
m = cv2.GaussianBlur(hole.astype(np.float32), (0, 0), 3 * k)[..., None]
out = src * (1 - m) + plate * m
cv2.imwrite(f'{OUT}/plate.jpg', np.clip(out, 0, 255).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 90])
print('figure px', int((fg > 0).sum()), 'size', W, H)
