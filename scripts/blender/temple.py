"""
Gallery IV, the sanctuary: the hall of Raphael's School of Athens, modelled and lit in Blender.

  node --experimental-strip-types scripts/temple-spec.ts
  /opt/bpyenv/bin/python scripts/blender/temple.py -- [lightmap_px] [samples]

Reads bake/input/temple.json (the plan in src/content/rooms/temple.ts) and the statue scans in
bake/input/statues/, and writes public/models/temple/:

  temple.gltf.json  one mesh per material and kind of light, as the theatre's:
                      lm:<mat>  big surfaces with a second UV set on the lightmap atlas
                      vc:<mat>  mouldings, carving, cloth, statues, with their light in COLOR_0
  lightmap.jpg      the atlas: the light of sun and sky, in colour, over one range
  meta.json         that range

One fixed light: a high sun from the south-east through the open dome, and the whole sky.
Geometry is built in three.js space (x right, y up, north is -z) with theater_geo.py.
TEMPLE_DRY=1 builds without baking.
"""
import json
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402
from mathutils.geometry import tessellate_polygon  # noqa: E402

import theater_bake as TB  # noqa: E402
from theater_geo import UP, Mesh, Station, box, frame_at, lathe, quad, sweep, tube, T, Ry, S  # noqa: E402

args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
RES = int(args[0]) if len(args) > 0 else 4096
SAMPLES = int(args[1]) if len(args) > 1 else 48
SPEC = json.load(open(os.path.join("bake", "input", "temple.json")))
OUT = os.path.join("public", "models", "temple")
os.makedirs(OUT, exist_ok=True)

NV, CH, FR = SPEC["nave"], SPEC["chapel"], SPEC["fresco"]
A = NV["half"]
Z0, Z1 = NV["z0"], NV["z1"]
SP = NV["spring"]
BAYS = NV["bays"]
CZ = SPEC["crossing"]["cz"]
ZN = CZ - A  # the crossing's north wall
AX = SPEC["arm"]["end"]
VH, VY = SPEC["vestibule"]["half"], SPEC["vestibule"]["height"]
RIB = 0.25  # how far the arch ribs and their piers stand in from the vaults
PIL = 0.2  # pilasters' projection
ENT0 = 7.05  # the entablature's foot (its top is the springing)

MESHES = {}


def M_(mat, mode="lm"):
    key = f"{mode}:{mat}"
    if key not in MESHES:
        MESHES[key] = Mesh(key, mat, mode)
    return MESHES[key]


def V(x, y, z):
    return Vector((x, y, z))


class Plane:
    """A wall's own frame: u along it, v up, d out of it into the room."""

    def __init__(self, o, u, n):
        self.o, self.u, self.n = Vector(o), Vector(u), Vector(n)

    def at(self, u, v, d=0.0):
        return self.o + self.u * u + UP * v + self.n * d

    def frame(self, u, v, d=0.0):
        return frame_at(self.at(u, v, d), self.u if self.u.cross(UP).dot(self.n) > 0 else -self.u, UP)


# ---- flat things ------------------------------------------------------------------------


def flat(m, pl, outer, holes=(), d=0.0, flip=False):
    """A flat face in a wall's plane with holes cut in it."""
    loops = [outer, *holes]
    pts = [p for loop in loops for p in loop]
    tris = tessellate_polygon([[Vector((p[0], p[1], 0)) for p in loop] for loop in loops])
    ids = [m.vert(pl.at(p[0], p[1], d)) for p in pts]
    n = -pl.n if flip else pl.n
    for t in tris:
        q = [pts[i] for i in t]
        if abs((q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[2][0] - q[0][0]) * (q[1][1] - q[0][1])) < 1e-7:
            continue
        m.face([ids[i] for i in t], q, n)


def reveal(m, pl, line, d0, d1, inside, closed=False):
    """The thickness of an opening: `line` (u, v) swept from depth d0 back to d1, facing `inside` (u, v)."""
    n = len(line)
    run = 0.0
    for i in range(n if closed else n - 1):
        a, b = line[i], line[(i + 1) % n]
        ln = math.hypot(b[0] - a[0], b[1] - a[1])
        if ln < 1e-6:
            continue
        mid = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
        e = pl.u * (inside[0] - mid[0]) + UP * (inside[1] - mid[1])
        nrm = pl.u * -(b[1] - a[1]) + UP * (b[0] - a[0])
        if nrm.dot(e) < 0:
            nrm = -nrm
        ids = [m.vert(pl.at(*a, d0)), m.vert(pl.at(*b, d0)), m.vert(pl.at(*b, d1)), m.vert(pl.at(*a, d1))]
        m.face(ids, [(run, 0), (run + ln, 0), (run + ln, abs(d1 - d0)), (run, abs(d1 - d0))], nrm)
        run += ln


def arched(u, half, foot, spring, n=24, r=None):
    """An arched opening's outline (u, v): up the left side, over, down the right."""
    r = half if r is None else r
    return [(u - half, foot)] + [(u - r * math.cos(math.pi * i / n), spring + r * math.sin(math.pi * i / n)) for i in range(n + 1)] + [(u + half, foot)]


def rect(u0, v0, u1, v1):
    return [(u0, v0), (u0, v1), (u1, v1), (u1, v0)]


# ---- mouldings: open profiles (out, up), from the foot up --------------------------------------

BASE = [(0.0, 0.0), (0.1, 0.0), (0.1, 0.2), (0.085, 0.215), (0.1, 0.235), (0.1, 0.26), (0.085, 0.28), (0.06, 0.29), (0.05, 0.31), (0.055, 0.33), (0.045, 0.35), (0.0, 0.36)]
DADO_CAP = [(0.0, 0.0), (0.02, 0.0), (0.025, 0.03), (0.06, 0.05), (0.07, 0.07), (0.07, 0.1), (0.0, 0.11)]
# Architrave (two fascias), frieze, cornice: 0.95 m in all, its top the vault's springing.
ARCHI = [(0.0, 0.0), (0.035, 0.0), (0.035, 0.1), (0.055, 0.105), (0.055, 0.23), (0.075, 0.24), (0.09, 0.27), (0.09, 0.29), (0.04, 0.3)]
FRIEZE = [(0.04, 0.3), (0.04, 0.58)]
CORN = [(0.04, 0.58), (0.06, 0.59), (0.075, 0.62), (0.1, 0.64), (0.1, 0.68), (0.12, 0.69), (0.22, 0.7), (0.22, 0.8), (0.235, 0.81), (0.25, 0.85), (0.29, 0.89), (0.3, 0.92), (0.3, 0.95), (0.0, 0.96)]
ARCHIVOLT = [(0.0, 0.0), (0.05, 0.0), (0.05, 0.12), (0.07, 0.125), (0.07, 0.24), (0.09, 0.25), (0.105, 0.28), (0.105, 0.31), (0.0, 0.32)]
BEAD = [(0.0, 0.0), (0.012, 0.004), (0.02, 0.018), (0.02, 0.03), (0.012, 0.044), (0.0, 0.048)]
FRAME = [(0.0, 0.0), (0.03, 0.005), (0.045, 0.03), (0.05, 0.055), (0.03, 0.075), (0.015, 0.09), (0.0, 0.1)]


def run(m, pts, profile, side, y=0.0, closed=False):
    """A profile run along a horizontal path (x, z), mitred; side = +1: out to the right of the way walked."""
    P = [Vector((p[0], 0, p[1])) for p in pts]
    n = len(P)
    off = []
    for i in range(n):
        ns = []
        if i > 0 or closed:
            t = (P[i] - P[i - 1]).normalized()
            ns.append(Vector((-t.z, 0, t.x)) * side)
        if i < n - 1 or closed:
            t = (P[(i + 1) % n] - P[i]).normalized()
            ns.append(Vector((-t.z, 0, t.x)) * side)
        s = sum(ns, Vector())
        s.normalize()
        off.append(s / max(0.3, s.dot(ns[0])))
    for j in range(len(profile) - 1):
        (a0, b0), (a1, b1) = profile[j], profile[j + 1]
        for i in range(n if closed else n - 1):
            k = (i + 1) % n
            seg = (P[k] - P[i])
            ln = seg.length
            if ln < 1e-5:
                continue
            t = seg / ln
            out = Vector((-t.z, 0, t.x)) * side
            # Cut long runs, so the light baked to their vertices follows the wall.
            cuts = max(1, math.ceil(ln / 0.6))
            nrm = out * (b1 - b0) - UP * (a1 - a0)
            q = [(P[i] + off[i] * a + UP * (y + b), P[k] + off[k] * a + UP * (y + b)) for a, b in ((a0, b0), (a1, b1))]
            c0 = [m.vert(q[0][0].lerp(q[0][1], c / cuts)) for c in range(cuts + 1)]
            c1 = [m.vert(q[1][0].lerp(q[1][1], c / cuts)) for c in range(cuts + 1)]
            for c in range(cuts):
                m.face([c0[c], c0[c + 1], c1[c + 1], c1[c]], [(c / cuts * ln, b0), ((c + 1) / cuts * ln, b0), ((c + 1) / cuts * ln, b1), (c / cuts * ln, b1)], nrm)


def arc_run(m, pl, u, v, r, profile, a0=0.0, a1=math.pi, n=48, d=0.0, inward=False):
    """A moulding round an arch in a wall's plane: profile (out of the wall, away from the arch's centre)."""
    full = abs(a1 - a0 - 2 * math.pi) < 1e-6
    st = []
    for i in range(n if full else n + 1):
        a = a0 + (a1 - a0) * i / n
        rad = pl.u * math.cos(a) + UP * math.sin(a)
        st.append(Station(pl.at(u, v, d) + rad * r, pl.n, -rad if inward else rad))
    sweep(m, st, profile, closed_path=full)


