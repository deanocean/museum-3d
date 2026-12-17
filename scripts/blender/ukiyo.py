"""
Gallery II, the floating world: the sculpted things, modelled in Blender.

  /opt/bpyenv/bin/python scripts/blender/ukiyo.py
  (or: blender -b --factory-startup --python-exit-code 1 -P scripts/blender/ukiyo.py)

Writes public/models/ukiyo/ukiyo.gltf.json (buffers embedded), one mesh per
print colour, named for the page to give each its block colour
(src/scene/themes/ukiyo/models.tsx):

  wave            the Great Wave and the smaller waves round it; UV = (metres
                  round the profile from the back foot, metres along the
                  crest), COLOR_0.r = metres from the lip's edge (/16, +0.5),
                  COLOR_0.g = how far the wave has curled (0..1)
  wave-foam       the claws, the rim of the lip and the spray
  boat, rowers    three oshiokuri boats in the trough
  plum-*          the plum island (bark, white and red blossom, props)
  island-*        ground, path, stone edge
  fence, people-*, teahouse-*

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


# ---- the Great Wave ---------------------------------------------------------------------------
#
# A swell lofted along its crest, rising out of the sea, curling over into the hollow and
# breaking into claws at the lip, then sinking back. Seen from the wave pier (station W) as
# Hokusai drew it: the wave on the left, its lip reaching right over the trough and the
# boardwalk, Fuji small beneath the claws; the boats in the trough.
#
# The profile is drawn in (s, h): s metres toward the lip (east, +x), h metres above the
# water. FULL is the wave about to break; SWELL, with as many points in the same order, the
# hump it grows from (its lip and hollow folded down the front slope).

FULL = [
    (-12.0, -1.2), (-8.5, 0.1), (-5.5, 1.5), (-3.2, 3.5), (-1.4, 6.2), (0.2, 9.2), (2.0, 11.7),  # back, hollowed, to the crest
    (4.4, 13.1), (7.0, 13.0), (9.0, 11.9), (10.2, 10.3), (10.5, 9.0), (10.1, 8.2),  # the crest is the lip, hooking forward and down to its edge (index 12)
    (9.5, 8.6), (8.7, 9.8), (7.3, 10.9), (5.6, 11.4), (3.7, 11.1), (2.0, 9.9), (0.8, 7.9), (0.2, 5.5),  # under the lip
    (0.1, 3.1), (0.6, 1.3), (1.7, 0.1), (3.5, -0.7), (5.6, -1.2),  # the hollow down to the foot
]
TIP_I = 12
CREST_I = 6
PIVOT = (-7.0, -1.2)  # smaller waves are the big one scaled about a point low on its back


def swell_profile():
    pts = FULL[: CREST_I + 1]
    rest = len(FULL) - CREST_I - 1
    for i in range(rest):
        t = (i + 1) / rest
        pts.append((2.6 + 5.4 * t, 12.6 - 13.8 * (t ** 0.85)))
    return pts


SWELL = swell_profile()
PER = 5  # samples per profile segment


def profile(k, size, wob=0.0):
    """The profile curled k (0 swell .. 1 breaking), scaled `size` about PIVOT; `wob` (-1..1)
    pushes the lip out and down or draws it back, so its edge is never a straight line."""
    e = k * k * (3 - 2 * k)
    pts = []
    for i, (a, b) in enumerate(zip(SWELL, FULL)):
        s, h = lerp(a[0], b[0], e), lerp(a[1], b[1], e)
        w = math.exp(-(((i - TIP_I) / 2.2) ** 2)) * e
        s += wob * 1.9 * w
        h -= wob * 1.3 * w
        pts.append((PIVOT[0] + (s - PIVOT[0]) * size, PIVOT[1] + (h - PIVOT[1]) * size))
    return catmull(pts, PER)


def wave(m_body, m_foam, m_spray, *, z0, z1, x_at, k_at, size_at, nv=80, seed=0, spray=600, keep_out=None):
    """One wave along z0 -> z1 (north is more negative). x_at(v, k), k_at(v), size_at(v) for v in 0..1."""
    r = random.Random(seed)
    rows = []
    tips = []  # (point, forward, k, v, size) for every ring
    uppers = []
    for j in range(nv + 1):
        v = j / nv
        z = lerp(z0, z1, v)
        k = k_at(v)
        amp = size_at(v)
        prof = profile(k, amp, noise.noise(V(z * 0.33, seed * 1.7, 0.5)) * 1.4 + noise.noise(V(z * 1.1, seed, 2.0)) * 0.5)
        x0 = x_at(v, k)
        # Arc length round the profile, and where the lip's edge falls on it.
        arc = [0.0]
        for i in range(1, len(prof)):
            arc.append(arc[-1] + math.dist(prof[i], prof[i - 1]))
        tip_arc = arc[TIP_I * PER]
        row = []
        for i, (s, h) in enumerate(prof):
            d = arc[i] - tip_arc
            row.append(m_body.vert((x0 + s, SEA + h, z), uv=(arc[i], (z0 - z)), col=(d / 40 + 0.5, k, amp, 1.0)))
        rows.append(row)
        ts, th = prof[TIP_I * PER]
        ps, ph = prof[TIP_I * PER - 1]
        tips.append((V(x0 + ts, SEA + th, z), V(ts - ps, th - ph, 0).normalized(), k, v, amp))
        # A second row of claws reaches out from higher on the lip: where, and which way is out.
        ui = TIP_I * PER - 7
        us, uh = prof[ui]
        ta = V(prof[ui + 1][0] - prof[ui - 1][0], prof[ui + 1][1] - prof[ui - 1][1], 0).normalized()
        uppers.append((V(x0 + us, SEA + uh, z), V(-ta.y, ta.x, 0)))
    m_body.grid(rows)

    # The claws: from the lip's edge the foam reaches out and down in fingers, each hooking
    # back under itself and splitting into talons, as Hokusai cut them.
    drops = []
    zlen = abs(z1 - z0)
    n_claw = int(zlen / 0.4)
    for c in range(n_claw):
        v = (c + r.uniform(0.2, 0.8)) / n_claw
        j = min(int(v * nv), nv)
        p, fwd, k, _, amp = tips[j]
        g = smooth(0.4, 0.9, k) * amp
        if g < 0.12:
            continue
        # Fewer, smaller claws on the small waves.
        if amp < 0.5 and r.random() > 0.3 + amp:
            continue
        base = p + V(0, r.uniform(-0.15, 0.1), r.uniform(-0.12, 0.12)) * amp
        length = r.uniform(2.0, 3.2) * g
        # Start pointing along the lip's way (out and down), curl further down and back under.
        a0 = math.atan2(fwd.y, fwd.x) + r.uniform(1.3, 2.1)
        curl = r.uniform(2.6, 3.6)
        side = V(0, 0, 1)
        lat = r.uniform(-0.35, 0.35)

        def hook(start, ang0, L, curl, rad, n=13, lat=0.0):
            pts = [start]
            q = start.copy()
            for i in range(1, n):
                t = i / (n - 1)
                ang = ang0 - curl * (t ** 1.6)
                step = L / (n - 1) * (1.15 - 0.5 * t)
                q = q + V(math.cos(ang), math.sin(ang), 0) * step + side * (lat * step)
                pts.append(q)
            radii = [rad * (1 - 0.92 * (i / (n - 1)) ** 0.9) for i in range(n)]
            return pts, radii

        pts, radii = hook(base, a0, length, curl, 0.3 * g, lat=lat)
        tube(m_foam, pts, radii, sides=7, flat=0.35, up=V(0, 0, 1))
        # Talons: from along the claw, shorter hooks fanning to either side.
        for b in range(r.randint(2, 4)):
            at = r.uniform(0.25, 0.7)
            i = int(at * (len(pts) - 1))
            q = pts[i]
            tang = pts[min(i + 1, len(pts) - 1)] - pts[i]
            ang = math.atan2(tang.y, tang.x) + r.uniform(0.2, 0.9) * r.choice((-1, 1))
            tp, tr = hook(q, ang, length * r.uniform(0.3, 0.5), r.uniform(2.4, 3.8), radii[i] * 0.75, n=9, lat=r.uniform(-0.9, 0.9))
            tube(m_foam, tp, tr, sides=6, flat=0.4, up=V(0, 0, 1))
            drops.append((tp[-1], amp))
        drops.append((pts[-1], amp))
        drops.append((pts[len(pts) // 2], amp))
        # The upper row: shorter, reaching out from the lip's face and hooking down over the first.
        if r.random() < 0.7:
            up_p, up_n = uppers[j]
            ua = math.atan2(up_n.y, up_n.x) + r.uniform(-0.5, -0.1)
            ul = length * r.uniform(0.45, 0.7)
            tp, tr = hook(up_p + V(0, 0, r.uniform(-0.15, 0.15)), ua, ul, r.uniform(2.6, 3.4), 0.24 * g, n=11, lat=r.uniform(-0.4, 0.4))
            tube(m_foam, tp, tr, sides=6, flat=0.4, up=V(0, 0, 1))
            for b in range(r.randint(1, 2)):
                i = int(r.uniform(0.3, 0.6) * (len(tp) - 1))
                tang = tp[i + 1] - tp[i]
                ang = math.atan2(tang.y, tang.x) + r.uniform(0.3, 0.9) * r.choice((-1, 1))
                bp, br = hook(tp[i], ang, ul * r.uniform(0.35, 0.5), r.uniform(2.4, 3.6), tr[i] * 0.75, n=8, lat=r.uniform(-0.8, 0.8))
                tube(m_foam, bp, br, sides=6, flat=0.4, up=V(0, 0, 1))

    # Spray: drops flung out from the claws, frozen as they fall (the print's white flecks).
    if spray and drops:
        per = max(1, int(spray * 1.6) // len(drops))
        for d, sz in drops:
            for _ in range(per):
                u = r.random()
                q = d + V(0.5 + 2.6 * u, 0.4 - 3.6 * u * u, r.uniform(-0.8, 0.8)) * sz + V(r.uniform(-0.3, 0.3), r.uniform(-0.3, 0.3), r.uniform(-0.3, 0.3)) * sz
                if q.y < SEA + 0.3:
                    continue
                if keep_out and keep_out(q):
                    continue
                rr = r.uniform(0.035, 0.08) * (1.2 - 0.6 * u) * max(sz, 0.5)
                fleck(m_spray, q, rr, r)
    return tips


def great_wave():
    body, foam, spray = Mesh(), Mesh(), Mesh()

    # Along the crest, from beside the wave pier (south) to past the plum island (north).
    Z0, Z1 = -23.0, -51.0

    def zv(v):
        return lerp(Z0, Z1, v)

    def size_at(v):
        z = zv(v)
        return 0.03 + 0.97 * smooth(-31.0, -35.0, z) ** 0.7 * (1 - 0.75 * smooth(-37.0, -49.0, z)) * (1 - smooth(-47.0, -51.0, z))

    def k_at(v):
        z = zv(v)
        return 0.6 + 0.4 * smooth(-31.0, -34.5, z) * (1 - smooth(-40.0, -50.0, z))

    def x_at(v, k):
        z = zv(v)
        x = -22.2 + 0.6 * math.sin(math.pi * v)
        # Its foot never reaches the boardwalk (x -12) or the island (x -14 north of z -34).
        sz = size_at(v)
        e = k * k * (3 - 2 * k)
        foot = PIVOT[0] + (lerp(SWELL[-1][0], FULL[-1][0], e) - PIVOT[0]) * sz
        limit = -13.0 if z > -33.5 else -14.8
        return min(x, limit - foot)

    # No spray where people walk: on the boardwalk under the lip, keep it above head height.
    def keep_out(q):
        on_walk = -12.6 < q.x < -8.8 and q.z > -34.5
        on_island = q.x > -14.6 and q.z <= -33.5
        return (on_walk or on_island) and q.y < 2.5

    wave(body, foam, spray, z0=Z0, z1=Z1, x_at=x_at, k_at=k_at, size_at=size_at, nv=120, seed=1831, spray=700, keep_out=keep_out)

    # More of the swell round the pier: smaller waves rising and curling on the open sea to the west.
    for x, za, zb, sz, sd in [(-27.5, -14.0, -21.5, 0.3, 11), (-33.0, -24.0, -34.0, 0.45, 12), (-26.0, -6.0, -12.0, 0.2, 13)]:
        wave(
            body, foam, spray, z0=za, z1=zb,
            x_at=lambda v, k, x=x: x + 0.4 * math.sin(math.pi * v),
            k_at=lambda v: 0.6 + 0.4 * math.sin(math.pi * v) ** 2,
            size_at=lambda v, sz=sz: 0.02 + sz * math.sin(math.pi * v) ** 1.4,
            nv=36, seed=sd, spray=int(160 * sz),
        )
    build("wave", body, colors=True)
    build("spray", spray)
    return foam


# ---- oshiokuri boats --------------------------------------------------------------------------


def boat(hull, men, heads, at, heading, pitch=0.0, roll=0.0, rowers=8):
    """A long, low fast boat (oshiokuri-bune): bow up at -z (local), the crew crouched in two rows."""
    L, W, H = 7.6, 1.15, 0.42
    from mathutils import Matrix

    M = Matrix.Translation(Vector(at)) @ Matrix.Rotation(heading, 4, "Y") @ Matrix.Rotation(pitch, 4, "X") @ Matrix.Rotation(roll, 4, "Z")
    n = 16
    rows = []
    for i in range(n + 1):
        t = i / n  # 0 stern .. 1 bow
        zl = L / 2 - L * t
        half = W / 2 * (1 - (max(0, t - 0.55) / 0.45) ** 1.6) * (1 - 0.3 * (1 - t) ** 6)
        half = max(half, 0.02)
        sheer = H + 0.55 * max(0, t - 0.7) ** 2 / 0.09 * 0.25
        keel = -0.05 + 0.25 * max(0, t - 0.75) / 0.25
        sec = [(-half, sheer), (-half * 0.92, keel + 0.12), (0, keel), (half * 0.92, keel + 0.12), (half, sheer)]
        row = [hull.vert(M @ Vector((x, y, zl))) for x, y in sec]
        rows.append(row)
    hull.grid(rows)
    # Gunwale planks and thwarts: a deck a little below the sheer, so the boat reads hollow.
    deck = []
    for i in range(n + 1):
        t = i / n
        zl = L / 2 - L * t
        half = W / 2 * (1 - (max(0, t - 0.55) / 0.45) ** 1.6) * 0.9
        deck.append([hull.vert(M @ Vector((x, H * 0.55, zl))) for x in (-max(half, 0.02), max(half, 0.02))])
    hull.grid(deck)
    # The crew: hunched backs in two rows, heads bowed toward the bow.
    for c in range(rowers):
        side = -1 if c % 2 == 0 else 1
        zl = L / 2 - 1.3 - (c // 2) * 1.15
        # Bent low over the oars: a long, low back, the head tucked forward.
        p = M @ Vector((side * 0.22, H * 0.55 + 0.17, zl))
        blob(men, p, 0.3, sx=0.62, sy=0.45, sz=1.05, rot=heading, detail=1)
        h = M @ Vector((side * 0.22, H * 0.55 + 0.27, zl - 0.36))
        blob(heads, h, 0.1, sy=0.9, rot=heading, detail=1)


def boats():
    hull, men, heads = Mesh(), Mesh(), Mesh()
    # Riding the swell: bows up the slopes, heeled over.
    boat(hull, men, heads, (-15.3, SEA + 0.15, -36.0), 0.04, pitch=-0.14, roll=0.18)
    boat(hull, men, heads, (-21.8, SEA + 0.45, -27.2), 0.42, pitch=0.26, roll=-0.16, rowers=6)
    boat(hull, men, heads, (-18.2, SEA + 0.5, -45.5), -0.1, pitch=0.24, roll=0.22)
    build("boat", hull, smooth_shade=False)
    build("rowers", men)
    build("rower-heads", heads)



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
    # Sides under the grass (seen between the stones), dark.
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


def flower(m, c, n, r, rng_, petals=5):
    """A plum flower: five round petals about a centre, facing n."""
    n = n.normalized()
    a = n.cross(V(0, 1, 0) if abs(n.y) < 0.9 else V(1, 0, 0)).normalized()
    b = n.cross(a)
    centre = m.vert(c + n * 0.004)
    rot = rng_.uniform(0, 6.3)
    ring = []
    k = petals * 3
    for i in range(k):
        ang = rot + 2 * math.pi * i / k
        lobe = 0.8 + 0.2 * abs(math.cos(ang * petals / 2))
        ring.append(m.vert(c + (a * math.cos(ang) + b * math.sin(ang)) * r * lobe))
    for i in range(k):
        m.face(centre, ring[i], ring[(i + 1) % k])


class Tree:
    """A plum: an old, angular trunk, branches that change direction at every knot, and
    straight young whips standing up from them, the blossom along the whips and spurs."""

    def __init__(self, bark, white, red, rng_, red_share=0.0):
        self.bark, self.white, self.red, self.r, self.red_share = bark, white, red, rng_, red_share
        self.twigs = []

    def limb(self, start, direction, length, radius, depth, segs=None):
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
        tube(self.bark, pts, radii, sides=7 if radius > 0.06 else 5, cap_end=True)
        if depth > 0:
            for i in range(1, len(pts) - 1):
                if r.random() < 0.55:
                    side = V(r.uniform(-1, 1), r.uniform(0.0, 0.9), r.uniform(-1, 1))
                    self.limb(pts[i], (d * 0.4 + side).normalized(), length * r.uniform(0.45, 0.7), radii[i] * 0.6, depth - 1)
            self.limb(pts[-1], (d + V(r.uniform(-0.5, 0.5), 0.3, r.uniform(-0.5, 0.5))).normalized(), length * 0.6, radii[-1] * 0.9, depth - 1)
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

    def blossom(self, density=26):
        r = self.r
        for pts, _ in self.twigs:
            L = sum((b - a).length for a, b in zip(pts, pts[1:]))
            n = int(L * density)
            for _ in range(n):
                k = r.randint(0, len(pts) - 2)
                q = pts[k].lerp(pts[k + 1], r.random()) + V(r.uniform(-0.06, 0.06), r.uniform(-0.04, 0.06), r.uniform(-0.06, 0.06))
                m = self.red if r.random() < self.red_share else self.white
                facing = V(r.uniform(-1, 1), r.uniform(-0.2, 1), r.uniform(-1, 1))
                flower(m, q, facing, r.uniform(0.04, 0.065), r)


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
    blob(t.bark, base + V(0, 0.04, 0), rad * 1.9, sy=0.4, detail=0)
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
        (-1.0, 0.0, -43.6), (-1.6, 0.7, -43.3), (-2.8, 0.85, -42.6), (-4.4, 0.7, -42.2), (-5.8, 0.95, -41.6),
        (-6.9, 1.6, -40.6), (-7.5, 2.45, -39.2), (-7.3, 2.6, -38.0), (-6.8, 2.1, -36.9), (-6.4, 1.1, -36.1), (-6.2, 0.15, -35.5),
    ]
    pts2 = catmull([(c[0], c[2]) for c in ctrl], 6)
    ys = catmull([(i, c[1]) for i, c in enumerate(ctrl)], 6)
    path_ = []
    for (x, z), (_, y) in zip(pts2, ys):
        w = noise.noise(V(x * 1.3, y * 1.3, z * 1.3)) * 0.12
        path_.append(V(x + w, y, z - w))
    n = len(path_)
    radii = [0.44 - 0.27 * (i / (n - 1)) ** 0.8 + 0.06 * math.sin(i * 0.9) * math.sin(i * 0.37) for i in range(n)]
    tube(t.bark, path_, radii, sides=10, cap_start=True)
    # A root flare where it leaves the ground and where it sets down again.
    for c, rr in [(path_[0], 0.55), (path_[-1], 0.36)]:
        blob(t.bark, c + V(0, 0.05, 0), rr, sy=0.45, detail=1)
    # Knots and burrs along the old back.
    for i in range(2, n - 2, 3):
        if r.random() < 0.6:
            side = V(r.uniform(-1, 1), r.uniform(-0.2, 0.8), r.uniform(-1, 1)).normalized()
            blob(t.bark, path_[i] + side * radii[i] * 0.85, radii[i] * r.uniform(0.3, 0.5), sy=0.75, detail=0)
    # Limbs rising from its back, and whips.
    for i in range(3, n - 4, 4):
        if r.random() < 0.85:
            up = V(r.uniform(-0.6, 0.6), 1.0, r.uniform(-0.6, 0.6)).normalized()
            t.limb(path_[i], up, r.uniform(1.4, 2.4), radii[i] * 0.45, 2)
    # Props: forked poles wherever the old wood hangs low enough to need them (never on the path).
    last = None
    for i in range(4, n - 3):
        c = path_[i]
        if not (0.5 < c.y < 2.1) or path_dist(c.x, c.z) < PATH_W / 2 + 0.35:
            continue
        if last is not None and (c - last).length < 1.3:
            continue
        last = c
        top = c - V(0, radii[i] * 0.85, 0)
        foot = V(c.x + r.uniform(-0.12, 0.12), 0.0, c.z + r.uniform(-0.12, 0.12))
        tube(props, [foot, foot.lerp(top, 0.5), top], [0.055, 0.05, 0.045], sides=6, cap_end=False, cap_start=True)
        across = (path_[i + 1] - path_[i - 1]).cross(V(0, 1, 0)).normalized()
        for sgn in (-1, 1):
            tube(props, [top, top + across * (0.2 * sgn) + V(0, 0.2, 0)], [0.04, 0.032], sides=5)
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


def person(parts, at, yaw, robe, height=1.55, hat=False, seed=0, parasol=False):
    """A blossom-viewer, as Hiroshige draws them far off: a long robe, the head bowed a little."""
    r = random.Random(seed)
    prof = [(0.0, 0.0), (0.26, 0.0), (0.24, 0.35), (0.2, 0.75), (0.19, 0.95), (0.22, 1.18), (0.17, 1.3), (0.07, 1.36), (0.0, 1.38)]
    s = height / 1.55
    ring = 12
    rows = []
    m = parts[robe]
    for (rad, y) in prof:
        row = []
        for k in range(ring):
            ang = 2 * math.pi * k / ring
            # Robes are wider side to side than front to back.
            x, z = math.cos(ang) * rad * 1.15, math.sin(ang) * rad * 0.8
            cx, cz = x * math.cos(yaw) - z * math.sin(yaw), x * math.sin(yaw) + z * math.cos(yaw)
            row.append(m.vert(V(at[0] + cx * s, y * s, at[1] + cz * s)))
        rows.append(row)
    m.grid(rows, closed_u=True)
    fwd = V(math.sin(yaw), 0, math.cos(yaw))
    head = V(at[0], 1.48 * s, at[1]) + fwd * 0.03
    blob(parts["people-skin"], head, 0.1 * s, sy=1.1, detail=1)
    if hat:
        hm = parts["people-hat"]
        c = head + V(0, 0.09 * s, 0)
        tip = hm.vert(c + V(0, 0.12 * s, 0))
        rim = [hm.vert(c + V(math.cos(2 * math.pi * k / 14) * 0.26 * s, -0.02, math.sin(2 * math.pi * k / 14) * 0.26 * s)) for k in range(14)]
        for k in range(14):
            hm.face(tip, rim[(k + 1) % 14], rim[k])
            hm.face(tip, rim[k], rim[(k + 1) % 14])
    else:
        blob(parts["people-hair"], head + V(0, 0.07 * s, 0) - fwd * 0.03, 0.1 * s, sx=1.05, sy=0.75, sz=1.05, detail=1)
        blob(parts["people-hair"], head + V(0, 0.15 * s, 0) - fwd * 0.07, 0.06 * s, detail=1)
    if parasol:
        # An oiled-paper parasol held over the shoulder, tipped back.
        pm = parts["people-parasol"]
        tilt = V(-math.sin(yaw) * 0.35, 1.0, -math.cos(yaw) * 0.35).normalized()
        c = V(at[0], 1.25 * s, at[1]) - fwd * 0.08
        top = c + tilt * 0.55 * s
        tip = pm.vert(top + tilt * 0.16 * s)
        a = tilt.cross(V(1, 0, 0)).normalized()
        b = tilt.cross(a)
        rim = [pm.vert(top + (a * math.cos(2 * math.pi * k / 16) + b * math.sin(2 * math.pi * k / 16)) * 0.5 * s - tilt * 0.05) for k in range(16)]
        for k in range(16):
            pm.face(tip, rim[k], rim[(k + 1) % 16])
        tube(parts["teahouse-wood"], [c, top], [0.012, 0.012], sides=4)
    # An obi: a band of another colour at the waist.
    ob = parts["people-obi"]
    rows = []
    for y in (0.78, 0.92):
        row = []
        for k in range(ring):
            ang = 2 * math.pi * k / ring
            x, z = math.cos(ang) * 0.205 * 1.17, math.sin(ang) * 0.205 * 0.82
            cx, cz = x * math.cos(yaw) - z * math.sin(yaw), x * math.sin(yaw) + z * math.cos(yaw)
            row.append(ob.vert(V(at[0] + cx * s, y * s, at[1] + cz * s)))
        rows.append(row)
    ob.grid(rows, closed_u=True)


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
    # Hipped roof: eaves 0.6 out, ridge along x.
    e = 1.0
    ry = h + 1.35
    ex0, ex1, ez0, ez1 = x0 - e, x1 + e, z0 - e, z1 + e
    eave_y = h - 0.05
    a0, a1 = roof.vert(V(cx - w / 4, ry, cz)), roof.vert(V(cx + w / 4, ry, cz))
    c = [roof.vert(V(ex0, eave_y, ez0)), roof.vert(V(ex1, eave_y, ez0)), roof.vert(V(ex1, eave_y, ez1)), roof.vert(V(ex0, eave_y, ez1))]
    roof.face(c[3], c[2], a1, a0)  # south slope
    roof.face(c[1], c[0], a0, a1)  # north slope
    roof.face(c[0], c[3], a0)  # west hip
    roof.face(c[2], c[1], a1)  # east hip
    # The roof's thickness at the eaves (seen from below).
    th = 0.28   # thatch, thick at the eaves
    under = [roof.vert(V(ex0, eave_y - th, ez0)), roof.vert(V(ex1, eave_y - th, ez0)), roof.vert(V(ex1, eave_y - th, ez1)), roof.vert(V(ex0, eave_y - th, ez1))]
    for i in range(4):
        roof.face(c[i], under[i], under[(i + 1) % 4], c[(i + 1) % 4])
    roof.face(under[0], under[3], under[2], under[1])
    # A red paper lantern at the eave's corner.
    blob(lamp, V(x1 + 0.1, h - 0.6, z1 + 0.15), 0.2, sy=1.35, detail=1)
    tube(wood, [V(x1 + 0.1, h - 0.3, z1 + 0.15), V(x1 + 0.1, h - 0.33, z1 + 0.15)], [0.01, 0.01], sides=4)


def plum_island():
    island_ground()
    bark, white, red, props = Mesh(), Mesh(), Mesh(), Mesh()
    t = Tree(bark, white, red, rng, red_share=0.0)
    dragon_plum(t, props)
    t.blossom(density=20)
    # The grove (x, z, height, spread, red share): south of the path, then behind the fence.
    grove = [
        (-3.6, -35.6, 3.6, 0.9, 0.0), (0.2, -36.1, 3.3, 1.0, 0.85), (7.3, -37.2, 3.9, 0.8, 0.0),
        (-10.0, -43.6, 3.4, 0.9, 0.0), (-6.8, -44.6, 3.0, 1.0, 0.7), (-3.2, -45.0, 3.5, 0.8, 0.0),
        (1.0, -45.3, 3.2, 0.9, 0.0), (6.4, -41.0, 3.0, 0.8, 0.6),
    ]
    for k, (x, z, hgt, spr, rs) in enumerate(grove):
        tt = Tree(bark, white, red, rng, red_share=rs)
        plum_tree(tt, (x, z), hgt, spr, seed=300 + k)
        tt.blossom(density=22)
    # Fallen petals on the grass under the trees.
    r = random.Random(77)
    for (x, z, hgt, spr, rs) in grove + [(-5.0, -41.0, 3.0, 1.2, 0.0)]:
        for _ in range(40):
            a, d = r.uniform(0, 6.3), r.uniform(0, 1.9) ** 1.2
            px, pz = x + math.cos(a) * d, z + math.sin(a) * d
            if not (ISLAND[0] + 0.3 < px < ISLAND[2] - 0.3 and ISLAND[1] + 0.3 < pz < ISLAND[3] - 0.3):
                continue
            m = red if r.random() < rs else white
            flower(m, V(px, 0.03, pz), V(r.uniform(-0.2, 0.2), 1, r.uniform(-0.2, 0.2)), r.uniform(0.03, 0.05), r)
    # (The rows of blossoming trees closing the island's edges are painted cards: themes/ukiyo/PlumHaze.tsx.)
    build("plum-bark", bark)
    build("plum-blossom", white)
    build("plum-blossom-red", red)
    build("plum-prop", props)
    print("  props at", PROPS)

    fence = Mesh()
    bamboo_fence(fence, -1.6, -43.4, 3.9, -43.4)
    bamboo_fence(fence, -13.4, -41.2, -9.8, -41.2)
    build("fence", fence)

    parts = {k: Mesh() for k in ["people-indigo", "people-rust", "people-grey", "people-plum", "people-skin", "people-hair", "people-hat", "people-obi", "people-parasol", "teahouse-wood", "teahouse-roof", "teahouse-reed", "teahouse-felt", "teahouse-lantern"]}
    # Behind the fence, looking at the trees; one by the teahouse; two coming along by the far trees.
    for at, yaw, robe, hat, sd in [
        ((-0.6, -44.4), 0.35, "people-indigo", False, 1), ((0.5, -44.7), -0.2, "people-plum", False, 2),
        ((2.1, -44.5), 0.1, "people-grey", True, 3), ((2.9, -44.9), -0.5, "people-rust", False, 4),
        ((-11.6, -42.4), 0.6, "people-indigo", True, 5), ((-12.6, -42.7), 0.9, "people-rust", False, 6),
    ]:
        person(parts, at, yaw, robe, height=1.3 + 0.06 * ((sd * 7) % 3), hat=hat, seed=sd, parasol=(sd == 2 or sd == 6))
    teahouse(parts, 5.75, -44.0)
    for k, m in parts.items():
        build(k, m, smooth_shade=not k.startswith("teahouse"))

# ---- build and export -------------------------------------------------------------------------

print("ukiyo: the Great Wave")
foam = great_wave()
build("wave-foam", foam)
print("ukiyo: boats")
boats()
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
