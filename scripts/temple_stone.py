"""
The sanctuary's stones and ceiling pictures, made from sources in the repository into public/models/temple/:

  slabs.jpg   floor slabs cut from Poly Haven's floor_tiles_06 (CC0): 4 x 2 light over 4 x 2 dark
  verde.jpg   one dark veined slab toned to verde antico, for the wall panels (mirrored edge to edge)
  rosso.jpg   another, toned to a dusty violet-rose
  stone.jpg   one clean pale slab, for mouldings and smooth stone (mirrored edge to edge), its mean a middle grey
  medal.jpg   the round slab on the topmost step: a disc of the green in a wreath of pale wedges
  fresco.jpg  the ceiling pictures on one sheet: Raphael's loggia of Psyche (the wedding feast, the council
              of the gods, in their woven borders) and the four roundels of the Stanza della Segnatura

  python scripts/temple_stone.py
"""
import numpy as np
from PIL import Image, ImageEnhance, ImageFilter

Image.MAX_IMAGE_PIXELS = None
OUT = "public/models/temple/"
T = Image.open("public/textures/floor_tiles_06/diff.jpg").convert("RGB")
# Slab edges in the scan (2048 px, 4 x 4 slabs, the first row and column cut by the edge): interiors only.
X = [14, 524, 1036, 1550]
Y = [374, 884, 1396]
N = 480


def slab(c, r):
    return T.crop((X[c] + 12, Y[r] + 12, X[c] + 12 + N, Y[r] + 12 + N))


def tone(im, mean, contrast, tint=0.0):
    """The slab brought to a mean colour (sRGB 0..1), its own variation kept and scaled; tint: share of its own hue kept."""
    a = np.asarray(im).astype(np.float32) / 255
    d = a - a.mean(axis=(0, 1))
    grey = d.mean(axis=2, keepdims=True)
    v = grey + (d - grey) * tint
    out = np.array(mean) + v * contrast
    return Image.fromarray((np.clip(out, 0, 1) * 255).astype(np.uint8))


light, dark = [], []
for r in range(3):
    for c in range(4):
        (dark if (r + c) % 2 == 0 else light).append(slab(c, r))