def rect_run(m, pl, u0, v0, u1, v1, profile, d=0.0):
    """A moulding round a rectangle in a wall's plane, mitred, growing outwards from it."""
    for (ax, ay), (bx, by), (nx, ny) in (((u0, v0), (u0, v1), (-1, 0)), ((u0, v1), (u1, v1), (0, 1)), ((u1, v1), (u1, v0), (1, 0)), ((u1, v0), (u0, v0), (0, -1))):
        dx, dy = (bx > ax) - (bx < ax), (by > ay) - (by < ay)
        for (o0, w0), (o1, w1) in zip(profile, profile[1:]):
            q = []
            for o, w in ((o0, w0), (o1, w1)):
                q.append(pl.at(ax + nx * w - dx * w, ay + ny * w - dy * w, d + o))
                q.append(pl.at(bx + nx * w + dx * w, by + ny * w + dy * w, d + o))
            nrm = pl.n * (w1 - w0) - (pl.u * nx + UP * ny) * (o1 - o0)
            m.face([m.vert(q[0]), m.vert(q[1]), m.vert(q[3]), m.vert(q[2])], [(0, w0), (1, w0), (1, w1), (0, w1)], nrm)


def panel(pl, u0, v0, u1, v1, mat="verde", d=0.0):
    """A slab of coloured marble in a moulded frame."""
    flat(M_(mat), pl, rect(u0, v0, u1, v1), d=d + 0.012)
    rect_run(M_("marble", "vc"), pl, u0, v0, u1, v1, FRAME, d=d)


def pilaster(pl, u, w=0.8, y0=0.0, y1=ENT0, d0=0.0, proj=PIL):
    """A fluted pilaster standing out from the wall, with a moulded base and a capital with a gilt collar."""
    # (Light in the vertices: on the atlas every narrow facet of a flute would be an island of its own.)
    st = M_("stone", "vc")
    mv = M_("marble", "vc")
    base, cap = 0.36, 0.5
    h = w / 2
    # Shaft: flutes cut in its face.
    prof = [(-h, d0), (-h, d0 + proj), (-h + 0.06, d0 + proj)]
    nf = 5
    pitch = (w - 0.12) / nf
    for k in range(nf):
        c = -h + 0.06 + pitch * (k + 0.5)
        r = pitch * 0.38
        for i in range(7):
            a = math.pi * i / 6
            prof.append((c - r * math.cos(a), d0 + proj - 1.15 * r * math.sin(a)))
    prof += [(h - 0.06, d0 + proj), (h, d0 + proj), (h, d0)]
    lo, hi = y0 + base, y1 - cap
    for (a0, b0), (a1, b1) in zip(prof, prof[1:]):
        ln = math.hypot(a1 - a0, b1 - b0)
        if ln < 1e-6:
            continue
        nrm = pl.u * -(b1 - b0) + pl.n * (a1 - a0)
        n = 14
        c0 = [st.vert(pl.at(u + a0, lo + (hi - lo) * k / n, b0)) for k in range(n + 1)]
        c1 = [st.vert(pl.at(u + a1, lo + (hi - lo) * k / n, b1)) for k in range(n + 1)]
        for k in range(n):
            st.face([c0[k], c1[k], c1[k + 1], c0[k + 1]], [(a0, k), (a1, k), (a1, k + 1), (a0, k + 1)], nrm)
    # Base and capital go round its three free sides.
    o, uu, nn = pl.o, pl.u, pl.n
    P = [pl.at(u - h, 0, d0), pl.at(u - h, 0, d0 + proj), pl.at(u + h, 0, d0 + proj), pl.at(u + h, 0, d0)]
    path = [(p.x, p.z) for p in P]
    side = outside(P, pl.n)
    run(mv, path, BASE, side, y0)
    capital = [(0.0, 0.0), (0.02, 0.005), (0.025, 0.03), (0.0, 0.05), (0.0, 0.2), (0.02, 0.21), (0.03, 0.235), (0.05, 0.26), (0.085, 0.31), (0.095, 0.35), (0.11, 0.355), (0.11, 0.44), (0.125, 0.45), (0.13, 0.48), (0.13, 0.5), (0.0, 0.501)]
    run(mv, path, capital, side, hi)
    run(M_("gilt", "vc"), path, [(0.0, 0.205), (0.03, 0.21), (0.042, 0.232), (0.03, 0.25)], side, hi)
    # Three rosettes on the necking.
    for k in (-1, 0, 1):
        rosette(M_("gilt", "vc"), pl.at(u + k * w * 0.29, hi + 0.125, d0 + proj), pl.n, 0.055)


def outside(P, n):
    t = (P[2] - P[1]).normalized()
    return 1 if Vector((-t.z, 0, t.x)).dot(n) > 0 else -1


def rosette(m, c, n, r, petals=8):
    """A small carved flower facing n."""
    ref = UP if abs(n.dot(UP)) < 0.9 else V(1, 0, 0)
    ex = ref.cross(n).normalized()
    ey = n.cross(ex).normalized()
    centre = m.vert(c + n * r * 0.35)
    k = petals * 4
    ring1, ring2 = [], []
    for i in range(k):
        a = 2 * math.pi * i / k
        lob = 0.5 + 0.5 * math.cos(petals * a)
        d = ex * math.cos(a) + ey * math.sin(a)
        ring1.append(m.vert(c + d * r * 0.42 + n * r * (0.16 + 0.12 * lob)))
        ring2.append(m.vert(c + d * r * (0.72 + 0.28 * lob) + n * r * (0.06 + 0.22 * lob * 0.6)))
    for i in range(k):
        j = (i + 1) % k
        m.face([centre, ring1[i], ring1[j]], [(0, 0)] * 3, n)
        m.face([ring1[i], ring2[i], ring2[j], ring1[j]], [(0, 0)] * 4, n)


# ---- vaults ---------------------------------------------------------------------------------


class Barrel:
    """A barrel vault: s = arc length from its left springing, t = along its axis, depth out from its face."""

    def __init__(self, o, axis, across, r):
        self.o, self.ax, self.ac, self.r = Vector(o), Vector(axis), Vector(across), r

    def dir(self, s):
        a = s / self.r
        return self.ac * -math.cos(a) + UP * math.sin(a)

    def at(self, s, t, d=0.0):
        return self.o + self.ax * t + self.dir(s) * (self.r + d)


def clip(poly, k, lim, keep_less):
    out = []
    for i in range(len(poly)):
        a, b = poly[i], poly[(i + 1) % len(poly)]
        ia = (a[k] <= lim + 1e-9) if keep_less else (a[k] >= lim - 1e-9)
        ib = (b[k] <= lim + 1e-9) if keep_less else (b[k] >= lim - 1e-9)
        if ia:
            out.append(a)
        if ia != ib:
            f = (lim - a[k]) / (b[k] - a[k])
            out.append((a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f))
    return out


def vault(v, length, cols, rows, band, face="stone", ground="coffer", margin=0.0):
    """
    The vault's inner face with Raphael's coffers: long hexagons, honeycombed, each stepped back twice
    to a coloured ground with a gilt line round it. cols counts hexagons across the arc.
    """
    m, g, gl = M_(face, "vc"), M_(ground), M_("gilt", "vc")
    arc = math.pi * v.r
    w = (arc - 2 * band) / (0.75 * (cols - 1) + 1)
    h = (length - 2 * margin) / rows
    s0, s1, t0, t1 = band, arc - band, margin, length - margin

    def nrm(s):
        return -v.dir(s)

    def patch(poly):
        """A flat piece of the face, cut small along the arc so it follows the curve."""
        lo, hi = min(p[0] for p in poly), max(p[0] for p in poly)
        n = max(1, math.ceil((hi - lo) / 0.35))
        for k in range(n):
            a, b = lo + (hi - lo) * k / n, lo + (hi - lo) * (k + 1) / n
            q = clip(clip(poly, 0, a, False), 0, b, True)
            q = [p for i, p in enumerate(q) if math.dist(p, q[i - 1]) > 1e-5]
            if len(q) > 2:
                m.face([m.vert(v.at(*p)) for p in q], q, nrm((a + b) / 2))

    def hexa(cs, ct, k, pull=0.0):
        """The hexagon's outline shrunk to share k, each edge in pieces."""
        c = [(-w / 2, 0), (-w / 4, h / 2), (w / 4, h / 2), (w / 2, 0), (w / 4, -h / 2), (-w / 4, -h / 2)]
        out = []
        for i in range(6):
            a, b = c[i], c[(i + 1) % 6]
            for j in range(3):
                f = j / 3
                out.append((cs + (a[0] + (b[0] - a[0]) * f) * k, ct + (a[1] + (b[1] - a[1]) * f) * k))
        return out

    def ring(mm, p0, d0, p1, d1):
        n = len(p0)
        for i in range(n):
            j = (i + 1) % n
            a, b, c, e = p0[i], p0[j], p1[j], p1[i]
            mid = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
            cs, ct = sum(p[0] for p in p0) / n, sum(p[1] for p in p0) / n
            if abs(d1 - d0) < 1e-6:
                ex = nrm(mid[0])
            else:
                ex = v.at(cs, ct) - v.at(*mid)
            mm.face([mm.vert(v.at(*a, d0)), mm.vert(v.at(*b, d0)), mm.vert(v.at(*c, d1)), mm.vert(v.at(*e, d1))], [a, b, c, e] if abs(d1 - d0) < 1e-6 else [(i * 0.2, d0), (i * 0.2 + 0.2, d0), (i * 0.2 + 0.2, d1), (i * 0.2, d1)], ex)

    for c in range(cols):
        cs = s0 + w / 2 + 0.75 * w * c
        odd = c % 2
        for r in range(-1, rows + 1):
            ct = t0 + h * (r + 0.5 + (0.5 if odd else 0.0))
            full = ct - h / 2 >= t0 - 1e-6 and ct + h / 2 <= t1 + 1e-6
            H0 = hexa(cs, ct, 1.0)
            if not full:
                p = clip(clip(H0, 1, t0, False), 1, t1, True)
                if len(p) > 2:
                    patch(p)
                continue
            H1, H2, H3 = hexa(cs, ct, 0.86), hexa(cs, ct, 0.7), hexa(cs, ct, 0.665)
            ring(m, H0, 0, H1, 0)
            ring(m, H1, 0, H1, 0.13)
            ring(m, H1, 0.13, H2, 0.13)
            ring(m, H2, 0.13, H2, 0.26)
            # The ground, in strips along the arc.
            lo, hi = cs - w / 2 * 0.7, cs + w / 2 * 0.7
            for k in range(4):
                a, b = lo + (hi - lo) * k / 4, lo + (hi - lo) * (k + 1) / 4
                q = clip(clip(H2, 0, a, False), 0, b, True)
                g.face([g.vert(v.at(*p, 0.26)) for p in q], q, nrm((a + b) / 2))
            # A gilt line round the ground.
            ring(gl, H3, 0.245, hexa(cs, ct, 0.63), 0.245)
            ring(gl, H2, 0.26, H3, 0.245)
    # The zigzag left along each springing, and the plain bands.
    for sgn, edge in ((1, s0), (-1, s1)):
        c = 0 if sgn == 1 else cols - 1
        cs = s0 + w / 2 + 0.75 * w * c
        off = 0.5 if c % 2 else 0.0
        for r in range(-1, rows + 1):
            tc = t0 + h * (r + 1.0 + off)
            tri = [(cs - sgn * w / 2, tc - h / 2), (cs - sgn * w / 4, tc), (cs - sgn * w / 2, tc + h / 2)]
            p = clip(clip(tri, 1, t0, False), 1, t1, True)
            if len(p) > 2:
                patch(p)
        # Between the outermost column and the next, triangles are filled by the neighbours' own hexagons.
        e = 0.0 if sgn == 1 else arc
        nseg = 24
        for k in range(nseg):
            patch([(min(edge, e), length * k / nseg), (max(edge, e), length * k / nseg), (max(edge, e), length * (k + 1) / nseg), (min(edge, e), length * (k + 1) / nseg)])
    if margin > 0:
        for a, b in ((0, margin), (length - margin, length)):
            patch([(band, a), (arc - band, a), (arc - band, b), (band, b)])


