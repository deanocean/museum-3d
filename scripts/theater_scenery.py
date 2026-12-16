"""
Paints the theatre's six wing flats (public/models/theater/scenery.jpg), the
way a Baroque scene painter would: one street of palaces in perspective,
running from the proscenium to the back of the stage, split across the wings.

    python3 scripts/theater_scenery.py        (numpy + PIL)

Each pixel of each flat is a point on the painted canvas; the ray from the
ideal eye (the top of the house, where the visitor first sees the stage)
through it is followed to an imagined palace front standing behind the wings,
and the front's elevation is drawn there. So the cornices of all six flats
run to one vanishing point, and from that seat the flats read as one street.

The atlas is 3 x 2 cells: column = flat (front to back), top row = east wing,
bottom row = west (scripts/blender/theater.py maps them).
"""
import json
import os

import numpy as np
from PIL import Image, ImageFilter

SPEC = json.load(open(os.path.join("bake", "input", "theater.json")))
CX = SPEC["house"]["cx"]
SHW = SPEC["stage"]["halfWidth"]
FLATS_Z = SPEC["flats"]["z"]
FLATS_IN = SPEC["flats"]["inner"]
H_FLAT = 6.5
CELL_W, CELL_H = 720, 1560
SS = 2  # supersampling
# The ideal eye: a standing visitor's height, out in the house on the axis (the prince's seat of the
# Baroque stage, at orchestra level). Low enough that little of the flats' foot lies below the street.
EYE = np.array([CX, 1.6, -8.0])
STREET = 4.6  # each palace front stands this far out from the flats' outer edge
# The palaces are painted squat enough that their rooflines, urns and statues fall inside each flat:
# the flats are then cut out along that skyline (scripts/blender/theater.py reads the profile), the
# way Baroque wings were, instead of ending in a straight top edge.
HK = 1.62
rng = np.random.default_rng(1618)

# Painted palette (sRGB 0..1): warm stone in the painted light, umber shade, a dusky sky.
STONE = np.array([0.74, 0.62, 0.45])
STONE_LIT = np.array([0.88, 0.77, 0.58])
SHADE = np.array([0.33, 0.24, 0.16])
DARK = np.array([0.12, 0.08, 0.05])
SKY_TOP = np.array([0.3, 0.32, 0.38])
SKY_LOW = np.array([0.86, 0.68, 0.45])


def frac(x):
    return x - np.floor(x)


# The street is a row of palaces, each its own: a stone (ochre, grey, rose), a scale (taller or
# squatter storeys), a bay width and a kind of window head.
PALACE_LEN = 12.6
TINT = np.array([[1.0, 1.0, 1.0], [0.9, 0.92, 0.98], [1.04, 0.93, 0.88], [0.96, 0.9, 0.78], [0.86, 0.86, 0.86]])
SCALE = np.array([1.0, 1.13, 0.9, 1.06, 0.95])
BAY = np.array([4.2, 3.6, 4.8, 3.15, 4.2])
HEAD = np.array([0, 2, 1, 2, 0])  # 0 alternate, 1 segmental, 2 arched


