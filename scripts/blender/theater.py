"""
Gallery V, the theatre of light: a Baroque wooden theatre in the dark,
modelled and lit in Blender.

  node --experimental-strip-types scripts/theater-spec.ts
  python3 scripts/theater_scenery.py            (the painted wing flats)
  blender -b --factory-startup --python-exit-code 1 -P scripts/blender/theater.py -- [lightmap_px] [samples]
  (or: /opt/bpyenv/bin/python scripts/blender/theater.py -- 2048 64)

Reads bake/input/theater.json (the plan in src/content/rooms/theater.ts) and
writes public/models/theater/:

  theater.gltf.json  the theatre, one mesh per material and kind of light:
                       lm:<mat>  big surfaces with a second UV set on one lightmap atlas
                       vc:<mat>  small, detailed pieces with their light in COLOR_0
  lightmap.png       the atlas
  meta.json          the bake's ranges and every candle flame (room-local)

The bake holds three layers of light, one per colour channel, so the page can
dim each on its own without a re-bake (the house candles go out one by one
later on; the stage lights change with each painting):

  R  house: the three chandeliers and the sconces on the arcade piers
  G  stage: the footlights along the front of the stage
  B  fill:  the dark above (a faint, even light from the open top: shape, no source)

Each channel is that layer's irradiance over its own range (meta.json),
sRGB-encoded in the PNG and linear 16-bit in the vertex colours.

Room-local coordinates are three.js's (x right, y up, z toward the viewer;
north is -z); Blender's are (x, -z, y). Geometry is built in three.js space
(theater_geo.py) and turned only when the meshes are made.
"""
import base64
import json
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

import theater_bake  # noqa: E402
from theater_geo import UP, Mesh, Station, box, frame_at, lathe, lengths, quad, sweep, tube, T, Ry, S  # noqa: E402

args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
RES = int(args[0]) if len(args) > 0 else 2048
SAMPLES = int(args[1]) if len(args) > 1 else 64
SPEC = json.load(open(os.path.join("bake", "input", "theater.json")))
OUT = os.path.join("public", "models", "theater")
os.makedirs(OUT, exist_ok=True)
rng = random.Random(1618)

H = SPEC["house"]
CX, CZ, R_O, R_T, R_W = H["cx"], H["cz"], H["rOrchestra"], H["rTop"], H["rWall"]
ST = SPEC["stage"]
SF, SB, SHW, OPEN = ST["front"], ST["back"], ST["halfWidth"], ST["opening"]
SX0, SX1 = CX - SHW, CX + SHW
FL = SPEC["floor"]
Y_TOP, Y_ORCH, Y_STAGE = FL["top"], FL["orchestra"], FL["stage"]
AISLE = SPEC["aisle"]["halfWidth"]
STAIRS = SPEC["stageStairs"]
COR = SPEC["corridor"]
FLATS_Z = SPEC["flats"]["z"]
FLATS_IN = SPEC["flats"]["inner"]
TIERS = 6
RISE = (Y_TOP - Y_ORCH) / TIERS
RUN = (R_T - R_O) / TIERS
OPEN_H = 9.0
PROS_T = 0.6  # proscenium wall thickness
DOOR_AJAR = 55  # degrees the top doors stand open

# ---- meshes, by material and kind of light ---------------------------------------------------------
MESHES = {}


def M_(mat, mode="vc", part=None):
    """The mesh for a material and kind of light; part keeps a piece the page moves on its own (the door)."""
    key = f"{mode}:{mat}" + (f":{part}" if part else "")
    if key not in MESHES:
        MESHES[key] = Mesh(key, mat, mode)
    return MESHES[key]


# Candle flames (room-local x, y, z and a weight), by layer, for the bake's lights and the page's flames.
# The weights set each kind's share of its layer: the chandeliers carry the house, the sconces only
# warm the arcade (at the wall, at full strength, they would outshine everything else).
FLAMES = {"house": [], "stage": []}
FLAME_W = {"chandelier": 1.8, "sconce": 0.45, "foot": 1.0, "wing": 0.7}


def V(x, y, z):
    return Vector((x, y, z))


def polar(r, th, y=0.0):
    """Point on the horseshoe's round back: th from the axis (south), west negative."""
    return V(CX + r * math.sin(th), y, CZ + r * math.cos(th))


def horseshoe(r, side, step=0.3, y=0.0, th0=None, end_z=SF):
    """Stations round one half of the horseshoe at radius r: from th0 (the axis by default) round
    to the side, then straight along the arm to end_z. a points outward, b up."""
    th0 = 0.0 if th0 is None else th0
    out = []
    n = max(2, math.ceil(r * (math.pi / 2 - th0) / step))
    for k in range(n + 1):
        th = side * (th0 + (math.pi / 2 - th0) * k / n)
        p = polar(r, th, y)
        out.append(Station(p, V(math.sin(th), 0, math.cos(th)), UP))
    arm = CZ - end_z
    m = max(1, math.ceil(arm / step))
    for k in range(1, m + 1):
        out.append(Station(V(CX + side * r, y, CZ - arm * k / m), V(side, 0, 0), UP))
    return out


def full_horseshoe(r, step=0.3, y=0.0):
    """West arm end, round the back, to the east arm end."""
    west = list(reversed(horseshoe(r, -1, step, y)))
    east = horseshoe(r, 1, step, y)
    return west + east[1:]


def miter(points, inward, up=UP):
    """Stations along a horizontal polyline with mitred corners; a points to inward(p, tangent)."""
    pts = [Vector(p) for p in points]
    out = []
    for i, p in enumerate(pts):
        ns = []
        if i > 0:
            ns.append(inward(p, (p - pts[i - 1]).normalized()))
        if i < len(pts) - 1:
            ns.append(inward(p, (pts[i + 1] - p).normalized()))
        n = (sum(ns, Vector()) / len(ns))
        n.normalize()
        scale = 1.0 / max(0.3, n.dot(ns[0]))
        s = Station(p, n, up)
        s.ex = n * scale
        out.append(s)
    return out


def subdivide(stations, step=0.35):
    """More stations along straight runs, so vertex-baked light can vary along them."""
    out = [stations[0]]
    for a, b in zip(stations, stations[1:]):
        n = max(1, math.ceil((b.p - a.p).length / step))
        for k in range(1, n + 1):
            t = k / n
            s = Station(a.p.lerp(b.p, t), a.ex, a.ey)
            s.ex = a.ex.lerp(b.ex, t) if k < n else b.ex
            out.append(s)
    return out


def towards_centre(p, t):
    """Horizontal normal of a segment with tangent t, pointing into the house."""
    n = V(-t.z, 0, t.x)
    c = V(CX, p.y, CZ - 3.0) - p
    return n if n.dot(c) > 0 else -n


# ---- turned and carved pieces (made once, placed many times) ------------------------------------------------


def lathe_piece(profile, sides=12, smooth=True, radius=None):
    m = Mesh("piece", "", "vc")
    lathe(m, profile, Matrix.Identity(4), sides=sides, smooth=smooth, radius=radius)
    return m


BALUSTER = [(0.0, 0.0), (0.16, 0.0), (0.16, 0.06), (0.11, 0.12), (0.2, 0.3), (0.235, 0.42), (0.2, 0.55), (0.1, 0.69), (0.13, 0.77), (0.13, 0.81), (0.16, 0.84), (0.16, 0.9), (0.0, 0.9)]


def baluster(h, w):
    """A vase baluster h tall, w across its belly."""
    k = w / 0.47
    return lathe_piece([(r * k, y * h / 0.9) for r, y in BALUSTER], sides=8)


URN = [(0.0, 0.0), (0.2, 0.0), (0.2, 0.04), (0.13, 0.07), (0.09, 0.12), (0.1, 0.16), (0.28, 0.3), (0.34, 0.44), (0.3, 0.56), (0.17, 0.64), (0.15, 0.7), (0.22, 0.74), (0.2, 0.78), (0.08, 0.82), (0.07, 0.9), (0.1, 0.95), (0.0, 1.03)]


def urn(h):
    return lathe_piece([(r * h, y * h) for r, y in URN], sides=28)


def column_base(r):
    """Attic base: plinth, torus, scotia, torus (r = the shaft's foot)."""
    p = [(0.0, 0.0), (1.42, 0.0), (1.42, 0.18), (1.38, 0.2), (1.38, 0.24), (1.36, 0.27), (1.3, 0.34), (1.22, 0.37), (1.12, 0.38), (1.1, 0.41), (1.14, 0.45), (1.2, 0.48), (1.22, 0.52), (1.18, 0.56), (1.08, 0.58), (1.0, 0.6), (0.0, 0.6)]
    return lathe_piece([(a * r, b * r) for a, b in p], sides=24, smooth=False)


def shaft(r0, r1, h, flutes=0, sides=48):
    """Column shaft with entasis, optionally fluted. Origin at its foot."""
    prof = []
    for k in range(9):
        t = k / 8
        prof.append((r0 + (r1 - r0) * t ** 1.6, h * t))

    def flute(r, ang):
        if not flutes:
            return r
        c = 0.5 + 0.5 * math.cos(flutes * ang)
        return r * (1.0 - 0.055 * (1 - c) ** 2)

    return lathe_piece(prof, sides=sides, radius=flute if flutes else None)


def corinthian(r, h):
    """A capital for a shaft of top radius r, h tall: astragal, bell, two rows of leaves, volutes, abacus."""
    m = Mesh("cap", "", "vc")
    lathe(m, [(0.0, 0.0), (r * 1.02, 0.0), (r * 1.12, h * 0.04), (r * 1.12, h * 0.08), (r * 1.0, h * 0.1), (0.0, h * 0.1)], Matrix.Identity(4), sides=24)
    bell = [(0.0, h * 0.09), (r * 0.98, h * 0.09), (r * 1.0, h * 0.4), (r * 1.08, h * 0.65), (r * 1.25, h * 0.82), (0.0, h * 0.82)]
    lathe(m, bell, Matrix.Identity(4), sides=24)

    def bell_r(v):
        return r * (0.98 + 0.27 * v ** 2.2)

    for row, (n, v0, v1, off) in enumerate(((8, 0.1, 0.48, 0.0), (8, 0.25, 0.7, math.pi / 8))):
        for k in range(n):
            a0 = off + 2 * math.pi * k / n
            half = math.pi / n * 0.95
            grid = []
            for iv in range(6):
                v = iv / 5
                y = h * (v0 + (v1 - v0) * v)
                w = half * (1 - v ** 1.8) * (1.0 if v < 0.8 else 0.6)
                curl = r * (0.06 + 0.5 * v ** 3)
                rr = bell_r((y / h)) + curl + r * 0.03
                drop = -h * 0.06 * v ** 4
                row_pts = []
                for iu in range(5):
                    u = -1 + 2 * iu / 4
                    a = a0 + u * w
                    bulge = r * 0.05 * (1 - u * u)
                    row_pts.append(V((rr + bulge) * math.cos(a), y + drop, (rr + bulge) * math.sin(a)))
                grid.append(row_pts)
            ids = [[m.vert(p) for p in rp] for rp in grid]
            for iv in range(5):
                for iu in range(4):
                    a = a0 + (-1 + 2 * (iu + 0.5) / 4) * half * 0.5
                    exp = V(math.cos(a), 0.25, math.sin(a))
                    m.face([ids[iv][iu], ids[iv][iu + 1], ids[iv + 1][iu + 1], ids[iv + 1][iu]], [(iu, iv), (iu + 1, iv), (iu + 1, iv + 1), (iu, iv + 1)], exp)
    # Volutes at the four corners, under the abacus.
    for k in range(4):
        a = math.pi / 4 + k * math.pi / 2
        d = V(math.cos(a), 0, math.sin(a))
        side = V(-d.z, 0, d.x)
        c = d * (r * 1.32) + V(0, h * 0.8, 0)
        pts = []
        for i in range(22):
            t = i / 21
            ang = t * 2.4 * math.pi
            rad = r * 0.2 * (1 - 0.75 * t)
            pts.append(c + d * (rad * math.sin(ang)) + V(0, -rad * math.cos(ang) + r * 0.05, 0) - d * (r * 0.25 * (1 - t)))
        tube(m, pts, r * 0.045, sides=6, r1=r * 0.025)
        _ = side
    # Abacus, its sides hollowed (as eight boxes would be crude: a chamfered square plate).
    s = r * 1.55
    pts = []
    for k in range(4):
        a = k * math.pi / 2
        for t in (-0.75, 0.75):
            b = a + t * math.pi / 4 * 0.75
            rr = s / math.cos(b - a) if abs(b - a) < 1.2 else s
            pts.append((rr * math.cos(b) * 0.92, rr * math.sin(b) * 0.92))
    top = [V(x, h, z) for x, z in pts]
    bot = [V(x, h * 0.86, z) for x, z in pts]
    ti = [m.vert(p) for p in top]
    m.face(ti, [(p.x, p.z) for p in top], V(0, 1, 0))
    bi = [m.vert(p) for p in bot]
    m.face(bi, [(p.x, p.z) for p in bot], V(0, -1, 0))
    for i in range(len(pts)):
        j = (i + 1) % len(pts)
        q = [top[i], top[j], bot[j], bot[i]]
        mid = (top[i] + top[j]) / 2
        quad(m, q, V(mid.x, 0, mid.z))
    # A rosette at the middle of each side.
    for k in range(4):
        a = k * math.pi / 2 + math.pi / 4 * 0
        d = V(math.cos(a + math.pi / 4), 0, math.sin(a + math.pi / 4))
        _ = d
    return m


def ionic_pilaster_cap(w, d, h):
    """A pilaster capital w wide, d deep, h tall (origin at the middle of its foot, z out of the wall)."""
    m = Mesh("cap", "", "vc")
    box(m, T(0, h * 0.08, d / 2), w * 1.02, h * 0.16, d)
    box(m, T(0, h * 0.42, d / 2 + 0.01), w * 1.12, h * 0.42, d + 0.02)
    box(m, T(0, h * 0.86, d / 2 + 0.02), w * 1.3, h * 0.28, d + 0.04)
    for s in (-1, 1):
        c = V(s * w * 0.5, h * 0.48, d + 0.03)
        pts = []
        for i in range(24):
            t = i / 23
            ang = t * 2.6 * math.pi
            rad = h * 0.3 * (1 - 0.8 * t)
            pts.append(c + V(s * rad * math.sin(ang), rad * math.cos(ang), 0))
        tube(m, pts, h * 0.06, sides=6, r1=h * 0.03)
    return m


