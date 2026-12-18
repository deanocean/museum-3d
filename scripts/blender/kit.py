"""
The Little Street's joinery, roofs and ironwork, modelled in Blender for the
page (src/scene/themes/delft/Street.tsx, loaded by src/scene/kit/KitModel.tsx).

  npm run build && node scripts/export-kit.mjs street
  blender -b --factory-startup --python-exit-code 1 -P scripts/blender/kit.py -- street [ao_rays]

Reads bake/input/street-kit.json: every part the page tags userData.kit
(windows, shutters, doors, roofs, chimneys, dormers, benches, wall anchors,
the stair rail), with its sizes and where it stands, plus the walls and ground
round them. Writes public/models/street-kit/kit.gltf.json: one model in the
street's own space (three.js, y up), its materials named after the page's
(green, red, frameWood, stone, iron, ...) or its own (pantile, lead, brickSolid),
with ambient occlusion and per-piece wear in its vertex colours.

What is modelled: cross-windows with chamfered frames, mullion and transom,
leaded diamond lights and saddle bars, stone sills and surrounds; plank
shutters with strap hinges and bolts; panelled doors split as Dutch doors,
with stone jambs, lintels and steps; S-curved pantiles in lapped rows with
half-round ridge tiles, wind boards along the verges and wooden gutters;
corbelled chimneys with stone caps; dormers; plank benches; S-shaped wall
anchors; the stair's balusters and rail.

Geometry is built in three.js coordinates and turned to Blender's (z up)
only when the meshes are made, so the glTF exporter's y-up turns it back.
"""
import bpy
import json
import math
import os
import random
import struct
import base64
import sys

from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
KIT_ID = args[0] if len(args) > 0 else "street"
AO_RAYS = int(args[1]) if len(args) > 1 else 16
KIT = json.load(open(os.path.join("bake", "input", f"{KIT_ID}-kit.json")))
OUT = os.path.join("public", "models", f"{KIT_ID}-kit")
os.makedirs(OUT, exist_ok=True)
rng = random.Random(1658)

# ---- mesh building (three.js space) -----------------------------------------------


class Builder:
    """One material's geometry: vertices, faces, a colour per face (wear), smooth flags."""

    def __init__(self, name):
        self.name = name
        self.v = []
        self.f = []
        self.col = []
        self.smooth = []

    def vert(self, p):
        self.v.append(Vector(p))
        return len(self.v) - 1

    def face(self, idx, col, smooth=False):
        self.f.append(list(idx))
        self.col.append(col)
        self.smooth.append(smooth)


B = {}


def mesh_for(name):
    if name not in B:
        B[name] = Builder(name)
    return B[name]


def jitter(k=0.08, base=1.0):
    t = base * (1 + rng.uniform(-k, k))
    return (t, t, t)


def newell(pts):
    n = Vector((0, 0, 0))
    for i, a in enumerate(pts):
        b = pts[(i + 1) % len(pts)]
        n.x += (a.y - b.y) * (a.z + b.z)
        n.y += (a.z - b.z) * (a.x + b.x)
        n.z += (a.x - b.x) * (a.y + b.y)
    return n


def solid(mat, faces_local, M, col):
    """A convex solid from faces given as lists of local points: each face is wound to face away from its centre."""
    m = mesh_for(mat)
    pts_all = [M @ Vector(p) for f in faces_local for p in f]
    c = sum(pts_all, Vector()) / len(pts_all)
    for f in faces_local:
        pts = [M @ Vector(p) for p in f]
        n = newell(pts)
        fc = sum(pts, Vector()) / len(pts)
        if n.dot(fc - c) < 0:
            pts.reverse()
        m.face([m.vert(p) for p in pts], col)


def box(mat, M, center, size, col=None, ch=0.0):
    """A box (optionally chamfered by ch) centred at `center` in M's frame."""
    col = col or jitter()
    a, b, c = size[0] / 2, size[1] / 2, size[2] / 2
    T = M @ Matrix.Translation(Vector(center))
    if ch <= 0 or ch * 2 >= min(size):
        s = [(-1, -1, -1), (1, -1, -1), (1, 1, -1), (-1, 1, -1), (-1, -1, 1), (1, -1, 1), (1, 1, 1), (-1, 1, 1)]
        P = [(x * a, y * b, z * c) for x, y, z in s]
        F = [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (2, 3, 7, 6), (1, 2, 6, 5), (0, 3, 7, 4)]
        solid(mat, [[P[i] for i in f] for f in F], T, col)
        return
    r = ch
    S = (-1, 1)

    def cv(sx, sy, sz, ax):
        e = [a - r, b - r, c - r]
        e[ax] = (a, b, c)[ax]
        return (sx * e[0], sy * e[1], sz * e[2])

    faces = []
    # Main faces.
    for ax in range(3):
        for s in S:
            f = []
            o = [i for i in range(3) if i != ax]
            for u, w in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                sg = [0, 0, 0]
                sg[ax] = s
                sg[o[0]] = u
                sg[o[1]] = w
                f.append(cv(sg[0], sg[1], sg[2], ax))
            faces.append(f)
    # Edge chamfers: an edge runs along axis `ax`, between the faces of the other two axes.
    for ax in range(3):
        o = [i for i in range(3) if i != ax]
        for s1 in S:
            for s2 in S:
                f = []
                for s0, axis in ((-1, o[0]), (1, o[0]), (1, o[1]), (-1, o[1])):
                    sg = [0, 0, 0]
                    sg[ax] = s0
                    sg[o[0]] = s1
                    sg[o[1]] = s2
                    f.append(cv(sg[0], sg[1], sg[2], axis))
                faces.append(f)
    # Corners.
    for sx in S:
        for sy in S:
            for sz in S:
                faces.append([cv(sx, sy, sz, 0), cv(sx, sy, sz, 1), cv(sx, sy, sz, 2)])
    solid(mat, faces, T, col)


def prism(mat, M, outline, z0, z1, col=None):
    """A prism: a convex outline [(x, y)] in M's xy plane, from z0 to z1."""
    col = col or jitter()
    n = len(outline)
    front = [(x, y, z1) for x, y in outline]
    back = [(x, y, z0) for x, y in outline]
    faces = [front, back]
    for i in range(n):
        j = (i + 1) % n
        faces.append([back[i], back[j], front[j], front[i]])
    solid(mat, faces, M, col)


def quad(mat, pts, normal, col=None, smooth=False):
    """A one-sided surface facing `normal`."""
    m = mesh_for(mat)
    pts = [Vector(p) for p in pts]
    if newell(pts).dot(Vector(normal)) < 0:
        pts.reverse()
    m.face([m.vert(p) for p in pts], col or (1, 1, 1), smooth)