def rib(v, t0, t1, inset=RIB, n=48):
    """A plain arch standing in from the vault, its soffit banded with the painted key pattern."""
    st, me = M_("stone"), M_("meander")
    r = v.r - inset
    V2 = Barrel(v.o, v.ax, v.ac, r)
    arc = math.pi * r
    for i in range(n):
        a, b = arc * i / n, arc * (i + 1) / n
        mid = -v.dir((a + b) / 2 * v.r / r)
        w = t1 - t0
        e = 0.09
        for mm, x0, x1 in ((st, t0, t0 + e), (me, t0 + e, t1 - e), (st, t1 - e, t1)):
            mm.face([mm.vert(V2.at(a, x0)), mm.vert(V2.at(b, x0)), mm.vert(V2.at(b, x1)), mm.vert(V2.at(a, x1))], [(a, x0 - t0 - e), (b, x0 - t0 - e), (b, x1 - t0 - e), (a, x1 - t0 - e)], mid)
        for t, sg in ((t0, -1), (t1, 1)):
            q = [V2.at(a, t), V2.at(b, t), V2.at(b, t, inset), V2.at(a, t, inset)]
            st.face([st.vert(p) for p in q], [(a, 0), (b, 0), (b, inset), (a, inset)], v.ax * sg)


# ---- walls ------------------------------------------------------------------------------------


def wall_path(pl, u0, u1, piers, d=0.0):
    """The wall's foot from u0 to u1 breaking forward round each pier (centre, half width, projection)."""
    pts = [(u0, d)]
    for c, h, pr in sorted(piers):
        a, b = max(u0, c - h), min(u1, c + h)
        if a <= u0 + 1e-6:
            pts = [(u0, d + pr)]
        else:
            pts += [(a, d), (a, d + pr)]
        pts.append((b, d + pr))
        if b < u1 - 1e-6:
            pts.append((b, d))
    if pts[-1][0] < u1 - 1e-6:
        pts.append((u1, d))
    return [(lambda q: (q.x, q.z))(pl.at(u, 0, dd)) for u, dd in pts]


def side_of(pl):
    # `run` puts "out" to the right of the way walked for +1: (-t.z, t.x).
    t = pl.u
    return 1 if Vector((-t.z, 0, t.x)).dot(pl.n) > 0 else -1


def entablature(path, side):
    run(M_("marble", "vc"), path, ARCHI, side, ENT0)
    run(M_("frieze", "vc"), path, FRIEZE, side, ENT0)
    run(M_("marble", "vc"), path, CORN, side, ENT0)
    run(M_("gilt", "vc"), path, [(0.075, 0.236), (0.1, 0.245), (0.1, 0.262), (0.09, 0.268)], side, ENT0)
    run(M_("gilt", "vc"), path, [(0.1, 0.64), (0.115, 0.65), (0.115, 0.672), (0.1, 0.682)], side, ENT0)


def niche(pl, u, half, foot, spring, depth=None):
    """A round-headed, half-round niche: shell stone inside, a moulded frame, a sill."""
    m = M_("niche", "vc")
    n, k = 16, 10
    r = half
    dp = depth or half

    def pt(a, v):
        return pl.at(u - r * math.cos(a), v, -dp * math.sin(a))

    axis = lambda v: pl.at(u, v, 0)  # noqa: E731
    # smooth: shared vertices
    rows = []
    vs = [foot + (spring - foot) * j / 10 for j in range(11)]
    for v in vs:
        rows.append(([m.vert(pt(math.pi * i / n, v)) for i in range(n + 1)], v))
    for (ra, va), (rb, vb) in zip(rows, rows[1:]):
        for i in range(n):
            mid = pt(math.pi * (i + 0.5) / n, (va + vb) / 2)
            m.face([ra[i], ra[i + 1], rb[i + 1], rb[i]], [(i * 0.2, va), (i * 0.2 + 0.2, va), (i * 0.2 + 0.2, vb), (i * 0.2, vb)], axis((va + vb) / 2) - mid)
    # The half dome, fluted like a shell.
    prev = rows[-1][0]
    for j in range(1, k + 1):
        el = math.pi / 2 * j / k
        ring = []
        for i in range(n + 1):
            a = math.pi * i / n
            ring.append(m.vert(pl.at(u - r * math.cos(a) * math.cos(el), spring + r * math.sin(el), -dp * math.sin(a) * math.cos(el))))
        for i in range(n):
            c = (m.v[prev[i]] + m.v[ring[i + 1]]) / 2
            ids = [prev[i], prev[i + 1], ring[i + 1], ring[i]]
            if j == k:
                ids = [prev[i], prev[i + 1], ring[i]]
            m.face(ids, [(i * 0.2, el), (i * 0.2 + 0.2, el), (i * 0.2 + 0.2, el + 0.1), (i * 0.2, el + 0.1)][: len(ids)], axis(spring) - c)
        prev = ring
    # Floor of the niche.
    fl = M_("marble")
    pts = [pt(math.pi * i / n, foot) for i in range(n + 1)]
    fl.face([fl.vert(p) for p in pts], [((p - pl.at(u, foot)).dot(pl.u), (p - pl.at(u, foot)).dot(pl.n)) for p in pts], UP)
    mv = M_("marble", "vc")
    arc_run(mv, pl, u, spring, r, [(o * 0.7, w * 0.6) for o, w in ARCHIVOLT], n=32)
    for s in (-1, 1):
        q = [Station(pl.at(u + s * r, foot + (spring - foot) * i / 6), pl.n, pl.u * s) for i in range(7)]
        sweep(mv, q, [(o * 0.7, w * 0.6) for o, w in ARCHIVOLT])
    # Imposts and the sill.
    for s in (-1, 1):
        box(mv, pl.frame(u + s * (r + 0.1), spring, 0.05), 0.26, 0.12, 0.12)
    ledge(pl, u - r - 0.3, u + r + 0.3, foot - 0.16)


def ledge(pl, u0, u1, v, out=0.14):
    mv = M_("marble", "vc")
    k = out / 0.14
    prof = [(0.0, 0.0), (0.03 * k, 0.0), (0.04 * k, 0.03), (0.1 * k, 0.06), (0.11 * k, 0.08), (0.14 * k, 0.09), (0.14 * k, 0.15), (0.13 * k, 0.16), (0.0, 0.16)]
    P = [pl.at(u0, 0), pl.at(u0, 0, 0.001), pl.at(u1, 0, 0.001), pl.at(u1, 0)]
    path = [(P[1].x, P[1].z), (P[2].x, P[2].z)]
    run(mv, path, prof, side_of(pl), v)
    for u, s in ((u0, -1), (u1, 1)):
        ids = [mv.vert(pl.at(u, v + b, a)) for a, b in prof]
        mv.face(ids, prof, pl.u * s)


def medallion(pl, u, v, r, mat="porphyry", d=0.0):
    m = M_(mat)
    pts = [(u + r * math.cos(2 * math.pi * i / 40), v + r * math.sin(2 * math.pi * i / 40)) for i in range(40)]
    flat(m, pl, pts, d=d + 0.012)
    arc_run(M_("marble", "vc"), pl, u, v, r, FRAME, 0, 2 * math.pi, 48, d=d)
    arc_run(M_("gilt", "vc"), pl, u, v, r - 0.055, [(0.012, 0.0), (0.026, 0.008), (0.026, 0.02), (0.012, 0.028)], 0, 2 * math.pi, 48, d=d)