def scroll(m, centre, ex, ey, size, turns=1.6, r0=0.05, r1=0.02, tail=1.0):
    """A carved C-scroll in the plane (ex, ey): a spiral with a tail, as a tapering tube."""
    pts = []
    for i in range(30):
        t = i / 29
        ang = t * turns * 2 * math.pi
        rad = size * (1 - 0.85 * t)
        pts.append(centre + ex * (rad * math.cos(ang)) + ey * (rad * math.sin(ang)))
    tail_pts = [centre + ex * (size * (1 + 0.6 * k / 6 * tail)) + ey * (-size * 0.9 * (k / 6) ** 1.4 * tail) for k in range(6, 0, -1)]
    tube(m, tail_pts + pts, r0, sides=7, r1=r1)


def oval_path(c, ex, ey, rx, ry, n=48):
    """Closed stations round an ellipse in the plane (ex, ey) at c; a points outward, b toward the viewer."""
    ez = ex.cross(ey)
    out = []
    for k in range(n):
        t = 2 * math.pi * k / n
        p = c + ex * (rx * math.cos(t)) + ey * (ry * math.sin(t))
        nrm = (ex * (math.cos(t) / rx) + ey * (math.sin(t) / ry)).normalized()
        out.append(Station(p, nrm, ez))
    return out


def place(dst, piece, M):
    dst.extend(piece, M)


# ---- the parts --------------------------------------------------------------------------------------------------

BEAD = [(0.0, -0.025), (0.018, -0.018), (0.026, 0.0), (0.018, 0.018), (0.0, 0.025)]


def wall_with_arch(m, F, x0, x1, y0, y1, ox, ow, oy0, spring, uv=1.0, depth=0.0):
    """A wall face in frame F (local x across, y up, z out of the wall) from x0..x1, y0..y1, pierced by an
    arched opening ow wide centred at ox, from oy0 to spring + a semicircular head.
    With depth, also its reveal (the sides and soffit of the opening, going back depth)."""
    hw = ow / 2
    L = lambda x, y, z=0.0: F @ V(x, y, z)  # noqa: E731
    out = F.to_3x3() @ V(0, 0, 1)
    if x0 < ox - hw:
        quad(m, [L(x0, y0), L(ox - hw, y0), L(ox - hw, spring), L(x0, spring)], out, (0, 1), uv)
        _uvfix(m, F, uv)
    if ox + hw < x1:
        quad(m, [L(ox + hw, y0), L(x1, y0), L(x1, spring), L(ox + hw, spring)], out, (0, 1), uv)
        _uvfix(m, F, uv)
    if oy0 > y0:
        quad(m, [L(ox - hw, y0), L(ox + hw, y0), L(ox + hw, oy0), L(ox - hw, oy0)], out, (0, 1), uv)
        _uvfix(m, F, uv)
    # Right of the arch's foot, up and over the top, down to the left foot, then round the arch back.
    poly = [L(x1, spring), L(x1, y1), L(x0, y1), L(x0, spring), L(ox - hw, spring)] + [L(ox - hw * math.cos(math.pi * k / 16), spring + hw * math.sin(math.pi * k / 16)) for k in range(1, 16)] + [L(ox + hw, spring)]
    ids = [m.vert(p) for p in poly]
    inv = F.inverted()
    m.face(ids, [((inv @ p).x * uv, (inv @ p).y * uv) for p in poly], out)
    if depth > 0:
        # Reveal: up the left jamb, over the head, down the right jamb; seen from inside the opening.
        path = [V(ox - hw, oy0, 0)] + [V(ox - hw * math.cos(math.pi * k / 16), spring + hw * math.sin(math.pi * k / 16), 0) for k in range(17)] + [V(ox + hw, oy0, 0)]
        stations = []
        for i, p in enumerate(path):
            d = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
            inward = V(-d.y, d.x, 0)  # toward the opening's middle
            stations.append(Station(F @ p, F.to_3x3() @ inward, F.to_3x3() @ V(0, 0, -1)))
        sweep(m, stations, [(0.0, depth), (0.0, 0.0)], uv_scale=uv)


def _uvfix(m, F, uv):
    """Re-project the last face's UVs into the wall's own plane (quad() picks a world axis)."""
    inv = F.inverted()
    f = m.f[-1]
    m.uv[-1] = tuple(((inv @ m.v[i]).x * uv, (inv @ m.v[i]).y * uv) for i in f)


# ...... tiers, aisle, orchestra .....................................................................................


def tiers():
    wood = M_("wood", "lm")
    for side in (-1, 1):
        for i in range(TIERS):
            r = R_O + i * RUN
            y = Y_ORCH + (i + 1) * RISE
            back = RUN if i < TIERS - 1 else (R_T - r)
            prof = [(back, y), (0.0, y), (-0.035, y - 0.012), (-0.035, y - 0.045), (0.0, y - 0.058), (0.0, y - RISE)]
            th0 = math.asin(min(0.99, AISLE / r))
            st = horseshoe(r, side, step=0.3, th0=th0)
            plane = V(CX + side * AISLE, 0, 0)
            sweep(wood, st, prof, uv_scale=1.0, clip=[(0, plane, V(1, 0, 0))])
    # The top walkway round the back (and the same level along the arms), continuous over the aisle.
    boards = M_("boards", "lm")
    sweep(boards, full_horseshoe(R_T, 0.3), [(R_W - R_T + 0.02, Y_TOP), (0.0, Y_TOP)], uv_scale=1.0)
    # Panelling on the risers: a slim stile every metre or so, a little proud of the face.
    stile = M_("wood", "vc")
    for side in (-1, 1):
        for i in range(TIERS):
            r = R_O + i * RUN
            y = Y_ORCH + (i + 1) * RISE
            st = horseshoe(r, side, step=0.3)
            along = lengths([s.p for s in st])
            total = along[-1]
            n = int(total / 1.05)
            k = 0
            for j in range(1, n):
                s_at = total * j / n
                while k < len(along) - 2 and along[k + 1] < s_at:
                    k += 1
                t = (s_at - along[k]) / max(1e-6, along[k + 1] - along[k])
                p = st[k].p.lerp(st[k + 1].p, t)
                o = st[k].ex.lerp(st[k + 1].ex, t).normalized()
                if abs(p.x - CX) < AISLE + 0.15:
                    continue
                F = frame_at(p + V(0, y - RISE / 2 - 0.03, 0) - o * 0.006, o.cross(UP), UP)
                box(stile, F @ Ry(math.pi), 0.045, RISE - 0.09, 0.016, skip=("-z",))
    # Cheek boards closing the tiers at the aisle, stepped like the tiers, a gilt cap along their tops.
    lac = M_("lacquer", "lm")
    gilt = M_("gilt", "vc")
    for side in (-1, 1):
        x = CX + side * (AISLE + 0.03)
        outline = [(CZ + math.sqrt(R_O ** 2 - AISLE ** 2), Y_ORCH)]
        for i in range(TIERS):
            r0 = R_O + i * RUN
            r1 = R_O + (i + 1) * RUN
            y = Y_ORCH + (i + 1) * RISE + 0.04
            outline += [(CZ + math.sqrt(r0 ** 2 - AISLE ** 2), y), (CZ + math.sqrt(r1 ** 2 - AISLE ** 2) if i < TIERS - 1 else CZ + math.sqrt(R_T ** 2 - AISLE ** 2), y)]
        outline.append((outline[-1][0], Y_ORCH))
        for dx, sgn in ((-0.03, -1), (0.03, 1)):
            pts = [V(x + dx, yy, zz) for zz, yy in outline]
            ids = [lac.vert(p) for p in pts]
            lac.face(ids, [(p.z, p.y) for p in pts], V(sgn, 0, 0))
        # Its top edge: the cap.
        cap = [V(x, yy, zz) for zz, yy in outline[1:-1]]
        for a, b in zip(cap, cap[1:]):
            d = (b - a)
            if d.length < 1e-4:
                continue
            F = frame_at((a + b) / 2, d.normalized(), V(1, 0, 0).cross(d.normalized()) if abs(d.y) > 0.5 else UP)
            box(M_("wood", "vc"), F, d.length + 0.02, 0.02, 0.075)


def aisle():
    wood = M_("wood", "lm")
    n = TIERS * 2
    z_top = CZ + R_T
    run = (R_T - R_O) / n
    for k in range(n):
        y = Y_TOP - k * RISE / 2
        za, zb = z_top - k * run, z_top - (k + 1) * run
        x0, x1 = CX - AISLE, CX + AISLE
        quad(wood, [V(x0, y, za), V(x1, y, za), V(x1, y, zb), V(x0, y, zb)], V(0, 1, 0))
        quad(wood, [V(x0, y, zb), V(x1, y, zb), V(x1, y - RISE / 2, zb), V(x0, y - RISE / 2, zb)], V(0, 0, -1), (0, 1))
    # A rounded wooden nosing on each step's edge.
    woodv = M_("wood", "vc")
    for k in range(n):
        y = Y_TOP - k * RISE / 2
        zb = z_top - (k + 1) * run
        box(woodv, T(CX, y - 0.015, zb - 0.01), AISLE * 2, 0.03, 0.04)


def orchestra():
    boards = M_("boards", "lm")
    # The orchestra floor: the round end inside the tiers, then straight to the stage.
    pts = [V(CX + R_O * math.sin(t), Y_ORCH, CZ + R_O * math.cos(t)) for t in np.linspace(-math.pi / 2, math.pi / 2, 33)]
    pts = [V(CX - R_O, Y_ORCH, SF)] + pts + [V(CX + R_O, Y_ORCH, SF)]
    ids = [boards.vert(p) for p in pts]
    boards.face(ids, [(p.x, p.z) for p in pts], V(0, 1, 0))
    # Balustrade round the orchestra, in front of the first tier, open at the aisle.
    for side in (-1, 1):
        r = R_O - 0.14
        th0 = math.asin(AISLE / r) + 0.02
        st = horseshoe(r, side, step=0.25, y=Y_ORCH, th0=th0, end_z=SF + 0.15)
        balustrade(st, Y_ORCH, 0.92, posts_every=3.2, end_posts=True, finials=True)


def balustrade(stations, y0, h, posts_every=3.0, end_posts=True, finials=False, mat="wood", rail_mat="wood", spacing=0.27):
    """Plinth, vase balusters, a moulded rail, square posts; along stations at height y0 (centre line)."""
    wood = M_(mat, "vc")
    railm = M_(rail_mat, "vc")
    gilt = M_("gilt", "vc")
    ph = 0.11
    rail_h = 0.12
    st = [Station(s.p + V(0, y0 - s.p.y, 0), s.ex, s.ey) for s in stations]
    st[0].ex = stations[0].ex
    plinth = [(-0.11, 0.0), (0.11, 0.0), (0.11, ph * 0.7), (0.09, ph), (-0.09, ph), (-0.11, ph * 0.7)]
    plinth = [(a, b) for a, b in plinth]
    sweep(wood, [Station(s.p, s.ex, UP) for s in st], [(a, b) for a, b in reversed([(-p[0], p[1]) for p in plinth])], closed_profile=True, caps=True)
    top = y0 + h
    rail = [(-0.1, -rail_h), (0.1, -rail_h), (0.1, -rail_h + 0.03), (0.125, -0.06), (0.125, -0.03), (0.09, 0.0), (-0.09, 0.0), (-0.125, -0.03), (-0.125, -0.06), (-0.1, -rail_h + 0.03)]
    sweep(railm, [Station(V(s.p.x, top, s.p.z), s.ex, UP) for s in st], [(a, b) for a, b in reversed([(-a, b) for a, b in rail])], closed_profile=True, caps=True)
    sweep(gilt, [Station(V(s.p.x, top + 0.002, s.p.z), s.ex, UP) for s in st], [(0.03, 0.0), (0.0, 0.012), (-0.03, 0.0)])
    along = lengths([s.p for s in st])
    total = along[-1]
    bal = baluster(h - ph - rail_h, 0.11)
    post_at = []
    if end_posts:
        post_at += [0.0, total]
    n_posts = int(total / posts_every)
    post_at += [total * k / max(1, n_posts) for k in range(1, n_posts)]
    count = int(total / spacing)
    k = 0
    for j in range(count + 1):
        s_at = total * j / max(1, count)
        if any(abs(s_at - q) < 0.22 for q in post_at):
            continue
        while k < len(along) - 2 and along[k + 1] < s_at:
            k += 1
        t = (s_at - along[k]) / max(1e-6, along[k + 1] - along[k])
        p = st[k].p.lerp(st[k + 1].p, t)
        place(wood, bal, T(p.x, y0 + ph, p.z))
    k = 0
    for q in post_at:
        k = 0
        while k < len(along) - 2 and along[k + 1] < q:
            k += 1
        t = (q - along[k]) / max(1e-6, along[k + 1] - along[k])
        p = st[k].p.lerp(st[k + 1].p, t)
        o = st[k].ex.lerp(st[k + 1].ex, t).normalized()
        F = frame_at(p, o.cross(UP), UP)
        box(wood, F @ T(0, y0 - p.y + (h + 0.06) / 2, 0), 0.26, h + 0.06, 0.26)
        box(railm, F @ T(0, y0 - p.y + h + 0.08, 0), 0.32, 0.05, 0.32)
        box(gilt, F @ T(0, y0 - p.y + h * 0.55, 0), 0.2, 0.3, 0.272)
        if finials:
            place(gilt, lathe_piece([(0.0, 0.0), (0.07, 0.0), (0.05, 0.04), (0.09, 0.1), (0.08, 0.16), (0.03, 0.2), (0.04, 0.24), (0.0, 0.3)], sides=12), F @ T(0, y0 - p.y + h + 0.105, 0))


# ...... the arcade round the house .....................................................................................

ARC_BAYS = 11
DELTA = math.pi / ARC_BAYS
Y_SPRING = Y_TOP + 3.0
Y_ENT = Y_TOP + 4.75  # the lower entablature
PIER_HW = 0.36
RECESS = 0.6
Y_UP0 = Y_ENT + 0.84  # top of the lower entablature: the upper order stands here
Y_UP_ENT = Y_UP0 + 3.95
Y_TOP_BAL = Y_UP_ENT + 0.55


def piers():
    """The arcade's piers: west arm (from the proscenium), round the back, east arm."""
    pts = []
    arm = CZ - SF
    for k in range(3):
        pts.append(V(CX - R_W, 0, SF + arm * k / 3))
    for j in range(ARC_BAYS + 1):
        pts.append(polar(R_W, -math.pi / 2 + DELTA * j))
    for k in range(2, -1, -1):
        pts.append(V(CX + R_W, 0, SF + arm * k / 3))
    return pts


DOOR_BAY = 3 + (ARC_BAYS - 1) // 2 - 1  # the bay the corridor comes in through (just west of the axis)