def tube(mat, M, pts, r, col=None):
    """A square-section bar along a polyline (local points), for ironwork."""
    col = col or (1, 1, 1)
    m = mesh_for(mat)
    P = [M @ Vector(p) for p in pts]
    rings = []
    for i, p in enumerate(P):
        t = (P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]).normalized()
        up = Vector((0, 1, 0)) if abs(t.y) < 0.9 else Vector((1, 0, 0))
        a = t.cross(up).normalized()
        b = t.cross(a).normalized()
        rings.append([p + (a * math.cos(k * math.pi / 2 + math.pi / 4) + b * math.sin(k * math.pi / 2 + math.pi / 4)) * r * 1.41 for k in range(4)])
    for i in range(len(rings) - 1):
        for k in range(4):
            q = [rings[i][k], rings[i][(k + 1) % 4], rings[i + 1][(k + 1) % 4], rings[i + 1][k]]
            c = (P[i] + P[i + 1]) / 2
            fc = sum(q, Vector()) / 4
            if newell(q).dot(fc - c) < 0:
                q.reverse()
            m.face([m.vert(v) for v in q], col, True)


def mat4(elements):
    """three.js column-major elements → mathutils Matrix."""
    e = elements
    return Matrix(((e[0], e[4], e[8], e[12]), (e[1], e[5], e[9], e[13]), (e[2], e[6], e[10], e[14]), (0, 0, 0, 1)))


def wall_frame(M, x, facing):
    """Frame on a house front at x: local x = along the wall (room z), y up, z = into the wall (−facing in room x)."""
    d = -facing
    F = Matrix(((0, 0, d, x), (0, 1, 0, 0), (1, 0, 0, 0), (0, 0, 0, 1)))
    return M @ F


# ---- parts ---------------------------------------------------------------------------

PAINT_WEAR = 0.1
LEAD = (0.27, 0.27, 0.26)


def plank_leaf(M, w, h, paint, t0, t1, planks=None, gap=0.004, hinge=-1, straps=(0.15, 0.85), bolt=True):
    """A plank shutter or door leaf in M's frame: x 0…w, y 0…h, z t0…t1 (z− faces out). Strap hinges run from the hinge side."""
    n = planks or max(2, round(w / 0.16))
    pw = w / n
    for i in range(n):
        box(paint, M, (pw * (i + 0.5), h / 2, (t0 + t1) / 2), (pw - gap, h - 0.004, t1 - t0), jitter(PAINT_WEAR), ch=0.006)
    iron_w = 0.032
    for s in straps:
        y = h * s
        L = w * 0.72
        x0 = 0 if hinge < 0 else w - L
        box("iron", M, (x0 + L / 2, y, t0 - 0.004), (L, iron_w, 0.006), (1, 1, 1), ch=0.001)
        # The strap's spear end, and a nail or two.
        tip = x0 + L if hinge < 0 else x0
        box("iron", M @ Matrix.Translation((tip, y, t0 - 0.004)) @ Matrix.Rotation(math.pi / 4, 4, "Z"), (0, 0, 0), (0.032, 0.032, 0.006), (1, 1, 1))
        for k in (0.3, 0.65):
            box("iron", M, (x0 + L * k, y, t0 - 0.008), (0.012, 0.012, 0.006), (1, 1, 1))
        # Pintle in the frame.
        px = -0.012 if hinge < 0 else w + 0.012
        box("iron", M, (px, y, t0 + 0.01), (0.02, 0.05, 0.03), (1, 1, 1))
    if bolt:
        bx = w - 0.05 if hinge < 0 else 0.05
        box("iron", M, (bx, h * 0.5, t0 - 0.006), (0.09, 0.018, 0.01), (1, 1, 1), ch=0.002)
        box("iron", M, (bx + (0.03 if hinge < 0 else -0.03), h * 0.5 + 0.02, t0 - 0.012), (0.012, 0.04, 0.01), (1, 1, 1))


def leaded_light(M, x0, x1, y0, y1, t):
    """A leaded light: glass and diamond cames at depth t, and an iron saddle bar or two behind."""
    w, h = x1 - x0, y1 - y0
    tilt = Matrix.Rotation(rng.uniform(-0.012, 0.012), 4, "Y") @ Matrix.Rotation(rng.uniform(-0.012, 0.012), 4, "X")
    c = Vector(((x0 + x1) / 2, (y0 + y1) / 2, t))
    G = M @ Matrix.Translation(c) @ tilt
    pts = [G @ Vector((-w / 2, -h / 2, 0)), G @ Vector((w / 2, -h / 2, 0)), G @ Vector((w / 2, h / 2, 0)), G @ Vector((-w / 2, h / 2, 0))]
    out = (M.to_3x3() @ Vector((0, 0, -1))).normalized()
    quad("glass", pts, out, jitter(0.06))
    # Diamonds about 0.13 wide, 0.19 tall: two families of lines across the light.
    dw, dh = 0.13, 0.19
    cw = 0.011
    for sgn in (1, -1):
        k0 = math.floor((-w / 2) / dw - (h / 2) / dh) - 1
        k1 = math.ceil((w / 2) / dw + (h / 2) / dh) + 1
        for k in range(k0, k1 + 1):
            # Line: x/dw - sgn*y/dh = k (centred coordinates), clipped to the light.
            seg = []
            for y in (-h / 2, h / 2):
                x = (k + sgn * y / dh) * dw
                seg.append((x, y))
            (xa, ya), (xb, yb) = seg
            # Clip to |x| <= w/2.
            def clip(xa, ya, xb, yb):
                if xa > xb:
                    xa, ya, xb, yb = xb, yb, xa, ya
                if xb < -w / 2 or xa > w / 2:
                    return None
                if xa < -w / 2:
                    ya = ya + (yb - ya) * (-w / 2 - xa) / (xb - xa)
                    xa = -w / 2
                if xb > w / 2:
                    yb = ya + (yb - ya) * (w / 2 - xa) / (xb - xa)
                    xb = w / 2
                return xa, ya, xb, yb
            r = clip(xa, ya, xb, yb)
            if not r:
                continue
            xa, ya, xb, yb = r
            L = math.hypot(xb - xa, yb - ya)
            if L < 0.02:
                continue
            ang = math.atan2(yb - ya, xb - xa)
            T = G @ Matrix.Translation(((xa + xb) / 2, (ya + yb) / 2, -0.003)) @ Matrix.Rotation(ang, 4, "Z")
            box("lead", T, (0, 0, 0), (L, cw, 0.007), LEAD)
    # The came round the edge.
    for (cx, cy, sw, sh) in ((0, -h / 2, w, cw), (0, h / 2, w, cw), (-w / 2, 0, cw, h), (w / 2, 0, cw, h)):
        box("lead", G, (cx, cy, -0.003), (sw, sh, 0.008), LEAD)
    # Saddle bars, inside.
    nb = max(1, round(h / 0.32) - 1)
    for i in range(nb):
        y = y0 + h * (i + 1) / (nb + 1)
        box("iron", M, ((x0 + x1) / 2, y, t + 0.012), (w + 0.03, 0.012, 0.012), (1, 1, 1))