def elevation(s, h, side=1):
    """The palace front's colour at s metres along the street (from the proscenium) and h up.
    Returns rgb (..., 3) and a mask of where there is building (False = sky)."""
    sp = s + (0.0 if side > 0 else 5.3)
    pal = np.floor(sp / PALACE_LEN).astype(int) + (0 if side > 0 else 2)
    pi_ = pal % len(TINT)
    s_in = sp - np.floor(sp / PALACE_LEN) * PALACE_LEN  # metres into this palace
    h = h * HK * SCALE[pi_]
    bay = BAY[pi_]
    # Bays centred in each palace, so its ends are whole (quoins at the joints).
    nb = np.floor(PALACE_LEN / bay)
    s_b = s_in - (PALACE_LEN - nb * bay) / 2
    col = np.broadcast_to(STONE, s.shape + (3,)).copy()
    u = frac(s_b / bay)  # 0..1 across a bay
    du = (u - 0.5) * bay  # metres from the bay's middle
    s = s_b
    top = 12.4
    building = h < top
    # Ground floor: rusticated blocks, an arched opening in each bay.
    g = h < 4.4
    course = frac(h / 0.55)
    joint_h = (course < 0.08) & g
    offset = np.where(np.floor(h / 0.55) % 2 == 0, 0.0, 0.6)
    joint_v = (frac((s + offset) / 1.2) < 0.03) & g
    col[joint_h | joint_v] = SHADE
    arch_w = 1.5
    in_arch = (np.abs(du) < arch_w) & (h < 3.2 + np.sqrt(np.clip(arch_w ** 2 - du ** 2, 0, None)) * 0.9) & g
    col[in_arch] = DARK
    ring = (np.abs(du) < arch_w + 0.22) & (h < 3.2 + np.sqrt(np.clip((arch_w + 0.22) ** 2 - du ** 2, 0, None)) * 0.9) & ~in_arch & g & (h > 3.0)
    col[ring] = STONE_LIT
    # Shade inside the arch: the left side of each opening is lit by the painted light.
    lit_in = in_arch & (du < -arch_w * 0.55) & (h < 3.0)
    col[lit_in] = SHADE
    # String course.
    sc = (h >= 4.4) & (h < 4.95)
    col[sc] = STONE_LIT
    col[(h >= 4.4) & (h < 4.5)] = SHADE
    # Piano nobile: giant pilasters between the bays, a pedimented window in each.
    pn = (h >= 4.95) & (h < 9.6)
    pil = (np.abs(np.abs(du) - bay / 2) < 0.38) & pn
    col[pil] = STONE_LIT
    col[(np.abs(np.abs(du) - bay / 2) - 0.38 < 0.06) & (np.abs(np.abs(du) - bay / 2) > 0.38) & pn] = SHADE
    win = (np.abs(du) < 0.62) & (h > 5.8) & (h < 8.2)
    col[win & pn] = DARK
    frame = (np.abs(du) < 0.8) & (h > 5.6) & (h < 8.35) & ~win & pn
    col[frame] = STONE_LIT
    # Glazing bars, faint.
    bars = win & ((np.abs(du) < 0.03) | (np.abs(frac((h - 5.8) / 0.6) - 0.5) < 0.04))
    col[bars] = SHADE * 0.8
    # Pediments: triangular and segmental in turn.
    k = np.where(HEAD[pi_] == 0, np.floor(s / bay) % 2, np.minimum(HEAD[pi_], 1))
    ped_tri = (k == 0) & (h > 8.35) & (h < 8.35 + 0.55 * (1 - np.abs(du) / 0.95)) & (np.abs(du) < 0.95)
    ped_seg = (k == 1) & (h > 8.35) & (h < 8.35 + 0.45 * np.sqrt(np.clip(1 - (du / 0.95) ** 2, 0, None))) & (np.abs(du) < 0.95)
    # Arched heads: the window runs up into a half round.
    arched = (HEAD[pi_] == 2) & (np.abs(du) < 0.62) & (h >= 8.2) & (h < 8.2 + np.sqrt(np.clip(0.62 ** 2 - du ** 2, 0, None))) & pn
    col[arched] = DARK
    col[ped_tri | ped_seg] = STONE_LIT
    col[(ped_tri | ped_seg) & (h < 8.45)] = SHADE
    # Balustrade under each window.
    bal = (np.abs(du) < 0.9) & (h > 4.95) & (h < 5.6)
    balus = bal & (frac(du / 0.18) < 0.45)
    col[bal] = SHADE
    col[balus] = STONE
    # Main cornice with brackets.
    cor = (h >= 9.6) & (h < 10.4)
    col[cor] = STONE_LIT
    col[(h >= 9.6) & (h < 9.75)] = SHADE
    brackets = (h >= 9.75) & (h < 10.15) & (frac(s / 0.7) < 0.3)
    col[brackets] = SHADE
    col[(h >= 10.32) & (h < 10.4)] = SHADE
    # Attic with small oval windows, a balustrade with urns on top.
    att = (h >= 10.4) & (h < 11.6)
    ov = att & (((du / 0.35) ** 2 + ((h - 11.0) / 0.3) ** 2) < 1)
    col[ov] = DARK
    tb = (h >= 11.6) & (h < top)
    col[tb] = SHADE
    col[tb & (frac(s / 0.24) < 0.5) & (h < 12.25)] = STONE
    # The skyline: each palace's own height (SCALE), its balustrade, and at its two ends a broad pedestal
    # with a squat urn (thin finials and statues only turned into spikes: the flats see the street edge-on).
    s_end = np.minimum(s_in, PALACE_LEN - s_in)
    hu = h - top
    ped = (s_end > 0.15) & (s_end < 1.35) & (hu >= 0) & (hu < 0.45)
    urn = (s_end > 0.15) & (((np.abs(s_end - 0.75) / 0.55) ** 2 + ((hu - 0.8) / 0.38) ** 2) < 1)
    knob = (s_end > 0.15) & (np.abs(s_end - 0.75) < 0.12) & (hu >= 1.1) & (hu < 1.3)
    fin = ped | urn | knob
    building |= fin
    col[fin] = STONE_LIT
    col[ped & (hu < 0.08)] = SHADE
    # Quoins at each palace's ends, a dark slot between neighbours.
    edge = np.minimum(s_in, PALACE_LEN - s_in)
    quoin = (edge < 0.75) & (h < top) & (edge > 0.12)
    col[quoin & (np.floor(h / 0.5) % 2 == 0)] = STONE_LIT
    col[quoin & (np.floor(h / 0.5) % 2 == 1) & (edge < 0.5)] = STONE_LIT
    col[(edge <= 0.12) & (h < top)] = SHADE * 0.7
    col *= TINT[pi_]
    # Weathering: soot gathering under the cornices, washes down the face.
    soot = np.exp(-((h - 9.4) / 0.6) ** 2) * 0.25 + np.exp(-((h - 4.3) / 0.4) ** 2) * 0.15
    col *= (1 - soot)[..., None]
    return col, building