def arcade():
    wood = M_("wood", "lm")
    lac = M_("lacquer", "lm")
    velvet = M_("velvet", "lm")
    boards = M_("boards", "lm")
    gilt = M_("gilt", "vc")
    woodv = M_("wood", "vc")
    P = piers()
    centre = V(CX, 0, CZ - 3)
    for b in range(len(P) - 1):
        A, Bp = P[b], P[b + 1]
        mid = (A + Bp) / 2
        ex = (Bp - A).normalized()
        if ex.cross(UP).dot(centre - mid) < 0:
            ex = -ex
        w = (Bp - A).length
        F = frame_at(mid, ex, UP)
        hw = w / 2
        ow = w - 2 * PIER_HW
        door = b == DOOR_BAY
        wall_with_arch(wood, F, -hw, hw, Y_TOP, Y_ENT, 0.0, ow, Y_TOP, Y_SPRING, depth=RECESS)
        if not door:
            # The recess: a dark back and its floor.
            quad(lac, [F @ V(-ow / 2, Y_TOP, -RECESS), F @ V(ow / 2, Y_TOP, -RECESS), F @ V(ow / 2, Y_SPRING + ow / 2, -RECESS), F @ V(-ow / 2, Y_SPRING + ow / 2, -RECESS)], F.to_3x3() @ V(0, 0, 1))
            _uvfix(lac, F, 1.0)
            quad(boards, [F @ V(-ow / 2, Y_TOP, 0.02), F @ V(ow / 2, Y_TOP, 0.02), F @ V(ow / 2, Y_TOP, -RECESS), F @ V(-ow / 2, Y_TOP, -RECESS)], UP)
            # A pair of closed panelled doors in it (to the boxes behind), a gilt-edged lintel over them.
            dh = 2.5
            for sd in (-1, 1):
                door_leaf(F @ T(sd * (ow / 2 - 0.08), Y_TOP, -RECESS + 0.035), ow / 2 - 0.08, dh, -sd)
            box(woodv, F @ T(0, Y_TOP + dh + 0.06, -RECESS + 0.05), ow, 0.12, 0.1)
            box(gilt, F @ T(0, Y_TOP + dh + 0.12, -RECESS + 0.1), ow, 0.02, 0.02)
        # Archivolt: a gilt moulding round the arch, a carved keystone.
        path = [V(-ow / 2 - 0.0, Y_SPRING, 0)] + [V(-ow / 2 * math.cos(math.pi * k / 20), Y_SPRING + ow / 2 * math.sin(math.pi * k / 20), 0) for k in range(21)]
        stations = []
        for i, p in enumerate(path[1:]):
            c = V(0, Y_SPRING, 0)
            o = (p - c).normalized()
            stations.append(Station(F @ p, F.to_3x3() @ o, F.to_3x3() @ V(0, 0, 1)))
        sweep(gilt, stations, list(reversed([(0.0, 0.0), (0.0, 0.03), (0.05, 0.045), (0.11, 0.04), (0.15, 0.015), (0.17, 0.0)])))
        # Impost bands at the springing.
        for s in (-1, 1):
            x0 = s * ow / 2
            x1 = s * hw
            Fi = F @ T((x0 + x1) / 2, Y_SPRING - 0.09, 0.04)
            box(woodv, Fi @ T(0, 0.04, -0.015), abs(x1 - x0), 0.1, 0.05)
            box(gilt, Fi @ T(0, 0.1, -0.012), abs(x1 - x0), 0.02, 0.06)
        # Keystone: a wedge of wood, a gilt scroll on its face.
        keystone(woodv, F @ T(0, Y_SPRING + ow / 2 - 0.06, 0.0), 0.2, 0.32, 0.55, 0.09)
        scroll(gilt, F @ V(0, Y_SPRING + ow / 2 + 0.12, 0.1), F.to_3x3() @ V(1, 0, 0), F.to_3x3() @ V(0, 1, 0), 0.06, turns=1.2, r0=0.018, r1=0.009, tail=0.0)
        # Plinth moulding along the foot of the wall.
        for s in (-1, 1):
            x0 = s * ow / 2
            Fp = F @ T((x0 + s * hw) / 2, Y_TOP + 0.12, 0.02)
            box(woodv, Fp, abs(s * hw - x0), 0.24, 0.05)
        # The upper loggia's back: velvet dark, and its floor.
        quad(velvet, [F @ V(-hw, Y_UP0, -1.4), F @ V(hw, Y_UP0, -1.4), F @ V(hw, Y_TOP_BAL + 0.4, -1.4), F @ V(-hw, Y_TOP_BAL + 0.4, -1.4)], F.to_3x3() @ V(0, 0, 1))
        _uvfix(velvet, F, 1.0)
        quad(lac, [F @ V(-hw, Y_UP0, 0.05), F @ V(hw, Y_UP0, 0.05), F @ V(hw, Y_UP0, -1.4), F @ V(-hw, Y_UP0, -1.4)], UP)
        # The spandrel above the arch to the entablature is part of wall_with_arch; the wall goes on behind the entablature.
    # Pilasters on the piers, with an Ionic capital, a candle sconce on each.
    cap = ionic_pilaster_cap(0.5, 0.09, 0.32)
    for j, p in enumerate(P):
        prev = P[max(0, j - 1)]
        nxt = P[min(len(P) - 1, j + 1)]
        t = (nxt - prev).normalized()
        n = towards_centre(p, t)
        F = frame_at(p, n.cross(UP) * -1, UP)
        if F.to_3x3() @ V(0, 0, 1) and (F.to_3x3() @ V(0, 0, 1)).dot(n) < 0:
            F = frame_at(p, n.cross(UP), UP)
        end = j == 0 or j == len(P) - 1
        hwp = 0.25 if not end else 0.15
        box(woodv, F @ T(0, (Y_TOP + Y_ENT - 0.32) / 2, 0.045), hwp * 2, Y_ENT - 0.32 - Y_TOP, 0.09, skip=("-z",))
        box(woodv, F @ T(0, Y_TOP + 0.15, 0.07), hwp * 2 + 0.08, 0.3, 0.14, skip=("-z",))
        box(gilt, F @ T(0, Y_TOP + 0.31, 0.075), hwp * 2 + 0.06, 0.03, 0.15, skip=("-z",))
        # A sunk gilt panel line down the pilaster.
        for s in (-1, 1):
            box(gilt, F @ T(s * (hwp - 0.06), (Y_TOP + 0.6 + Y_ENT - 0.5) / 2, 0.095), 0.014, Y_ENT - 1.1 - Y_TOP, 0.01)
        for yy in (Y_TOP + 0.6, Y_ENT - 0.5):
            box(gilt, F @ T(0, yy, 0.095), hwp * 2 - 0.1, 0.014, 0.01)
        place(gilt, cap if not end else ionic_pilaster_cap(0.3, 0.09, 0.32), F @ T(0, Y_ENT - 0.32, 0.0))
        if not end and j not in (DOOR_BAY, DOOR_BAY + 1):
            sconce(F @ T(0, Y_TOP + 2.15, 0.1))
    # The lower entablature, the upper order, the top balustrade.
    st = miter(P, towards_centre)
    st = subdivide(st, 0.35)
    lower_ent = [(0.0, 0.0), (0.05, 0.0), (0.05, 0.16), (0.08, 0.18), (0.08, 0.34), (0.1, 0.36), (0.1, 0.4), (0.03, 0.42), (0.03, 0.6), (0.06, 0.62), (0.1, 0.66), (0.2, 0.68), (0.3, 0.72), (0.32, 0.78), (0.32, 0.84), (-1.4, 0.84)]
    sweep(woodv, [Station(s.p + V(0, Y_ENT, 0), s.ex, UP) for s in st], lower_ent[:9])
    sweep(M_("lacquer", "vc"), [Station(s.p + V(0, Y_ENT, 0), s.ex, UP) for s in st], lower_ent[8:12])
    sweep(gilt, [Station(s.p + V(0, Y_ENT, 0), s.ex, UP) for s in st], lower_ent[11:])
    sweep(gilt, [Station(s.p + V(0, Y_ENT + 0.38, 0), s.ex, UP) for s in st], [(0.1, -0.02), (0.12, 0.0), (0.1, 0.02)])
    # Dentils under the cornice.
    along = lengths([s.p for s in st])
    k = 0
    for q in np.arange(0.1, along[-1], 0.16):
        while k < len(along) - 2 and along[k + 1] < q:
            k += 1
        t = (q - along[k]) / max(1e-6, along[k + 1] - along[k])
        p = st[k].p.lerp(st[k + 1].p, t)
        o = st[k].ex.lerp(st[k + 1].ex, t).normalized()
        F = frame_at(p + V(0, Y_ENT + 0.655, 0) + o * 0.1, o.cross(UP) * -1, UP)
        if (F.to_3x3() @ V(0, 0, 1)).dot(o) < 0:
            F = frame_at(p + V(0, Y_ENT + 0.655, 0) + o * 0.1, o.cross(UP), UP)
        box(woodv, F, 0.08, 0.07, 0.1, skip=("-z",))
    # Upper order: a balustrade between pedestals, slender gilt columns, an entablature, the top balustrade and urns.
    bal_st = [Station(s.p + s.ex.normalized() * 0.12, s.ex, UP) for s in st]
    balustrade(bal_st, Y_UP0, 0.82, posts_every=99, end_posts=False, spacing=0.26)
    col_r = 0.15
    sh = shaft(col_r, col_r * 0.85, Y_UP_ENT - 0.28 - Y_UP0 - 0.95, flutes=0, sides=16)
    base = column_base(col_r)
    capc = corinthian(col_r * 0.85, 0.32)
    ur = urn(0.75)
    for j, p in enumerate(P):
        prev = P[max(0, j - 1)]
        nxt = P[min(len(P) - 1, j + 1)]
        n = towards_centre(p, (nxt - prev).normalized())
        c = p + n * 0.12
        box(woodv, T(c.x, Y_UP0 + 0.47, c.z) @ _yaw(n), 0.42, 0.94, 0.42)
        box(gilt, T(c.x, Y_UP0 + 0.92, c.z) @ _yaw(n), 0.46, 0.04, 0.46)
        place(gilt, base, T(c.x, Y_UP0 + 0.94, c.z))
        place(gilt, sh, T(c.x, Y_UP0 + 0.94 + col_r * 0.6, c.z))
        place(gilt, capc, T(c.x, Y_UP_ENT - 0.32, c.z))
        box(woodv, T(c.x, Y_TOP_BAL + 0.45, c.z) @ _yaw(n), 0.4, 0.9, 0.4)
        place(gilt, ur, T(c.x, Y_TOP_BAL + 0.9, c.z))
    up_ent = [(-1.4, 0.0), (0.12, 0.0), (0.14, 0.02), (0.14, 0.2), (0.11, 0.22), (0.11, 0.34), (0.16, 0.38), (0.26, 0.42), (0.28, 0.5), (0.28, 0.55), (-1.4, 0.55)]
    sweep(woodv, [Station(s.p + V(0, Y_UP_ENT, 0), s.ex, UP) for s in st], up_ent[:6])
    sweep(gilt, [Station(s.p + V(0, Y_UP_ENT, 0), s.ex, UP) for s in st], up_ent[5:])
    top_st = [Station(s.p + s.ex.normalized() * 0.1, s.ex, UP) for s in st]
    balustrade(top_st, Y_TOP_BAL, 0.78, posts_every=99, end_posts=False, spacing=0.3)


def keystone(m, F, wb, wt, h, d):
    """A wedge: wb wide at its foot, wt at its top, h tall, standing d proud of the wall (F: z out)."""
    pts = [(-wb / 2, 0.0), (wb / 2, 0.0), (wt / 2, h), (-wt / 2, h)]
    front = [F @ V(x, y, d) for x, y in pts]
    back = [F @ V(x, y, 0.0) for x, y in pts]
    out = F.to_3x3() @ V(0, 0, 1)
    quad(m, front, out)
    for i in range(4):
        j = (i + 1) % 4
        mid = (front[i] + front[j]) / 2 - F @ V(0, h / 2, d)
        quad(m, [front[i], back[i], back[j], front[j]], mid)


def _yaw(n):
    return Ry(math.atan2(n.x, n.z))


def sconce(F, w=None):
    """A wall sconce at F (z out of the wall): an oval backplate, a scrolled arm, a pan and a candle."""
    gilt = M_("gilt", "vc")
    wax = M_("wax", "vc")
    plate = oval_path(F @ V(0, 0, 0.0), F.to_3x3() @ V(1, 0, 0), F.to_3x3() @ V(0, 1, 0), 0.1, 0.17, 24)
    sweep(gilt, plate, list(reversed([(-0.02, 0.0), (0.0, 0.02), (0.02, 0.0)])), closed_path=True)
    ex, ey, ez = (F.to_3x3() @ V(1, 0, 0)), (F.to_3x3() @ V(0, 1, 0)), (F.to_3x3() @ V(0, 0, 1))
    o = F @ V(0, 0, 0)
    arm = []
    for i in range(16):
        t = i / 15
        arm.append(o + ez * (0.02 + 0.3 * t) + ey * (-0.05 + 0.2 * math.sin(math.pi * t * 0.9) - 0.05 * t) + ex * 0)
    tube(gilt, arm, 0.016, sides=6)
    top = arm[-1] + ey * 0.03
    place(gilt, lathe_piece([(0.0, 0.0), (0.03, 0.0), (0.07, 0.035), (0.075, 0.045), (0.02, 0.05), (0.018, 0.08), (0.0, 0.08)], sides=12), T(*top) @ S(1))
    place(wax, lathe_piece([(0.0, 0.0), (0.016, 0.0), (0.016, 0.16), (0.012, 0.172), (0.0, 0.175)], sides=10), T(*(top + V(0, 0.08, 0))))
    FLAMES["house"].append([round(c, 4) for c in (top + V(0, 0.08 + 0.21, 0))] + [FLAME_W["sconce"] if w is None else w])


# ...... the corridor .................................................................................................