def window(part):
    tg = part["tag"]
    o = tg["o"]
    # Street fronts give the wall's x and facing; other walls tag a group whose own frame is the wall's (x along, y up, z into it).
    M = mat4(part["matrix"]) if tg.get("local") else wall_frame(mat4(part["matrix"]), tg["x"], tg["facing"])
    x0, x1, y0, y1 = o["z0"], o["z1"], o["y0"], o["y1"]
    w, h = x1 - x0, y1 - y0
    xc = (x0 + x1) / 2
    split = tg["split"]
    shutter = tg["shutter"]
    D = tg.get("depth") or 0.2  # wall depth at the reveal (thinner where the wall has a room close behind it)
    # Reveals.
    box("stone", M, (x0 - 0.01, (y0 + y1) / 2, D / 2), (0.02, h, D), jitter(0.05))
    box("stone", M, (x1 + 0.01, (y0 + y1) / 2, D / 2), (0.02, h, D), jitter(0.05))
    box("stone", M, (xc, y1 + 0.01, D / 2), (w + 0.04, 0.02, D), jitter(0.05))
    # Frame (kozijn): stiles, head, sill; set back a little.
    fw, f0, f1 = 0.075, 0.04, 0.14
    ch = 0.01
    box("frameWood", M, (x0 + fw / 2, (y0 + y1) / 2, (f0 + f1) / 2), (fw, h, f1 - f0), jitter(0.05), ch)
    box("frameWood", M, (x1 - fw / 2, (y0 + y1) / 2, (f0 + f1) / 2), (fw, h, f1 - f0), jitter(0.05), ch)
    box("frameWood", M, (xc, y1 - fw / 2, (f0 + f1) / 2), (w - 2 * fw, fw, f1 - f0), jitter(0.05), ch)
    box("frameWood", M, (xc, y0 + 0.045, (f0 + f1) / 2 - 0.02), (w - 2 * fw, 0.09, f1 - f0 + 0.04), jitter(0.05), ch)
    # Cross: mullion and transom.
    cross = tg["transom"]
    ty = split if split is not None else y0 + h * 0.62
    box("frameWood", M, (xc, (y0 + y1) / 2, (f0 + f1) / 2), (0.07, h - 2 * fw, f1 - f0 - 0.01), jitter(0.05), ch)
    if cross:
        box("frameWood", M, (xc, ty, (f0 + f1) / 2), (w - 2 * fw, 0.07, f1 - f0 - 0.01), jitter(0.05), ch)
    # Lights.
    lx = [(x0 + fw, xc - 0.035), (xc + 0.035, x1 - fw)]
    rows = [(ty + 0.035, y1 - fw), (y0 + 0.09, ty - 0.035)] if cross else [(y0 + 0.09, y1 - fw)]
    for ri, (ly0, ly1) in enumerate(rows):
        lower = cross and ri == 1
        for li, (a, b) in enumerate(lx):
            if ly1 - ly0 < 0.05 or b - a < 0.05:
                continue
            if lower and shutter:
                # Shutters closed over the lower lights, hung on the frame's outer stiles, a dark void behind.
                hinge = -1 if li == 0 else 1
                sw = (b - a) + 0.03
                sx = a - 0.03 if li == 0 else a
                S = M @ Matrix.Translation((sx, ly0 - 0.01, 0))
                plank_leaf(S, sw, ly1 - ly0 + 0.02, shutter, f0 - 0.035, f0 - 0.004, hinge=hinge, bolt=(li == 0))
                quad("glass", [M @ Vector(p) for p in ((a, ly0, 0.12), (b, ly0, 0.12), (b, ly1, 0.12), (a, ly1, 0.12))], (M.to_3x3() @ Vector((0, 0, -1))), (0.3, 0.3, 0.3))
            else:
                # A casement: thin frame, the leaded light in it.
                cf = 0.035
                for (cx, cy, sw2, sh2) in (((a + b) / 2, ly0 + cf / 2, b - a, cf), ((a + b) / 2, ly1 - cf / 2, b - a, cf), (a + cf / 2, (ly0 + ly1) / 2, cf, ly1 - ly0), (b - cf / 2, (ly0 + ly1) / 2, cf, ly1 - ly0)):
                    box("frameWood", M, (cx, cy, 0.1), (sw2, sh2, 0.04), jitter(0.05), 0.005)
                leaded_light(M, a + cf, b - cf, ly0 + cf, ly1 - cf, 0.105)
    if tg["surround"]:
        # Stone sill with a drip, and a stone band round the opening, proud of the brick.
        box("stone", M, (xc, y0 - 0.035, -0.02), (w + 0.16, 0.07, 0.14), jitter(0.06), 0.012)
        sw = 0.08
        box("stone", M, (x0 - sw / 2, (y0 + y1) / 2, -0.02), (sw, h, 0.045), jitter(0.06), 0.008)
        box("stone", M, (x1 + sw / 2, (y0 + y1) / 2, -0.02), (sw, h, 0.045), jitter(0.06), 0.008)
        box("stone", M, (xc, y1 + 0.06, -0.025), (w + 2 * sw + 0.04, 0.12, 0.055), jitter(0.06), 0.01)
    else:
        box("stone", M, (xc, y0 - 0.02, 0.0), (w + 0.04, 0.04, 0.1), jitter(0.06), 0.008)


def door_leaf(M, w, h, paint, t0, t1, split_at=None):
    """A framed and panelled leaf (stiles and rails proud of flat panels), optionally split as a Dutch door: x 0…w, y 0…h, z t0…t1."""
    sw = 0.11
    halves = [(0, split_at - 0.004), (split_at + 0.004, h)] if split_at else [(0, h)]
    for (a, b) in halves:
        hh = b - a
        box(paint, M, (w / 2, a + hh / 2, (t0 + t1) / 2 + 0.008), (w - 0.006, hh, t1 - t0 - 0.016), jitter(PAINT_WEAR * 0.7))
        for x in (sw / 2, w - sw / 2):
            box(paint, M, (x, a + hh / 2, t0 + 0.006), (sw, hh, 0.02), jitter(PAINT_WEAR), 0.006)
        nr = 3 if hh > 1.2 else 2
        for i in range(nr):
            y = a + 0.06 + (hh - 0.12) * i / (nr - 1)
            box(paint, M, (w / 2, y, t0 + 0.006), (w - 2 * sw, 0.12 if i in (0, nr - 1) else 0.1, 0.02), jitter(PAINT_WEAR), 0.006)
        # Hinge straps on the leaf's left.
        for y in (a + 0.14, b - 0.14):
            box("iron", M, (w * 0.25, y, t0 - 0.006), (w * 0.5, 0.035, 0.006), (1, 1, 1), 0.001)
    # Ring knocker and keyhole plate.
    ky = split_at + 0.12 if split_at else h * 0.48
    tube("iron", M, [(w - 0.12 + 0.04 * math.cos(a), ky - 0.06 + 0.04 * math.sin(a), t0 - 0.012) for a in [i * math.pi / 6 for i in range(13)]], 0.004)
    box("iron", M, (w - 0.12, ky - 0.02, t0 - 0.008), (0.03, 0.03, 0.01), (1, 1, 1), 0.003)
    box("iron", M, (w - 0.12, ky - 0.16, t0 - 0.004), (0.04, 0.09, 0.004), (1, 1, 1))


