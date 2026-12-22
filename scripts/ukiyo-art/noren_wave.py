"""
The last cloth's picture: Hokusai's great wave as an indigo dyer would lay it on a noren.

  /opt/bpyenv/bin/python scripts/ukiyo-art/noren_wave.py

Takes the wave traced flat from the print (three blues and white; boats and rowers left out) from the
commit that held it, sets it over a run of open sea with a small Fuji under the claws, and writes
public/textures/ukiyo/noren-wave.png (transparent where the cloth shows).
"""
import io
import math
import subprocess

from PIL import Image, ImageDraw

TRACED = "551952a:public/textures/ukiyo/wave-main.png"
W, H = 1536, 1884
NAVY, MID, PALE, FOAM = (31, 62, 110), (57, 104, 166), (176, 204, 220), (244, 238, 223)

src = Image.open(io.BytesIO(subprocess.check_output(["git", "show", TRACED]))).convert("RGBA")
sw = src.size[0]
wave = src.crop((int(sw * 0.334), 0, sw, src.size[1]))
k = W * 1.0 / wave.size[0]
wave = wave.resize((W, round(wave.size[1] * k)), Image.LANCZOS)
top = round(H * 0.17)
foot = top + wave.size[1]

S = 2
big = Image.new("RGBA", (W * S, H * S), (0, 0, 0, 0))
d = ImageDraw.Draw(big)


def poly(pts, fill):
    d.polygon([(x * S, y * S) for x, y in pts], fill=fill + (255,))


# Fuji, far off in the hollow, its cap white.
fx, fy, fw, fh = W * 0.87, foot - H * 0.045, W * 0.2, H * 0.085
flank = lambda s: [(fx + s * fw * (0.5 * (1 - t) ** 1.7 + 0.03), fy - fh * t) for t in [i / 20 for i in range(21)]]
poly(flank(-1) + flank(1)[::-1], MID)
cap = lambda s: [(x, y) for x, y in flank(s) if y < fy - fh * 0.62]
zig = [(fx + fw * (0.13 - 0.052 * i), fy - fh * (0.62 - (0.12 if i % 2 else 0))) for i in range(6)]
poly(cap(-1) + cap(1)[::-1] + zig, FOAM)

# The sea at the foot: long swells one behind another, each edged white, with its lines of run.
for j in range(6):
    y0 = foot - H * 0.05 + j * H * 0.052
    crest = [(x, y0 + H * 0.02 * math.sin(x / W * 5.2 + j * 2.1) + H * 0.008 * math.sin(x / W * 13 + j)) for x in range(0, W + 9, 8)]
    poly(crest + [(W, H), (0, H)], NAVY if j % 2 == 0 else (40, 78, 132))
    d.line([(x * S, y * S) for x, y in crest], fill=FOAM + (255,), width=5 * S, joint="curve")
    for r in range(1, 3):
        d.line([(x * S, (y + r * H * 0.0135) * S) for x, y in crest], fill=MID + (255,), width=3 * S, joint="curve")

out = big.resize((W, H), Image.LANCZOS)
# The wave stands in front of Fuji's sea and runs into the first swell.
layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
layer.paste(wave, (0, top))
sea = out.crop((0, foot - round(H * 0.02), W, H))
out.alpha_composite(layer)
# The dark wave rising in front (where the print has its boats): an edge of foam, and its lines of run.
edge = [(-20, 1494), (150, 1496), (300, 1502), (460, 1468), (640, 1344), (780, 1222), (866, 1172), (948, 1222), (1050, 1352), (1140, 1470), (1230, 1560)]
pts = []
for i in range(len(edge) - 1):
    p0, p1, p2, p3 = edge[max(i - 1, 0)], edge[i], edge[i + 1], edge[min(i + 2, len(edge) - 1)]
    for t in (j / 12 for j in range(12)):
        pts.append(tuple(0.5 * (2 * p1[c] + (p2[c] - p0[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t * t + (3 * p1[c] - p0[c] - 3 * p2[c] + p3[c]) * t ** 3) for c in (0, 1)))
runs = Image.new("RGBA", (W * S, H * S), (0, 0, 0, 0))
rd = ImageDraw.Draw(runs)
rd.polygon([(x * S, y * S) for x, y in pts] + [(1230 * S, H * S), (0, H * S)], fill=NAVY + (255,))
for r in range(1, 9):
    rd.line([((866 + (x - 866) * (1 - 0.02 * r)) * S, (y + r * 34 + r * r * 1.5) * S) for x, y in pts], fill=(PALE if r % 3 == 1 else MID) + (255,), width=(5 if r % 3 == 1 else 9) * S, joint="curve")
rd.line([(x * S, y * S) for x, y in pts], fill=FOAM + (255,), width=9 * S, joint="curve")
runs = runs.resize((W, H), Image.LANCZOS)
out.alpha_composite(runs)
out.alpha_composite(sea, (0, foot - round(H * 0.02)))
out.quantize(128, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE).save("public/textures/ukiyo/noren-wave.png", optimize=True)
print("noren-wave.png", out.size)