def corridor():
    lac = M_("lacquer", "lm")
    wood = M_("wood", "lm")
    boards = M_("boards", "lm")
    woodv = M_("wood", "vc")
    gilt = M_("gilt", "vc")
    hw = COR["halfWidth"]
    z_end = {-1: None, 1: None}
    P = piers()
    A, Bp = P[DOOR_BAY], P[DOOR_BAY + 1]
    # Where each side wall meets the arcade (the bay's piers).
    west, east = (A, Bp) if A.x < Bp.x else (Bp, A)
    z_end[-1], z_end[1] = west.z, east.z
    r0, r1 = COR["rampFrom"], COR["rampTo"]

    def floor_y(z):
        if z >= r0:
            return 0.0
        if z <= r1:
            return Y_TOP
        return Y_TOP * (z - r0) / (r1 - r0)

    def ceil_y(z):
        return 4.2 + (Y_SPRING + (Bp - A).length / 2 - PIER_HW - 4.2) * min(1.0, max(0.0, z / r1))

    zs = [0.0, r0] + [r0 + (r1 - r0) * k / 8 for k in range(1, 9)]
    # Floor: boards up the slope, to the bay's line.
    zfar = min(z_end.values()) - 0.05
    zfl = zs + [zfar]
    for za, zb in zip(zfl, zfl[1:]):
        quad(boards, [V(-hw, floor_y(za), za), V(hw, floor_y(za), za), V(hw, floor_y(zb), zb), V(-hw, floor_y(zb), zb)], V(0, 1, 0), (0, 2))
    # Battens across the slope: a dark strip every 0.5 m to show the rise in the dark.
    for z in np.arange(r0 - 0.25, r1, -0.5):
        y = floor_y(z)
        box(woodv, T(0, y + 0.012, z) @ _slope(Y_TOP / (r1 - r0)), hw * 2 - 0.1, 0.024, 0.05)
    # Side walls: a panelled dado and plain boards above, to the ceiling.
    for side in (-1, 1):
        x = side * hw
        ze = z_end[side]
        n = V(-side, 0, 0)
        zz = [z for z in zs if z > ze] + [ze]
        for za, zb in zip(zz, zz[1:]):
            pts = [V(x, floor_y(za), za), V(x, floor_y(zb), zb), V(x, ceil_y(zb), zb), V(x, ceil_y(za), za)]
            quad(lac, pts, n, (2, 1))
        # Dado rail and panels.
        rail = [Station(V(x, floor_y(z) + 1.0, z), n, UP) for z in np.linspace(0.0, ze + 0.4, 24)]
        sweep(woodv, rail, [(0.0, -0.04), (0.03, -0.03), (0.035, 0.0), (0.02, 0.03), (0.0, 0.04)])
        sweep(woodv, [Station(V(x, floor_y(z) + 0.12, z), n, UP) for z in np.linspace(0.0, ze + 0.4, 24)], [(0.0, -0.12), (0.025, -0.12), (0.025, 0.08), (0.0, 0.12)])
        for z0 in np.arange(-0.3, ze + 0.6, -1.15):
            z1 = z0 - 0.95
            if z1 < ze + 0.4:
                break
            for zz0, zz1, ya, yb in ((z0, z1, 0.32, 0.86),):
                pts = [V(x - side * 0.015, floor_y(zz0) + ya, zz0), V(x - side * 0.015, floor_y(zz1) + ya, zz1), V(x - side * 0.015, floor_y(zz1) + yb, zz1), V(x - side * 0.015, floor_y(zz0) + yb, zz0)]
                for a, b in zip(pts, pts[1:] + pts[:1]):
                    d = b - a
                    F = frame_at((a + b) / 2, d.normalized(), n)
                    box(woodv, F, d.length + 0.03, 0.012, 0.03)
        # Pilaster strips with a thin gilt line, carrying the ceiling beams.
        for z in np.arange(-1.6, ze + 0.5, -1.75):
            yb, yt = floor_y(z), ceil_y(z)
            box(woodv, T(x - side * 0.03, (yb + yt) / 2, z), 0.06, yt - yb, 0.22)
            box(gilt, T(x - side * 0.062, (yb + yt) / 2 + 0.3, z), 0.006, yt - yb - 1.6, 0.012)
            box(woodv, T(0, yt - 0.1, z), hw * 2, 0.2, 0.16)
    # Two low candles on the way up, one each side, so the climb shows in the dark: one by the
    # curtains at the lobby end, one half way up; the door's crack stays the brightest thing ahead.
    for side, z in ((1, -0.95), (-1, -2.45)):
        sconce(frame_at(V(side * (hw - 0.005), floor_y(z) + 2.05, z), V(0, 0, side), UP), w=0.22)
    # Ceiling: boards, rising with the floor.
    zc = zs + [zfar]
    for za, zb in zip(zc, zc[1:]):
        quad(wood, [V(-hw, ceil_y(za), za), V(hw, ceil_y(za), za), V(hw, ceil_y(zb), zb), V(-hw, ceil_y(zb), zb)], V(0, -1, 0), (0, 2))
    # The lobby end: the wall round the doorway, inside.
    d = SPEC["door"]
    dw, dh = d["width"] / 2, d["height"]
    quad(lac, [V(-hw, 0, -0.01), V(-dw, 0, -0.01), V(-dw, 4.2, -0.01), V(-hw, 4.2, -0.01)], V(0, 0, -1), (0, 1))
    quad(lac, [V(dw, 0, -0.01), V(hw, 0, -0.01), V(hw, 4.2, -0.01), V(dw, 4.2, -0.01)], V(0, 0, -1), (0, 1))
    quad(lac, [V(-dw, dh, -0.01), V(dw, dh, -0.01), V(dw, 4.2, -0.01), V(-dw, 4.2, -0.01)], V(0, 0, -1), (0, 1))
    # The doors at the top, a pair opening into the house. Each leaf is its own mesh (parts "door-w",
    # "door-e"): the page swings them, the east one standing open a crack until the visitor comes up the
    # corridor, then both wide (meta.json door: each leaf's hinge and free edge as modelled, at `angle`
    # degrees open, and the point where the two meet when shut). Modelled: west 55 degrees open, east shut.
    Fb = _bay_frame(DOOR_BAY)
    ow = (Bp - A).length - 2 * PIER_HW
    r4 = lambda v: [round(c, 4) for c in v]  # noqa: E731
    leaves = []
    for s in (-1, 1):
        leaf_w = ow / 2
        ang = s * math.radians(DOOR_AJAR) if s > 0 else 0.0
        Fl = Fb @ T(s * ow / 2, Y_TOP, -RECESS - 0.03) @ Ry(ang)
        part = "door-w" if s > 0 else "door-e"
        door_leaf(Fl, leaf_w, Y_SPRING - Y_TOP + 0.4, -s, part=part)
        leaves.append({"part": part, "hinge": r4(Fl @ V(0, 0, 0)), "edge": r4(Fl @ V(-s * leaf_w, 0, 0)), "angle": DOOR_AJAR if s > 0 else 0})
        if os.environ.get("THEATER_DOORS"):
            print("leaf", s, [tuple(round(c, 3) for c in (Fl @ V(-s * x, 0, z)))[::2] for x, z in ((0, 0.04), (leaf_w, 0.04), (leaf_w, -0.04), (0, -0.04))])
    DOOR_META.update(leaves=leaves, shut=r4(Fb @ V(0, Y_TOP, -RECESS - 0.03)), height=round(Y_SPRING - Y_TOP + 0.4, 4))
    # The corridor's end wall, in the doors' plane: closes the reveal round the doorway and the arch's
    # lunette above the leaves, so the house shows only through the door itself. A plain architrave on
    # the corridor side frames the opening.
    dz = -RECESS - 0.1
    bw = (Bp - A).length / 2 + 0.35
    dh_ = Y_SPRING - Y_TOP + 0.4
    y_hi = Y_SPRING + (Bp - A).length / 2 + 0.3
    pieces = [(-bw, -ow / 2, Y_TOP - 0.05, y_hi), (ow / 2, bw, Y_TOP - 0.05, y_hi), (-ow / 2, ow / 2, Y_TOP + dh_, y_hi)]
    for x0, x1, y0, y1 in pieces:
        for face in (1, -1):
            quad(lac, [Fb @ V(x0, y0, dz), Fb @ V(x1, y0, dz), Fb @ V(x1, y1, dz), Fb @ V(x0, y1, dz)], Fb.to_3x3() @ V(0, 0, -face), (0, 1))
            _uvfix(lac, Fb, 1.0)
    for x0, x1, y0, y1 in ((-ow / 2 - 0.16, -ow / 2, Y_TOP, Y_TOP + dh_ + 0.16), (ow / 2, ow / 2 + 0.16, Y_TOP, Y_TOP + dh_ + 0.16), (-ow / 2 - 0.16, ow / 2 + 0.16, Y_TOP + dh_, Y_TOP + dh_ + 0.16)):
        box(woodv, Fb @ T((x0 + x1) / 2, (y0 + y1) / 2, dz - 0.03), x1 - x0, y1 - y0, 0.06)
    for sx in (-1, 1):
        box(gilt, Fb @ T(sx * (ow / 2 + 0.13), Y_TOP + (dh_ + 0.13) / 2, dz - 0.062), 0.012, dh_ + 0.13, 0.008)
    box(gilt, Fb @ T(0, Y_TOP + dh_ + 0.13, dz - 0.062), ow + 0.27, 0.012, 0.008)
    # The lobby end: a pair of heavy velvet curtains tied back either side of the doorway, under a
    # fringed pelmet, so the corridor opens from the lobby like a box in a theatre and closes behind.
    for side in (-1, 1):
        portiere(side, hw, d["width"] / 2)
    pelmet(hw)


def _slope(k):
    return Matrix.Rotation(math.atan(k), 4, "X")


def _bay_frame(b):
    P = piers()
    A, Bp = P[b], P[b + 1]
    mid = (A + Bp) / 2
    ex = (Bp - A).normalized()
    centre = V(CX, 0, CZ - 3)
    if ex.cross(UP).dot(centre - mid) < 0:
        ex = -ex
    return frame_at(mid, ex, UP)


DOOR_META = {}

# The curtains at the lobby end of the corridor: depth inside the doorway, the tie-back's height.
PORT_Z = -0.32
PORT_TIE = 1.15
PORT_TOP = 3.9
# (the pelmet hangs over the curtains' heads, in front of them)
PELMET_TOP = 4.17


def portiere(side, hw, dw):
    """One curtain of the pair: hung across from the wall to the middle, drawn back to the wall at the
    tie-back, falling below it to a pool on the floor. Deep pleats, more where it is gathered."""
    drape = M_("drape", "vc")
    rows, cols = 34, 26
    x_wall = side * (hw - 0.04)
    grid = []
    for r in range(rows + 1):
        y = PORT_TOP * (1 - r / rows)
        # How far toward the middle the cloth reaches at this height: to the middle at the top,
        # gathered to the wall at the tie-back, spreading again below it.
        if y >= PORT_TIE:
            k = (y - PORT_TIE) / (PORT_TOP - PORT_TIE)
            reach = 0.32 + (dw + 0.08 - 0.32) * (k ** 1.6)
        else:
            k = (PORT_TIE - y) / PORT_TIE
            reach = 0.32 + 0.22 * math.sin(k * math.pi / 2) ** 1.3
        gather = 1.0 - (reach - 0.32) / (dw + 0.08 - 0.32) if y >= PORT_TIE else 1.0
        amp = 0.03 + 0.06 * gather
        row = []
        for c in range(cols + 1):
            u = c / cols
            x = x_wall - side * reach * u
            ph = u * 7.5 * math.pi + 0.4 * side
            z = PORT_Z + amp * math.sin(ph) - 0.05 * gather * (1 - u)
            # The hem breaks on the floor and pools a little.
            yy = y if r < rows else 0.0
            if y < 0.15:
                z += 0.06 * (1 - y / 0.15) * math.cos(ph * 0.5)
            row.append(V(x, yy, z))
        grid.append(row)
    # Both faces of the cloth, each with its own vertices (a face and its reverse on the same ones
    # would be merged away), a couple of millimetres apart.
    for face_dir in (1, -1):
        ids = [[drape.vert(p + V(0, 0, 0.002 * face_dir)) for p in row] for row in grid]
        for r in range(rows):
            for c in range(cols):
                a, b, cc, d_ = ids[r][c], ids[r][c + 1], ids[r + 1][c + 1], ids[r + 1][c]
                drape.face([a, b, cc, d_], [(c / cols, r / rows), ((c + 1) / cols, r / rows), ((c + 1) / cols, (r + 1) / rows), (c / cols, (r + 1) / rows)], expect=V(0, 0, face_dir))
    # The tie-back: a gilt cord round the gathered cloth, a tassel hanging from it.
    gilt = M_("gilt", "vc")
    xc = x_wall - side * 0.16
    for a0 in range(12):
        a1 = a0 + 1
        p0 = V(xc + 0.2 * math.cos(a0 * math.pi / 6), PORT_TIE, PORT_Z + 0.1 * math.sin(a0 * math.pi / 6))
        p1 = V(xc + 0.2 * math.cos(a1 * math.pi / 6), PORT_TIE, PORT_Z + 0.1 * math.sin(a1 * math.pi / 6))
        dd = p1 - p0
        box(gilt, frame_at((p0 + p1) / 2, dd.normalized(), UP), dd.length + 0.01, 0.025, 0.025)
    tx = xc - side * 0.2
    place(gilt, lathe_piece([(0.0, 0.0), (0.045, 0.02), (0.05, 0.12), (0.03, 0.2), (0.022, 0.24), (0.03, 0.27), (0.0, 0.3)], sides=10), T(tx, PORT_TIE - 0.34, PORT_Z + 0.05))
    box(gilt, T(tx, PORT_TIE - 0.02, PORT_Z + 0.05), 0.012, 0.06, 0.012)


def pelmet(hw):
    """A deep velvet pelmet across the top, scalloped, with a gilt fringe-rail along its foot."""
    drape = M_("drape", "vc")
    gilt = M_("gilt", "vc")
    z = PORT_Z - 0.1
    n = 48
    top, depth = PELMET_TOP, 0.42
    pts_t, pts_b = [], []
    for i in range(n + 1):
        x = -hw + 0.04 + (2 * hw - 0.08) * i / n
        scallop = 0.12 * abs(math.sin(i / n * 4 * math.pi))
        zz = z + 0.03 * math.sin(i / n * 16 * math.pi)
        pts_t.append(V(x, top, zz))
        pts_b.append(V(x, top - depth + scallop, zz))
    for face_dir in (1, -1):
        ids_t = [drape.vert(p + V(0, 0, 0.002 * face_dir)) for p in pts_t]
        ids_b = [drape.vert(p + V(0, 0, 0.002 * face_dir)) for p in pts_b]
        for i in range(n):
            drape.face([ids_t[i], ids_t[i + 1], ids_b[i + 1], ids_b[i]], [(i / n, 0), ((i + 1) / n, 0), ((i + 1) / n, 1), (i / n, 1)], expect=V(0, 0, face_dir))
    for i in range(n):
        a, b = pts_b[i], pts_b[i + 1]
        dd = b - a
        box(gilt, frame_at((a + b) / 2 + V(0, 0.01, 0.025), dd.normalized(), UP), dd.length + 0.004, 0.035, 0.02)
    box(gilt, T(0, top + 0.03, z), 2 * hw - 0.06, 0.06, 0.08)