def stone_surround(M, x0, x1, y0, y1, G, step=True):
    """Stone jambs and lintel round a door at the wall face (local frame), a blue-stone step before it."""
    w = x1 - x0
    for x in (x0 - 0.07, x1 + 0.07):
        box("stone", M, (x, (y0 + y1 + 0.08) / 2, -0.03), (0.14, y1 - y0 + 0.08, 0.08), jitter(0.06), 0.01)
    box("stone", M, (x0 + w / 2, y1 + 0.1, -0.04), (w + 0.36, 0.18, 0.1), jitter(0.06), 0.012)
    box("stone", M, (x0 + w / 2, y1 + 0.2, -0.07), (w + 0.44, 0.04, 0.14), jitter(0.06), 0.008)
    if step:
        box("blueStone", M, (x0 + w / 2, G + 0.06, -0.15), (w + 0.24, 0.12, 0.32), jitter(0.05), 0.012)


def door(part):
    tg = part["tag"]
    o = tg["o"]
    M = wall_frame(mat4(part["matrix"]), tg["x"], tg.get("facing", -1))
    x0, x1, y0, y1 = o["z0"], o["z1"], o["y0"], o["y1"]
    w, h = x1 - x0, y1 - y0
    # Reveals and the frame.
    for x in (x0 - 0.01, x1 + 0.01):
        box("stone", M, (x, (y0 + y1) / 2, 0.1), (0.02, h, 0.2), jitter(0.05))
    box("stone", M, ((x0 + x1) / 2, y1 + 0.01, 0.1), (w + 0.04, 0.02, 0.2), jitter(0.05))
    fw = 0.08
    for x in (x0 + fw / 2, x1 - fw / 2):
        box("frameWood", M, (x, (y0 + y1) / 2, 0.08), (fw, h, 0.1), jitter(0.05), 0.01)
    box("frameWood", M, ((x0 + x1) / 2, y1 - fw / 2, 0.08), (w - 2 * fw, fw, 0.1), jitter(0.05), 0.01)
    L = M @ Matrix.Translation((x0 + fw, y0, 0))
    door_leaf(L, w - 2 * fw, h - fw, tg["paint"], 0.06, 0.11, split_at=1.15)
    stone_surround(M, x0, x1, y0, y1, tg["G"])


def main_door(part):
    tg = part["tag"]
    o = tg["o"]
    M = wall_frame(mat4(part["matrix"]), tg["x"], -1)
    x0, x1, y0, y1 = o["z0"], o["z1"], o["y0"], o["y1"]
    w, h = x1 - x0, y1 - y0
    G = tg["G"]
    box("blueStone", M, ((x0 + x1) / 2, G + 0.07, -0.12), (w + 0.3, 0.14, 0.36), jitter(0.05), 0.015)
    for x in (x0 - 0.04, x1 + 0.04):
        box("stone", M, (x, y0 + h / 2, -0.02), (0.08, h, 0.07), jitter(0.06), 0.01)
    box("stone", M, ((x0 + x1) / 2, (y1 + tg["lightY0"]) / 2, -0.02), (w + 0.16, tg["lightY0"] - y1 + 0.02, 0.07), jitter(0.06), 0.01)
    # Reveal sides into the dark front room.
    for x in (x0 + 0.01, x1 - 0.01):
        box("stone", M, (x, y0 + h / 2, 0.12), (0.02, h, 0.22), (0.8, 0.8, 0.8))


def leaf(part):
    tg = part["tag"]
    M = mat4(part["matrix"])
    z = tg.get("z", 0)
    # The leaf's outer face is z−… it opens inward: build it with its face to the street (−x in room terms ≈ +z local here).
    door_leaf(M @ Matrix.Translation((0, 0, z)) @ Matrix.Scale(-1, 4, Vector((0, 0, 1))), tg["w"], tg["h"], tg["paint"], -0.025, 0.025, split_at=min(1.15, tg["h"] * 0.55))


def shutter_open(part):
    tg = part["tag"]
    o = tg["o"]
    M = mat4(part["matrix"])
    w, h = o["z1"] - o["z0"], o["y1"] - o["y0"]
    # Local: the mesh's centre; it lies flat against the wall (x), its face toward −x.
    F = M @ Matrix(((0, 0, 1, 0), (0, 1, 0, 0), (-1, 0, 0, 0), (0, 0, 0, 1))) @ Matrix.Translation((-w / 2, -h / 2, 0))
    plank_leaf(F, w, h, tg["paint"], -0.02, 0.02, hinge=1)


def arch_door(part):
    tg = part["tag"]
    M = mat4(part["matrix"])
    z0, z1, spring = tg["z0"], tg["z1"], tg["spring"]
    r = (z1 - z0) / 2
    c = (z0 + z1) / 2
    n = max(4, round((z1 - z0) / 0.15))
    pw = (z1 - z0) / n

    def top(x):
        return spring + math.sqrt(max(0.0, r * r - (x - c) ** 2))

    for i in range(n):
        a, b = z0 + i * pw + 0.002, z0 + (i + 1) * pw - 0.002
        xs = [a + (b - a) * k / 4 for k in range(5)]
        outline = [(a, 0.0), (b, 0.0)] + [(x, top(x) - 0.004) for x in reversed(xs)]
        prism("darkWood", M, outline, 0.0, 0.045, jitter(PAINT_WEAR))
    # Studs in rows, and two long straps.
    for y in (0.35, spring - 0.1):
        box("iron", M, (c, y, 0.052), (z1 - z0 - 0.08, 0.04, 0.006), (1, 1, 1), 0.001)
    for row in range(6):
        y = 0.2 + row * (spring - 0.1) / 6
        for k in range(n):
            box("iron", M, (z0 + (k + 0.5) * pw, y, 0.05), (0.016, 0.016, 0.01), (1, 1, 1), 0.003)
    tube("iron", M, [(z1 - 0.18 + 0.05 * math.cos(t), 1.05 + 0.05 * math.sin(t), 0.06) for t in [i * math.pi / 6 for i in range(13)]], 0.005)


