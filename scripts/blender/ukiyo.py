"""
Gallery II, the floating world: the sculpted things, modelled in Blender.

  /opt/bpyenv/bin/python scripts/blender/ukiyo.py
  (or: blender -b --factory-startup --python-exit-code 1 -P scripts/blender/ukiyo.py)

Writes public/models/ukiyo/ukiyo.gltf.json (buffers embedded), one mesh per
print colour, named for the page to give each its block colour
(src/scene/themes/ukiyo/models.tsx):

  (no Great Wave here: the open sea's rollers are the sea shader's, FarWorld.tsx)
  boat-*          an empty oshiokuri boat (the page sets out copies)
  bridge-*        the great bridge, with raft and umbrella-*
  plum-*          the plum island (bark, white and red blossom, props)
  island-*        ground, path, stone edge
  fence, teahouse-*

Room-local coordinates are three.js's (x right, y up, z toward the viewer;
north is -z); Blender's are (x, -z, y): everything goes through B() and the
exporter turns it back (export_yup). No lighting is baked: the print colours
come from the page's shaders.
"""
import bpy
import bmesh
import json
import math
import os
import random
import sys

from mathutils import Vector, noise

OUT = os.path.join("public", "models", "ukiyo")
os.makedirs(OUT, exist_ok=True)
SEA = -0.6
rng = random.Random(1831)

bpy.ops.wm.read_factory_settings(use_empty=True)


def B(p):
    """Room-local (three.js) point to Blender."""
    return Vector((p[0], -p[2], p[1]))


def V(x, y, z):
    return Vector((x, y, z))


def lerp(a, b, t):
    return a + (b - a) * t


def smooth(e0, e1, x):
    t = max(0.0, min(1.0, (x - e0) / (e1 - e0)))
    return t * t * (3 - 2 * t)


# ---- mesh building ----------------------------------------------------------------------------


class Mesh:
    """Vertices in three.js room coordinates, per-vertex UV and colour."""

    def __init__(self):
        self.v = []
        self.uv = []
        self.col = []
        self.f = []

    def vert(self, p, uv=(0.0, 0.0), col=(1.0, 1.0, 1.0, 1.0)):
        self.v.append(Vector(p))
        self.uv.append(uv)
        self.col.append(col)
        return len(self.v) - 1

    def face(self, *idx):
        self.f.append(idx)

    def grid(self, rows, closed_u=False):
        """Faces over a grid of vertex indices rows[j][i]."""
        for j in range(len(rows) - 1):
            a, b = rows[j], rows[j + 1]
            n = len(a)
            for i in range(n if closed_u else n - 1):
                i1 = (i + 1) % n
                self.face(a[i], a[i1], b[i1], b[i])

    def extend(self, other):
        off = len(self.v)
        self.v += other.v
        self.uv += other.uv
        self.col += other.col
        self.f += [tuple(i + off for i in f) for f in other.f]


OBJECTS = []


def build(name, m, smooth_shade=True, colors=False):
    me = bpy.data.meshes.new(name)
    me.from_pydata([B(p) for p in m.v], [], [list(f) for f in m.f])
    me.validate()
    uv = me.uv_layers.new(name="UVMap")
    for poly in me.polygons:
        for li in poly.loop_indices:
            vi = me.loops[li].vertex_index
            uv.data[li].uv = m.uv[vi]
    if colors:
        ca = me.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
        for i, c in enumerate(m.col):
            ca.data[i].color = c
        me.color_attributes.active_color = ca
    for poly in me.polygons:
        poly.use_smooth = smooth_shade
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    OBJECTS.append(ob)
    print(f"  {name}: {len(m.v)} verts, {len(m.f)} faces")
    return ob


def frames(path):
    """Parallel-transport frames along a polyline: (tangent, normal, binormal) per point."""
    n = len(path)
    tans = []
    for i in range(n):
        a = path[max(i - 1, 0)]
        b = path[min(i + 1, n - 1)]
        tans.append((b - a).normalized())
    ref = V(0, 1, 0) if abs(tans[0].y) < 0.9 else V(1, 0, 0)
    nor = tans[0].cross(ref).normalized()
    out = []
    for i in range(n):
        t = tans[i]
        nor = (nor - t * nor.dot(t)).normalized()
        out.append((t, nor, t.cross(nor)))
    return out


def tube(m, path, radii, sides=7, flat=1.0, cap_end=True, cap_start=False, up=None):
    """A tube along `path` (Vectors) with per-point radius; `flat` squashes it along the binormal."""
    fr = frames(path)
    rows = []
    for p, r, (t, nn, bb) in zip(path, radii, fr):
        if up is not None:
            # Keep the flat side facing `up` (for claws: flat across the wave).
            bb = (up - t * up.dot(t)).normalized()
            nn = bb.cross(t).normalized()
        row = []
        for k in range(sides):
            a = 2 * math.pi * k / sides
            row.append(m.vert(p + nn * (math.cos(a) * r) + bb * (math.sin(a) * r * flat)))
        rows.append(row)
    m.grid(rows, closed_u=True)
    if cap_end:
        tip = m.vert(path[-1] + fr[-1][0] * radii[-1] * 0.6)
        last = rows[-1]
        for k in range(sides):
            m.face(last[k], last[(k + 1) % sides], tip)
    if cap_start:
        c = m.vert(path[0] - fr[0][0] * radii[0] * 0.3)
        first = rows[0]
        for k in range(sides):
            m.face(first[(k + 1) % sides], first[k], c)
    return rows


def blob(m, c, r, sx=1.0, sy=1.0, sz=1.0, rot=0.0, detail=0):
    """An icosahedron (rounded a little), scaled and turned about y."""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=detail + 1 if detail >= 0 else 1, radius=r)
    cr, sr = math.cos(rot), math.sin(rot)
    base = len(m.v)
    for v in bm.verts:
        x, y, z = v.co.x * sx, v.co.y * sy, v.co.z * sz
        m.vert((c.x + x * cr - z * sr, c.y + y, c.z + x * sr + z * cr))
    for f in bm.faces:
        m.face(*[base + v.index for v in f.verts])
    bm.free()