def door_leaf(F, w, h, dirx, part=None):
    """A panelled door leaf hanging from F's origin, reaching w toward local x * dirx, h tall."""
    lac = M_("lacquer", "vc", part)
    woodv = M_("wood", "vc", part)
    gilt = M_("gilt", "vc", part)
    cx_ = dirx * w / 2
    box(lac, F @ T(cx_, h / 2, 0), w, h, 0.06)
    for y0, y1 in ((0.25, h * 0.45), (h * 0.5, h - 0.25)):
        for zf in (0.035, -0.035):
            Fp = F @ T(cx_, (y0 + y1) / 2, zf)
            box(woodv, Fp, w - 0.3, y1 - y0, 0.02)
            box(gilt, Fp @ T(0, (y1 - y0) / 2 - 0.02, 0.012 * (1 if zf > 0 else -1)), w - 0.34, 0.012, 0.006)
            box(gilt, Fp @ T(0, -(y1 - y0) / 2 + 0.02, 0.012 * (1 if zf > 0 else -1)), w - 0.34, 0.012, 0.006)
    place(gilt, lathe_piece([(0.0, 0.0), (0.03, 0.0), (0.035, 0.02), (0.02, 0.04), (0.0, 0.05)], sides=10), F @ T(dirx * (w - 0.12), h * 0.47, 0.03) @ Matrix.Rotation(math.pi / 2, 4, "X"))


# ...... the proscenium ...............................................................................................

PR_Z = SF + 0.0  # its front face
COLS = (6.55, 7.6)  # column axes, from the house's axis
COL_R = 0.3
Y_PED = 1.7
Y_CAP = 8.4
Y_PENT = 9.15  # entablature
Y_ATTIC = 10.55
Y_PTOP = 13.7


def proscenium():
    lac = M_("lacquer", "lm")
    lacv = M_("lacquer", "vc")
    gilt = M_("gilt", "vc")
    woodv = M_("wood", "vc")
    xL, xR = CX - R_W, CX + R_W
    F = frame_at(V(CX, 0, PR_Z), V(1, 0, 0), UP)
    out = V(0, 0, 1)
    # The front face, round the opening and the two niches.
    for s in (-1, 1):
        u0, u1 = s * OPEN, s * R_W
        a, b = min(u0, u1), max(u0, u1)
        niche_u = s * 9.45
        wall_with_arch(lac, F, a, b, Y_ORCH, Y_PENT, niche_u, 1.25, 2.6, 5.9)
    quad(lac, [F @ V(-R_W, Y_PENT, 0), F @ V(R_W, Y_PENT, 0), F @ V(R_W, Y_PTOP + 0.6, 0), F @ V(-R_W, Y_PTOP + 0.6, 0)], out, (0, 1))
    # The reveal of the opening: sides and soffit, lacquer, a gilt bead on the front edge.
    for s in (-1, 1):
        x = CX + s * OPEN
        quad(lac, [V(x, Y_STAGE, PR_Z), V(x, Y_STAGE, PR_Z - PROS_T), V(x, OPEN_H, PR_Z - PROS_T), V(x, OPEN_H, PR_Z)], V(-s, 0, 0), (2, 1))
    quad(lac, [V(CX - OPEN, OPEN_H, PR_Z), V(CX + OPEN, OPEN_H, PR_Z), V(CX + OPEN, OPEN_H, PR_Z - PROS_T), V(CX - OPEN, OPEN_H, PR_Z - PROS_T)], V(0, -1, 0), (0, 2))
    # The back (stage side): plain lacquer.
    for s in (-1, 1):
        a, b = sorted((CX + s * OPEN, CX + s * SHW))
        quad(lac, [V(b, 0, PR_Z - PROS_T), V(a, 0, PR_Z - PROS_T), V(a, Y_PTOP, PR_Z - PROS_T), V(b, Y_PTOP, PR_Z - PROS_T)], V(0, 0, -1), (0, 1))
    quad(lac, [V(CX + OPEN, OPEN_H, PR_Z - PROS_T), V(CX - OPEN, OPEN_H, PR_Z - PROS_T), V(CX - OPEN, Y_PTOP, PR_Z - PROS_T), V(CX + OPEN, Y_PTOP, PR_Z - PROS_T)], V(0, 0, -1), (0, 1))
    # Opening frame: a broad gilt architrave round the opening (up the sides, across the top).
    path = [V(CX - OPEN, Y_STAGE + 0.05, PR_Z), V(CX - OPEN, OPEN_H, PR_Z), V(CX + OPEN, OPEN_H, PR_Z), V(CX + OPEN, Y_STAGE + 0.05, PR_Z)]
    st = []
    for i, p in enumerate(path):
        if i in (1, 2):
            o = V(-1 if i == 1 else 1, 1, 0).normalized() * math.sqrt(2)
        else:
            o = V(-1 if i == 0 else 1, 0, 0)
        st.append(Station(p, o, out))
        st[-1].ex = o
    archi = [(0.0, 0.0), (0.0, 0.05), (0.05, 0.07), (0.12, 0.07), (0.14, 0.1), (0.24, 0.1), (0.26, 0.13), (0.36, 0.12), (0.4, 0.07), (0.42, 0.0)]
    sweep(gilt, st, list(reversed(archi)))
    # Corner brackets at the top of the opening: a scroll hanging down each side.
    for s in (-1, 1):
        c = V(CX + s * (OPEN - 0.35), OPEN_H - 0.45, PR_Z + 0.06)
        scroll(gilt, c, V(-s, 0, 0), V(0, 1, 0), 0.22, turns=1.4, r0=0.05, r1=0.02)
        scroll(gilt, c + V(-s * 0.05, -0.55, 0), V(-s, 0, 0), V(0, -1, 0), 0.12, turns=1.2, r0=0.035, r1=0.015, tail=0.6)
    # Giant order: paired fluted gilt columns on pedestals either side, carrying the entablature.
    sh = shaft(COL_R, COL_R * 0.86, Y_CAP - Y_PED - COL_R * 0.6, flutes=20, sides=60)
    base = column_base(COL_R)
    cap = corinthian(COL_R * 0.86, Y_PENT - Y_CAP)
    for s in (-1, 1):
        ua, ub = COLS
        ped_c = CX + s * (ua + ub) / 2
        pw = (ub - ua) + 0.9
        zc = PR_Z + 0.5
        box(lacv, T(ped_c, (Y_ORCH + Y_PED) / 2, zc - 0.05), pw, Y_PED - Y_ORCH, 1.1, skip=("-z",))
        for yy, hh, dd in ((Y_PED - 0.08, 0.16, 1.2), (Y_PED - 0.2, 0.05, 1.16), (Y_ORCH + 0.12, 0.24, 1.18)):
            box(gilt if hh < 0.1 else woodv, T(ped_c, yy, zc - 0.05 + (dd - 1.1) / 2), pw + (dd - 1.1), hh, dd, skip=("-z",))
        # A sunk panel on the pedestal face.
        Fp = frame_at(V(ped_c, (Y_ORCH + Y_PED) / 2 + 0.15, zc + 0.5), V(1, 0, 0), UP)
        panel_frame(gilt, Fp, pw - 0.4, Y_PED - Y_ORCH - 0.9)
        for u in COLS:
            x = CX + s * u
            place(gilt, base, T(x, Y_PED, zc))
            place(gilt, sh, T(x, Y_PED + COL_R * 0.6, zc))
            place(gilt, cap, T(x, Y_CAP, zc))
            # The pilaster behind each column.
            box(lacv, T(x, (Y_PED + Y_CAP) / 2, PR_Z + 0.06), COL_R * 2.1, Y_CAP - Y_PED, 0.12, skip=("-z",))
    # Entablature across the whole front, breaking forward over the column pairs.
    a0, a1 = COLS[0] - 0.45, COLS[1] + 0.45
    pts = [V(CX - R_W - 0.01, 0, PR_Z + 0.3), V(CX - a1, 0, PR_Z + 0.3), V(CX - a1, 0, PR_Z + 0.95), V(CX - a0, 0, PR_Z + 0.95), V(CX - a0, 0, PR_Z + 0.3),
           V(CX + a0, 0, PR_Z + 0.3), V(CX + a0, 0, PR_Z + 0.95), V(CX + a1, 0, PR_Z + 0.95), V(CX + a1, 0, PR_Z + 0.3), V(CX + R_W + 0.01, 0, PR_Z + 0.3)]
    st = _ent_stations(pts)
    ent = [(-0.3, 0.0), (0.0, 0.0), (0.0, 0.2), (0.04, 0.22), (0.04, 0.42), (0.08, 0.45), (0.08, 0.5)]
    frieze = [(0.08, 0.5), (0.0, 0.53), (0.0, 0.9)]
    cornice = [(0.0, 0.9), (0.06, 0.93), (0.1, 0.98), (0.2, 1.02), (0.36, 1.08), (0.42, 1.18), (0.45, 1.3), (0.45, 1.4), (-0.3, 1.4)]
    sweep(gilt, [Station(s.p + V(0, Y_PENT, 0), s.ex, UP) for s in st], ent)
    sweep(lacv, [Station(s.p + V(0, Y_PENT, 0), s.ex, UP) for s in st], frieze)
    sweep(gilt, [Station(s.p + V(0, Y_PENT, 0), s.ex, UP) for s in st], cornice)
    # Modillions under the cornice.
    along = lengths([s.p for s in st])
    k = 0
    for q in np.arange(0.15, along[-1], 0.42):
        while k < len(along) - 2 and along[k + 1] < q:
            k += 1
        t = (q - along[k]) / max(1e-6, along[k + 1] - along[k])
        p = st[k].p.lerp(st[k + 1].p, t)
        o = st[k].ex.lerp(st[k + 1].ex, t).normalized()
        if o.z < 0.7:
            continue
        box(gilt, T(p.x, Y_PENT + 1.03, p.z + 0.17), 0.1, 0.09, 0.3)
    # Attic: panels over the column pairs, a cartouche over the middle with scrolls, garlands, urns on top.
    for s in (-1, 1):
        ua, ub = COLS
        u = CX + s * (ua + ub) / 2
        box(lacv, T(u, (Y_ATTIC + Y_PTOP) / 2, PR_Z + 0.25), (ub - ua) + 0.6, Y_PTOP - Y_ATTIC, 0.5, skip=("-z",))
        panel_frame(gilt, frame_at(V(u, (Y_ATTIC + Y_PTOP) / 2, PR_Z + 0.5), V(1, 0, 0), UP), (ub - ua) + 0.1, Y_PTOP - Y_ATTIC - 0.6)
        place(gilt, urn(1.1), T(u, Y_PTOP + 0.35, PR_Z + 0.25))
        box(lacv, T(u, Y_PTOP + 0.17, PR_Z + 0.25), 0.7, 0.34, 0.6)
        # Niche: a gilt surround, a shell head, an urn on a plinth inside.
        nu = CX + s * 9.45
        niche(nu)
        # A medallion over the niche.
        oval = oval_path(V(nu, 7.55, PR_Z + 0.02), V(1, 0, 0), UP, 0.55, 0.42, 40)
        sweep(gilt, oval, list(reversed([(0.0, 0.0), (0.04, 0.05), (0.1, 0.06), (0.14, 0.02), (0.15, 0.0)])), closed_path=True)
        quad(lacv, [V(nu - 0.5, 7.15, PR_Z + 0.015), V(nu + 0.5, 7.15, PR_Z + 0.015), V(nu + 0.5, 7.95, PR_Z + 0.015), V(nu - 0.5, 7.95, PR_Z + 0.015)], out, (0, 1))
        # Garland from the attic panel toward the cartouche.
        g0 = V(CX + s * (ua - 0.3), Y_PTOP - 0.7, PR_Z + 0.12)
        g1 = V(CX + s * 2.3, Y_PTOP - 0.9, PR_Z + 0.12)
        garland(g0, g1, 0.75)
        g2 = V(CX + s * (ub + 0.3), Y_PTOP - 0.7, PR_Z + 0.12)
        g3 = V(CX + s * (R_W - 0.3), Y_PTOP - 0.85, PR_Z + 0.12)
        garland(g2, g3, 0.6)
    cartouche(V(CX, (Y_ATTIC + Y_PTOP) / 2 + 0.2, PR_Z))
    # Top cornice of the attic.
    st2 = [Station(V(CX - R_W, Y_PTOP, PR_Z + 0.05 + 0.0), V(0, 0, 1), UP), Station(V(CX + R_W, Y_PTOP, PR_Z + 0.05), V(0, 0, 1), UP)]
    st2 = subdivide(st2, 0.5)
    sweep(gilt, st2, [(-0.2, -0.12), (0.0, -0.12), (0.06, -0.08), (0.14, -0.02), (0.18, 0.06), (0.18, 0.12), (-0.2, 0.12)])
    # Apron: the stage front under the opening, lacquer, a gilt moulding at its top.
    hwst = STAIRS["halfWidth"]
    for a, b in ((CX - OPEN, CX - hwst), (CX + hwst, CX + OPEN)):
        quad(lac, [V(a, Y_ORCH, SF), V(b, Y_ORCH, SF), V(b, Y_STAGE, SF), V(a, Y_STAGE, SF)], V(0, 0, 1), (0, 1))
        sweep(gilt, subdivide([Station(V(a, Y_STAGE - 0.05, SF), V(0, 0, 1), UP), Station(V(b, Y_STAGE - 0.05, SF), V(0, 0, 1), UP)], 0.4), [(0.0, -0.06), (0.03, -0.04), (0.04, 0.0), (0.02, 0.04), (0.0, 0.05)])
        for xx in np.linspace(a + 0.45, b - 0.45, max(2, int((b - a) / 1.2))):
            panel_frame(gilt, frame_at(V(xx, (Y_ORCH + Y_STAGE) / 2 - 0.05, SF + 0.005), V(1, 0, 0), UP), 0.8, 0.7)
    _ = (xL, xR, woodv)


def _ent_stations(pts):
    """Mitred stations for the proscenium entablature: a toward the house, or sideways at the breaks."""
    out = []
    for i, p in enumerate(pts):
        ns = []
        if i > 0:
            ns.append(_seg_normal(pts, i - 1))
        if i < len(pts) - 1:
            ns.append(_seg_normal(pts, i))
        n = sum(ns, Vector()) / len(ns)
        n.normalize()
        s = Station(p, n, UP)
        s.ex = n / max(0.3, n.dot(ns[0]))
        out.append(s)
    return subdivide(out, 0.4)