def bench(part):
    tg = part["tag"]
    M = mat4(part["matrix"])
    L = tg["len"]
    box("greyWood", M, (0, 0.45, 0), (0.36, 0.055, L), jitter(0.08), 0.01)
    for s in (-1, 1):
        z = s * (L / 2 - 0.1)
        box("greyWood", M, (0, 0.21, z), (0.3, 0.42, 0.05), jitter(0.08), 0.008)
        # A notch cut out of each slab's foot.
        box("greyWood", M, (0, 0.425, z), (0.34, 0.03, 0.09), jitter(0.08), 0.006)
    box("greyWood", M, (0.08, 0.14, 0), (0.04, 0.07, L - 0.25), jitter(0.08), 0.006)


def anchor(part):
    M = mat4(part["matrix"])
    pts = []
    for i in range(25):
        t = i / 24
        y = -0.2 + 0.4 * t
        z = 0.07 * math.sin((t - 0.5) * 2 * math.pi) * (1 - abs(2 * t - 1) * 0.3)
        pts.append((-0.006, y, z))
    tube("iron", M, pts, 0.011)
    box("iron", M, (0.0, 0, 0), (0.03, 0.05, 0.05), (1, 1, 1), 0.006)


def rail(part):
    tg = part["tag"]
    x, z0, z1, y0, y1 = tg["x"], tg["z0"], tg["z1"], tg["y0"], tg["y1"]
    M = mat4(part["matrix"])
    n = max(2, round((z1 - z0) / 0.14))
    for i in range(n + 1):
        t = i / n
        z = z0 + (z1 - z0) * t
        y = y0 + (y1 - y0) * t
        if i in (0, n):
            box("oak", M, (x, y + 0.5, z), (0.1, 1.0, 0.1), jitter(0.06), 0.012)
            box("oak", M, (x, y + 1.03, z), (0.13, 0.05, 0.13), jitter(0.06), 0.012)
        else:
            tube("iron", M, [(x, y + 0.08, z), (x, y + 0.88, z)], 0.008)
    L = math.hypot(z1 - z0, y1 - y0)
    ang = math.atan2(y1 - y0, z1 - z0)
    T = M @ Matrix.Translation((x, (y0 + y1) / 2 + 0.92, (z0 + z1) / 2)) @ Matrix.Rotation(-ang, 4, "X")
    box("oak", T, (0, 0, 0), (0.075, 0.06, L), jitter(0.05), 0.015)
    T2 = M @ Matrix.Translation((x, (y0 + y1) / 2 + 0.08, (z0 + z1) / 2)) @ Matrix.Rotation(-ang, 4, "X")
    box("iron", T2, (0, 0, 0), (0.028, 0.028, L), (1, 1, 1), 0.004)


def chimney(part):
    tg = part["tag"]
    M = mat4(part["matrix"])
    w, h, d = tg["w"], tg["h"], tg["d"]
    brick_courses(M, w, h, d)
    top = h / 2
    for k, (dy, grow) in enumerate(((-0.2, 0.04), (-0.12, 0.08))):
        box("brickSolid", M, (0, top + dy, 0), (w + grow, 0.08, d + grow), jitter(0.08, 0.9), 0.006)
    box("stone", M, (0, top - 0.03, 0), (w + 0.12, 0.06, d + 0.12), jitter(0.05), 0.01)
    # A clay pot on the cap.
    pts = 10
    ring = [(0.07 * math.cos(2 * math.pi * i / pts), 0.07 * math.sin(2 * math.pi * i / pts)) for i in range(pts)]
    P = M @ Matrix.Translation((0, top, 0)) @ Matrix.Rotation(-math.pi / 2, 4, "X")
    prism("pantile", P, ring, 0.0, 0.22, (0.62, 0.32, 0.22))


def brick_courses(M, w, h, d):
    """A brick stack w × h × d centred on M's origin, laid course by course (the bricks a little proud and varied)."""
    course = 0.055
    n = max(1, int(h / course))
    for i in range(n):
        y = -h / 2 + (i + 0.5) * h / n
        k = rng.uniform(0.82, 1.08)
        col = (0.74 * k, 0.37 * k, 0.24 * k) if rng.random() > 0.15 else (0.5 * k, 0.26 * k, 0.2 * k)
        box("brickSolid", M, (0, y, 0), (w + (0.004 if i % 2 else 0), h / n - 0.008, d + (0 if i % 2 else 0.004)), col)
        box("brickSolid", M, (0, y + h / n / 2 - 0.004, 0), (w - 0.012, 0.008, d - 0.012), (0.62, 0.57, 0.5))


def dormer(part):
    tg = part["tag"]
    M = mat4(part["matrix"])
    w, h, d = tg["w"], tg["h"], tg["d"]  # x along the roof, y, z out of the slope
    brick_courses(M, w, h, d)
    # Its window, facing +z.
    W = M @ Matrix.Translation((0, 0, d / 2)) @ Matrix(((1, 0, 0, 0), (0, 1, 0, 0), (0, 0, -1, 0), (0, 0, 0, 1)))
    a, b, y0, y1 = -0.28, 0.28, -0.25, 0.3
    for x in (a, b):
        box("frameWood", W, (x, (y0 + y1) / 2, 0.0), (0.06, y1 - y0, 0.08), jitter(0.05), 0.008)
    for y in (y0, y1):
        box("frameWood", W, (0, y, 0.0), (b - a + 0.06, 0.06, 0.08), jitter(0.05), 0.008)
    box("frameWood", W, (0, (y0 + y1) / 2, 0.0), (0.05, y1 - y0, 0.07), jitter(0.05), 0.008)
    leaded_light(W, a + 0.03, -0.025, y0 + 0.03, y1 - 0.03, 0.02)
    leaded_light(W, 0.025, b - 0.03, y0 + 0.03, y1 - 0.03, 0.02)
    # A small pitched roof over it, its ridge running out of the slope (along z).
    for s in (-1, 1):
        R = M @ Matrix.Translation((s * (w / 4 + 0.03), h / 2 + 0.16, 0.05)) @ Matrix.Rotation(-s * 0.55, 4, "Z")
        box("pantile", R, (0, 0, 0), (w / 2 + 0.16, 0.05, d + 0.2), (0.6, 0.3, 0.2), 0.01)
    box("frameWood", M, (0, h / 2 + 0.06, d / 2 + 0.09), (w + 0.12, 0.05, 0.03), jitter(0.05))