def nave_wall(sx):
    pl = Plane((sx * A, 0, 0), (0, 0, -1), (-sx, 0, 0))
    u0, u1 = -Z0, -Z1
    st = M_("stone")
    pil = [3.6, 8.4, 9.6, 14.4, 15.6, 20.15]
    piers = [(u, 0.4, PIL) for u in pil[:5]]
    end = (u1 - 0.55, u1)  # the pier under the arch into the crossing
    holes = []
    for b in (0, 2):
        holes.append(arched(-BAYS[b], 0.95, 1.3, 3.55))
    ub = -BAYS[1]
    west = sx < 0
    open_ = arched(ub, 1.4, 1.12, 3.0) if west else arched(ub, 1.5, 0.0, 3.6)
    # The wall is cut in three so its long triangles stay in their own bay.
    cuts = [u0, 9.0, 15.0, u1]
    for i, h in enumerate((holes[0], open_, holes[1])):
        outer = rect(cuts[i], 0, cuts[i + 1], SP)
        if h[0][1] == 0.0:  # down to the floor: part of the outline
            outer = [(cuts[i], 0), (cuts[i], SP), (cuts[i + 1], SP), (cuts[i + 1], 0)] + list(reversed(h))
            flat(st, pl, outer)
        else:
            flat(st, pl, outer, [h])
    for b in (0, 2):
        u = -BAYS[b]
        niche(pl, u, 0.95, 1.3, 3.55)
        panel(pl, u - 1.0, 0.5, u + 1.0, 0.98, "porphyry")
        panel(pl, u - 1.0, 5.15, u + 1.0, 6.45, "verde")
    for u in pil[:5]:
        pilaster(pl, u)
    # The pier under the crossing arch: plain, the full depth of the rib.
    pier(pl, end[0], end[1])
    path = wall_path(pl, u0, u1, piers + [((end[0] + end[1]) / 2, 0.275, RIB)])
    entablature(path, side_of(pl))
    # The skirting, stopping at the altar recess.
    if west:
        run(M_("marble", "vc"), wall_path(pl, u0, u1, []), BASE, side_of(pl))
    else:
        run(M_("marble", "vc"), wall_path(pl, u0, ub - 1.5, []), BASE, side_of(pl))
        run(M_("marble", "vc"), wall_path(pl, ub + 1.5, u1, []), BASE, side_of(pl))
    if west:
        loggia(pl, ub, open_)
    else:
        altar(pl, ub, open_)
    medallion(pl, ub, 5.85, 0.62, "porphyry")


def pier(pl, a, b, proj=RIB, y1=ENT0, y0=0.0):
    """A square pier: its face, its two sides, a sunk panel, base and capital mouldings."""
    st = M_("stone")
    flat(st, pl, rect(a, y0, b, y1), d=proj)
    for u, s in ((a, -1), (b, 1)):
        q = [pl.at(u, y0, 0), pl.at(u, y0, proj), pl.at(u, y1, proj), pl.at(u, y1, 0)]
        st.face([st.vert(p) for p in q], [(0, y0), (proj, y0), (proj, y1), (0, y1)], pl.u * s)
    P = [pl.at(a, 0, 0), pl.at(a, 0, proj), pl.at(b, 0, proj), pl.at(b, 0, 0)]
    path = [(p.x, p.z) for p in P]
    side = outside(P, pl.n)
    run(M_("marble", "vc"), path, BASE, side, y0)
    run(M_("marble", "vc"), path, [(0.0, 0.0), (0.02, 0.01), (0.02, 0.05), (0.008, 0.06), (0.008, 0.2), (0.03, 0.22), (0.07, 0.28), (0.08, 0.3), (0.1, 0.31), (0.1, 0.4), (0.0, 0.401)], side, y1 - 0.4)
    if b - a > 0.45:
        rect_run(M_("marble", "vc"), pl, a + 0.16, y0 + 0.7, b - 0.16, y1 - 0.75, [(0.0, 0.0), (0.015, 0.01), (0.015, 0.03), (0.0, 0.04)], d=proj)


def loggia(pl, u, line):
    """The Mona Lisa's loggia: a deep arch in the west wall, two slender columns, a parapet, the open air."""
    dp = 1.1
    st = M_("stone")
    reveal(st, pl, line, 0, -dp, (u, 2.5))
    # The parapet's top, and its moulded edge.
    flat_top = [pl.at(u - 1.4, 1.12, 0.0), pl.at(u + 1.4, 1.12, 0.0), pl.at(u + 1.4, 1.12, -dp), pl.at(u - 1.4, 1.12, -dp)]
    m = M_("marble")
    m.face([m.vert(p) for p in flat_top], [(0, 0), (2.8, 0), (2.8, dp), (0, dp)], UP)
    ledge(pl, u - 1.75, u + 1.75, 0.97)
    panel(pl, u - 1.25, 0.45, u + 1.25, 0.85, "verde")
    arc_run(M_("marble", "vc"), pl, u, 3.0, 1.4, ARCHIVOLT, n=40)
    for s in (-1, 1):
        q = [Station(pl.at(u + s * 1.4, 1.13 + 1.87 * i / 6), pl.n, pl.u * s) for i in range(7)]
        sweep(M_("marble", "vc"), q, ARCHIVOLT)
        # A column either side of her: their feet are in the picture's own margins.
        c = pl.at(u + s * 0.82, 1.12, -0.34)
        column(c, 1.88, 0.085)
    # The impost beam over the columns, and small arches' haunches are left out: the big arch is open.
    mv = M_("marble", "vc")
    box(mv, pl.frame(u, 3.05, -0.34), 2.8, 0.1, 0.2)
    P2 = Plane(pl.at(0, 0, -0.24), pl.u, pl.n)
    run(mv, wall_path(P2, u - 1.4, u + 1.4, []), [(0.0, 0.0), (0.02, 0.0), (0.02, 0.05), (0.035, 0.055), (0.035, 0.09), (0.05, 0.1), (0.075, 0.13), (0.08, 0.15), (0.08, 0.17), (0.0, 0.18)], side_of(P2), 3.0)
    top = [pl.at(u - 1.4, 3.175, -0.45), pl.at(u + 1.4, 3.175, -0.45), pl.at(u + 1.4, 3.175, -0.2), pl.at(u - 1.4, 3.175, -0.2)]
    mv.face([mv.vert(p) for p in top], [(0, 0)] * 4, UP)


def column(c, h, r):
    """A slender turned column with base and capital, standing at c."""
    m = M_("marble", "vc")
    k = r / 0.085
    b = [(0.0, 0.0), (1.5 * r, 0.0), (1.5 * r, 0.05 * k), (1.38 * r, 0.055 * k), (1.45 * r, 0.075 * k), (1.38 * r, 0.1 * k), (1.12 * r, 0.11 * k), (1.1 * r, 0.12 * k), (1.22 * r, 0.135 * k), (1.12 * r, 0.155 * k), (1.0 * r, 0.17 * k)]
    t = [(0.85 * r, h - 0.24 * k), (1.0 * r, h - 0.23 * k), (1.0 * r, h - 0.21 * k), (0.86 * r, h - 0.2 * k), (0.95 * r, h - 0.13 * k), (1.35 * r, h - 0.05 * k), (1.45 * r, h - 0.04 * k), (1.45 * r, h), (0.0, h)]
    shaft = [(r * (1 - 0.15 * (i / 8) ** 1.6), 0.17 * k + (h - 0.41 * k) * i / 8) for i in range(9)]
    lathe(m, b + shaft[1:] + t, T(c.x, c.y, c.z), sides=24, smooth=False)


def altar(pl, u, line):
    """The Madonna's recess: a deep arch, a marble altar, a rod and its green curtains drawn apart."""
    dp = 1.3
    st = M_("stone")
    reveal(st, pl, line, 0, -dp, (u, 2.0))
    # Back wall: the page hangs light and cloud before it.
    flat(M_("glow"), pl, line, d=-dp)
    fl = M_("marble")
    fl.face([fl.vert(p) for p in (pl.at(u - 1.5, 0.0, 0), pl.at(u + 1.5, 0.0, 0), pl.at(u + 1.5, 0.0, -dp), pl.at(u - 1.5, 0.0, -dp))], [(0, 0), (3, 0), (3, dp), (0, dp)], UP)
    arc_run(M_("marble", "vc"), pl, u, 3.6, 1.5, ARCHIVOLT, n=40)
    for s in (-1, 1):
        q = [Station(pl.at(u + s * 1.5, 3.6 * i / 8), pl.n, pl.u * s) for i in range(9)]
        sweep(M_("marble", "vc"), q, ARCHIVOLT)
    # The altar: a block with a porphyry front, a slab, a low step before it.
    mm = M_("marble")
    box(mm, pl.frame(u, 0.5, 0.04), 2.5, 0.76, 0.5)
    box(mm, pl.frame(u, 0.94, 0.06), 2.75, 0.12, 0.62)
    box(mm, pl.frame(u, 0.06, 0.3), 3.1, 0.12, 0.85)
    P2 = Plane(pl.at(u, 0, 0.29), pl.u, pl.n)
    for x in (-0.8, 0.0, 0.8):
        panel(P2, x - 0.3, 0.26, x + 0.3, 0.74, "porphyry")
    # The rod and the curtains.
    g = M_("gilt", "vc")
    y, d = 4.12, 0.3
    tube(g, [pl.at(u - 1.75, y, d), pl.at(u + 1.75, y, d)], 0.022, sides=10)
    for s in (-1, 1):
        c = pl.at(u + s * 1.78, y, d)
        lathe(g, [(0.0, -0.05), (0.03, -0.04), (0.05, 0.0), (0.03, 0.04), (0.0, 0.06)], T(c.x, c.y, c.z), sides=12)
        tube(g, [pl.at(u + s * 1.68, y, d), pl.at(u + s * 1.68, y, 0)], 0.018, sides=8)
        curtain(pl, u, s, y, d)


