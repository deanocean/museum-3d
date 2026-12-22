#!/usr/bin/env python3
"""
The roses blowing through the west arm of the sanctuary, cut out of the painting itself (Botticelli,
Birth of Venus): petals by their pink against the pale green sky and sea, stems and leaves by their dark.

  python3 scripts/temple_roses.py      (needs Pillow, numpy, scipy)

Reads public/paintings/birth-of-venus@full.jpg; writes public/models/temple/roses.png, five tiles in a row.
"""
import numpy as np
from PIL import Image
from scipy import ndimage as nd

SRC = "public/paintings/birth-of-venus@full.jpg"
OUT = "public/models/temple/roses.png"
TILE, HALF = 256, 92
# Centres in the 4096-pixel photograph.
AT = [(1716, 800), (1206, 1370), (1443, 1312), (1757, 1322), (1375, 1024)]

im = Image.open(SRC).convert("RGB")
sheet = np.zeros((TILE, TILE * len(AT), 4), np.uint8)
for i, (x, y) in enumerate(AT):
    c = np.asarray(im.crop((x - HALF, y - HALF, x + HALF, y + HALF)).resize((TILE, TILE), Image.LANCZOS)).astype(np.float32)
    s = np.stack([nd.gaussian_filter(c[..., k], 1.0) for k in range(3)], -1)
    r, g, b = s[..., 0], s[..., 1], s[..., 2]
    # The ground's own tint, from the tile's median, so pale sky and green sea both key out.
    ground = np.median((r - g).reshape(-1))
    pink = np.clip((r - g - ground - 9) / 10, 0, 1)
    dark = np.clip((132 - (0.3 * r + 0.59 * g + 0.11 * b)) / 30, 0, 1)
    a = np.maximum(pink, dark)
    solid = nd.binary_closing(a > 0.5, iterations=2)
    solid = nd.binary_fill_holes(solid)
    lab, n = nd.label(nd.binary_dilation(solid, iterations=2))
    size = nd.sum(solid, lab, range(1, n + 1))
    mid = lab == 1 + int(np.argmax(size))
    keep = solid & mid
    a = nd.gaussian_filter(keep.astype(np.float32), 0.9)
    a = np.clip((a - 0.35) / 0.4, 0, 1)
    # Colour bled outwards past the edge, so no pale rim shows.
    idx = nd.distance_transform_edt(~nd.binary_erosion(keep, iterations=1), return_distances=False, return_indices=True)
    col = c[idx[0], idx[1]]
    t = np.dstack([col, a * 255]).clip(0, 255).astype(np.uint8)
    e = 3
    t[:e, :, 3] = t[-e:, :, 3] = 0
    t[:, :e, 3] = t[:, -e:, 3] = 0
    oy, ox = 0, i * TILE
    sheet[oy:oy + TILE, ox:ox + TILE] = t
Image.fromarray(sheet, "RGBA").save(OUT)
print("wrote", OUT)