def _seg_normal(pts, i):
    """Normal of segment i of the entablature's line, pointing out of the solid (toward the house or sideways)."""
    a, b = pts[i], pts[i + 1]
    t = (b - a).normalized()
    if abs(t.x) > 0.5:
        return V(0, 0, 1)
    # A return at a break: points away from the column pair's middle.
    mid_x = (a.x + b.x) / 2
    for s in (-1, 1):
        if abs(mid_x - (CX + s * (COLS[0] - 0.45))) < 1e-3:
            return V(-s, 0, 0)
        if abs(mid_x - (CX + s * (COLS[1] + 0.45))) < 1e-3:
            return V(s, 0, 0)
    return V(0, 0, 1)


def panel_frame(m, F, w, h, prof=0.03):
    """A thin gilt moulding round a w x h rectangle on F's plane (z out)."""
    hw, hh = w / 2, h / 2
    for (x0, y0), (x1, y1) in (((-hw, -hh), (hw, -hh)), ((hw, -hh), (hw, hh)), ((hw, hh), (-hw, hh)), ((-hw, hh), (-hw, -hh))):
        a, b = F @ V(x0, y0, 0.0), F @ V(x1, y1, 0.0)
        d = b - a
        Fm = frame_at((a + b) / 2 + (F.to_3x3() @ V(0, 0, 0.012)), d.normalized(), F.to_3x3() @ V(0, 0, 1))
        box(m, Fm, d.length + prof, prof, 0.024)


def niche(u):
    """A round-headed niche in the proscenium face at u, with a shell head and an urn inside."""
    lacv = M_("lacquer", "vc")
    gilt = M_("gilt", "vc")
    w, y0, spring, depth = 1.25, 2.6, 5.9, 0.42
    r = w / 2
    c = V(u, 0, PR_Z)
    # The hollow: half a cylinder (seen from inside), a half-dome of flutes for its head.
    lathe(lacv, [(r, spring), (r, y0)], T(c.x, 0, c.z) @ Ry(math.pi), sides=16, arc=(0.0, math.pi))
    shell = [(r * math.cos(a), spring + r * math.sin(a)) for a in np.linspace(math.pi / 2, 0, 9)]
    shell = [(max(0.0, x), y) for x, y in shell]
    lathe(gilt, shell, T(c.x, 0, c.z) @ Ry(math.pi), sides=24, arc=(0.0, math.pi), radius=lambda rr, ang: rr * (1 - 0.12 * abs(math.sin(6 * ang))))
    quad(lacv, [V(u - r, y0, c.z), V(u + r, y0, c.z), V(u + r, y0, c.z - depth * 0 - r), V(u - r, y0, c.z - r)], UP)
    # Surround: gilt moulding up the sides and over the head.
    path = [V(u - r, y0, 0)] + [V(u - r * math.cos(math.pi * k / 20), spring + r * math.sin(math.pi * k / 20), 0) for k in range(21)] + [V(u + r, y0, 0)]
    st = []
    for i, p in enumerate(path):
        if p.y <= spring + 1e-6 and i in (0, len(path) - 1):
            o = V(-1 if p.x < u else 1, 0, 0)
        else:
            o = (p - V(u, spring, 0)).normalized() if p.y > spring - 1e-6 else V(-1 if p.x < u else 1, 0, 0)
        st.append(Station(V(p.x, p.y, PR_Z), o, V(0, 0, 1)))
    sweep(gilt, st, list(reversed([(0.0, 0.0), (0.0, 0.03), (0.05, 0.05), (0.12, 0.045), (0.16, 0.0)])))
    # Sill and urn.
    box(gilt, T(u, y0 - 0.05, PR_Z - r + 0.1 + 0.08), w + 0.3, 0.1, r + 0.2 + 0.16)
    box(lacv, T(u, y0 + 0.2, PR_Z - r * 0.45), 0.4, 0.4, 0.4)
    place(gilt, urn(1.35), T(u, y0 + 0.4, PR_Z - r * 0.45))


def cartouche(c):
    """The arms over the opening: an oval shield in a scrolled gilt frame with a shell on top."""
    gilt = M_("gilt", "vc")
    lacv = M_("lacquer", "vc")
    z = c.z + 0.1
    oval = oval_path(V(c.x, c.y, z), V(1, 0, 0), UP, 0.95, 1.2, 56)
    sweep(gilt, oval, list(reversed([(-0.02, 0.0), (0.0, 0.06), (0.1, 0.12), (0.22, 0.1), (0.3, 0.04), (0.32, 0.0)])), closed_path=True)
    pts = [V(c.x + 0.95 * math.cos(t), c.y + 1.2 * math.sin(t), z + 0.02) for t in np.linspace(0, 2 * math.pi, 48, endpoint=False)]
    ids = [lacv.vert(p) for p in pts]
    lacv.face(ids, [(p.x, p.y) for p in pts], V(0, 0, 1))
    # A gilt cross-band and a smaller oval inside, so the field reads as carved.
    oval2 = oval_path(V(c.x, c.y, z + 0.02), V(1, 0, 0), UP, 0.55, 0.75, 40)
    sweep(gilt, oval2, list(reversed([(-0.015, 0.0), (0.0, 0.03), (0.015, 0.0)])), closed_path=True)
    for s in (-1, 1):
        scroll(gilt, V(c.x + s * 1.35, c.y + 0.35, z + 0.08), V(s, 0, 0), UP, 0.32, turns=1.5, r0=0.08, r1=0.03)
        scroll(gilt, V(c.x + s * 1.2, c.y - 0.95, z + 0.08), V(s, 0, 0), V(0, -1, 0), 0.26, turns=1.4, r0=0.07, r1=0.025)
        # Big C-scrolls running out along the attic.
        scroll(gilt, V(c.x + s * 2.2, c.y - 0.2, z + 0.05), V(-s, 0, 0), UP, 0.45, turns=1.25, r0=0.1, r1=0.035, tail=1.4)
    # Shell crest.
    shell = [(0.7 * math.cos(a), 0.7 * math.sin(a)) for a in np.linspace(math.pi / 2, 0, 8)]
    lathe(gilt, [(max(0, x), y) for x, y in shell], T(c.x, c.y + 1.25, z) @ Matrix.Rotation(math.pi / 2, 4, "X") @ S(1, 0.35, 1), sides=20, arc=(0, math.pi), radius=lambda rr, a: rr * (1 - 0.15 * abs(math.sin(7 * a))))
    # Pendant drop under it.
    place(gilt, lathe_piece([(0.0, 0.0), (0.05, 0.05), (0.12, 0.2), (0.1, 0.32), (0.05, 0.4), (0.0, 0.45)], sides=12), T(c.x, c.y - 1.75, z + 0.05))


def garland(a, b, sag):
    """A swag of laurel between two points, fatter in the middle, a ribbon knot at each end."""
    gilt = M_("gilt", "vc")
    pts = []
    for i in range(33):
        t = i / 32
        p = a.lerp(b, t) + V(0, -sag * 4 * t * (1 - t), 0)
        pts.append(p)
    al = lengths(pts)
    rings = []
    sides = 8
    prev = None
    stations = []
    for i, p in enumerate(pts):
        d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        ex = d.cross(V(0, 0, 1)).normalized()
        ey = V(0, 0, 1)
        t = i / 32
        rr = 0.05 + 0.1 * math.sin(math.pi * t) ** 1.2
        stations.append((p, ex, ey, rr, al[i]))
    for p, ex, ey, rr, s in stations:
        ring = []
        for k in range(sides):
            ang = 2 * math.pi * k / sides
            bump = 1 + 0.22 * math.sin(s * 38 + k * 1.7) * math.cos(ang * 2)
            ring.append(gilt.vert(p + (ex * math.cos(ang) + ey * math.sin(ang)) * rr * bump))
        rings.append(ring)
    for i in range(len(rings) - 1):
        for k in range(sides):
            k1 = (k + 1) % sides
            p, ex, ey, _, _ = stations[i]
            ang = 2 * math.pi * (k + 0.5) / sides
            gilt.face([rings[i][k], rings[i + 1][k], rings[i + 1][k1], rings[i][k1]], [(0, 0), (1, 0), (1, 1), (0, 1)], ex * math.cos(ang) + ey * math.sin(ang))
    _ = (rings, prev)
    for e in (a, b):
        place(gilt, lathe_piece([(0.0, 0.0), (0.08, 0.0), (0.1, 0.06), (0.06, 0.12), (0.0, 0.14)], sides=10), T(e.x, e.y - 0.05, e.z) @ Matrix.Rotation(math.pi / 2, 4, "X"))
        tube(gilt, [e + V(0, -0.05, 0.03), e + V(0.05, -0.3, 0.05), e + V(-0.04, -0.55, 0.04)], 0.025, sides=6, r1=0.012)


# ...... the stage ....................................................................................................


def stage():
    boards = M_("boards", "lm")
    lac = M_("lacquer", "lm")
    velvet = M_("velvet", "lm")
    wood = M_("wood", "lm")
    woodv = M_("wood", "vc")
    gilt = M_("gilt", "vc")
    # Floor, from the front edge under the opening to the back wall.
    quad(boards, [V(SX0, Y_STAGE, SF), V(SX1, Y_STAGE, SF), V(SX1, Y_STAGE, SB), V(SX0, Y_STAGE, SB)], UP, (0, 2))
    # The wing grooves: dark slots across the floor where each pair of flats stands.
    for z in FLATS_Z:
        for s in (-1, 1):
            a, b = sorted((CX + s * SHW, CX + s * (FLATS_IN - 0.4)))
            box(M_("lacquer", "vc"), T((a + b) / 2, Y_STAGE + 0.002, z + 0.16), b - a, 0.004, 0.05)
            box(M_("lacquer", "vc"), T((a + b) / 2, Y_STAGE + 0.002, z - 0.16), b - a, 0.004, 0.05)
    # Side walls and the back: plain dark boards; a pleated velvet backcloth at the back.
    Hs = 12.0
    for s in (-1, 1):
        x = CX + s * SHW
        quad(lac, [V(x, 0, SF - PROS_T), V(x, 0, SB), V(x, Hs, SB), V(x, Hs, SF - PROS_T)], V(-s, 0, 0), (2, 1))
    pleat = []
    n = int((SX1 - SX0) / 0.25)
    for k in range(n + 1):
        x = SX0 + (SX1 - SX0) * k / n
        pleat.append(V(x, 0, SB - 0.14 - 0.1 * math.cos(2 * math.pi * k / 2)))
    st = []
    for i, p in enumerate(pleat):
        d = (pleat[min(i + 1, n)] - pleat[max(i - 1, 0)]).normalized()
        nrm = V(-d.z, 0, d.x)
        if nrm.z < 0:
            nrm = -nrm
        st.append(Station(p, nrm, UP))
    sweep(velvet, st, list(reversed([(0.0, Hs), (0.0, 0.0)])), smooth_profile=True)
    # Borders: black velvet valances across the stage, hiding the dark above.
    for z in [SF - PROS_T - 0.2] + [zf - 0.35 for zf in FLATS_Z]:
        border(z, 7.3, Hs)
    # Steps up from the orchestra, with gilt-capped cheeks.
    hwst = STAIRS["halfWidth"]
    z0, z1 = STAIRS["z0"], STAIRS["z1"]
    k = 3
    run = (z0 - z1) / k
    for i in range(k):
        y = Y_ORCH + (i + 1) * (Y_STAGE - Y_ORCH) / k
        za, zb = z0 - i * run, z0 - (i + 1) * run
        quad(wood, [V(CX - hwst, y, za), V(CX + hwst, y, za), V(CX + hwst, y, zb), V(CX - hwst, y, zb)], UP, (0, 2))
        quad(wood, [V(CX - hwst, y - (Y_STAGE - Y_ORCH) / k, za), V(CX + hwst, y - (Y_STAGE - Y_ORCH) / k, za), V(CX + hwst, y, za), V(CX - hwst, y, za)], V(0, 0, 1), (0, 1))
        box(woodv, T(CX, y - 0.015, za + 0.01), hwst * 2, 0.03, 0.04)
    for s in (-1, 1):
        x = CX + s * (hwst + 0.08)
        prof = [(z0 + 0.02, Y_ORCH), (z0 + 0.02, Y_ORCH + 0.55), (z1, Y_STAGE + 0.55), (z1, Y_ORCH)]
        for dx, sg in ((-0.08, -1), (0.08, 1)):
            pts = [V(x + dx, yy, zz) for zz, yy in prof]
            ids = [woodv.vert(p) for p in pts]
            woodv.face(ids, [(p.z, p.y) for p in pts], V(sg, 0, 0))
        quad(woodv, [V(x - 0.08, Y_ORCH + 0.55, z0 + 0.02), V(x + 0.08, Y_ORCH + 0.55, z0 + 0.02), V(x + 0.08, Y_ORCH, z0 + 0.02), V(x - 0.08, Y_ORCH, z0 + 0.02)], V(0, 0, 1))
        a, b = V(x, Y_ORCH + 0.55, z0 + 0.02), V(x, Y_STAGE + 0.55, z1)
        d = b - a
        Fr = frame_at((a + b) / 2 + V(0, 0.06, 0), d.normalized(), d.normalized().cross(V(1, 0, 0)) * -1)
        box(woodv, Fr, d.length + 0.05, 0.12, 0.18)
        box(gilt, Fr @ T(0, 0.065, 0), d.length + 0.05, 0.015, 0.12)
        place(gilt, lathe_piece([(0.0, 0.0), (0.07, 0.0), (0.05, 0.04), (0.09, 0.1), (0.08, 0.16), (0.03, 0.2), (0.04, 0.24), (0.0, 0.3)], sides=12), T(x, Y_ORCH + 0.57, z0 + 0.02))
    footlights()
    flats()
    wing_lights()
    bays()
    painting_candles()
    night_watch_frame()