def curtain(pl, u, s, y, d):
    """One green curtain: hung in pipes from its rings, caught back low at the side, falling to the step."""
    m = M_("cloth", "vc")
    g = M_("gilt", "vc")
    nx, ny = 120, 60
    tie = 0.62  # how far down (share) it is caught back
    H = y - 0.16
    grid = []
    for j in range(ny + 1):
        f = j / ny
        row = []
        if f < tie:
            k = f / tie
            inner = 0.52 + (1.46 - 0.52) * (k ** 2.1)
            sag = 0.0
        else:
            k = (f - tie) / (1 - tie)
            inner = 1.46 - 0.2 * math.sin(min(1.0, k * 1.5) * math.pi / 2)
            sag = 0.0
        outer = 1.68
        for i in range(nx + 1):
            q = i / nx
            x = inner + (outer - inner) * q
            wdt = outer - inner
            folds = 9
            amp = 0.055 * (0.75 + 0.5 * min(1.0, 0.35 / max(wdt, 0.12)))
            ph = q * folds * 2 * math.pi
            z = d + amp * math.sin(ph + 0.6 * math.sin(3.1 * f + q * 4)) + 0.018 * math.sin(2.3 * ph + 5 * f)
            # The free edge swings down in a curve toward the tie.
            yy = y - 0.03 - H * f
            if f < tie:
                yy -= 0.32 * (1 - q) * math.sin(math.pi * (f / tie)) * (f / tie)
            else:
                yy -= 0.0
            row.append(m.vert(pl.at(u + s * x, max(0.13, yy), max(0.05, z))))
        grid.append(row)
    for j in range(ny):
        for i in range(nx):
            m.face([grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]], [(i / nx, j / ny)] * 4, pl.n)
    # Rings, and the cord that holds it back.
    for k in range(10):
        x = 0.55 + (1.66 - 0.55) * k / 9
        c = pl.at(u + s * x, y - 0.012, d)
        st = [Station(c + (UP * math.cos(a) + pl.n * math.sin(a)) * 0.034, UP * math.cos(a) + pl.n * math.sin(a), pl.u) for a in (2 * math.pi * i / 12 for i in range(12))]
        sweep(g, st, [(-0.005, -0.005), (0.005, -0.005), (0.005, 0.005), (-0.005, 0.005)], closed_profile=True, closed_path=True)
    yt = y - 0.03 - H * tie
    pts = [pl.at(u + s * (1.4 + 0.3 * k / 8), yt + 0.07 * math.cos(math.pi * k / 8), d + 0.13 * math.sin(math.pi * (0.25 + 0.75 * k / 8))) for k in range(9)]
    tube(g, pts, 0.016, sides=8)


def statues():
    """Two standing figures and two busts in the nave's niches (scans: see README, credits)."""
    for name, sx, b, h, turn, ped in (
        ("DancingGirl", -1, 0, 2.05, 0.0, 0.14),
        ("Maria", 1, 0, 2.05, 0.0, 0.14),
        ("BustManWreath", -1, 2, 0.86, 0.0, 1.0),
        ("Ugolino", 1, 2, 1.5, 0.0, 0.3),
    ):
        pl = Plane((sx * A, 0, 0), (0, 0, -1), (-sx, 0, 0))
        u = -BAYS[b]
        foot = 1.3
        c = pl.at(u, foot, -0.38)
        mv = M_("marble", "vc")
        if ped > 0.5:
            lathe(mv, [(0.0, 0.0), (0.3, 0.0), (0.3, 0.06), (0.24, 0.1), (0.2, 0.14), (0.17, 0.2), (0.16, ped - 0.16), (0.2, ped - 0.1), (0.26, ped - 0.06), (0.26, ped), (0.0, ped)], T(c.x, c.y, c.z), sides=28, smooth=False)
        else:
            lathe(mv, [(0.0, 0.0), (0.42, 0.0), (0.42, ped - 0.05), (0.39, ped - 0.03), (0.39, ped), (0.0, ped)], T(c.x, c.y, c.z), sides=36, smooth=False)
        statue(name, c + UP * ped, pl.n, h, turn)