def wall_tiles(part):
    tg = part["tag"]
    M = mat4(part["matrix"])
    L = tg["len"]
    n = max(2, round(L / 0.3))
    for i in range(n):
        z = -L / 2 + (i + 0.5) * L / n
        R = M @ Matrix.Translation((0, 0.0, z)) @ Matrix.Rotation(0.06, 4, "X")
        ring = [(0.17 * math.cos(math.pi * k / 8), 0.08 * math.sin(math.pi * k / 8)) for k in range(9)]
        k = rng.uniform(0.85, 1.1)
        prism("pantile", R, ring, -L / n / 2 - 0.02, L / n / 2, (0.66 * k, 0.3 * k, 0.2 * k))


def gable(part):
    """At each foot of a gable, a stone kneeler; at its apex a small stone; iron anchors up its face."""
    tg = part["tag"]
    M = wall_frame(mat4(part["matrix"]), tg["x"], -1)
    z0, z1, zc, eave, ridge = tg["z0"], tg["z1"], tg["zc"], tg["eave"], tg["ridge"]
    for x in (z0 + 0.12, z1 - 0.12):
        box("stone", M, (x, eave - 0.06, -0.05), (0.3, 0.16, 0.14), jitter(0.06), 0.012)
    box("stone", M, (zc, ridge - 0.05, -0.05), (0.18, 0.2, 0.12), jitter(0.06), 0.012)
    for x, y in ((zc, (eave + ridge) / 2), (zc - (zc - z0) * 0.45, eave + (ridge - eave) * 0.2), (zc + (z1 - zc) * 0.45, eave + (ridge - eave) * 0.2)):
        A = M @ Matrix.Translation((x, y, -0.01))
        pts = [(0.07 * math.sin((i / 16 - 0.5) * 2 * math.pi), -0.18 + 0.36 * i / 16, -0.006) for i in range(17)]
        tube("iron", A, pts, 0.01)
        box("iron", A, (0, 0, 0), (0.05, 0.05, 0.03), (1, 1, 1), 0.006)


# ---- roofs ------------------------------------------------------------------------------

TILE_W, TILE_L, TILE_T = 0.235, 0.3, 0.018


def roof(part):
    t = part["tris"]
    P = [Vector(t[i:i + 3]) for i in range(0, len(t), 3)]
    slopes = []
    for s in range(0, len(P), 6):
        pts = []
        for p in P[s:s + 6]:
            if all((p - q).length > 1e-4 for q in pts):
                pts.append(p)
        if len(pts) == 4:
            slopes.append(pts)
    ridge_done = False
    for pts in slopes:
        pts.sort(key=lambda p: p.y)
        e0, e1 = pts[0], pts[1]
        r0, r1 = pts[2], pts[3]
        U = (e1 - e0).normalized()
        # Pair each ridge point with its eave point (same along-eave position).
        if (r0 - e0).dot(U) > (r1 - e0).dot(U):
            r0, r1 = r1, r0
        up = r0 - e0
        V = (up - U * up.dot(U))
        Lv = V.length
        V.normalize()
        N = U.cross(V)
        if N.y < 0:
            N = -N
        Lu = (e1 - e0).length
        pantiles(e0, U, V, N, Lu, Lv)
        # Wind boards under the verges, a gutter under the eave.
        # Each board stands just outside its verge and high enough to hide the tiles' wavy ends.
        for u, out in ((0.0, -1), (Lu, 1)):
            a = e0 + U * (u + out * 0.016)
            b = a + V * Lv
            mid = (a + b) / 2 - N * 0.03
            T = Matrix.Translation(mid) @ Matrix((tuple(U) + (0,), tuple(V) + (0,), tuple(N) + (0,), (0, 0, 0, 1))).transposed()
            box("darkWood", T, (0, 0, 0), (0.03, Lv + 0.05, 0.25), jitter(0.06, 0.8), 0.006)
        g = e0 + U * (Lu / 2) - N * 0.1 - V * 0.04
        T = Matrix.Translation(g) @ Matrix((tuple(U) + (0,), tuple(V) + (0,), tuple(N) + (0,), (0, 0, 0, 1))).transposed()
        box("darkWood", T, (0, 0, 0), (Lu, 0.12, 0.1), jitter(0.06, 0.8), 0.008)
        if not ridge_done:
            ridge_tiles(r0, r1, N, V)
            ridge_done = True


def pantiles(e0, U, V, N, Lu, Lv):
    m = mesh_for("pantile")
    rows = max(1, math.ceil(Lv / TILE_L))
    cols = max(1, math.ceil(Lu / TILE_W))
    seg = 4
    for r in range(rows):
        v0 = r * TILE_L
        v1 = min(Lv, v0 + TILE_L + 0.07)
        for c in range(cols):
            u0 = c * TILE_W
            u1 = min(Lu, u0 + TILE_W)
            if u1 - u0 < 0.02:
                continue
            k = rng.uniform(0.8, 1.12)
            tone = rng.random()
            if tone < 0.12:
                col = (0.42 * k, 0.24 * k, 0.18 * k)
            elif tone < 0.2:
                col = (0.55 * k, 0.42 * k, 0.32 * k)
            else:
                col = (0.70 * k, 0.33 * k, 0.21 * k)
            grid = []
            for j in range(2):
                v = v0 if j == 0 else v1
                lift = TILE_T * 1.6 if j == 0 else 0.0
                rowp = []
                for i in range(seg + 1):
                    u = u0 + (u1 - u0) * i / seg
                    ph = (u - u0) / TILE_W * 2 * math.pi
                    hgt = 0.028 * (math.sin(ph) + 0.35 * math.sin(2 * ph)) + 0.03
                    rowp.append(m.vert(e0 + U * u + V * v + N * (hgt + lift)))
                grid.append(rowp)
            for i in range(seg):
                idx = [grid[0][i], grid[0][i + 1], grid[1][i + 1], grid[1][i]]
                pts = [m.v[q] for q in idx]
                if newell(pts).dot(N) < 0:
                    idx.reverse()
                m.face(idx, col, True)
            # The tile's front lip: its thickness, seen at the lower edge of the row.
            lip = [m.vert(m.v[q] - N * (TILE_T + 0.012)) for q in grid[0]]
            for i in range(seg):
                idx = [grid[0][i], grid[0][i + 1], lip[i + 1], lip[i]]
                pts = [m.v[q] for q in idx]
                if newell(pts).dot(-V) < 0:
                    idx.reverse()
                m.face(idx, (col[0] * 0.8, col[1] * 0.8, col[2] * 0.8))