def border(z, y0, y1):
    """A black velvet border across the stage at z, from y0 up: gathered folds, one thin gilt edge at the hem."""
    velvet = M_("velvet", "lm")
    gilt = M_("gilt", "vc")
    n = int((SX1 - SX0) / 0.3)
    st = []
    for k in range(n + 1):
        x = SX0 + (SX1 - SX0) * k / n
        p = V(x, 0, z + 0.06 * math.sin(2 * math.pi * k / 2.0 + 0.5))
        st.append(Station(p, V(0, 0, 1), UP))
    sweep(velvet, st, [(0.0, y1), (0.0, y0)], smooth_profile=True)
    sweep(velvet, list(reversed(st)), [(0.0, y1), (0.0, y0)], smooth_profile=True)
    sweep(gilt, subdivide([Station(V(SX0, y0 + 0.03, z + 0.07), V(0, 0, 1), UP), Station(V(SX1, y0 + 0.03, z + 0.07), V(0, 0, 1), UP)], 0.4), [(0.0, -0.035), (0.012, 0.0), (0.0, 0.035)])
    # A valance of swags along the hem, oxblood cloth with a gilt fringe, a tassel at each joint:
    # the stage's sky is dark, but its edges are dressed.
    drape = M_("drape", "vc")
    span = (SX1 - SX0) / 9
    for j in range(9):
        xa = SX0 + j * span
        tops, bots = [], []
        for i in range(13):
            t = i / 12
            xx = xa + span * t
            sag = 0.42 * 4 * t * (1 - t)
            zz = z + 0.1 + 0.08 * math.sin(math.pi * t)
            tops.append(V(xx, y0 + 0.12, z + 0.1))
            bots.append(V(xx, y0 - 0.08 - sag, zz))
        for i in range(12):
            ids = [drape.vert(q) for q in (bots[i], bots[i + 1], tops[i + 1], tops[i])]
            drape.face(ids, [(0, 0)] * 4, V(0, 0, 1))
            ids = [drape.vert(q) for q in (tops[i], tops[i + 1], bots[i + 1], bots[i])]
            drape.face(ids, [(0, 0)] * 4, V(0, 0, -1))
        tube(gilt, [q + V(0, -0.015, 0.0) for q in bots], 0.022, sides=6)
        if j > 0:
            q = V(xa, y0 - 0.02, z + 0.12)
            place(gilt, lathe_piece([(0.0, 0.0), (0.05, 0.02), (0.07, 0.12), (0.04, 0.2), (0.05, 0.26), (0.03, 0.32), (0.0, 0.34)], sides=10), T(q.x, q.y - 0.42, q.z))


def footlights():
    """The footlights: a gilt-rimmed black hood along the stage's front edge, candles behind it in brass cups."""
    lacv = M_("lacquer", "vc")
    gilt = M_("gilt", "vc")
    wax = M_("wax", "vc")
    hwst = STAIRS["halfWidth"]
    cup = lathe_piece([(0.0, 0.0), (0.035, 0.0), (0.04, 0.02), (0.07, 0.03), (0.075, 0.04), (0.03, 0.045), (0.025, 0.07), (0.0, 0.07)], sides=12)
    candle = lathe_piece([(0.0, 0.0), (0.018, 0.0), (0.018, 0.12), (0.013, 0.13), (0.0, 0.133)], sides=10)
    for a, b in ((CX - OPEN + 0.25, CX - hwst - 0.15), (CX + hwst + 0.15, CX + OPEN - 0.25)):
        st = subdivide([Station(V(a, Y_STAGE, SF - 0.06), V(0, 0, 1), UP), Station(V(b, Y_STAGE, SF - 0.06), V(0, 0, 1), UP)], 0.3)
        # The hood: a curved screen leaning back over the flames (seen from the house: a dark lip with a gilt edge).
        hood = [(-0.02, 0.0), (0.02, 0.0), (0.03, 0.12), (0.0, 0.24), (-0.07, 0.3), (-0.09, 0.29), (-0.03, 0.23), (-0.005, 0.12)]
        sweep(lacv, st, hood, closed_profile=True, caps=True)
        sweep(gilt, [Station(s.p + V(0, 0, 0), s.ex, UP) for s in st], [(0.03, 0.12), (0.035, 0.2), (0.0, 0.27), (-0.03, 0.23)])
        # A tin reflector behind each candle (the stage side), pale metal.
        n = max(2, int((b - a) / 0.6))
        for k in range(n):
            x = a + (b - a) * (k + 0.5) / n
            p = V(x, Y_STAGE, SF - 0.22)
            place(gilt, cup, T(p.x, p.y, p.z))
            place(wax, candle, T(p.x, p.y + 0.045, p.z))
            FLAMES["stage"].append([round(c, 4) for c in (p + V(0, 0.045 + 0.133 + 0.03, 0))] + [FLAME_W["foot"]])


FLAT_PROFILES = {(f["side"], f["i"]): f["top"] for f in json.load(open(os.path.join("bake", "input", "theater-flats.json")))}


def flats():
    """Six wing flats, cut out along the skyline painted on them (scripts/theater_scenery.py writes the
    atlas, scenery.jpg, and each flat's top edge, theater-flats.json): a painted face toward the house,
    raw canvas and battens behind."""
    sc = M_("scenery", "lm")
    canvas = M_("canvas", "lm")
    woodv = M_("wood", "vc")
    h = 6.5
    t = 0.08
    cols = 3
    for side_i, s in enumerate((-1, 1)):
        for i, z in enumerate(FLATS_Z):
            xa, xb = sorted((CX + s * SHW, CX + s * FLATS_IN))
            w = xb - xa
            top = [(min(max(x, xa), xb), y) for x, y in FLAT_PROFILES[(s, i)]]
            top[0] = (xa, top[0][1])
            top[-1] = (xb, top[-1][1])

            def prof(x0, x1):
                """Lowest point of the top edge over [x0, x1]."""
                ys = [y for x, y in top if x0 <= x <= x1]
                for xq in (x0, x1):
                    for (xp, yp), (xn, yn) in zip(top, top[1:]):
                        if xp <= xq <= xn and xn > xp:
                            ys.append(yp + (yn - yp) * (xq - xp) / (xn - xp))
                return min(ys) if ys else h

            # The painted face (u across, v up), its cell in the 3 x 2 atlas.
            u0, u1 = i / cols, (i + 1) / cols
            v0, v1 = side_i / 2, (side_i + 1) / 2
            outline = [(xa, 0.02), (xb, 0.02)] + list(reversed(top))
            uv = lambda x, y: (u0 + (x - xa) / w * (u1 - u0), v0 + y / h * (v1 - v0))
            sc.face([sc.vert(V(x, y, z + t / 2)) for x, y in outline], [uv(x, y) for x, y in outline], V(0, 0, 1))
            # The back: canvas.
            canvas.face([canvas.vert(V(x, y, z - t / 2)) for x, y in outline], [(x, y) for x, y in outline], V(0, 0, -1))
            # Edges: the onstage stile's edge, and the cut top all along the skyline.
            inner = xb if s < 0 else xa
            y_in = top[-1][1] if s < 0 else top[0][1]
            quad(woodv, [V(inner, 0.02, z + t / 2), V(inner, 0.02, z - t / 2), V(inner, y_in, z - t / 2), V(inner, y_in, z + t / 2)], V(-s, 0, 0), (2, 1))
            for (x0, y0), (x1, y1) in zip(top, top[1:]):
                if math.hypot(x1 - x0, y1 - y0) < 1e-4:
                    continue
                out = V(-(y1 - y0), x1 - x0, 0).normalized()
                quad(woodv, [V(x0, y0, z + t / 2), V(x1, y1, z + t / 2), V(x1, y1, z - t / 2), V(x0, y0, z - t / 2)], out, (0, 2))
            # Battens on the back: stiles, rails, a toggle, two corner braces, all kept under the skyline.
            zb = z - t / 2 - 0.012
            for xx in (xa + 0.05, xb - 0.05):
                hh = prof(xx - 0.05, xx + 0.05) - 0.04
                box(woodv, T(xx, hh / 2, zb), 0.1, hh - 0.02, 0.024)
            low = prof(xa, xb)
            for yy in (0.08, low * 0.4, low * 0.75, low - 0.12):
                box(woodv, T((xa + xb) / 2, yy, zb - 0.002), w - 0.2, 0.09, 0.022)
            # (the braces run from the onstage stile back toward the wall, s points to the wall)
            for (yy0, yy1) in ((0.6, 0.08), (low - 0.7, low - 0.12)):
                a, b = V(inner + s * 0.1, yy0, zb), V(inner + s * w * 0.55, yy1, zb)
                d = b - a
                box(woodv, frame_at((a + b) / 2, d.normalized(), V(0, 0, 1).cross(d.normalized())), d.length, 0.07, 0.02)


def wing_lights():
    """Behind each flat's onstage edge, a pole of candles (hidden from the house) lighting the next
    flat's painted face and the bay between: the Baroque stage's own light."""
    iron = M_("iron", "vc")
    gilt = M_("gilt", "vc")
    wax = M_("wax", "vc")
    cup = lathe_piece([(0.0, 0.0), (0.03, 0.0), (0.06, 0.025), (0.065, 0.035), (0.022, 0.04), (0.02, 0.06), (0.0, 0.06)], sides=10)
    candle = lathe_piece([(0.0, 0.0), (0.017, 0.0), (0.017, 0.14), (0.012, 0.15), (0.0, 0.153)], sides=8)
    for s in (-1, 1):
        for z in FLATS_Z:
            x = CX + s * (FLATS_IN + 0.45)
            zp = z - 0.2
            tube(iron, [V(x, 0.0, zp), V(x, 5.4, zp)], 0.022, sides=6)
            box(iron, T(x, 0.02, zp), 0.32, 0.04, 0.32)
            for y in (2.1, 3.9):
                arm = [V(x, y, zp), V(x, y + 0.02, zp - 0.18)]
                tube(iron, arm, 0.01, sides=5)
                p = V(x, y + 0.02, zp - 0.2)
                place(gilt, cup, T(p.x, p.y, p.z))
                place(wax, candle, T(p.x, p.y + 0.04, p.z))
                # A tin reflector between the flame and the flat: it throws the light upstage, onto the next
                # flat's painted face and into the bay, and keeps it off the canvas just behind.
                for k in range(5):
                    a = (k - 2) * 0.32
                    box(gilt, T(p.x + 0.13 * math.sin(a), y + 0.17, p.z + 0.13 * math.cos(a)) @ Ry(a), 0.085, 0.36, 0.008)
                FLAMES["stage"].append([round(c, 4) for c in (p + V(0, 0.04 + 0.153 + 0.03, 0))] + [FLAME_W["wing"]])


# ...... the painting bays ................................................................................................

WALL_EX = {"west": V(0, 0, -1), "east": V(0, 0, 1), "back": V(1, 0, 0)}


def rect_stations(F, x0, y0, x1, y1):
    """Stations round a rectangle on F's plane (counter-clockwise seen from the front), a pointing out,
    b out of the wall; corner stations mitred."""
    rot = F.to_3x3()
    nz = rot @ V(0, 0, 1)
    out = []
    for (x, y, dx, dy) in ((x0, y0, -1, -1), (x1, y0, 1, -1), (x1, y1, 1, 1), (x0, y1, -1, 1)):
        s = Station(F @ V(x, y, 0), rot @ V(dx, dy, 0), nz)
        s.ex = (rot @ V(dx, dy, 0))  # length sqrt 2: a true mitre
        out.append(s)
    return out


CORNICE = [(0.24, 0.0), (0.24, 0.22), (0.2, 0.22), (0.2, 0.2), (0.15, 0.17), (0.12, 0.1), (0.08, 0.075), (0.06, 0.075), (0.06, 0.05), (0.0, 0.03), (0.0, 0.0)]
LEDGE = [(0.0, 0.0), (0.0, 0.15), (-0.03, 0.15), (-0.045, 0.125), (-0.1, 0.07), (-0.14, 0.04), (-0.14, 0.0)]
# A bolection moulding (a out from the edge it frames, b out of the wall): a bead at the sight edge,
# a hollow, a fat ovolo, a step down to the wall.
BOLECTION = [(0.0, 0.0), (0.0, 0.05), (0.02, 0.07), (0.05, 0.06), (0.09, 0.09), (0.15, 0.1), (0.2, 0.07), (0.22, 0.03), (0.24, 0.0)]


def _shell(m, F, y, z, size):
    shell = [(size * math.cos(a), size * math.sin(a)) for a in np.linspace(math.pi / 2, 0, 8)]
    lathe(m, [(max(0, x), yy) for x, yy in shell], F @ T(0, y, z) @ Matrix.Rotation(math.pi / 2, 4, "X") @ S(1, 0.35, 1), sides=20, arc=(0, math.pi), radius=lambda rr, a: rr * (1 - 0.15 * abs(math.sin(7 * a))))


def bay_margin(w):
    """The lacquered panel's margin round a side-wall painting: narrower for the small works, so the
    dark round them does not swallow them."""
    return min(0.9, 0.25 * w + 0.15)


def bays():
    """Round each painting on the side walls, a lacquered wall from the floor up: skirting, a dado with
    its own panel, a sill under the painting, a raised panel in a gilt moulding round it, a cornice over
    it with a small cartouche. The bay reads as a room's wall, not a stage's back. The panels stay
    behind the canvas (the page hangs it 4.5 cm off the wall)."""
    lac = M_("lacquer", "lm")
    lacv = M_("lacquer", "vc")
    gilt = M_("gilt", "vc")
    woodv = M_("wood", "vc")
    bead = list(reversed([(-0.02, 0.0), (0.0, 0.02), (0.03, 0.03), (0.05, 0.0)]))
    for p in SPEC["paintings"]:
        if p["wall"] == "back":
            continue
        x, z = p["at"]
        n = V(1, 0, 0) if p["wall"] == "west" else V(-1, 0, 0)
        F = frame_at(V(x, 0, z), WALL_EX[p["wall"]], UP)
        rot = F.to_3x3()
        w, h, cy = p["width"], p["height"], p["y"]
        pw = w + bay_margin(w)
        ly = cy - h / 2 - 0.14  # the sill's top
        y1 = cy + h / 2 + 0.5
        up_n = lambda q: Station(q, UP, n)  # noqa: E731
        # The wall: one lacquered board from the floor to the cornice.
        box(lac, F @ T(0, y1 / 2, 0.01), pw + 0.2, y1, 0.02, skip=("-z", "-y"))
        # Skirting.
        box(woodv, F @ T(0, 0.11, 0.035), pw + 0.2, 0.22, 0.03)
        box(gilt, F @ T(0, 0.225, 0.05), pw + 0.2, 0.012, 0.012)
        # Dado: a sunk panel framed by a bead, if there is room under the sill.
        if ly - 0.2 - 0.4 > 0.25:
            sweep(gilt, rect_stations(F @ T(0, 0, 0.02), -pw / 2 + 0.12, 0.4, pw / 2 - 0.12, ly - 0.2), bead, closed_path=True)
        # The sill: a moulded shelf across the whole bay, brackets under it.
        a, b = F @ V(-pw / 2 - 0.1, ly, 0.02), F @ V(pw / 2 + 0.1, ly, 0.02)
        sweep(woodv, [up_n(a), up_n(b)], LEDGE, closed_profile=True, caps=True)
        sweep(gilt, [Station(a + n * 0.15, UP, n), Station(b + n * 0.15, UP, n)], list(reversed([(-0.04, 0.0), (-0.02, 0.012), (0.0, 0.0)])))
        for sx in (-1, 1):
            q = F @ V(sx * (pw / 2 - 0.15), ly - 0.13, 0.08)
            box(woodv, frame_at(q, rot @ V(1, 0, 0), UP), 0.1, 0.26, 0.12)
            scroll(gilt, q + n * 0.065 + UP * 0.06, n, UP, 0.06, turns=1.2, r0=0.018, r1=0.008, tail=0.3)
        # The raised panel the painting hangs on, stepped off the wall (a reveal).
        y0p = ly + 0.04
        box(lacv, F @ T(0, (y0p + y1 - 0.12) / 2, 0.03), pw - 0.2, y1 - 0.12 - y0p, 0.02, skip=("-z",))
        # (No gilt bolection round it: with the painting's own frame inside, the rings of gold read as a tunnel.)
        # Cornice, a cartouche on it.
        a, b = F @ V(-pw / 2 - 0.16, y1, 0.02), F @ V(pw / 2 + 0.16, y1, 0.02)
        sweep(woodv, [up_n(a), up_n(b)], CORNICE, closed_profile=True, caps=True)
        sweep(gilt, [Station(a + UP * 0.12, UP, n), Station(b + UP * 0.12, UP, n)], list(reversed([(-0.015, 0.1), (0.0, 0.118), (0.015, 0.1)])))
        c = F @ V(0, y1 + 0.42, 0.06)
        oval = oval_path(c, rot @ V(1, 0, 0), UP, 0.17, 0.21, 32)
        sweep(gilt, oval, list(reversed([(-0.02, 0.0), (0.0, 0.04), (0.04, 0.05), (0.07, 0.0)])), closed_path=True)
        pts = [c + (rot @ V(0.17 * math.cos(t), 0.21 * math.sin(t), 0.01)) for t in np.linspace(0, 2 * math.pi, 32, endpoint=False)]
        gilt.face([gilt.vert(q) for q in pts], [(0, 0)] * len(pts), n)  # a solid gilt medallion, not a ring
        for sx in (-1, 1):
            scroll(gilt, F @ V(sx * 0.3, y1 + 0.3, 0.08), rot @ V(sx, 0, 0), UP, 0.12, turns=1.3, r0=0.035, r1=0.014, tail=1.1)
        _shell(gilt, F, y1 + 0.66, 0.08, 0.16)