light = light[:6] + [light[1].transpose(Image.ROTATE_90), light[3].transpose(Image.ROTATE_270)]
dark = dark[:6] + [dark[2].transpose(Image.ROTATE_90), dark[4].transpose(Image.ROTATE_270)]
sheet = Image.new("RGB", (2048, 2048))
rng = np.random.default_rng(5)
for i, im in enumerate(light + dark):
    k = float(rng.uniform(-0.018, 0.018))
    warm = float(rng.uniform(-0.01, 0.01))
    if i < 8:
        im = tone(im, (0.80 + k + warm, 0.772 + k, 0.722 + k - warm), 0.62, 0.8)
    else:
        im = tone(im, (0.375 + k, 0.375 + k, 0.36 + k), 0.8, 0.9)
    sheet.paste(im.resize((512, 512), Image.LANCZOS), (512 * (i % 4), 512 * (i // 4)))
sheet.save(OUT + "slabs.jpg", quality=88, subsampling=0)

tone(slab(1, 0), (0.70, 0.70, 0.70), 0.9, 0.5).resize((1024, 1024), Image.LANCZOS).save(OUT + "stone.jpg", quality=88)



def quilt(tiles, size, block, over, seed):
    """One large sheet sewn out of small scans (image quilting): blocks chosen to match, joined along the seam that shows least."""
    rnd = np.random.default_rng(seed)
    src = [np.asarray(t).astype(np.float32) for t in tiles]
    step = block - over
    n = (size - over + step - 1) // step
    full = n * step + over
    out = np.zeros((full, full, 3), np.float32)

    def seam(e):
        """Least-cost path down an overlap: per row, the column where the new block takes over."""
        c = e.copy()
        for y in range(1, len(c)):
            p = np.pad(c[y - 1], 1, constant_values=1e18)
            c[y] += np.minimum(np.minimum(p[:-2], p[1:-1]), p[2:])
        x = int(c[-1].argmin())
        path = [x]
        for y in range(len(c) - 2, -1, -1):
            lo = max(0, x - 1)
            x = lo + int(c[y, lo : x + 2].argmin())
            path.append(x)
        return np.array(path[::-1])

    for r in range(n):
        for q in range(n):
            y, x = r * step, q * step
            have = out[y : y + block, x : x + block]
            best = None
            for _ in range(160 if r or q else 1):
                t = src[rnd.integers(len(src))]
                a, b = rnd.integers(t.shape[0] - block), rnd.integers(t.shape[1] - block)
                p = t[a : a + block, b : b + block]
                e = 0.0
                if q:
                    e += ((p[:, :over] - have[:, :over]) ** 2).mean()
                if r:
                    e += ((p[:over] - have[:over]) ** 2).mean()
                if best is None or e < best[0]:
                    best = (e, p)
            p = best[1]
            w = np.ones((block, block), np.float32)
            if q:
                cut = seam(((p[:, :over] - have[:, :over]) ** 2).sum(2))
                w[:, :over] *= np.clip((np.arange(over)[None] - cut[:, None]) / 6 + 0.5, 0, 1)
            if r:
                cut = seam(((p[:over] - have[:over]) ** 2).sum(2).T)
                w[:over] *= np.clip((np.arange(over)[:, None] - cut[None]) / 6 + 0.5, 0, 1)
            out[y : y + block, x : x + block] = have * (1 - w[..., None]) + p * w[..., None]
    return Image.fromarray(out[:size, :size].astype(np.uint8))


# The wall panels' marbles: a veined slab drawn large, so its figure fills a panel, with the scans' own grain
# (sewn at true scale) laid back over it.
def large(im, seed):
    n = 1536
    base = np.asarray(im.resize((n, n), Image.BICUBIC).filter(ImageFilter.UnsharpMask(5, 90, 2))).astype(np.float32)
    grain = quilt([dark[0], dark[2]], n, 260, 80, seed)
    fine = np.asarray(grain).astype(np.float32) - np.asarray(grain.filter(ImageFilter.GaussianBlur(9))).astype(np.float32)
    return Image.fromarray(np.clip(base + 1.1 * fine, 0, 255).astype(np.uint8))


tone(large(slab(3, 1), 11), (0.30, 0.345, 0.305), 1.1, 0.7).save(OUT + "verde.jpg", quality=88)
tone(large(slab(2, 2), 4), (0.50, 0.415, 0.39), 0.75, 0.65).save(OUT + "rosso.jpg", quality=88)

# The round slab: polar, drawn twice the size and brought down.
M = 2048
yy, xx = np.mgrid[0:M, 0:M].astype(np.float32)
dx, dy = (xx + 0.5) / M * 2 - 1, (yy + 0.5) / M * 2 - 1
R = np.sqrt(dx * dx + dy * dy)
A = (np.arctan2(dy, dx) / (2 * np.pi) + 0.5) * 16
big = lambda im: np.asarray(im.resize((M, M), Image.LANCZOS)).astype(np.float32)  # noqa: E731
pale = [np.roll(big(sheet.crop((512 * (i % 4), 512 * (i // 4), 512 * (i % 4) + 512, 512 * (i // 4) + 512))), 300 * i, axis=0) for i in range(4)]
wedge = np.floor(A).astype(int) % 4
out = np.zeros((M, M, 3), np.float32)
for i in range(4):
    out[wedge == i] = pale[i][wedge == i]
seam = np.minimum(A % 1, 1 - A % 1) * 2 * np.pi * R / 16
out[seam < 0.0022] *= 0.65
green = big(Image.open(OUT + "verde.jpg"))
deep = big(sheet.crop((0, 1536, 512, 2048)))
for lo, hi, im in ((0.0, 0.40, green), (0.40, 0.43, pale[0]), (0.43, 0.455, deep), (0.86, 0.90, deep)):
    m = (R >= lo) & (R < hi)
    out[m] = im[m]
Image.fromarray(out.astype(np.uint8)).resize((1024, 1024), Image.LANCZOS).save(OUT + "medal.jpg", quality=88)

C = Image.open("bake/input/decor/farnesina-ceiling.jpg").convert("RGB")
k = C.width / 1900
sheet = Image.new("RGB", (4096, 2048), (120, 110, 90))
for i, box in enumerate(((326, 305, 921, 560), (966, 305, 1562, 560))):
    p = C.crop(tuple(round(v * k) for v in box)).resize((2048, 1024), Image.LANCZOS)
    p = ImageEnhance.Contrast(ImageEnhance.Brightness(p).enhance(1.1)).enhance(0.95)
    sheet.paste(p, (2048 * i, 0))
for i, name in enumerate(("philosophy", "poetry", "theology", "justice")):
    im = Image.open(f"bake/input/decor/segnatura-{name}.jpg").convert("RGB")
    sheet.paste(im.resize((1024, 1024), Image.LANCZOS), (1024 * i, 1024))
sheet.save(OUT + "fresco.jpg", quality=88)