def ridge_tiles(a, b, N, V):
    L = (b - a).length
    U = (b - a).normalized()
    n = max(1, math.ceil(L / 0.33))
    for i in range(n):
        u0 = i * L / n - 0.02
        u1 = (i + 1) * L / n
        c = a + U * ((u0 + u1) / 2) + Vector((0, 0.07, 0))
        up = Vector((0, 1, 0))
        side = U.cross(up).normalized()
        T = Matrix.Translation(c) @ Matrix((tuple(side) + (0,), tuple(up) + (0,), tuple(U) + (0,), (0, 0, 0, 1))).transposed()
        ring = [(0.13 * math.cos(math.pi * k / 8), 0.1 * math.sin(math.pi * k / 8)) for k in range(9)]
        k = rng.uniform(0.85, 1.08)
        prism("pantile", T, ring, -(u1 - u0) / 2, (u1 - u0) / 2, (0.6 * k, 0.29 * k, 0.19 * k))


def leaf_panel(part):
    """A plank leaf in its group's frame: x 0…w, y 0…h, its face toward local −z."""
    tg = part["tag"]
    plank_leaf(mat4(part["matrix"]), tg["w"], tg["h"], tg["paint"], -0.04, 0.0, hinge=tg.get("hinge", -1), bolt=tg.get("bolt", False))


def boards(part):
    """A wall of rough vertical boards with gaps, nailed to two rails behind: x 0…w, y 0…h, face toward local −z."""
    tg = part["tag"]
    M = mat4(part["matrix"])
    w, h = tg["w"], tg["h"]
    x = 0.0
    while x < w - 0.02:
        bw = min(w - x, rng.uniform(0.17, 0.26))
        hh = h - rng.uniform(0, 0.05)
        box(tg["paint"], M, (x + bw / 2, hh / 2, -0.012), (bw - 0.008, hh, 0.024), jitter(0.14), 0.004)
        for y in (0.3, h - 0.35):
            box("iron", M, (x + bw / 2, y, -0.026), (0.012, 0.012, 0.004), (1, 1, 1))
        x += bw
    for y in (0.3, h - 0.35):
        box(tg["paint"], M, (w / 2, y, 0.02), (w, 0.1, 0.03), jitter(0.1, 0.8))
    # A dark backing, so the gaps between boards read as shadow, not light.
    box(tg["paint"], M, (w / 2, h / 2, 0.04), (w, h, 0.01), (0.12, 0.1, 0.08))


def voussoirs(part):
    """An arch ring of alternating red brick and white stone voussoirs, proud of the wall (its frame: x along, y up, z out)."""
    tg = part["tag"]
    M = mat4(part["matrix"])
    cx, sp, r0, r1, n = tg["cx"], tg["spring"], tg["r0"], tg["r1"], tg["n"]
    proud = tg.get("proud", 0.03)
    for i in range(n):
        t0 = math.pi - i / n * math.pi
        t1 = math.pi - (i + 1) / n * math.pi
        red = i % 2 == 0
        if red:
            # Three rubbed bricks, fanned, with fine joints.
            k = 3
            for j in range(k):
                a0 = t0 + (t1 - t0) * j / k + 0.006
                a1 = t0 + (t1 - t0) * (j + 1) / k - 0.006
                wedge(M, cx, sp, r0 + 0.004, r1 - 0.004, a0, a1, proud, "brickSolid", brick_col())
        else:
            wedge(M, cx, sp, r0 - 0.01, r1 + 0.02, t0 - 0.004, t1 + 0.004, proud + 0.012, "stone", jitter(0.05))


def wedge(M, cx, sp, r0, r1, a0, a1, depth, mat, col):
    pts = [(cx + math.cos(a) * r, sp + math.sin(a) * r) for r, a in ((r0, a0), (r1, a0), (r1, a1), (r0, a1))]
    prism(mat, M, pts, 0.0, depth, col)


def brick_col():
    k = rng.uniform(0.85, 1.08)
    return (0.52 * k, 0.2 * k, 0.13 * k) if rng.random() > 0.2 else (0.42 * k, 0.16 * k, 0.11 * k)


def quoins(part):
    """Blocks up a jamb or corner: red bands of brick courses between white stones (frame: x along, y up, z out)."""
    tg = part["tag"]
    M = mat4(part["matrix"])
    proud = tg.get("proud", 0.024)
    for b in tg["blocks"]:
        x, y, w, h = b["x"], b["y"], b["w"], b["h"]
        if b["red"]:
            n = max(1, round(h / 0.055))
            ch = h / n
            for i in range(n):
                yy = y - h / 2 + ch * (i + 0.5)
                split = w * (0.55 if i % 2 else 0.45)
                for (a, bb) in ((x - w / 2, x - w / 2 + split), (x - w / 2 + split, x + w / 2)):
                    box("brickSolid", M, ((a + bb) / 2, yy, proud / 2), (bb - a - 0.008, ch - 0.009, proud), brick_col(), 0.004)
        else:
            box("stone", M, (x, y, proud / 2 + 0.006), (w, h - 0.008, proud + 0.012), jitter(0.05), 0.01)


# ---- build ------------------------------------------------------------------------------

BUILD = {
    "window": window,
    "door": door,
    "mainDoor": main_door,
    "leaf": leaf,
    "shutterOpen": shutter_open,
    "archDoor": arch_door,
    "bench": bench,
    "anchor": anchor,
    "rail": rail,
    "chimney": chimney,
    "dormer": dormer,
    "wallTiles": wall_tiles,
    "gable": gable,
    "roof": roof,
    "leafPanel": leaf_panel,
    "boards": boards,
    "voussoirs": voussoirs,
    "quoins": quoins,
    "hidden": lambda part: None,
}
counts = {}
for part in KIT["parts"]:
    t = part["tag"]["type"]
    BUILD[t](part)
    counts[t] = counts.get(t, 0) + 1
print("built", counts, {k: (len(b.v), len(b.f)) for k, b in B.items()})

# ---- ambient occlusion into the vertex colours ---------------------------------------------

verts, polys = [], []
for b in B.values():
    base = len(verts)
    verts += [tuple(v) for v in b.v]
    polys += [[base + i for i in f] for f in b.f]
for c in KIT["context"]:
    t = c["tris"]
    base = len(verts)
    verts += [tuple(t[i:i + 3]) for i in range(0, len(t), 3)]
    nv = len(t) // 3
    polys += [[base + i, base + i + 1, base + i + 2] for i in range(0, nv - nv % 3, 3)]
tree = BVHTree.FromPolygons(verts, polys, all_triangles=False)
golden = math.pi * (3 - math.sqrt(5))
DIRS = []
for i in range(AO_RAYS):
    # Cosine-weighted, spread evenly (a spiral over the disc, lifted to the hemisphere).
    r = math.sqrt((i + 0.5) / AO_RAYS)
    a = i * golden
    x, z = r * math.cos(a), r * math.sin(a)
    DIRS.append(Vector((x, math.sqrt(max(0.0, 1 - r * r)), z)))