def sky(h, s):
    t = np.clip((h - 8) / 12, 0, 1)[..., None]
    c = SKY_LOW * (1 - t) + SKY_TOP * t
    # Clouds: soft bands of light.
    n = np.sin(s * 0.35 + h * 0.8) * 0.5 + np.sin(s * 0.13 - h * 0.37 + 1.3) * 0.5
    c = c * (0.9 + 0.12 * n[..., None])
    return c


PROFILES = []
BASE_MASK = []


def rdp(pts, tol):
    """Douglas-Peucker: drop points within tol of the line through their neighbours."""
    if len(pts) < 3:
        return pts
    a, b = np.array(pts[0]), np.array(pts[-1])
    d = b - a
    n = np.hypot(*d) or 1.0
    dist = [abs(d[0] * (p[1] - a[1]) - d[1] * (p[0] - a[0])) / n for p in pts[1:-1]]
    k = int(np.argmax(dist)) + 1
    if dist[k - 1] <= tol:
        return [pts[0], pts[-1]]
    return rdp(pts[: k + 1], tol)[:-1] + rdp(pts[k:], tol)


def profile(building, px, side, i):
    """The flat's top edge: the painted skyline (top of the highest building pixel in each column),
    as room-local (x, y), x rising, simplified."""
    Hh = building.shape[0]
    any_b = building.any(axis=0)
    first = np.where(any_b, building.argmax(axis=0), Hh)
    ytop = np.clip(H_FLAT - first / Hh * H_FLAT, 0.5, H_FLAT)
    step = 6
    xs = px[::step]
    ys = ytop[::step]
    # Keep the steps square: where the height jumps between samples, add the corner.
    pts = []
    for k, (x, y) in enumerate(zip(xs, ys)):
        if pts and abs(y - pts[-1][1]) > 0.06:
            pts.append((float(x), pts[-1][1]))
        pts.append((float(x), float(y)))
    pts = rdp(pts, 0.006)
    return {"side": side, "i": i, "z": FLATS_Z[i], "top": [[round(x, 4), round(y, 4)] for x, y in pts]}


