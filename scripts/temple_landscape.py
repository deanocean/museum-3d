#!/usr/bin/env python3
"""
The country beyond the Mona Lisa's loggia, pieced together from the painting's own: the landscape at her
left shoulder and at her right, joined behind her and carried on outwards into one wide view.

  python3 scripts/temple_landscape.py      (needs Pillow, numpy, scipy)

Reads public/paintings/mona-lisa@full.jpg; writes public/models/temple/landscape.jpg. The page maps it by
bearing (LoggiaView in themes/temple/Sky.tsx): its middle column lies straight behind her.
"""
import numpy as np
from PIL import Image
from scipy import ndimage as nd

im = np.asarray(Image.open("public/paintings/mona-lisa@full.jpg").convert("RGB")).astype(np.float32)
Y0, Y1 = 330, 1600
left = im[Y0:Y1, 24:820]
right = im[Y0:Y1, 1975:2725]
FADE = 150


def join(a, b):
    """b set to the right of a, their edges melted into each other."""
    k = np.linspace(0, 1, FADE)[None, :, None]
    k = k * k * (3 - 2 * k)
    mid = a[:, -FADE:] * (1 - k) + b[:, :FADE] * k
    return np.concatenate([a[:, :-FADE], mid, b[:, FADE:]], axis=1)


# Each side carried on by the other, turned about: no seam mirrors itself.
half_l = join(right[:, ::-1], left)
half_r = join(right, left[:, ::-1])
# Middle column = the seam behind the sitter.
w = min(half_l.shape[1], half_r.shape[1])
pano = join(half_l[:, -w:], half_r[:, :w])
# The varnish's cracks would show as a net at this size: a small median, then the finest grain only softened.
pano = np.stack([nd.median_filter(pano[..., c], size=7) for c in range(3)], -1)
pano = np.stack([nd.gaussian_filter(pano[..., c], 1.6) for c in range(3)], -1)
# The sky carried on upwards from its own top edge.
top = nd.gaussian_filter(pano[:40].mean(0), (160, 0))
sky = np.repeat(top[None], 260, 0)
k = np.linspace(0, 1, 200)[:, None, None]
pano[:200] = top[None] * (1 - k) + pano[:200] * k
pano = np.concatenate([sky, pano], 0)
out = Image.fromarray(pano.clip(0, 255).astype(np.uint8))
print(out.size, "horizon row", 260 + (300 + 2 * 390 - Y0))
out.resize((2048, round(2048 * out.height / out.width)), Image.LANCZOS).save("public/models/temple/landscape.jpg", quality=88)