REACH = 0.7
Y = Vector((0, 1, 0))
cache = {}


def ao_at(p, n):
    key = (round(p.x, 3), round(p.y, 3), round(p.z, 3), round(n.x, 1), round(n.y, 1), round(n.z, 1))
    if key in cache:
        return cache[key]
    q = Y.rotation_difference(n)
    o = p + n * 0.004
    occ = 0.0
    for d in DIRS:
        hit = tree.ray_cast(o, q @ d, REACH)
        if hit[0] is not None:
            occ += 1.0 - (hit[3] / REACH) ** 2
    v = 1.0 - occ / len(DIRS)
    cache[key] = v
    return v


# ---- write the model: a compact glTF of our own (quantized, KHR_mesh_quantization) -------------------
import numpy as np

# Materials the page draws with a tiled texture: these keep UVs (metres, box-projected).
TEXTURED = {"plankDark", "planks", "whiteStone", "oak", "pale", "greyWood", "darkWood", "stone", "blueStone", "glass", "brick", "brickDark", "limewash", "sidewalk"}
ROUGH = {"lead": 0.45, "pantile": 0.8, "brickSolid": 0.9}


def srgb8(x):
    x = max(0.0, min(1.0, x))
    return int(round(255 * ((x * 12.92) if x <= 0.0031308 else (1.055 * x ** (1 / 2.4) - 0.055))))


def lin(x):
    """Colours in this script are written as sRGB (as picked by eye); shading multiplies them in linear light."""
    return x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4


bin_parts = []
views, accessors, meshes, nodes, materials = [], [], [], [], []


def add_view(arr, target, stride=None):
    off = sum(len(b) for b in bin_parts)
    data = arr.tobytes()
    pad = (-len(data)) % 4
    bin_parts.append(data + b"\0" * pad)
    v = {"buffer": 0, "byteOffset": off, "byteLength": len(data), "target": target}
    if stride:
        v["byteStride"] = stride
    views.append(v)
    return len(views) - 1


def add_acc(view, ctype, count, typ, normalized=False, mn=None, mx=None):
    a = {"bufferView": view, "componentType": ctype, "count": count, "type": typ}
    if normalized:
        a["normalized"] = True
    if mn is not None:
        a["min"], a["max"] = mn, mx
    accessors.append(a)
    return len(accessors) - 1


total_v = 0
for name, b in B.items():
    fn = [newell([b.v[i] for i in f]).normalized() for f in b.f]
    vn = [Vector((0, 0, 0)) for _ in b.v]
    for f, n, sm in zip(b.f, fn, b.smooth):
        if sm:
            for i in f:
                vn[i] += n
    textured = name in TEXTURED
    index = {}
    P, N, UV, C, tris = [], [], [], [], []
    for f, n, sm, col in zip(b.f, fn, b.smooth, b.col):
        ids = []
        ax = max(range(3), key=lambda k: abs(n[k]))
        for i in f:
            p = b.v[i]
            nn = vn[i].normalized() if sm and vn[i].length > 1e-6 else n
            ao = ao_at(p, nn) if nn.length > 0.5 else 1.0
            sh = 0.25 + 0.75 * ao
            c = (srgb8(lin(col[0]) * sh), srgb8(lin(col[1]) * sh), srgb8(lin(col[2]) * sh))
            nq = tuple(int(round(max(-1, min(1, x)) * 127)) for x in nn)
            key = (i, nq, c) if not textured else (i, nq, c, ax)
            k = index.get(key)
            if k is None:
                k = len(P)
                index[key] = k
                P.append((p.x, p.y, p.z))
                N.append(nq + (0,))
                C.append(c + (255,))
                if textured:
                    UV.append((p.z, p.y) if ax == 0 else (p.x, p.z) if ax == 1 else (p.x, p.y))
            ids.append(k)
        for j in range(1, len(ids) - 1):
            tris += [ids[0], ids[j], ids[j + 1]]
    P = np.array(P, dtype=np.float64)
    lo, hi = P.min(0), P.max(0)
    centre = (lo + hi) / 2
    half = np.maximum((hi - lo) / 2, 1e-4)
    q = np.round((P - centre) / half * 32767).astype(np.int16)
    q4 = np.zeros((len(P), 4), dtype=np.int16)
    q4[:, :3] = q
    pv = add_view(q4, 34962, 8)
    pa = add_acc(pv, 5122, len(P), "VEC3", True, [int(x) for x in q.min(0)], [int(x) for x in q.max(0)])
    nv = add_view(np.array(N, dtype=np.int8), 34962, 4)
    na = add_acc(nv, 5120, len(P), "VEC3", True)
    cv = add_view(np.array(C, dtype=np.uint8), 34962, 4)
    ca = add_acc(cv, 5121, len(P), "VEC4", True)
    attrs = {"POSITION": pa, "NORMAL": na, "COLOR_0": ca}
    if textured:
        uvv = add_view(np.array(UV, dtype=np.float32), 34962, 8)
        attrs["TEXCOORD_0"] = add_acc(uvv, 5126, len(P), "VEC2")
    big = len(P) > 65535
    iv = add_view(np.array(tris, dtype=np.uint32 if big else np.uint16), 34963)
    ia = add_acc(iv, 5125 if big else 5123, len(tris), "SCALAR")
    materials.append({"name": name, "pbrMetallicRoughness": {"baseColorFactor": [1, 1, 1, 1], "metallicFactor": 0.6 if name == "lead" else 0.0, "roughnessFactor": ROUGH.get(name, 0.8)}})
    meshes.append({"name": name, "primitives": [{"attributes": attrs, "indices": ia, "material": len(materials) - 1}]})
    nodes.append({"name": name, "mesh": len(meshes) - 1, "translation": [float(x) for x in centre], "scale": [float(x) for x in half]})
    total_v += len(P)
    print(f"  {name}: {len(P)} verts, {len(tris) // 3} tris")

binc = b"".join(bin_parts)
doc = {
    "asset": {"version": "2.0", "generator": "scripts/blender/kit.py"},
    "extensionsUsed": ["KHR_mesh_quantization"],
    "extensionsRequired": ["KHR_mesh_quantization"],
    "scene": 0,
    "scenes": [{"nodes": list(range(len(nodes)))}],
    "nodes": nodes,
    "meshes": meshes,
    "materials": materials,
    "accessors": accessors,
    "bufferViews": views,
    "buffers": [{"byteLength": len(binc), "uri": "data:application/octet-stream;base64," + base64.b64encode(binc).decode()}],
}
path = os.path.join(OUT, "kit.gltf.json")
json.dump(doc, open(path, "w"), separators=(",", ":"))
print("ao cache", len(cache), "verts", total_v)
print("wrote", path, f"{os.path.getsize(path) / 1e6:.1f} MB")