def paint_flat(i, side):
    """side: -1 west, +1 east; i: 0 front .. 2 back."""
    z = FLATS_Z[i] + 0.04
    xa, xb = sorted((CX + side * SHW, CX + side * FLATS_IN))
    W, Hh = CELL_W * SS, CELL_H * SS
    px = xa + (np.arange(W) + 0.5) / W * (xb - xa)
    py = H_FLAT - (np.arange(Hh) + 0.5) / Hh * H_FLAT
    X, Y = np.meshgrid(px, py)
    # Ray from the eye through the canvas, to the palace front at x = wall.
    wall = CX + side * (SHW + STREET)
    t = (wall - EYE[0]) / (X - EYE[0])
    hz = EYE[2] + (z - EYE[2]) * t
    hy = EYE[1] + (Y - EYE[1]) * t
    s = -(hz - SPEC["stage"]["front"])  # metres along the street from the proscenium
    col, building = elevation(s, hy, side)
    # The front recedes from the painted light: the nearer parts lit, the depths dimmer.
    depth = np.clip((s - 4) / 40, 0, 1)
    col = col * (1 - 0.45 * depth)[..., None]
    # The sky is cut away with the flat's top; painted dark so filtering at the cut leaves no pale fringe.
    sk = np.broadcast_to(SHADE * 0.35, col.shape)
    out = np.where(building[..., None], col, sk)
    # Below the street's level the fronts stand on a plain plinth: a moulded course, then smooth dark
    # stone (no painted paving: on an upright board it read as a slope).
    ground = hy < 0
    if ground.any():
        hb = -hy * HK
        base = np.broadcast_to(SHADE * 0.95, out.shape).copy()
        base[hb < 0.18] = STONE_LIT * 0.8
        base[(hb >= 0.18) & (hb < 0.3)] = SHADE * 0.6
        out = np.where(ground[..., None], base, out)
    BASE_MASK.append(ground)
    # Painted light from the upper left of the stage: a broad warm wash, stronger high up.
    wash = 0.85 + 0.25 * np.clip(hy / 12, 0, 1)
    out = out * wash[..., None]
    PROFILES.append(profile(building, px, side, i))
    img = Image.fromarray((np.clip(out, 0, 1) * 255).astype(np.uint8))
    img = img.resize((CELL_W, CELL_H), Image.LANCZOS)
    a = np.asarray(img).astype(np.float32) / 255
    # The scene painter's hand: lines a little soft, a brushy mottle, the canvas weave, grime low down.
    a = np.asarray(Image.fromarray((a * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.8))).astype(np.float32) / 255
    img_clean = a.copy()
    mott = rng.normal(0, 1, (CELL_H // 24 + 2, CELL_W // 24 + 2)).astype(np.float32)
    mott = np.asarray(Image.fromarray(((mott * 0.5 + 0.5).clip(0, 1) * 255).astype(np.uint8)).resize((CELL_W, CELL_H), Image.BICUBIC)).astype(np.float32) / 255
    strokes = rng.normal(0, 1, (CELL_H, CELL_W // 6)).astype(np.float32)
    strokes = np.asarray(Image.fromarray(((strokes * 0.5 + 0.5).clip(0, 1) * 255).astype(np.uint8)).resize((CELL_W, CELL_H), Image.BILINEAR).filter(ImageFilter.GaussianBlur(1.5))).astype(np.float32) / 255
    yy, xx = np.mgrid[0:CELL_H, 0:CELL_W]
    weave = 0.5 + 0.25 * np.sin(xx * 1.9) + 0.25 * np.sin(yy * 1.9)
    k = 1 + 0.08 * (mott - 0.5) + 0.05 * (strokes - 0.5) + 0.03 * (weave - 0.5)
    grime = 1 - 0.35 * np.clip(1 - yy / CELL_H * 1.0 - 0.0, 0, 1) ** 0 * np.clip((yy / CELL_H - 0.8) / 0.2, 0, 1)
    edge = np.clip(np.minimum(xx, CELL_W - 1 - xx) / 40, 0, 1) * 0.2 + 0.8
    a = a * (k * grime * edge)[..., None]
    # Age: streaks run down from the top where damp and candle smoke have got at the size, the top
    # browned by smoke, the paint flaked here and there to the canvas, a seam across the cloth.
    def noise(h_, w_, blur=0.0):
        n = rng.normal(0, 1, (h_, w_)).astype(np.float32)
        img = Image.fromarray(((n * 0.25 + 0.5).clip(0, 1) * 255).astype(np.uint8)).resize((CELL_W, CELL_H), Image.BICUBIC)
        if blur:
            img = img.filter(ImageFilter.GaussianBlur(blur))
        return np.asarray(img).astype(np.float32) / 255
    streak = noise(CELL_H // 260, CELL_W // 14, 3)
    streak = np.clip((streak - 0.5) * 2.2, 0, 1) * np.clip(1.1 - yy / CELL_H, 0, 1)
    smoke = np.clip((0.3 - yy / CELL_H) / 0.3, 0, 1) ** 1.5
    blot = noise(CELL_H // 90, CELL_W // 90, 6)
    a = a * (1 - 0.22 * streak - 0.3 * smoke - 0.18 * np.clip((blot - 0.55) * 3, 0, 1))[..., None]
    flake = noise(CELL_H // 14, CELL_W // 14) * noise(CELL_H // 120, CELL_W // 120)
    fl = 0.55 * np.clip((flake - 0.5) * 14, 0, 1)[..., None]
    a = a * (1 - fl) + np.array([0.42, 0.36, 0.28]) * (0.7 + 0.3 * mott[..., None]) * fl
    seam = np.exp(-((yy - CELL_H * 0.52) / 2.5) ** 2) * 0.25
    a = a * (1 - seam)[..., None]
    # The plinth keeps only the weave and a soft mottle: flakes and blots there read as dirt, not age.
    g = np.asarray(Image.fromarray(BASE_MASK[-1].astype(np.uint8) * 255).resize((CELL_W, CELL_H), Image.BILINEAR)).astype(np.float32)[..., None] / 255
    clean = img_clean * (k * edge)[..., None]
    a = a * (1 - g) + clean * g
    return np.clip(a, 0, 1)


atlas = np.zeros((CELL_H * 2, CELL_W * 3, 3), np.float32)
for row, side in ((0, 1), (1, -1)):
    for i in range(3):
        atlas[row * CELL_H:(row + 1) * CELL_H, i * CELL_W:(i + 1) * CELL_W] = paint_flat(i, side)
json.dump(PROFILES, open(os.path.join("bake", "input", "theater-flats.json"), "w"), indent=1)
out = os.path.join("public", "models", "theater", "scenery.jpg")
Image.fromarray((atlas * 255).astype(np.uint8)).save(out, quality=86, optimize=True)
print("wrote", out, f"{os.path.getsize(out) / 1e6:.2f} MB")