def statue(name, foot, n, height, turn):
    src = STATUES[name]
    v = src["v"].copy()
    lo, hi = v.min(0), v.max(0)
    k = height / (hi[1] - lo[1])
    v = (v - np.array([(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2])) * k
    if name != "BustManWreath":
        # Deep figures are kept clear of the niche's back.
        dz = (hi[2] - lo[2]) * k
        v[:, 2] += max(0.0, dz / 2 - 0.5)
    a = math.atan2(n.x, n.z) + turn
    ca, sa = math.cos(a), math.sin(a)
    R = np.array([[ca, 0, -sa], [0, 1, 0], [sa, 0, ca]])
    v = v @ R
    m = M_(f"statue{name}", "vc")
    base = len(m.v)
    m.v += [foot + Vector(p) for p in v]
    for f, uv in zip(src["f"], src["uv"]):
        m.f.append(tuple(base + i for i in f))
        m.uv.append(uv)


STATUES = {}


def load_statues():
    """FBX scans, once: positions (three.js space, facing +z), faces, UVs."""
    for name in ("DancingGirl", "Maria", "BustManWreath", "Ugolino"):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.fbx(filepath=os.path.join("bake", "input", "statues", f"{name}.fbx"))
        ob = next(o for o in bpy.context.scene.objects if o.type == "MESH")
        me = ob.data
        co = np.array([ob.matrix_world @ x.co for x in me.vertices])
        co = co[:, [0, 2, 1]] * np.array([1, 1, -1])  # Blender to three.js
        uvl = me.uv_layers.active.data
        F, U = [], []
        for p in me.polygons:
            F.append(tuple(p.vertices))
            U.append(tuple(tuple(uvl[i].uv) for i in p.loop_indices))
        STATUES[name] = {"v": co, "f": F, "uv": U}
        print(f"  {name}: {len(co)} verts, size {np.round(co.max(0) - co.min(0), 2)}")


# ---- the parts of the building ------------------------------------------------------------------


def vestibule():
    st = M_("stone")
    for s in (-1, 1):
        pl = Plane((s * VH, 0, 0), (0, 0, -1), (-s, 0, 0))
        flat(st, pl, rect(0, 0, 3, 3.2))
        run(M_("marble", "vc"), wall_path(pl, 0, 3, []), BASE, side_of(pl))
        panel(pl, 0.5, 0.75, 2.5, 2.6, "verde")
        run(M_("marble", "vc"), wall_path(pl, 0, 3, []), [(a * 0.6, b * 0.6) for a, b in CORN[0:]], side_of(pl), 3.2 - 0.96 * 0.6)
    v = Barrel((0, 3.2, 0), (0, 0, -1), (1, 0, 0), VH)
    n = 24
    arc = math.pi * VH
    for i in range(n):
        a, b = arc * i / n, arc * (i + 1) / n
        st.face([st.vert(v.at(a, 0)), st.vert(v.at(b, 0)), st.vert(v.at(b, 3)), st.vert(v.at(a, 3))], [(a, 0), (b, 0), (b, 3), (a, 3)], -v.dir((a + b) / 2))
    # Its south wall round the door (the page's passage lies beyond).
    pl = Plane((0, 0, 0), (1, 0, 0), (0, 0, -1))
    outer = arched(0, VH, 0, 3.2, 24)
    flat(st, pl, outer[:1] + outer[1:] + [(1.3, 0), (1.3, 3.8), (-1.3, 3.8), (-1.3, 0)])
    rect_like = [(o, w) for o, w in ARCHIVOLT]
    for s in (-1, 1):
        sweep(M_("marble", "vc"), [Station(pl.at(s * 1.3, 3.8 * i / 6), pl.n, pl.u * s) for i in range(7)], [(o, w * 0.75) for o, w in rect_like])
    # The nave's end wall: the arch from the vestibule, the entablature across, a round window over it.
    pl = Plane((0, 0, Z0), (1, 0, 0), (0, 0, -1))
    a = arched(0, VH, 0, 3.2, 24)
    flat(st, pl, [(-A, 0), (-A, SP), (A, SP), (A, 0)] + list(reversed(a)))
    arc_run(M_("marble", "vc"), pl, 0, 3.2, VH, ARCHIVOLT, n=40)
    for s in (-1, 1):
        sweep(M_("marble", "vc"), [Station(pl.at(s * VH, 3.2 * i / 8), pl.n, pl.u * s) for i in range(9)], ARCHIVOLT)
        panel(pl, s * 3.2 - 0.7, 0.9, s * 3.2 + 0.7, 3.0, "verde")
        medallion(pl, s * 3.2, 5.0, 0.7)
    entablature(wall_path(pl, -A, A, []), side_of(pl))
    half = [(A * math.cos(math.pi * i / 48), SP + A * math.sin(math.pi * i / 48)) for i in range(49)]
    rw = 1.35
    circ = [(rw * math.cos(2 * math.pi * i / 48), SP + 2.15 + rw * math.sin(2 * math.pi * i / 48)) for i in range(48)]
    flat(st, pl, half, [circ])
    reveal(st, pl, circ, 0, -0.6, (0, SP + 2.15), closed=True)
    arc_run(M_("marble", "vc"), pl, 0, SP + 2.15, rw, ARCHIVOLT, 0, 2 * math.pi, 64)


def arm(sx):
    """A short arm of the cross, vaulted, its far end one great open arch."""
    for sz, z in ((1, Z1), (-1, ZN)):
        pl = Plane((0, 0, z), (sx, 0, 0), (0, 0, -sz))
        flat(M_("stone"), pl, rect(A, -0.6, AX, SP))
        pier(pl, A, A + 0.55)
        pier(pl, AX - 0.6, AX, y0=-0.6)
        u = (A + AX) / 2 - 0.02
        panel(pl, u - 1.25, 0.9, u + 1.25, 1.55, "porphyry")
        panel(pl, u - 1.25, 1.95, u + 1.25, 5.0, "verde")
        medallion(pl, u, 5.95, 0.55, "porphyry")
        entablature(wall_path(pl, A, AX, [(A + 0.275, 0.275, RIB), (AX - 0.3, 0.3, RIB)]), side_of(pl))
        run(M_("marble", "vc"), wall_path(pl, A + 0.55, AX - 0.6, []), BASE, side_of(pl))
    v = Barrel((sx * A, SP, CZ), (sx, 0, 0), (0, 0, 1), A)
    vault(v, AX - A, 7, 3, 0.5, margin=0.55)
    rib(v, 0, 0.55)
    rib(v, AX - A - 0.6, AX - A)
    # The outer face of the end arch, for the look back from the edge.
    if sx < 0:
        water_steps()
    else:
        grass_edge()


def water_steps():
    """Broad steps going down into the sea, the full width of the arm."""
    m = M_("marble")
    x, y = -SPEC["arm"]["floor"], 0.0
    for k in range(5):
        x1 = x - 0.36
        quad(m, [(x, y, Z1), (x, y - 0.13, Z1), (x, y - 0.13, ZN), (x, y, ZN)], (-1, 0, 0))
        y -= 0.13
        quad(m, [(x, y, Z1), (x1, y, Z1), (x1, y, ZN), (x, y, ZN)], (0, 1, 0))
        x = x1
    shell()


def shell():
    """The scallop the painting rises from: a great marble shell standing in the water before its plinth."""
    m = M_("shell", "vc")
    ribs, seg, rad = 13, 13 * 10, 26
    W, H = 1.75, 0.62
    c = V(-AX + 0.62, -0.34, CZ)

    def pt(i, j, back):
        a = math.pi * (0.03 + 0.94 * i / seg)
        r = j / rad
        ridge = abs(math.sin(ribs * math.pi * (i / seg)))
        flute = (ridge ** 0.8) * 0.085 * r
        edge = 1 + 0.045 * (ridge - 0.5) * r ** 4
        y = H * r * math.sin(a) * edge
        z = W * r * math.cos(a) * edge * (1 - 0.12 * math.sin(a))
        # Dished: the foot juts toward the visitor, the rim leans back to the canvas.
        x = 0.62 - 0.62 * (r ** 1.3) * (0.35 + 0.65 * math.sin(a)) + 0.16 * r ** 6 + flute - (0.03 if back else 0.0)
        return c + V(x, y, z)

    for back in (False, True):
        g = [[m.vert(pt(i, j, back)) for j in range(rad + 1)] for i in range(seg + 1)]
        for i in range(seg):
            for j in range(rad):
                ids = [g[i][j], g[i + 1][j], g[i + 1][j + 1], g[i][j + 1]]
                if j == 0:
                    ids = [g[i][0], g[i + 1][1], g[i][1]]
                m.face(ids, [(0, 0)] * len(ids), V(-1, 0.1, 0) if back else V(1, 0.3, 0))
    # The painting's plinth, rising out of the sea behind it.
    b = M_("marble")
    box(b, T(-AX - 0.1, -0.2, CZ), 0.44, 0.7, 3.85)
    box(b, T(-AX - 0.1, 0.16, CZ), 0.54, 0.05, 4.0)


def grass_edge():
    m = M_("marble")
    x = SPEC["arm"]["floor"]
    quad(m, [(x, 0, Z1), (x, -0.13, Z1), (x, -0.13, ZN), (x, 0, ZN)], (1, 0, 0))
    b = M_("marble")
    box(b, T(AX + 0.1, 0.09, CZ), 0.44, 0.56, 4.0)
    box(b, T(AX + 0.1, 0.36, CZ), 0.54, 0.05, 4.16)


def crossing():
    st = M_("stone")
    # Pendentives: a sphere through the square's corners, from the springing to the ring over the arches.
    R = A * math.sqrt(2)
    n, k = 16, 10
    r0 = A - RIB + 0.02
    for q in range(4):
        base = math.pi / 4 + q * math.pi / 2
        rows = []
        for j in range(k + 1):
            f = j / k
            row = []
            for i in range(n + 1):
                th = base + (i / n - 0.5) * math.pi / 2
                rho = A / max(abs(math.cos(th)), abs(math.sin(th)))
                y0 = math.sqrt(max(0.0, R * R - rho * rho))
                y = y0 + (A - y0) * f
                rr = math.sqrt(max(0.0, R * R - y * y))
                row.append(st.vert(V(rr * math.cos(th), SP + y, CZ + rr * math.sin(th))))
            rows.append(row)
        for j in range(k):
            for i in range(n):
                p = (st.v[rows[j][i]] + st.v[rows[j + 1][i + 1]]) / 2
                st.face([rows[j][i], rows[j][i + 1], rows[j + 1][i + 1], rows[j + 1][i]], [(i * 0.45, j * 0.45), (i * 0.45 + 0.45, j * 0.45), (i * 0.45 + 0.45, j * 0.45 + 0.45), (i * 0.45, j * 0.45 + 0.45)], V(0, SP, CZ) - p)
        # A medallion on each, tilted with the curve.
        d = V(math.cos(base), 0, math.sin(base))
        el = math.radians(27)
        nr = (d * math.cos(el) + UP * math.sin(el))
        c = V(0, SP, CZ) + nr * (R - 0.02)
        up = (UP * math.cos(el) - d * math.sin(el)).normalized()
        P = Plane(c, UP.cross(d).normalized(), -nr)
        P.at = (lambda c=c, uu=P.u, up=up, nn=-nr: (lambda u, v, dd=0.0: c + uu * u + up * v + nn * dd))()
        disc_ = [(0.72 * math.cos(2 * math.pi * i / 40), 0.72 * math.sin(2 * math.pi * i / 40)) for i in range(40)]
        flat(M_("porphyry"), P, disc_, d=0.17)
        ring_st = [Station(c + (P.u * math.cos(t) + up * math.sin(t)) * 0.72 - nr * 0.13, -nr, P.u * math.cos(t) + up * math.sin(t)) for t in (2 * math.pi * i / 48 for i in range(48))]
        sweep(M_("marble", "vc"), ring_st, [(o * 1.3, w * 1.3) for o, w in FRAME], closed_path=True)
        rosette(M_("gilt", "vc"), c - nr * 0.17, -nr, 0.42, petals=8)
    # The ring, the drum with its windows, the cornice under the open sky.
    yr = SP + A
    ring = lambda r, prof, y, mm: sweep(mm, [Station(V(r * math.cos(a), y, CZ + r * math.sin(a)), V(-math.cos(a), 0, -math.sin(a)), UP) for a in (2 * math.pi * i / 72 for i in range(72))], prof, closed_path=True)  # noqa: E731
    mv = M_("marble", "vc")
    ring(A, [(a, b - 0.58) for a, b in CORN], yr - 0.1, mv)
    ring(A, [(0.1, 0.06), (0.118, 0.07), (0.118, 0.095), (0.1, 0.105)], yr - 0.1, M_("gilt", "vc"))
    y0, y1 = yr + 0.25, yr + 3.4
    nw = 8
    seg = 72
    w0, w1 = y0 + 0.65, y1 - 0.55
    for i in range(seg):
        a, b = 2 * math.pi * i / seg, 2 * math.pi * (i + 1) / seg
        mid = (a + b) / 2
        ph = ((mid * nw / (2 * math.pi) + 0.5) % 1.0)
        window = 0.28 < ph < 0.72
        inn = V(-math.cos(mid), 0, -math.sin(mid))
        P0, P1 = V(A * math.cos(a), 0, CZ + A * math.sin(a)), V(A * math.cos(b), 0, CZ + A * math.sin(b))
        for lo, hi in (((y0, w0), (w1, y1)) if window else ((y0, w0), (w0, w1), (w1, y1))):
            st.face([st.vert(P0 + UP * lo), st.vert(P1 + UP * lo), st.vert(P1 + UP * hi), st.vert(P0 + UP * hi)], [(a * A, lo), (b * A, lo), (b * A, hi), (a * A, hi)], inn)
        if window:
            O0, O1 = P0 - inn * 0.45, P1 - inn * 0.45
            for y, s in ((w0, 1), (w1, -1)):
                st.face([st.vert(P0 + UP * y), st.vert(P1 + UP * y), st.vert(O1 + UP * y), st.vert(O0 + UP * y)], [(0, 0), (0.4, 0), (0.4, 0.45), (0, 0.45)], UP * s)
            for q, p, aa in ((i - 1, P0, a), (i + 1, P1, b)):
                m2 = 2 * math.pi * (q + 0.5) / seg
                if not 0.28 < ((m2 * nw / (2 * math.pi) + 0.5) % 1.0) < 0.72:
                    o = p - inn * 0.45
                    tan = V(-math.sin(aa), 0, math.cos(aa)) * (1 if q < i else -1)
                    st.face([st.vert(p + UP * w0), st.vert(o + UP * w0), st.vert(o + UP * w1), st.vert(p + UP * w1)], [(0, w0), (0.45, w0), (0.45, w1), (0, w1)], tan)
    # A slim pilaster between each pair of windows.
    for q in range(nw):
        a = 2 * math.pi * (q + 0.5) / nw + math.pi / nw
        n_ = V(-math.cos(a), 0, -math.sin(a))
        P = Plane(V(A * math.cos(a), 0, CZ + A * math.sin(a)), UP.cross(n_).normalized(), n_)
        pier(P, -0.3, 0.3, proj=0.12, y0=y0 + 0.02, y1=y1)
    ring(A, [(a, b - 0.58) for a, b in CORN], y1, mv)
    # The rim of the unbuilt dome: its top, seen from nowhere, closes the light in.
    # North wall: blind arch and piers, the entablature across, open lunette, the way into the chapel.
    pl = Plane((0, 0, ZN), (1, 0, 0), (0, 0, 1))
    cy, r = CH["cy"], CH["half"] - 0.12
    hole = arched(0, r, 0, cy, 48)
    flat(st, pl, [(-A, 0), (-A, SP), (A, SP), (A, 0)] + list(reversed(hole)))
    reveal(st, pl, hole, 0, -0.5, (0, 1.5))
    arc_run(mv, pl, 0, cy, r, [(o, w * 1.15) for o, w in ARCHIVOLT], n=64)
    for s in (-1, 1):
        sweep(mv, [Station(pl.at(s * r, cy * i / 6), pl.n, pl.u * s) for i in range(7)], [(o, w * 1.15) for o, w in ARCHIVOLT])
        medallion(pl, s * 3.62, 6.05, 0.5, "verde")
    entablature(wall_path(pl, -A, A, []), side_of(pl))
    half = [(A * math.cos(math.pi * i / 48), SP + A * math.sin(math.pi * i / 48)) for i in range(49)]
    rl = A - 0.5
    lun = [(rl * math.cos(math.pi * i / 48), SP + 0.02 + rl * math.sin(math.pi * i / 48)) for i in range(49)]
    flat(st, pl, half[:] + list(reversed([(rl, SP)] + lun[0:] + [(-rl, SP)])))
    reveal(st, pl, lun, 0, -0.6, (0, SP + 1))
    arc_run(mv, pl, 0, SP, rl, [(o, w * 0.9) for o, w in ARCHIVOLT], n=64)
    ledge_top = [pl.at(-rl, SP + 0.02, 0), pl.at(rl, SP + 0.02, 0), pl.at(rl, SP + 0.02, -0.6), pl.at(-rl, SP + 0.02, -0.6)]
    st.face([st.vert(p) for p in ledge_top], [(0, 0), (8, 0), (8, 0.6), (0, 0.6)], UP)
    # Two mullions make it the painted hall's three-light window.
    for s in (-1, 1):
        h = math.sqrt(rl * rl - 1.35 ** 2)
        box(st, pl.frame(s * 1.35, SP + h / 2, -0.3), 0.34, h, 0.4)
    # The dais: three round steps under the open dome.
    D = SPEC["dais"]
    m = M_("marble")
    f = M_("medal")
    rr = D["radii"]
    N = 72
    for i, rad in enumerate(rr):
        y = (i + 1) * D["rise"]
        inner = rr[i + 1] if i + 1 < len(rr) else None
        for q in range(N):
            a, b = 2 * math.pi * q / N, 2 * math.pi * (q + 1) / N
            ca, cb = V(math.cos(a), 0, math.sin(a)), V(math.cos(b), 0, math.sin(b))
            c = V(0, y, CZ)
            dn = UP * D["rise"]
            m.face([m.vert(c + ca * rad), m.vert(c + cb * rad), m.vert(c + cb * rad - dn), m.vert(c + ca * rad - dn)], [(a * rad, 0), (b * rad, 0), (b * rad, 0.12), (a * rad, 0.12)], ca + cb)
            if inner:
                m.face([m.vert(c + ca * rad), m.vert(c + cb * rad), m.vert(c + cb * inner), m.vert(c + ca * inner)], [(a * rad, 0), (b * rad, 0), (b * rad, 0.35), (a * rad, 0.35)], UP)
            else:
                pass


def medal():
    """The round slab on the topmost step, one face."""
    f = M_("medal")
    r, y = SPEC["dais"]["radii"][-1], 3 * SPEC["dais"]["rise"]
    ds = [V(math.cos(2 * math.pi * q / 72), 0, math.sin(2 * math.pi * q / 72)) for q in range(72)]
    f.face([f.vert(V(0, y, CZ) + d * r) for d in ds], [(0.5 + d.x / 2, 0.5 - d.z / 2) for d in ds], UP)


def chapel():
    """The low chapel the fresco fills: a dark-blue and gold coffered vault, concentric with the painted arch."""
    st = M_("stone")
    c, cy, z1 = CH["half"], CH["cy"], CH["z1"]
    z0 = ZN - 0.5
    L = z0 - z1
    for s in (-1, 1):
        pl = Plane((s * c, 0, 0), (0, 0, -1), (-s, 0, 0))
        flat(st, pl, rect(-z0, 0, -z1, cy))
        run(M_("marble", "vc"), wall_path(pl, -z0, -z1, []), BASE, side_of(pl))
        run(M_("marble", "vc"), wall_path(pl, -z0, -z1, []), [(a * 0.55, (b - 0.58) * 0.8) for a, b in CORN], side_of(pl), cy - 0.29)
        n = 3
        for k in range(n):
            w = (L - 0.4) / n
            a = -z0 + 0.2 + w * k
            panel(pl, a + 0.2, 0.55, a + w - 0.2, 1.1, "porphyry" if k % 2 == 0 else "verde")
    # Step back from the archway's edge to the vault.
    pl = Plane((0, 0, z0), (1, 0, 0), (0, 0, -1))
    r = c - 0.12
    ring = arched(0, c, 0, cy, 48)
    flat(st, pl, ring + list(reversed(arched(0, r, 0, cy, 48))))
    v = Barrel((0, cy, z0), (0, 0, -1), (1, 0, 0), c)
    vault(v, L, 7, 4, 0.35, face="chapel", ground="azure", margin=0.35)
    # The end wall: a band of stone round the fresco's arch, the imposts, the step, the block in the notch.
    pl = Plane((0, 0, z1), (1, 0, 0), (0, 0, 1))
    F, y0 = SPEC["fresco"], CH["step"]
    ar = F["arch"]
    Y = lambda v_: v_ + y0  # noqa: E731
    a0 = math.asin((F["springY"] - ar["y"]) / ar["r"])
    arc = [(ar["x"] + ar["r"] * math.cos(a0 + (math.pi - 2 * a0) * i / 64), Y(ar["y"] + ar["r"] * math.sin(a0 + (math.pi - 2 * a0) * i / 64))) for i in range(65)]
    inner = [(F["right"], 0), (F["right"], Y(F["springY"]))] + arc + [(F["left"], Y(F["springY"])), (F["left"], 0)]
    flat(st, pl, arched(0, c, 0, cy, 64) + inner, d=0.05)
    # (the wall behind the fresco, so nothing shows through)
    flat(st, pl, arched(0, c, 0, cy, 48), d=-0.02)
    mv, g = M_("marble", "vc"), M_("gilt", "vc")
    arc_run(mv, pl, ar["x"], Y(ar["y"]), ar["r"] - 0.01, [(0.0, 0.0), (0.09, 0.0), (0.09, 0.05), (0.11, 0.06), (0.11, 0.14), (0.13, 0.15), (0.14, 0.19), (0.05, 0.22)], a0, math.pi - a0, 72)
    arc_run(g, pl, ar["x"], Y(ar["y"]), ar["r"] - 0.004, [(0.09, 0.052), (0.115, 0.058), (0.118, 0.072), (0.11, 0.082)], a0, math.pi - a0, 72)
    for s, e in ((-1, F["left"]), (1, F["right"])):
        # The jamb: a pilaster with a blue panel, and the impost the arch stands on.
        u = (e + s * c) / 2
        w = abs(s * c - e)
        fr = pl.frame(u, (Y(F["springY"]) - 0.1) / 2, 0.06)
        box(st, fr, w, Y(F["springY"]) - 0.1, 0.12, skip=("-z",))
        P2 = Plane(pl.at(u, 0, 0.12), pl.u, pl.n)
        panel(P2, -w / 2 + 0.16, 0.5, w / 2 - 0.16, 1.62, "azure")
        a, b = (e, s * c) if s > 0 else (s * c, e)
        P = [pl.at(a, 0, 0), pl.at(a, 0, 0.12), pl.at(b, 0, 0.12)] if s > 0 else [pl.at(a, 0, 0.12), pl.at(b, 0, 0.12), pl.at(b, 0, 0)]
        run(mv, [(p.x, p.z) for p in P], [(0.0, 0.0), (0.02, 0.01), (0.03, 0.05), (0.06, 0.09), (0.07, 0.13), (0.07, 0.18), (0.0, 0.19)], side_of(pl), Y(F["springY"]) - 0.17)
        run(mv, [(p.x, p.z) for p in P], [(o * 0.6, w_ * 0.6) for o, w_ in BASE], side_of(pl), y0)
    # The step, floor and riser.
    m = M_("marble")
    zf = z1 + 0.7
    quad(m, [(-c, y0, z1), (c, y0, z1), (c, y0, zf), (-c, y0, zf)], (0, 1, 0))
    quad(m, [(-c, 0, zf), (c, 0, zf), (c, y0, zf), (-c, y0, zf)], (0, 0, 1))
    nt = F["notch"]
    w = nt["x"] - F["left"]
    box(m, T(F["left"] + w / 2, y0 + (nt["y"] - 0.07) / 2, z1 + 0.2), w - 0.02, nt["y"] - 0.07, 0.4)
    box(m, T(F["left"] + w / 2, y0 + nt["y"] - 0.03, z1 + 0.22), w + 0.03, 0.07, 0.46)
    P2 = Plane((F["left"] + w / 2, y0, z1 + 0.4), (1, 0, 0), (0, 0, 1))
    panel(P2, -w / 2 + 0.17, 0.17, w / 2 - 0.17, nt["y"] - 0.24, "porphyry")


def floors():
    m = M_("floor")

    def patch(x0, z0, x1, z1):
        """A floor rectangle in metre-and-a-bit squares (its light needs no more than the atlas gives)."""
        quad(m, [(x0, 0, z0), (x1, 0, z0), (x1, 0, z1), (x0, 0, z1)], (0, 1, 0))

    patch(-VH, Z0, VH, 0)
    patch(-A, Z1, A, Z0)
    patch(-SPEC["arm"]["floor"], ZN, SPEC["arm"]["floor"], Z1)
    patch(-CH["half"], CH["z1"] + 0.7, CH["half"], ZN)


# ---- build --------------------------------------------------------------------------------------
load_statues()
floors()
vestibule()
nave_wall(-1)
nave_wall(1)
nv = Barrel((0, SP, Z0), (0, 0, -1), (1, 0, 0), A)
vault(nv, Z0 - Z1 - 0.55, 7, 10, 0.5, margin=0.0)
rib(nv, Z0 - Z1 - 0.55, Z0 - Z1)
arm(-1)
arm(1)
crossing()
medal()
chapel()
statues()

print(f"built: {len(MESHES)} meshes, {sum(len(m.v) for m in MESHES.values())} verts", flush=True)
for k, m in sorted(MESHES.items()):
    print(f"  {k}: {len(m.v)} verts, {len(m.f)} faces")

# ---- light --------------------------------------------------------------------------------------

ALBEDO = {
    "stone": (0.88, 0.83, 0.73),
    "niche": (0.8, 0.7, 0.55),
    "coffer": (0.62, 0.58, 0.48),
    "chapel": (0.86, 0.8, 0.68),
    "azure": (0.16, 0.24, 0.42),
    "meander": (0.62, 0.42, 0.24),
    "marble": (0.9, 0.87, 0.81),
    "frieze": (0.55, 0.34, 0.3),
    "porphyry": (0.42, 0.24, 0.24),
    "verde": (0.3, 0.38, 0.32),
    "gilt": (0.8, 0.6, 0.28),
    "floor": (0.76, 0.68, 0.6),
    "medal": (0.7, 0.6, 0.52),
    "glow": (0.9, 0.86, 0.74),
    "cloth": (0.12, 0.3, 0.15),
    "shell": (0.92, 0.86, 0.74),
    **{f"statue{n}": (0.92, 0.89, 0.83) for n in STATUES},
}
# The sun: high in the south-east, so it falls through the open dome onto the steps and the floor before the chapel.
SUN_DIR = Vector((0.1, 1.0, 0.16)).normalized()  # three.js space, toward the sun


def light():
    sc = bpy.context.scene
    w = bpy.data.worlds.new("sky")
    w.use_nodes = True
    nt = w.node_tree
    bg = nt.nodes["Background"]
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    mul = nt.nodes.new("ShaderNodeMapRange")
    mul.inputs["From Min"].default_value, mul.inputs["From Max"].default_value = -1, 1
    nt.links.new(tc.outputs["Generated"], sep.inputs[0])
    nt.links.new(sep.outputs["Z"], mul.inputs["Value"])
    nt.links.new(mul.outputs["Result"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bg.inputs["Color"])
    e = ramp.color_ramp.elements
    e[0].position, e[0].color = 0.0, (0.26, 0.33, 0.27, 1)
    e[1].position, e[1].color = 1.0, (0.5, 0.68, 1.0, 1)
    a = e.new(0.49)
    a.color = (0.42, 0.52, 0.45, 1)
    b = e.new(0.51)
    b.color = (1.0, 0.95, 0.84, 1)
    c = e.new(0.68)
    c.color = (0.78, 0.87, 1.0, 1)
    bg.inputs["Strength"].default_value = 1.0
    sc.world = w
    ld = bpy.data.lights.new("sun", "SUN")
    ld.energy = 5.0
    ld.angle = math.radians(1.2)
    ld.color = (1.0, 0.86, 0.66)
    o = bpy.data.objects.new("sun", ld)
    o.rotation_euler = Vector(TB.to_blender(SUN_DIR)).to_track_quat("Z", "Y").to_euler()
    sc.collection.objects.link(o)

    # Two shafts of the same sun into the nave, through the loggia's arch and the round window over the door
    # (each its own lamp: the high sun of the dome would never reach in there).
    for name, through, to, half, energy in (
        ("loggia", V(-5.3, 3.1, -11.9), V(0.6, 0.0, -13.2), 7.5, 26000),
        ("oculus", V(0, SP + 2.15, Z0 + 0.3), V(1.9, 0.0, -12.0), 5.6, 30000),
    ):
        d = (through - to).normalized()
        sp = bpy.data.lights.new(name, "SPOT")
        sp.energy = energy
        sp.color = (1.0, 0.84, 0.6)
        sp.spot_size = math.radians(2 * half)
        sp.spot_blend = 0.1
        sp.shadow_soft_size = 0.12
        ob = bpy.data.objects.new(name, sp)
        ob.location = TB.to_blender(through + d * 14)
        ob.rotation_euler = Vector(TB.to_blender(d)).to_track_quat("Z", "Y").to_euler()
        sc.collection.objects.link(ob)

    # What stands outside and shades or tints the light, never exported: the grove, the sea, the backs of the vaults.
    def slab(name, lo, hi, col):
        me = bpy.data.meshes.new(name)
        x0, y0, z0 = lo
        x1, y1, z1 = hi
        p = [(x, y, z) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)]
        me.from_pydata([TB.to_blender(Vector(q)) for q in p], [], [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)])
        mt = bpy.data.materials.new(name)
        mt.use_nodes = True
        mt.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (*col, 1)
        mt.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 1
        me.materials.append(mt)
        sc.collection.objects.link(bpy.data.objects.new(name, me))

    slab("canopy", (AX + 1.0, 3.2, CZ - 12), (AX + 14, 5.6, CZ + 12), (0.03, 0.06, 0.02))
    slab("trees", (AX + 9.0, -0.2, CZ - 12), (AX + 9.3, 4.0, CZ + 12), (0.04, 0.06, 0.03))
    slab("grass", (AX - 1.0, -0.4, CZ - 12), (AX + 14, -0.16, CZ + 12), (0.04, 0.07, 0.03))