# The candles that are two paintings' own light (lit live on the page, not in the bake): room-local
# flame positions by painting id, written to meta.json.
PAINTING_CANDLES = {}


def painting_candles():
    """Judith's bay: a tall gilt pricket stand on the floor at the painting's left, its candle level with
    the canvas's lower half, where Artemisia's candle burns. The Magdalen's: a small round table at
    her left, a brass candlestick on it, as on the table in La Tour's picture."""
    gilt = M_("gilt", "vc")
    wax = M_("wax", "vc")
    woodv = M_("wood", "vc")
    iron = M_("iron", "vc")
    for p in SPEC["paintings"]:
        x, z = p["at"]
        side = 1 if p["wall"] == "west" else -1  # into the room along x
        # The visitor faces the wall: their left is +z on the west wall, -z on the east.
        left = 1 if p["wall"] == "west" else -1
        pw = p["width"] + bay_margin(p["width"])
        if p["id"] == "judith-maidservant":
            # In front of the panel's left edge, far enough out that its light falls across the canvas.
            b = V(x + side * 0.62, 0, z + left * (pw / 2 - 0.06))
            # Tripod foot, a turned shaft with knops, a drip pan, the pricket and a tall candle.
            for k in range(3):
                a = 2 * math.pi * k / 3 + 0.3
                tube(gilt, [b + V(0.0, 0.16, 0.0), b + V(0.2 * math.cos(a), 0.05, 0.2 * math.sin(a)), b + V(0.24 * math.cos(a), 0.0, 0.24 * math.sin(a))], 0.018, sides=6)
            place(gilt, lathe_piece([(0.0, 0.0), (0.05, 0.0), (0.06, 0.05), (0.035, 0.1), (0.03, 0.2), (0.022, 0.25), (0.022, 0.75), (0.045, 0.8), (0.025, 0.86), (0.02, 1.08), (0.04, 1.12), (0.03, 1.16), (0.11, 1.18), (0.12, 1.2), (0.03, 1.21), (0.0, 1.22)], sides=14), T(b.x, 0.12, b.z))
            place(wax, lathe_piece([(0.0, 0.0), (0.024, 0.0), (0.024, 0.3), (0.018, 0.315), (0.0, 0.32)], sides=10), T(b.x, 1.34, b.z))
            PAINTING_CANDLES[p["id"]] = [round(c, 4) for c in (b.x, 1.34 + 0.32 + 0.035, b.z)]
        elif p["id"] == "penitent-magdalen":
            b = V(x + side * 0.55, 0, z + left * (pw / 2 - 0.04))
            # A gueridon: three splayed legs, a turned stem, a round top with a moulded edge.
            for k in range(3):
                a = 2 * math.pi * k / 3 + 0.5
                tube(woodv, [b + V(0.0, 0.22, 0.0), b + V(0.17 * math.cos(a), 0.06, 0.17 * math.sin(a)), b + V(0.22 * math.cos(a), 0.0, 0.22 * math.sin(a))], 0.022, sides=6)
            place(woodv, lathe_piece([(0.0, 0.0), (0.05, 0.0), (0.045, 0.08), (0.03, 0.15), (0.04, 0.3), (0.028, 0.45), (0.03, 0.55), (0.05, 0.58), (0.0, 0.6)], sides=12), T(b.x, 0.12, b.z))
            place(woodv, lathe_piece([(0.0, 0.0), (0.29, 0.0), (0.31, 0.015), (0.31, 0.03), (0.295, 0.04), (0.0, 0.04)], sides=32), T(b.x, 0.72, b.z))
            place(gilt, lathe_piece([(0.0, 0.0), (0.06, 0.0), (0.065, 0.012), (0.03, 0.03), (0.016, 0.05), (0.02, 0.16), (0.04, 0.18), (0.042, 0.19), (0.018, 0.2), (0.0, 0.2)], sides=14), T(b.x, 0.76, b.z))
            place(wax, lathe_piece([(0.0, 0.0), (0.017, 0.0), (0.017, 0.12), (0.012, 0.13), (0.0, 0.133)], sides=10), T(b.x, 0.96, b.z))
            PAINTING_CANDLES[p["id"]] = [round(c, 4) for c in (b.x, 0.96 + 0.133 + 0.03, b.z)]


def night_watch_frame():
    """The back of the stage: the Night Watch in an inner proscenium of its own, a lacquered aedicule
    standing on the boards in front of the velvet, gilt bolection round the canvas, a cornice over it."""
    p = next(q for q in SPEC["paintings"] if q["wall"] == "back")
    lac = M_("lacquer", "lm")
    gilt = M_("gilt", "vc")
    woodv = M_("wood", "vc")
    x, z = p["at"]
    w, h, cy = p["width"], p["height"], p["y"]
    F = frame_at(V(x, 0, z), WALL_EX["back"], UP)
    n = V(0, 0, 1)
    pw = w + 2.2
    top = cy + h / 2 + 1.0
    # The panel: from the boards to over the cornice, not quite to the borders (dark above).
    box(lac, F @ T(0, top / 2, 0.012), pw, top, 0.024, skip=("-z", "-y"))
    # Bolection round the canvas (just outside the page's frame).
    g = 0.14
    sweep(gilt, rect_stations(F @ T(0, 0, 0.024), -w / 2 - g, cy - h / 2 - g, w / 2 + g, cy + h / 2 + g), list(reversed(BOLECTION)), closed_path=True)
    # A second, thin moulding round the panel's edge, and a plinth.
    sweep(gilt, rect_stations(F @ T(0, 0, 0.024), -pw / 2 + 0.12, 0.45, pw / 2 - 0.12, top - 0.55), list(reversed([(-0.02, 0.0), (0.0, 0.02), (0.03, 0.03), (0.05, 0.0)])), closed_path=True)
    # A pedestal step it stands on, projecting onto the boards, a gilt nosing.
    box(woodv, F @ T(0, 0.17, 0.2), pw + 0.3, 0.34, 0.4)
    box(gilt, F @ T(0, 0.33, 0.4), pw + 0.3, 0.03, 0.03)
    box(woodv, F @ T(0, 0.04, 0.48), pw + 0.5, 0.08, 0.2)
    # Pilasters either side, a cornice across, a broken pediment of two scrolls, a cartouche between.
    rot = F.to_3x3()
    for s in (-1, 1):
        u = s * (pw / 2 - 0.35)
        box(woodv, F @ T(u, top / 2, 0.06), 0.42, top - 0.2, 0.12)
        sweep(gilt, rect_stations(F @ T(u, 0, 0.12), -0.12, 0.6, 0.12, top - 0.7), list(reversed([(-0.015, 0.0), (0.0, 0.015), (0.015, 0.0)])), closed_path=True)
        box(gilt, F @ T(u, top - 0.42, 0.13), 0.5, 0.12, 0.06)
        scroll(gilt, F @ V(u - s * 0.05, top + 0.42, 0.14), rot @ V(-s, 0, 0), UP, 0.3, turns=1.5, r0=0.07, r1=0.025, tail=1.2)
    a, b = F @ V(-pw / 2 - 0.15, top - 0.25, 0), F @ V(pw / 2 + 0.15, top - 0.25, 0)
    sweep(woodv, [Station(a, UP, n), Station(b, UP, n)], [(q[0] * 1.4, q[1] * 1.4) for q in CORNICE], closed_profile=True, caps=True)
    sweep(gilt, [Station(a + UP * 0.17, UP, n), Station(b + UP * 0.17, UP, n)], list(reversed([(-0.02, 0.15), (0.0, 0.17), (0.02, 0.15)])))
    _shell(gilt, F, top + 0.15, 0.2, 0.55)
    oval = oval_path(F @ V(0, top + 0.15, 0.22), rot @ V(1, 0, 0), UP, 0.36, 0.28, 40)
    sweep(gilt, oval, list(reversed([(-0.02, 0.0), (0.0, 0.05), (0.06, 0.06), (0.1, 0.0)])), closed_path=True)


# ...... chandeliers ...................................................................................................

# Four, off the axis: the view from the top of the corridor down the aisle to the stage stays clear.
CHANDELIERS = [(CX + sx * 4.2, 7.6, CZ + dz) for dz in (3.5, -3.5) for sx in (-1, 1)]


def chandelier(c):
    gilt = M_("gilt", "vc")
    wax = M_("wax", "vc")
    iron = M_("iron", "vc")
    x, y, z = c
    stem = [(0.0, -0.55), (0.03, -0.55), (0.06, -0.48), (0.05, -0.4), (0.09, -0.3), (0.13, -0.18), (0.12, -0.08), (0.06, 0.0), (0.05, 0.08), (0.09, 0.16), (0.08, 0.24), (0.04, 0.3), (0.035, 0.42), (0.07, 0.5), (0.065, 0.56), (0.03, 0.6), (0.03, 0.75), (0.05, 0.8), (0.0, 0.84)]
    place(gilt, lathe_piece(stem, sides=16), T(x, y, z))
    tube(iron, [V(x, y + 0.84, z), V(x, y + 10.0, z)], 0.012, sides=6)
    # The ring a rope would pass through, a crown at the top of the stem.
    oval = oval_path(V(x, y + 0.86, z), V(1, 0, 0), UP, 0.06, 0.06, 12)
    sweep(gilt, oval, [(-0.012, 0.0), (0.0, 0.012), (0.012, 0.0), (0.0, -0.012)], closed_profile=True, closed_path=True)
    pan = lathe_piece([(0.0, 0.0), (0.03, 0.0), (0.075, 0.03), (0.08, 0.04), (0.025, 0.045), (0.022, 0.07), (0.0, 0.07)], sides=12)
    cand = lathe_piece([(0.0, 0.0), (0.019, 0.0), (0.019, 0.17), (0.014, 0.182), (0.0, 0.185)], sides=10)
    for tier, (n, R, y0, rise, phase) in enumerate(((10, 0.78, -0.1, 0.34, 0.0), (6, 0.46, 0.28, 0.3, math.pi / 6))):
        for k in range(n):
            a = phase + 2 * math.pi * k / n
            d = V(math.cos(a), 0, math.sin(a))
            pts = []
            for i in range(20):
                t = i / 19
                rr = 0.07 + (R - 0.07) * t
                yy = y0 - 0.22 * math.sin(math.pi * t) * (1 - t) * 2.2 + rise * t ** 2.2
                pts.append(V(x, y, z) + d * rr + V(0, yy, 0))
            tube(gilt, pts, 0.016, sides=6)
            # A small curl at the arm's root.
            scroll(gilt, V(x, y + y0 - 0.12, z) + d * 0.16, d, UP, 0.06, turns=1.1, r0=0.012, r1=0.007, tail=0)
            top = pts[-1]
            place(gilt, pan, T(top.x, top.y, top.z))
            place(wax, cand, T(top.x, top.y + 0.07, top.z))
            FLAMES["house"].append([round(v, 4) for v in (top + V(0, 0.07 + 0.185 + 0.035, 0))] + [FLAME_W["chandelier"]])
    # Drops hanging under the bowl.
    for k in range(10):
        a = 2 * math.pi * (k + 0.5) / 10
        p = V(x, y - 0.12, z) + V(math.cos(a), 0, math.sin(a)) * 0.2
        place(gilt, lathe_piece([(0.0, 0.0), (0.02, 0.03), (0.03, 0.08), (0.015, 0.12), (0.0, 0.13)], sides=8), T(p.x, p.y - 0.13, p.z))


# ---- build ------------------------------------------------------------------------------------------------------
corridor()
tiers()
aisle()
orchestra()
arcade()
proscenium()
stage()
for c in CHANDELIERS:
    chandelier(c)

total = sum(len(m.v) for m in MESHES.values())
print(f"built: {len(MESHES)} meshes, {total} verts, flames: {len(FLAMES['house'])} house, {len(FLAMES['stage'])} stage", flush=True)
for k, m in sorted(MESHES.items()):
    print(f"  {k}: {len(m.v)} verts, {len(m.f)} faces")

if os.environ.get("THEATER_DRY"):
    sys.exit(0)
bpy.ops.wm.read_factory_settings(use_empty=True)
theater_bake.run(MESHES, FLAMES, OUT, RES, SAMPLES, {"chandeliers": [list(c) for c in CHANDELIERS], "atlas": {"cols": 3, "rows": 2}, "paintingCandles": PAINTING_CANDLES, "door": DOOR_META})