def fleck(m, c, r, rng_):
    """A flat, ragged fleck of foam (a disc of 7 points), turned roughly toward the south-east."""
    yaw = rng_.uniform(-0.9, 0.5)
    tilt = rng_.uniform(-0.5, 0.5)
    ax = V(math.cos(yaw), rng_.uniform(-0.3, 0.3), -math.sin(yaw)).normalized()
    ay = V(0, 1, 0)
    ay = (ay - ax * ay.dot(ax)).normalized()
    ay = (ay * math.cos(tilt) + ax.cross(ay) * math.sin(tilt)).normalized()
    centre = m.vert(c)
    ring = []
    n = 9
    for i in range(n):
        a = 2 * math.pi * i / n + rng_.uniform(-0.08, 0.08)
        rr = r * rng_.uniform(0.9, 1.08)
        ring.append(m.vert(c + ax * (math.cos(a) * rr) + ay * (math.sin(a) * rr * rng_.uniform(0.8, 1.0))))
    for i in range(n):
        m.face(centre, ring[i], ring[(i + 1) % n])


def catmull(pts, per):
    """Catmull-Rom through 2D points, `per` samples per segment; returns points and each control point's sample index."""
    out = []
    n = len(pts)
    for i in range(n - 1):
        p0 = pts[max(i - 1, 0)]
        p1, p2 = pts[i], pts[i + 1]
        p3 = pts[min(i + 2, n - 1)]
        for s in range(per):
            t = s / per
            t2, t3 = t * t, t * t * t
            out.append(
                tuple(
                    0.5 * ((2 * p1[c]) + (-p0[c] + p2[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 + (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * t3)
                    for c in range(2)
                )
            )
    out.append(pts[-1])
    return out


# ---- oshiokuri boats --------------------------------------------------------------------------


def strip(m, a, b, flip=False):
    """Faces between two rows of equal length."""
    for i in range(len(a) - 1):
        if flip:
            m.face(b[i], b[i + 1], a[i + 1], a[i])
        else:
            m.face(a[i], a[i + 1], b[i + 1], b[i])


def boat(hull, inside, trim):
    """
    A long, low fast boat (oshiokuri-bune), empty: bow to -z, its stem raked up to a point, the
    gunwale sweeping up to it; planks inside, thwarts across, the oars shipped along the thwarts.
    """
    L, W = 8.6, 1.9
    n = 28

    def station(t):
        """t 0 stern .. 1 stem: half-beam, gunwale height, keel height."""
        half = W / 2 * (1 - max(0.0, (t - 0.45) / 0.55) ** 2.1) * (0.72 + 0.28 * smooth(0, 0.3, t))
        sheer = 0.6 + 0.95 * max(0.0, (t - 0.45) / 0.55) ** 2.4 + 0.14 * (1 - t) ** 3
        keel = -0.3 + 1.13 * max(0.0, (t - 0.62) / 0.38) ** 2.2
        return max(half, 0.035), sheer, keel

    out, inn, gun_o, gun_i = [], [], [], []
    for i in range(n + 1):
        t = i / n
        # The stem rakes forward as it rises.
        half, sheer, keel = station(t)
        z = L / 2 - L * t
        rake = 0.55 * smooth(0.6, 1.0, t)
        sec = [(-half, sheer, -rake), (-half * 0.8, lerp(keel, sheer, 0.42), -rake * 0.4), (-half * 0.3, keel, 0), (half * 0.3, keel, 0), (half * 0.8, lerp(keel, sheer, 0.42), -rake * 0.4), (half, sheer, -rake)]
        out.append([hull.vert((x, y, z + dz)) for x, y, dz in sec])
        k = max(0.0, 1 - 0.06 / half)
        floor = max(keel + 0.1, 0.24)  # above the water even as she pitches
        ins = [(-half * k, sheer - 0.02, -rake), (-half * 0.78 * k, lerp(floor, sheer, 0.4), -rake * 0.4), (-half * 0.3 * k, floor, 0), (half * 0.3 * k, floor, 0), (half * 0.78 * k, lerp(floor, sheer, 0.4), -rake * 0.4), (half * k, sheer - 0.02, -rake)]
        inn.append([inside.vert((x, y, z + dz)) for x, y, dz in ins])
        for side, rows in ((-1, gun_o), (1, gun_i)):
            x0, x1 = side * (half + 0.035), side * max(half - 0.07, 0.0)
            rows.append([trim.vert(p) for p in ((x0, sheer - 0.1, z - rake), (x0, sheer + 0.035, z - rake), (x1, sheer + 0.035, z - rake), (x1, sheer - 0.06, z - rake))])
    for a_, b_ in zip(out, out[1:]):
        strip(hull, a_, b_, flip=True)
    for a_, b_ in zip(inn, inn[1:]):
        strip(inside, a_, b_)
    for rows in (gun_o, gun_i):
        for a_, b_ in zip(rows, rows[1:]):
            # A closed bar, wound once: doubled faces are thrown away at random and leave it notched.
            flip = rows is gun_i
            for k in range(4):
                k1 = (k + 1) % 4
                trim.face(*((a_[k], b_[k], b_[k1], a_[k1]) if flip else (a_[k1], b_[k1], b_[k], a_[k])))
    hull.face(*out[0])
    hull.face(*reversed(out[0]))
    X, Z = V(1, 0, 0), V(0, 0, 1)
    for t in (0.12, 0.3, 0.46, 0.62, 0.76):
        half, sheer, _ = station(t)
        box(trim, V(0, sheer - 0.14, L / 2 - L * t), X, Z, 2 * half - 0.1, 0.05, 0.24)
    # Four oars shipped, blades aft.
    for x, dz in ((-0.42, 0.0), (-0.3, 0.35), (0.3, 0.1), (0.42, -0.25)):
        tube(trim, [V(x, 0.5, -1.9 + dz), V(x * 1.04, 0.53, 2.6 + dz)], [0.03, 0.03], sides=6, cap_start=True)
        box(trim, V(x * 1.05, 0.54, 3.1 + dz), X, Z, 0.16, 0.03, 1.1)


def boats():
    # Empty: no figures anywhere in the floating world (Dean, 12/18). Built level at the origin, bow
    # to -z; the page (themes/ukiyo/models.tsx, BOATS) sets copies on the water west of the pier and
    # lets them ride the open sea's rollers.
    hull, inside, trim = Mesh(), Mesh(), Mesh()
    boat(hull, inside, trim)
    build("boat-hull", hull)
    build("boat-inside", inside)
    build("boat-trim", trim, smooth_shade=False)


# ---- the great bridge --------------------------------------------------------------------------
#
# Shin-Ohashi as Hiroshige draws it in the shower: a long arch of pale boards between low
# railings the colour of fresh-cut wood, standing on tall grey trestles braced with crosses.
# The arch's height is bridgeY() in src/content/rooms/ukiyo.ts; the walk follows it.

BRIDGE = (2.5, -34.0, 5.5, -7.0)
BAY = (5.5, -23.0, 7.5, -17.0)
RISE = 1.7


def bridge_y(z):
    u = (2 * z - BRIDGE[1] - BRIDGE[3]) / (BRIDGE[3] - BRIDGE[1])
    return 0.0 if abs(u) >= 1 else RISE * (1 + math.cos(math.pi * u)) / 2


def bridge():
    deck, rail, timber, cap = Mesh(), Mesh(), Mesh(), Mesh()
    X, Z, UP = V(1, 0, 0), V(0, 0, 1), V(0, 1, 0)

    def slab(m, x0, x1, z0, z1, top, thick, n):
        rows = []
        for i in range(n + 1):
            z = lerp(z0, z1, i / n)
            y = bridge_y(z) + top
            rows.append([m.vert((x0, y - thick, z)), m.vert((x0, y, z)), m.vert((x1, y, z)), m.vert((x1, y - thick, z))])
        for a_, b_ in zip(rows, rows[1:]):
            for k in range(4):
                k1 = (k + 1) % 4
                m.face(a_[k], b_[k], b_[k1], a_[k1])
        m.face(rows[0][0], rows[0][1], rows[0][2], rows[0][3])
        m.face(rows[-1][3], rows[-1][2], rows[-1][1], rows[-1][0])

    slab(deck, BRIDGE[0], BRIDGE[2], BRIDGE[1], BRIDGE[3], 0.0, 0.07, 54)
    slab(deck, BAY[0] - 0.02, BAY[2], BAY[1], BAY[3], 0.0, 0.07, 14)
    # The great beams under the boards, their ends standing out a little; a pale edge board over them.
    for x in (BRIDGE[0] + 0.12, 4.0, BRIDGE[2] - 0.12):
        slab(timber, x - 0.11, x + 0.11, BRIDGE[1] + 0.05, BRIDGE[3] - 0.05, -0.07, 0.3, 54)
    slab(timber, BAY[2] - 0.32, BAY[2] - 0.1, BAY[1] + 0.05, BAY[3] - 0.05, -0.07, 0.3, 14)
    for x in (BRIDGE[0], BRIDGE[2]):
        slab(rail, x - 0.03, x + 0.03, BRIDGE[1], BRIDGE[3], 0.09, 0.2, 54)
    slab(rail, BAY[2] - 0.03, BAY[2] + 0.03, BAY[1], BAY[3], 0.09, 0.2, 14)
    # Railings: a post every 1.8 m, two rails and a broad hand rail; open where the bay joins.
    runs = [
        ((BRIDGE[0] + 0.08, BRIDGE[1]), (BRIDGE[0] + 0.08, BRIDGE[3])),
        ((BRIDGE[2] - 0.08, BRIDGE[1]), (BRIDGE[2] - 0.08, BAY[1])),
        ((BRIDGE[2] - 0.08, BAY[3]), (BRIDGE[2] - 0.08, BRIDGE[3])),
        ((BAY[2] - 0.08, BAY[1]), (BAY[2] - 0.08, BAY[3])),
        ((BRIDGE[2] - 0.08, BAY[1] + 0.08), (BAY[2] - 0.08, BAY[1] + 0.08)),
        ((BRIDGE[2] - 0.08, BAY[3] - 0.08), (BAY[2] - 0.08, BAY[3] - 0.08)),
    ]
    for (ax, az), (bx, bz) in runs:
        L = math.hypot(bx - ax, bz - az)
        n = max(1, round(L / 1.8))
        along_z = abs(bz - az) > abs(bx - ax)
        for i in range(n + 1):
            x, z = lerp(ax, bx, i / n), lerp(az, bz, i / n)
            y = bridge_y(z)
            box(rail, V(x, y + 0.48, z), X, Z, 0.11, 0.98, 0.11)
            box(cap, V(x, y + 0.995, z), X, Z, 0.15, 0.06, 0.15)
        for y0, hh, ww in ((0.3, 0.05, 0.05), (0.56, 0.05, 0.05), (0.86, 0.075, 0.1)):
            if along_z:
                slab(rail, ax - ww / 2, ax + ww / 2, az, bz, y0 + hh / 2, hh, max(1, round(L / 0.5)))
            else:
                box(rail, V((ax + bx) / 2, bridge_y(az) + y0, az), X, Z, L, hh, ww)
    # Trestles: three legs under each cross-beam, two girts and a cross between them, the feet
    # sleeved where they stand in the water; braces from bent to bent along the outside.
    FOOT = SEA - 0.6
    zs = [lerp(BRIDGE[1] + 1.5, BRIDGE[3] - 1.5, i / 7) for i in range(8)]

    def stick(a, b, w, d=None):
        """A squared timber from a to b."""
        t = (b - a).normalized()
        o = V(0, 0, 1) if abs(t.z) < 0.7 else V(1, 0, 0)
        o = (o - t * o.dot(t)).normalized()
        u = o.cross(t).normalized()
        d = d or w
        vs = [timber.vert(p + u * (sx * w / 2) + o * (sz * d / 2)) for p in (a, b) for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        for k in range(4):
            timber.face(vs[k], vs[(k + 1) % 4], vs[4 + (k + 1) % 4], vs[4 + k])
        timber.face(vs[3], vs[2], vs[1], vs[0])
        timber.face(vs[4], vs[5], vs[6], vs[7])

    for i, z in enumerate(zs):
        x0, x1 = BRIDGE[0] + 0.12, BRIDGE[2] - 0.12
        if BAY[1] - 0.2 < z < BAY[3] + 0.2:
            x1 = BAY[2] - 0.21
        top = bridge_y(z) - 0.37
        box(timber, V((x0 + x1) / 2, top - 0.11, z), X, Z, x1 - x0 + 0.7, 0.22, 0.26)
        legs = [x0, (x0 + x1) / 2, x1]
        for x in legs:
            lean = 0.16 * (x - (x0 + x1) / 2) / ((x1 - x0) / 2)
            tube(timber, [V(x + lean, FOOT, z), V(x, top - 0.2, z)], [0.15, 0.13], sides=8)
            tube(timber, [V(x + lean, FOOT, z), V(x + lean * 0.9, SEA + 0.28, z)], [0.19, 0.19], sides=8)
        h = top - 0.22 - (SEA + 0.25)
        if h > 0.75:
            stick(V(x0 - 0.05, SEA + 0.42, z + 0.17), V(x1 + 0.05, SEA + 0.42, z + 0.17), 0.13, 0.08)
            stick(V(x0, SEA + 0.5, z - 0.17), V(x1, top - 0.3, z - 0.17), 0.13, 0.07)
            stick(V(x1, SEA + 0.5, z + 0.24), V(x0, top - 0.3, z + 0.24), 0.13, 0.07)
        if i + 1 < len(zs):
            z2 = zs[i + 1]
            t2 = bridge_y(z2) - 0.37
            for x in (x0 - 0.12, (BRIDGE[2] - 0.12) + 0.12):
                stick(V(x, SEA + 0.45, z), V(x, SEA + 0.45, z2), 0.08, 0.13)
                if min(top, t2) - SEA > 0.8:
                    stick(V(x, SEA + 0.5, z), V(x, t2 - 0.3, z2), 0.07, 0.13)
                    stick(V(x, SEA + 0.5, z2), V(x, top - 0.3, z), 0.07, 0.13)
    build("bridge-deck", deck, smooth_shade=False)
    build("bridge-rail", rail, smooth_shade=False)
    build("bridge-cap", cap, smooth_shade=False)
    build("bridge-timber", timber, smooth_shade=False)


def umbrella(at, turn):
    """An oiled-paper umbrella (bangasa) set down open on the bay, its handle toward the rail:
    someone was here a moment ago."""
    paper, ribs = Mesh(), Mesh()
    R, H, n = 0.62, 0.3, 24
    base = bridge_y(at[1])
    # Its axis lies low, the rim resting on the boards.
    tilt = math.radians(62)
    axis = V(math.sin(turn) * math.sin(tilt), math.cos(tilt), math.cos(turn) * math.sin(tilt))
    u = axis.cross(V(0, 1, 0)).normalized()
    v = u.cross(axis).normalized()
    c = V(at[0], base + R * math.sin(tilt) + 0.01, at[1])
    apex = c + axis * H
    tip = paper.vert(apex)
    ring = []
    for i in range(n):
        a = 2 * math.pi * i / n
        rr = R * (0.965 if i % 2 else 1.0)
        ring.append(paper.vert(c + (u * math.cos(a) + v * math.sin(a)) * rr))
    for i in range(n):
        paper.face(tip, ring[i], ring[(i + 1) % n])
        paper.face(tip, ring[(i + 1) % n], ring[i])
    for i in range(0, n, 2):
        a = 2 * math.pi * i / n
        p = c + (u * math.cos(a) + v * math.sin(a)) * R
        tube(ribs, [apex + axis * 0.008, p + axis * 0.008], [0.007, 0.007], sides=4)
    tube(ribs, [apex + axis * 0.07, c - axis * 0.62], [0.016, 0.016], sides=6, cap_start=True)
    build("umbrella-paper", paper, smooth_shade=False)
    build("umbrella-ribs", ribs)


def raft():
    """The raft of logs in midstream, drifting with no one on it."""
    logs = Mesh()
    r = random.Random(12)
    c = V(19.0, SEA + 0.05, -29.0)
    t = V(0.35, 0, 1).normalized()
    o = V(t.z, 0, -t.x)
    for k in range(7):
        a = c + o * ((k - 3) * 0.3) + t * r.uniform(-1.2, 0.6)
        L = r.uniform(5.5, 8.0)
        tube(logs, [a - t * L / 2, a + V(0, 0.03, 0), a + t * L / 2], [0.15, 0.14, 0.1], sides=7, cap_start=True)
    for d in (-2.0, 1.6):
        tube(logs, [c + t * d - o * 1.15 + V(0, 0.17, 0), c + t * d + o * 1.15 + V(0, 0.17, 0)], [0.05, 0.05], sides=5, cap_start=True)
    build("raft", logs)


# ---- the plum island --------------------------------------------------------------------------
#
# Hiroshige's plum garden at Kameido at dusk: the old reclining-dragon plum crawling over the
# ground on its props and arching across the path (one walks under it), a grove of bare
# branches dotted white and red, a bamboo fence with the blossom-viewers behind it, a teahouse.
# Collision outlines for what stands on the ground are repeated in src/content/rooms/ukiyo.ts.

ISLAND = (-14.0, -46.0, 9.0, -34.0)
# The path from the boardwalk's mouth (south-west) round under the old plum to the bridge (south-east).
PATH = [(-10.7, -33.4), (-10.2, -35.4), (-8.6, -37.6), (-6.0, -39.1), (-2.5, -39.6), (0.6, -39.2), (2.9, -37.9), (4.0, -35.8), (4.0, -33.4)]
PATH_W = 2.1


def path_dist(x, z):
    best = 1e9
    for (ax, az), (bx, bz) in zip(PATH, PATH[1:]):
        dx, dz = bx - ax, bz - az
        t = max(0.0, min(1.0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)))
        best = min(best, math.hypot(x - ax - t * dx, z - az - t * dz))
    return best


def island_ground():
    grass, path, stone = Mesh(), Mesh(), Mesh()
    x0, z0, x1, z1 = ISLAND
    # The grass: a fine grid, so the path can be cut out of it cleanly.
    nx, nz = 92, 48
    idx = {}
    for j in range(nz + 1):
        for i in range(nx + 1):
            x, z = lerp(x0, x1, i / nx), lerp(z0, z1, j / nz)
            idx[i, j] = grass.vert((x, 0.0, z))
    for j in range(nz):
        for i in range(nx):
            cx, cz = lerp(x0, x1, (i + 0.5) / nx), lerp(z0, z1, (j + 0.5) / nz)
            if path_dist(cx, cz) > PATH_W / 2 - 0.12:
                grass.face(idx[i, j], idx[i, j + 1], idx[i + 1, j + 1], idx[i + 1, j])
    # Under the cut edges, more grass (the sea is below).
    u = [grass.vert((x0, -0.01, z0)), grass.vert((x0, -0.01, z1)), grass.vert((x1, -0.01, z1)), grass.vert((x1, -0.01, z0))]
    grass.face(*u)
    # The path: packed earth, a little above the grass, its edges wandering.
    pts = catmull(PATH, 6)
    rows = []
    for k, (x, z) in enumerate(pts):
        a = pts[max(k - 1, 0)]
        b = pts[min(k + 1, len(pts) - 1)]
        t = V(b[0] - a[0], 0, b[1] - a[1]).normalized()
        nrm = V(-t.z, 0, t.x)
        w = PATH_W / 2 + 0.12 * noise.noise(V(x * 0.7, 0, z * 0.7))
        rows.append([path.vert(V(x, 0.015, z) + nrm * (w * u)) for u in (-1, -0.5, 0, 0.5, 1)])
    path.grid(rows)
    # The banks: courses of dressed stone down to the water, broken where the decks come in.
    def wall(ax, az, bx, bz, out):
        L = math.hypot(bx - ax, bz - az)
        t = V((bx - ax) / L, 0, (bz - az) / L)
        o = V(out[0], 0, out[1])
        for course, (y0, y1) in enumerate([(SEA - 0.4, -0.55), (-0.55, -0.02)]):
            u = 0.0 if course == 0 else 0.35
            while u < L - 0.05:
                w = min(rng.uniform(0.55, 0.95), L - u)
                c = V(ax, 0, az) + t * (u + w / 2) + o * (0.12 + rng.uniform(-0.03, 0.04))
                box(stone, c + V(0, (y0 + y1) / 2, 0), t, o, w - 0.04, y1 - y0 - 0.03, 0.3)
                u += w
    wall(x0, z0, x1, z0, (0, -1))
    wall(x0, z0, x0, z1, (-1, 0))
    wall(x1, z0, x1, z1, (1, 0))
    for a, b in [(x0, -12.0), (-9.4, 2.5), (5.5, x1)]:
        wall(a, z1, b, z1, (0, 1))
    # Behind the stones, solid ground: no sea between them; and a quoin at each corner.
    box(stone, V((x0 + x1) / 2, (SEA - 0.45) / 2, (z0 + z1) / 2), V(1, 0, 0), V(0, 0, 1), x1 - x0 - 0.02, 0.55 - SEA - 0.2, z1 - z0 - 0.02)
    for cx in (x0, x1):
        for cz in (z0, z1):
            box(stone, V(cx, (SEA - 0.4) / 2, cz), V(1, 0, 0), V(0, 0, 1), 0.62, -SEA + 0.36, 0.62)
    build("island-grass", grass)
    build("island-path", path, smooth_shade=False)
    build("island-stone", stone, smooth_shade=False)


def box(m, c, t, o, w, h, d):
    """A box centred at c: w along t, h up, d along o."""
    up = V(0, 1, 0)
    cs = [c + t * (sx * w / 2) + up * (sy * h / 2) + o * (sz * d / 2) for sx in (-1, 1) for sy in (-1, 1) for sz in (-1, 1)]
    vs = [m.vert(p) for p in cs]
    # index = sx*4 + sy*2 + sz with 0/1 for -/+
    def q(a, b, c_, d_):
        m.face(vs[a], vs[b], vs[c_], vs[d_])
    q(0, 1, 3, 2)
    q(4, 6, 7, 5)
    q(0, 4, 5, 1)
    q(2, 3, 7, 6)
    q(0, 2, 6, 4)
    q(1, 5, 7, 3)


# Every flower and bud on the island, [x, y, z, size, kind]: the page prints each as a small drawn
# sprite (themes/ukiyo/Blossom.tsx; kinds as in scripts/ukiyo-art/draw_plum.py's sheet:
# 0 full face, 1 from the side, 2 half open, 3 red bud). Written to blossom.json.
FLOWERS = []


def flower(c, size, kind):
    FLOWERS.append([round(c.x, 3), round(c.y, 3), round(c.z, 3), round(size, 3), kind])


class Tree:
    """A plum: an old, angular trunk, branches that change direction at every knot, and
    straight young whips standing up from them, the blossom along the whips and spurs."""

    def __init__(self, bark, rng_):
        self.bark, self.r = bark, rng_
        self.twigs = []

    def limb(self, start, direction, length, radius, depth, segs=None, flare=False, side=False):
        r = self.r
        segs = segs or max(3, int(length / 0.45))
        pts, radii = [start], [radius]
        d = direction.normalized()
        p = start
        for i in range(1, segs + 1):
            t = i / segs
            # Plum wood: straight runs, then a sharp change at a knot.
            if r.random() < 0.45:
                d = (d + V(r.uniform(-0.7, 0.7), r.uniform(-0.25, 0.45), r.uniform(-0.7, 0.7))).normalized()
            d = (d + V(0, 0.08 * (depth > 0), 0)).normalized()
            p = p + d * (length / segs)
            pts.append(p)
            radii.append(radius * (1 - 0.75 * t) + 0.004)
        # Out of the old trunk a limb swells at its foot, as if drawn up out of it.
        foot, root = [], [radius]
        if flare:
            foot, root = [start.lerp(pts[1], 0.3), start.lerp(pts[1], 0.62)], [radius * 1.7, radius * 1.45, radius * 1.1]
        elif side:
            # A branch off the side of another swells into it like a collar; no sawn end at the joint.
            seg = (pts[1] - start).length
            foot = [start.lerp(pts[1], min(0.8, k * radius / seg) * f) for k, f in ((2.0, 0.8), (3.0, 0.9), (4.6, 1.0))]
            root = [radius * 1.62, radius * 1.6, radius * 1.24, radius * 1.03]
        tube(self.bark, [start] + foot + pts[1:], root[: len(foot) + 1] + radii[1:], sides=9 if radius > 0.06 else 5, cap_end=True, cap_start=True)
        if depth > 0:
            for i in range(1, len(pts) - 1):
                if r.random() < 0.55:
                    side = V(r.uniform(-1, 1), r.uniform(0.0, 0.9), r.uniform(-1, 1))
                    self.limb(pts[i], (d * 0.4 + side).normalized(), length * r.uniform(0.45, 0.7), radii[i] * 0.58, depth - 1, side=True)
            self.limb(pts[-1], (d + V(r.uniform(-0.35, 0.35), 0.25, r.uniform(-0.35, 0.35))).normalized(), length * 0.7, radii[-1], depth - 1)
        else:
            self.twigs.append((pts, radii))
        # Whips: thin, dead straight, nearly upright.
        if depth <= 1:
            for i in range(1, len(pts)):
                if r.random() < 0.22:
                    L = r.uniform(0.4, 0.9)
                    wd = V(r.uniform(-0.45, 0.45), 1.0, r.uniform(-0.45, 0.45)).normalized()
                    kink = V(r.uniform(-0.12, 0.12), 0, r.uniform(-0.12, 0.12))
                    w_pts = [pts[i] + wd * (L * k / 4) + kink * (k >= 2) for k in range(5)]
                    tube(self.bark, w_pts, [0.018 * (1 - k / 5) + 0.004 for k in range(5)], sides=4)
                    self.twigs.append((w_pts, None))

    def blossom(self, density, size, buds=1.4, keep=None):
        """Flowers and red buds along the young wood: `density` flowers a metre, `buds` buds to each."""
        r = self.r
        for pts, _ in self.twigs:
            L = sum((b - a).length for a, b in zip(pts, pts[1:]))
            for kind_of, n in (("flower", L * density), ("bud", L * density * buds)):
                n = int(n) + (r.random() < n % 1)
                for _ in range(n):
                    k = r.randint(0, len(pts) - 2)
                    q = pts[k].lerp(pts[k + 1], r.random())
                    spur = V(r.uniform(-1, 1), r.uniform(-0.4, 0.8), r.uniform(-1, 1)).normalized()
                    if keep and not keep(q):
                        continue
                    if kind_of == "bud":
                        flower(q + spur * size * 0.32, size * 0.42, 3)
                    else:
                        flower(q + spur * size * 0.42, size * r.uniform(0.8, 1.15), r.choice((0, 0, 0, 1, 1, 2)))


def plum_tree(t, at, height, spread, seed):
    r = random.Random(seed)
    t.r = r
    base = V(at[0], 0.0, at[1])
    # The trunk: short, leaning, with a knot or two, then three or four limbs fanning out.
    lean = V(r.uniform(-0.35, 0.35), 1.0, r.uniform(-0.35, 0.35)).normalized()
    trunk_h = height * r.uniform(0.32, 0.42)
    pts = [base]
    p = base
    for i in range(4):
        p = p + (lean + V(r.uniform(-0.25, 0.25), 0, r.uniform(-0.25, 0.25))).normalized() * (trunk_h / 4)
        pts.append(p)
    rad = 0.16 * height / 4
    tube(t.bark, pts, [rad * (1.25 - 0.35 * i / 4) for i in range(5)], sides=8, cap_end=True)
    for k in range(5):
        a = 2 * math.pi * k / 5 + r.uniform(-0.4, 0.4)
        out = V(math.cos(a), 0, math.sin(a))
        L = rad * r.uniform(2.4, 3.6)
        tube(t.bark, [base + out * rad * 0.3 + V(0, rad * 1.6, 0), base + out * rad * 1.1 + V(0, rad * 0.5, 0), base + out * L + V(0, -0.06, 0)], [rad * 0.55, rad * 0.45, rad * 0.12], sides=6)
    for i in (1, 2, 3):
        if r.random() < 0.7:
            side = V(r.uniform(-1, 1), 0, r.uniform(-1, 1)).normalized()
            blob(t.bark, pts[i] + side * rad * 0.8, rad * r.uniform(0.45, 0.65), sy=0.8, detail=0)
    for k in range(r.randint(3, 4)):
        ang = 2 * math.pi * k / 4 + r.uniform(-0.4, 0.4)
        d = V(math.cos(ang) * spread, r.uniform(0.6, 1.1), math.sin(ang) * spread)
        t.limb(pts[-1], d, height * r.uniform(0.38, 0.5), rad * 0.7, 2)


def dragon_plum(t, props):
    """The old plum lying along the ground: root at the north, crawling west, then rearing
    over the path in an arch and setting down again south of it, propped all along."""
    r = random.Random(1857)
    t.r = r
    ctrl = [
        (-0.8, -0.35, -43.7), (-1.0, 0.1, -43.6), (-1.6, 0.7, -43.3), (-2.8, 0.85, -42.6), (-4.4, 0.7, -42.2), (-5.8, 0.95, -41.6),
        (-6.9, 1.6, -40.6), (-7.5, 2.45, -39.2), (-7.3, 2.6, -38.0), (-6.8, 2.1, -36.9), (-6.4, 1.15, -36.1), (-6.25, 0.2, -35.6), (-6.2, -0.35, -35.4),
    ]
    pts2 = catmull([(c[0], c[2]) for c in ctrl], 6)
    ys = catmull([(i, c[1]) for i, c in enumerate(ctrl)], 6)
    path_ = []
    for (x, z), (_, y) in zip(pts2, ys):
        w = noise.noise(V(x * 1.3, y * 1.3, z * 1.3)) * 0.12
        path_.append(V(x + w, y, z - w))
    n = len(path_)
    radii = [0.44 - 0.27 * (i / (n - 1)) ** 0.8 + 0.06 * math.sin(i * 0.9) * math.sin(i * 0.37) for i in range(n)]
    rows = tube(t.bark, path_, radii, sides=11, cap_start=True)
    # Not a pipe: ribs and hollows run along it, and it is cut in planes.
    for i, row in enumerate(rows):
        for k, vi in enumerate(row):
            v = t.bark.v[vi]
            off = v - path_[i]
            rib = 0.16 * math.sin(k * 2.3 + i * 0.12) + 0.3 * noise.noise(V(v.x * 2.4, v.y * 2.4, v.z * 2.4)) + 0.12 * noise.noise(V(v.x * 6, v.y * 6, v.z * 6))
            t.bark.v[vi] = path_[i] + off * (1 + rib)
    # Roots where it leaves the ground and where it sets down again: long toes gripping the turf.
    for c, rr, n_toe in [(V(-0.95, 0.0, -43.6), 0.34, 7), (V(-6.25, 0.0, -35.55), 0.24, 6)]:
        for k in range(n_toe):
            a = 2 * math.pi * k / n_toe + r.uniform(-0.3, 0.3)
            out = V(math.cos(a), 0, math.sin(a))
            L = rr * r.uniform(2.0, 3.4)
            bend = V(-out.z, 0, out.x) * r.uniform(-0.25, 0.25) * L
            tube(t.bark, [c + out * rr * 0.2 + V(0, rr * 1.5, 0), c + out * rr * 0.95 + V(0, rr * 0.55, 0), c + out * L * 0.6 + bend * 0.5 + V(0, 0.07, 0), c + out * L + bend + V(0, -0.08, 0)],
                 [rr * 0.5, rr * 0.42, rr * 0.26, rr * 0.1], sides=7)
    # Short dead spurs all along the old back, as he cuts them, and a knot here and there.
    for i in range(3, n - 5):
        for _ in range(2):
            if r.random() < 0.45:
                side = V(r.uniform(-1, 1), r.uniform(-0.1, 1.0), r.uniform(-1, 1)).normalized()
                root = path_[i] + side * radii[i] * 0.7
                L = r.uniform(0.1, 0.24)
                tube(t.bark, [root, root + side * (radii[i] * 0.3 + L)], [0.035, 0.012], sides=5)
        if i % 5 == 0:
            side = V(r.uniform(-1, 1), r.uniform(0.2, 0.9), r.uniform(-1, 1)).normalized()
            blob(t.bark, path_[i] + side * radii[i] * 0.72, radii[i] * r.uniform(0.32, 0.45), sy=0.85, detail=1)
    # Limbs rising from its back, and whips.
    for i in range(3, n - 4, 4):
        if r.random() < 0.85:
            up = V(r.uniform(-0.6, 0.6), 1.0, r.uniform(-0.6, 0.6)).normalized()
            t.limb(path_[i], up, r.uniform(1.4, 2.4), radii[i] * 0.36, 2, flare=True)
    # The long shoots standing dead straight out of the old wood, right up out of the picture.
    for i in (9, 13, 16, 22, 27, 31, 35, 39, 44):
        base = path_[min(i, n - 8)]
        d = V(r.uniform(-0.16, 0.16), 1.0, r.uniform(-0.16, 0.16)).normalized()
        L = r.uniform(2.6, 4.2)
        pts = [base + d * (L * k / 8) for k in range(9)]
        tube(t.bark, [base, base + d * 0.16, base + d * 0.32] + pts[1:], [0.13, 0.075, 0.052] + [0.045 * (1 - k / 11) + 0.006 for k in range(1, 9)], sides=6)
        t.twigs.append((pts[2:], None))
    # Props: forked poles wherever the old wood hangs low enough to need them (never on the path).
    last = None
    for i in range(4, n - 3):
        c = path_[i]
        if not (0.5 < c.y < 2.1) or path_dist(c.x, c.z) < PATH_W / 2 + 0.35:
            continue
        if last is not None and (c - last).length < 1.3:
            continue
        last = c
        top = c - V(0, radii[i] * 1.0, 0)
        foot = V(c.x + r.uniform(-0.12, 0.12), 0.0, c.z + r.uniform(-0.12, 0.12))
        tube(props, [foot, foot.lerp(top, 0.5), top], [0.055, 0.05, 0.045], sides=6, cap_end=False, cap_start=True)
        # A short cross-piece bound under the old wood.
        across = (path_[i + 1] - path_[i - 1]).cross(V(0, 1, 0)).normalized()
        tube(props, [top - across * 0.2, top + across * 0.2], [0.045, 0.045], sides=6, cap_start=True)
        PROPS.append((round(foot.x, 2), round(foot.z, 2)))


PROPS = []


def bamboo_fence(m, ax, az, bx, bz):
    """Yotsume-gaki: posts, four rails, upright canes between, tied with black cord (left out)."""
    L = math.hypot(bx - ax, bz - az)
    t = V((bx - ax) / L, 0, (bz - az) / L)
    a = V(ax, 0, az)
    n_post = max(2, int(L / 1.8) + 1)
    for k in range(n_post):
        p = a + t * (L * k / (n_post - 1))
        tube(m, [p, p + V(0, 1.2, 0)], [0.05, 0.045], sides=7, cap_start=True)
    for y in (0.3, 0.6, 0.9, 1.1):
        tube(m, [a + V(0, y, 0) + t * -0.1, a + V(0, y, 0) + t * (L + 0.1)], [0.022, 0.022], sides=5, cap_start=True)
    u = 0.15
    while u < L:
        p = a + t * u + V(-t.z, 0, t.x) * 0.04
        tube(m, [p, p + V(0, 1.05, 0)], [0.016, 0.016], sides=5, cap_start=True)
        u += 0.3


def teahouse(parts, cx, cz):
    """A small open teahouse: posts, reed screens at the back and sides, a hipped roof of
    shingles, and a bench in front spread with red felt."""
    wood, roof, reed, felt, lamp = parts["teahouse-wood"], parts["teahouse-roof"], parts["teahouse-reed"], parts["teahouse-felt"], parts["teahouse-lantern"]
    w, d, h = 3.4, 2.8, 1.85
    x0, x1, z0, z1 = cx - w / 2, cx + w / 2, cz - d / 2, cz + d / 2
    X, Z = V(1, 0, 0), V(0, 0, 1)
    for x in (x0, cx, x1):
        for z in (z0, z1):
            box(wood, V(x, h / 2, z), X, Z, 0.12, h, 0.12)
    for z in (z0, z1):
        box(wood, V(cx, h - 0.06, z), X, Z, w + 0.2, 0.12, 0.12)
    for x in (x0, x1):
        box(wood, V(x, h - 0.06, cz), X, Z, 0.12, 0.12, d + 0.2)
    # Reed screens: back wall full, the sides half.
    box(reed, V(cx, h / 2 - 0.05, z0 + 0.08), X, Z, w - 0.1, h - 0.1, 0.04)
    for x in (x0 + 0.08, x1 - 0.08):
        box(reed, V(x, h / 2 - 0.05, cz - d / 4), X, Z, 0.04, h - 0.1, d / 2)
    # Reed blinds rolled half down along the front, one let all the way down.
    box(reed, V(x0 + w * 0.25, h - 0.45, z1 + 0.02), X, Z, w * 0.45, 0.8, 0.03)
    box(reed, V(x1 - w * 0.2, h - 0.25, z1 + 0.02), X, Z, w * 0.35, 0.4, 0.03)
    # Floor and the bench under the eaves.
    box(wood, V(cx, 0.4, cz - 0.2), X, Z, w - 0.3, 0.08, d - 0.7)
    box(felt, V(cx, 0.45, cz - 0.2), X, Z, w - 0.5, 0.04, d - 0.9)
    box(wood, V(cx, 0.42, z1 + 0.65), X, Z, 2.0, 0.07, 0.55)
    box(felt, V(cx, 0.47, z1 + 0.65), X, Z, 1.9, 0.03, 0.5)
    for sx in (-0.85, 0.85):
        for sz in (0.45, 0.85):
            box(wood, V(cx + sx, 0.2, z1 + sz), X, Z, 0.07, 0.4, 0.07)
    # A thatched, hipped roof: courses of reed laid one over the next, each standing out a little over the
    # one above it, thick at the eaves, and a bound ridge with crossed poles.
    e, eave_y, ry = 0.85, h - 0.02, h + 1.4
    n = 6

    def ring(t, out=0.0):
        """Corners of the roof at height t (0 eaves .. 1 ridge); the slope sags a little, as thatch does."""
        k = (1 - t) ** 1.12
        hx, hz = lerp(w / 4, w / 2 + e, k) + out, lerp(0.05, d / 2 + e, k) + out
        return [(cx - hx, cz + hz), (cx + hx, cz + hz), (cx + hx, cz - hz), (cx - hx, cz - hz)]

    prev = None
    for c in range(n):
        y0, y1 = lerp(eave_y, ry, c / n), lerp(eave_y, ry, (c + 1) / n)
        lo = [roof.vert(V(x, y0, z)) for x, z in ring(c / n, 0.05)]
        lip = [roof.vert(V(x, y0 - (0.26 if c == 0 else 0.07), z)) for x, z in ring(c / n, 0.02)]
        hi = [roof.vert(V(x, y1, z)) for x, z in ring((c + 1) / n, 0.0)]
        for i in range(4):
            j = (i + 1) % 4
            roof.face(lo[i], lo[j], hi[j], hi[i])
            roof.face(lip[i], lip[j], lo[j], lo[i])
        if c == 0:
            roof.face(lip[3], lip[2], lip[1], lip[0])
        prev = hi
    roof.face(*prev)
    tube(roof, [V(cx - w / 4 - 0.28, ry + 0.02, cz), V(cx, ry + 0.05, cz), V(cx + w / 4 + 0.28, ry + 0.02, cz)], [0.15, 0.13, 0.15], sides=9, cap_start=True)
    for x in (-0.75, -0.25, 0.25, 0.75):
        for sg in (-1, 1):
            tube(wood, [V(cx + x, ry - 0.22, cz + sg * 0.3), V(cx + x, ry + 0.34, cz - sg * 0.14)], [0.03, 0.026], sides=5, cap_start=True)
    # A red paper lantern at the eave's corner.
    blob(lamp, V(x1 + 0.1, h - 0.6, z1 + 0.15), 0.2, sy=1.35, detail=1)
    tube(wood, [V(x1 + 0.1, h - 0.3, z1 + 0.15), V(x1 + 0.1, h - 0.33, z1 + 0.15)], [0.01, 0.01], sides=4)


def turf(m, r):
    """Tufts of grass, a few short strokes together, scattered on the lawn as he dots his ground."""
    x0, z0, x1, z1 = ISLAND
    placed = 0
    while placed < 260:
        x, z = r.uniform(x0 + 0.4, x1 - 0.4), r.uniform(z0 + 0.6, z1 - 0.3)
        if path_dist(x, z) < PATH_W / 2 + 0.25 or noise.noise(V(x * 0.45, 3.0, z * 0.45)) < -0.05:
            continue
        placed += 1
        for k in range(r.randint(3, 6)):
            c = V(x + (k - 2.5) * 0.06 + r.uniform(-0.015, 0.015), 0.0, z + r.uniform(-0.05, 0.05))
            h = r.uniform(0.05, 0.11)
            a = r.uniform(-0.5, 0.5)
            w = V(math.cos(a), 0, math.sin(a)) * 0.011
            tip = c + V(r.uniform(-0.02, 0.02), h, 0)
            v = [m.vert(c - w), m.vert(c + w), m.vert(tip)]
            m.face(v[0], v[1], v[2])


def plum_island():
    island_ground()
    bark, props, grass = Mesh(), Mesh(), Mesh()
    turf(grass, random.Random(5))
    build("island-turf", grass, smooth_shade=False)
    t = Tree(bark, rng)
    dragon_plum(t, props)
    # Few flowers on the old tree, and large: each one is to be looked at. None in the walker's face.
    t.blossom(density=2.6, size=0.17, buds=1.6, keep=lambda q: q.y > 2.05 or path_dist(q.x, q.z) > PATH_W / 2 + 0.3)
    # The grove (x, z, height, spread): south of the path, then behind the fence.
    grove = [
        (-3.6, -35.6, 3.6, 0.9), (0.2, -36.1, 3.3, 1.0), (7.3, -37.2, 3.9, 0.8),
        (-10.0, -43.6, 3.4, 0.9), (-6.8, -44.6, 3.0, 1.0), (-3.2, -45.0, 3.5, 0.8),
        (1.0, -45.3, 3.2, 0.9), (6.4, -41.0, 3.0, 0.8),
    ]
    for k, (x, z, hgt, spr) in enumerate(grove):
        tt = Tree(bark, rng)
        plum_tree(tt, (x, z), hgt, spr, seed=300 + k)
        tt.blossom(density=8.5, size=0.125, buds=0.9)
    with open(os.path.join(OUT, "blossom.json"), "w") as f:
        json.dump([v for fl in FLOWERS for v in fl], f, separators=(",", ":"))
    print(f"  blossom.json: {len(FLOWERS)} flowers and buds")
    build("plum-bark", bark)
    build("plum-prop", props)
    print("  props at", PROPS)

    fence = Mesh()
    bamboo_fence(fence, -1.6, -43.4, 3.9, -43.4)
    bamboo_fence(fence, -13.4, -41.2, -9.8, -41.2)
    build("fence", fence)

    # No figures anywhere in the floating world (Dean, 12/18): the garden is left to the trees.
    parts = {k: Mesh() for k in ["teahouse-wood", "teahouse-roof", "teahouse-reed", "teahouse-felt", "teahouse-lantern"]}
    teahouse(parts, 5.75, -44.0)
    for k, m in parts.items():
        build(k, m, smooth_shade=not k.startswith("teahouse"))

# ---- build and export -------------------------------------------------------------------------

print("ukiyo: boats")
boats()
print("ukiyo: the great bridge")
bridge()
umbrella((6.95, -17.75), math.radians(-125))
raft()
print("ukiyo: the plum island")
plum_island()

for ob in OBJECTS:
    ob.select_set(True)
glb = os.path.join(OUT, "_ukiyo.glb")
bpy.ops.export_scene.gltf(
    filepath=glb,
    export_format="GLB",
    use_selection=True,
    export_materials="NONE",
    export_texcoords=True,
    export_normals=True,
    export_vertex_color="ACTIVE",
    export_yup=True,
)

import base64
import struct

data = open(glb, "rb").read()
os.remove(glb)
off, js, binc = 12, None, None
while off < len(data):
    ln, typ = struct.unpack_from("<II", data, off)
    chunk = data[off + 8 : off + 8 + ln]
    if typ == 0x4E4F534A:
        js = json.loads(chunk)
    elif typ == 0x004E4942:
        binc = chunk
    off += 8 + ln
js["buffers"][0]["uri"] = "data:application/octet-stream;base64," + base64.b64encode(binc).decode()
with open(os.path.join(OUT, "ukiyo.gltf.json"), "w") as f:
    json.dump(js, f, separators=(",", ":"))
print(f"wrote {OUT}/ukiyo.gltf.json ({len(binc) / 1e6:.1f} MB of buffers)")