def smooth_light(o, rgb):
    """
    Takes the sampling noise out of light baked to vertices: brightness averaged over the nearest
    vertices that face the same way, colour over a wider patch (colour noise shows as rust and moss).
    """
    from scipy.spatial import cKDTree

    me = o.data
    n = len(me.vertices)
    P, N = np.zeros(n * 3, np.float32), np.zeros(n * 3, np.float32)
    me.vertices.foreach_get("co", P)
    me.vertices.foreach_get("normal", N)
    P, N = P.reshape(-1, 3), N.reshape(-1, 3)
    statue = "statue" in o.name
    k = min(n, 48)
    dist, idx = cKDTree(P).query(P, k=k, workers=-1)
    agree = np.clip(np.einsum("ijk,ik->ij", N[idx], N), 0, 1)
    lum = rgb.max(axis=1)
    chroma = rgb / np.maximum(lum, 1e-5)[:, None]
    wl = np.exp(-((dist / (0.012 if statue else 0.16)) ** 2)) * agree ** 12 + 1e-6 * (dist < 1e-6)
    wc = np.exp(-((dist / 0.7) ** 2)) * (0.05 + agree ** 2) * lum[idx]
    lum = (wl * lum[idx]).sum(1) / wl.sum(1)
    chroma = (wc[..., None] * chroma[idx]).sum(1) / np.maximum(wc.sum(1), 1e-9)[:, None]
    chroma /= np.maximum(chroma.max(axis=1), 1e-5)[:, None]
    return lum[:, None] * chroma


def bake():
    sc = bpy.context.scene
    TB.LAYERS = ("r", "g", "b")
    TB.ALBEDO = ALBEDO
    TB.GLTF_NAME = "temple.gltf.json"
    TB.GENERATOR = "scripts/blender/temple.py"
    TB.VC_UV = tuple(k for k in ALBEDO if k.startswith("statue"))
    objs = TB.make_objects(MESHES)
    lm = [o for k, o in objs.items() if k.startswith("lm:")]
    vc = [o for k, o in objs.items() if k.startswith("vc:")]
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.samples = SAMPLES
    sc.cycles.max_bounces = 6
    sc.cycles.diffuse_bounces = 5
    sc.cycles.glossy_bounces = 0
    light()
    TB.lightmap_uvs(lm, RES)
    for o in lm:
        o.data.uv_layers.active = o.data.uv_layers["lightmap"]
    image = bpy.data.images.new("lightmap", RES, RES, float_buffer=True, alpha=False)
    for o in lm:
        nodes = o.active_material.node_tree.nodes
        tex = nodes.get("bake-target") or nodes.new("ShaderNodeTexImage")
        tex.name = "bake-target"
        tex.image = image
        nodes.active = tex
    print(f"baking {RES}px at {SAMPLES} samples", flush=True)
    TB.bake(lm, "IMAGE_TEXTURES", "all", image)
    px = np.array(image.pixels[:], dtype=np.float32).reshape(RES, RES, 4)
    px = TB.denoise(px, RES, OUT)[..., :3]
    # Walls run on unlit behind the piers and mouldings set against them, and that black shows as a dotted line
    # wherever their edges meet. By daylight nothing in sight is truly black: such texels take the nearest lit one.
    from scipy import ndimage

    dead = ndimage.binary_dilation(px.max(axis=2) < 1.5e-3, iterations=2)
    near = ndimage.distance_transform_edt(dead, return_distances=False, return_indices=True)
    px = px[near[0], near[1]]
    # Colour noise left in narrow strips reads as rust and moss: the hue is averaged over a wider patch than the light.
    lum = px.max(axis=2)
    soft = [ndimage.gaussian_filter(px[..., c], RES / 600) for c in range(3)]
    hue = np.stack(soft, axis=2) / np.maximum(np.max(soft, axis=0), 1e-6)[..., None]
    px = np.where((lum > 1e-4)[..., None], ndimage.median_filter(lum, 3)[..., None] * hue, px)
    print("baking vertices", flush=True)
    sc.cycles.samples = SAMPLES * 6
    TB.bake(vc, "VERTEX_COLORS", "all")
    vcd = {}
    for o in vc:
        a = o.data.color_attributes["bake-all"]
        arr = np.zeros(len(a.data) * 4, np.float32)
        a.data.foreach_get("color", arr)
        rgb = smooth_light(o, arr.reshape(-1, 4)[:, :3])
        for i, ch in enumerate(TB.LAYERS):
            vcd[(o.name, ch)] = rgb[:, i]
    lum = px.max(axis=2)
    rng = float(np.percentile(lum[lum > 1e-4], 99.3))
    print(f"range {rng:.3f}, median {float(np.median(lum[lum > 1e-4])):.3f}", flush=True)
    img = bpy.data.images.new("out", RES, RES, alpha=False)
    img.pixels[:] = np.concatenate([TB.srgb(px / rng), np.ones((RES, RES, 1), np.float32)], axis=2).ravel()
    img.filepath_raw = os.path.abspath(os.path.join(OUT, "lightmap.png"))
    img.file_format = "PNG"
    img.save()
    TB.write_gltf(objs, vcd, {c: rng for c in TB.LAYERS}, OUT)
    json.dump({"range": rng, "sun": [round(v, 4) for v in SUN_DIR], "res": RES, "samples": SAMPLES}, open(os.path.join(OUT, "meta.json"), "w"))
    from PIL import Image
    p = os.path.join(OUT, "lightmap.png")
    Image.open(p).convert("RGB").save(os.path.join(OUT, "lightmap.jpg"), quality=93, subsampling=0)
    os.remove(p)
    print("wrote", OUT, flush=True)


if not os.environ.get("TEMPLE_DRY"):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bake()
