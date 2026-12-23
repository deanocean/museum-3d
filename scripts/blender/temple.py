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
# The loggia's arch: half its width, its sill, its springing.
LOG = (1.65, 0.72, 3.1)
BACCHUS = 12.42  # where along the wall the painting stands in it
ENT0 = 7.05  # the entablature's foot (its top is the springing)

# Which way the pictures on the vaults read (checked by eye).
FLIP, TURN = False, 1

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
    k = max(1, math.ceil(abs(d1 - d0) / 0.4))
    ids = [[m.vert(pl.at(*p, d0 + (d1 - d0) * j / k)) for j in range(k + 1)] for p in line]
    run = 0.0
    for i in range(n if closed else n - 1):
        a, b = line[i], line[(i + 1) % n]
        ln = math.hypot(b[0] - a[0], b[1] - a[1])
        if ln < 1e-6:
            continue
        mid = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
        nrm = pl.u * -(b[1] - a[1]) + UP * (b[0] - a[0])
        if nrm.dot(pl.u * (inside[0] - mid[0]) + UP * (inside[1] - mid[1])) < 0:
            nrm = -nrm
        A_, B_ = ids[i], ids[(i + 1) % n]
        for j in range(k):
            w0, w1 = abs(d1 - d0) * j / k, abs(d1 - d0) * (j + 1) / k
            m.face([A_[j], B_[j], B_[j + 1], A_[j + 1]], [(run, w0), (run + ln, w0), (run + ln, w1), (run, w1)], nrm)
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


def run(m, pts, profile, side, y=0.0, closed=False, caps=False):
    """
    A profile run along a horizontal path (x, z), mitred; side = +1: out to the right of the way walked.
    caps: its two ends closed, for a run that stops in the open.
    """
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
    if caps:
        for i, k in ((0, 1), (n - 1, n - 2)):
            m.face([m.vert(P[i] + off[i] * a + UP * (y + b)) for a, b in profile], list(profile), (P[i] - P[k]).normalized())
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
    m = M_(mat)
    c = ((u0 + u1) / 2, (v0 + v1) / 2)
    q = rect(u0, v0, u1, v1)
    # One uncut piece of the slab each, turned about so that neighbours differ.
    o = pl.at(*c)
    fx, fy = (-1 if math.floor(o.z) % 2 else 1), (-1 if o.x < 0 else 1)
    m.face([m.vert(pl.at(*p, d + 0.012)) for p in q], [((p[0] - c[0]) * fx, (p[1] - c[1]) * fy) for p in q], pl.n)
    rect_run(M_("marble", "vc"), pl, u0, v0, u1, v1, FRAME, d=d)


def pilaster(pl, u, w=0.8, y0=0.0, y1=ENT0, d0=0.0, proj=PIL):
    """A fluted pilaster standing out from the wall, with a moulded base and a capital with a gilt collar."""
    # (Light in the vertices: on the atlas every narrow facet of a flute would be an island of its own.)
    st = M_("stone", "vc")
    mv = M_("marble", "vc")
    base, cap = 0.36, 0.86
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
    corinthian(pl, u, w, hi, cap, d0, proj, path, side)


def leaf(m, foot, out, across, w, h, lean=0.0):
    """An acanthus leaf: rising against the bell, its lobed blade cupped about a rib, the tip curling over."""
    nx, ny = 8, 12
    grid = []
    pos, a = Vector(foot), 0.0
    step = h / ny * 1.18
    for j in range(ny + 1):
        t = j / ny
        # Upright for most of its height, then over and down.
        a = -0.06 + 2.5 * max(0.0, (t - 0.55) / 0.45) ** 1.6
        d = UP * math.cos(a) + out * math.sin(a)
        nrm = out * math.cos(a) - UP * math.sin(a)
        lobes = 0.80 + 0.20 * abs(math.sin(math.pi * 3.5 * t + 0.6))
        half = w / 2 * (0.62 + 0.38 * math.sin(math.pi * min(1.0, t * 1.15))) * lobes * (1 - 0.75 * max(0.0, (t - 0.7) / 0.3) ** 2)
        row = []
        for i in range(nx + 1):
            x = i / nx * 2 - 1
            # The rib stands proud, the halves dip beside it and lift again to the edge.
            cup = 0.10 * w * (math.exp(-((x / 0.16) ** 2)) + 0.9 * abs(x) ** 2.2 - 0.25)
            row.append(m.vert(pos + across * (x * half + lean * t * h) + nrm * (cup + 0.012)))
        grid.append(row)
        pos = pos + d * step
    for j in range(ny):
        for i in range(nx):
            ids = [grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]]
            t = (j + 0.5) / ny
            a = -0.06 + 2.5 * max(0.0, (t - 0.55) / 0.45) ** 1.6
            m.face(ids, [(0, 0)] * 4, out * math.cos(a) - UP * math.sin(a))


def volute(m, c, ex, r, turns=1.6, thick=0.02):
    """A scroll turning in the plane of ex and up, from its stem in to its eye."""
    n = 30
    pts = []
    for i in range(n + 1):
        t = i / n
        a = math.pi * (0.9 - 2 * turns * t)
        rr = r * (1 - 0.8 * t)
        pts.append(c + ex * (rr * math.cos(a)) + UP * (rr * math.sin(a)))
    tube(m, pts, thick, sides=8, r1=thick * 0.55)
    return pts[0]


def corinthian(pl, u, w, y, h, d0, proj, path, side):
    """A pilaster's Corinthian capital: astragal, two rows of acanthus, scrolls at the corners, a hollowed abacus."""
    mv = M_("marble", "vc")
    half, front = w / 2, d0 + proj
    run(mv, path, [(0.0, 0.0), (0.022, 0.006), (0.03, 0.025), (0.022, 0.045), (0.0, 0.05)], side, y)
    # The bell behind the leaves: the pier's own block, flaring at the lip.
    run(mv, path, [(0.0, 0.05), (0.0, 0.55), (0.015, 0.66), (0.05, h - 0.11)], side, y)
    n = pl.n
    k = w / 0.8
    for row, (count, lw, lh) in enumerate(((3, 0.27, 0.33), (2, 0.29, 0.53))):
        for i in range(count):
            x = (i - (count - 1) / 2) * 0.265 * k
            leaf(mv, pl.at(u + x, y + 0.05, front + (0.022 if row == 0 else 0.004)), n, pl.u, lw * k, lh)
        for s in (-1, 1):
            # Round the corner: a leaf on the edge itself, and one on the flank.
            dg = (pl.u * s + n).normalized()
            leaf(mv, pl.at(u + s * half, y + 0.05, front), dg, UP.cross(dg).normalized(), 0.24 * k, lh)
            if proj > 0.15 and row == 0:
                leaf(mv, pl.at(u + s * half, y + 0.05, d0 + proj * 0.4), pl.u * s, n, 0.2, lh)
    for s in (-1, 1):
        dg = (pl.u * s + n).normalized()
        c = pl.at(u + s * (half + 0.015), y + h - 0.2, front + 0.015)
        volute(mv, c + dg * 0.02, dg, 0.092)
        # The stem it grows from, and the small scroll that meets its twin in the middle.
        tube(mv, [pl.at(u + s * 0.17 * k, y + 0.36, front + 0.03), pl.at(u + s * 0.22 * k, y + 0.5, front + 0.045), pl.at(u + s * 0.3 * k, y + 0.6, front + 0.06), c + dg * -0.06 + UP * 0.055], 0.017, sides=8)
        volute(mv, pl.at(u + s * 0.085 * k, y + h - 0.21, front + 0.05), pl.u * -s, 0.066, thick=0.015)
    abacus = [(0.0, h - 0.115), (0.075, h - 0.11), (0.085, h - 0.085), (0.1, h - 0.07), (0.105, h - 0.05), (0.12, h - 0.045), (0.12, h - 0.005), (0.0, h)]
    run(mv, path, abacus, side, y)
    rosette(mv, pl.at(u, y + h - 0.06, front + 0.105), n, 0.075, petals=6)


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


PANEL_EDGE = [(0.0, 0.0), (0.03, 0.012), (0.045, 0.04), (0.045, 0.075), (0.02, 0.085), (0.02, 0.15), (0.05, 0.16), (0.06, 0.19), (0.05, 0.22), (0.0, 0.235)]


def vault(v, length, panels=(), rounds=(), face="stone", ribs=()):
    """
    A smooth vault with a few large sunk fields, each in a carved frame. panels: (s0, t0, s1, t1, material, uv box)
    in metres along the arc and the axis, sunk `sink`; uv box (u0, v0, u1, v1) for a picture, else None.
    rounds: (s, t, r) framed roundels of carved stone. ribs: (t0, t1) the stretches a rib hides, left open
    (unlit stone behind a moulding shows as a dashed black line along it).
    """
    m, mv, gl = M_(face), M_("marble", "vc"), M_("gilt", "vc")
    arc = math.pi * v.r
    sink = 0.07

    def patch(mm, a0, b0, a1, b1, d=0.0, uv=None):
        na, nb = max(1, math.ceil((a1 - a0) / 0.3)), max(1, math.ceil((b1 - b0) / 1.2))
        ids = [[mm.vert(v.at(a0 + (a1 - a0) * i / na, b0 + (b1 - b0) * j / nb, d)) for j in range(nb + 1)] for i in range(na + 1)]
        for i in range(na):
            for j in range(nb):
                q = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)]
                if uv:
                    w = [(uv[0] + (uv[2] - uv[0]) * x / na, uv[1] + (uv[3] - uv[1]) * y / nb) for x, y in q]
                else:
                    w = [(a0 + (a1 - a0) * x / na, b0 + (b1 - b0) * y / nb) for x, y in q]
                mm.face([ids[x][y] for x, y in q], w, -v.dir(a0 + (a1 - a0) * (i + 0.5) / na))

    # The face, less the fields.
    e = 0.2  # under the fields' frames, short of their outer edge
    cut = [(p[0] - e, p[1] - e, p[2] + e, p[3] + e) for p in panels] + [(-1, a - 0.05, arc + 1, b + 0.05) for a, b in ribs]
    lim = lambda x, hi: min(max(x, 0.0), hi)  # noqa: E731
    ss = sorted({0.0, arc, *(lim(p[0], arc) for p in cut), *(lim(p[2], arc) for p in cut)})
    ts = sorted({0.0, length, *(lim(p[1], length) for p in cut), *(lim(p[3], length) for p in cut)})
    for a0, a1 in zip(ss, ss[1:]):
        for b0, b1 in zip(ts, ts[1:]):
            c = ((a0 + a1) / 2, (b0 + b1) / 2)
            if not any(p[0] < c[0] < p[2] and p[1] < c[1] < p[3] for p in cut):
                patch(m, a0, b0, a1, b1)

    def frame(mm, s0, t0, s1, t1, prof):
        """A moulding round a field: (out of the vault into the room, away from the field's edge)."""
        n = 26

        def ring(w):
            a0, a1, b0, b1 = s0 - w, s1 + w, t0 - w, t1 + w
            return ([(a0 + (a1 - a0) * i / n, b0) for i in range(n + 1)], [(a1, b0 + (b1 - b0) * i / n) for i in range(n + 1)], [(a1 - (a1 - a0) * i / n, b1) for i in range(n + 1)], [(a0, b1 - (b1 - b0) * i / n) for i in range(n + 1)])

        outs = ((0, -1), (1, 0), (0, 1), (-1, 0))
        for (o0, w0), (o1, w1) in zip(prof, prof[1:]):
            for sd, (r0, r1) in enumerate(zip(ring(w0), ring(w1))):
                c0, c1 = [mm.vert(v.at(*q, -o0)) for q in r0], [mm.vert(v.at(*q, -o1)) for q in r1]
                for i in range(n):
                    mid = (r0[i][0] + r0[i + 1][0]) / 2
                    away = (v.ac * math.sin(mid / v.r) + UP * math.cos(mid / v.r)) * outs[sd][0] + v.ax * outs[sd][1]
                    mm.face([c0[i], c0[i + 1], c1[i + 1], c1[i]], [(0, 0)] * 4, -v.dir(mid) * (w1 - w0) - away * (o1 - o0))

    for s0, t0, s1, t1, mat, uv in panels:
        patch(M_(mat), s0, t0, s1, t1, sink, uv)
        frame(mv, s0, t0, s1, t1, [(-sink, 0.0), (0.0, 0.0)] + PANEL_EDGE[1:])
        if mat == "sky":
            # White stucco on the wash: a fillet inside the frame, and a flower lying in the middle.
            q = 0.2
            frame(mv, s0 + q, t0 + q, s1 - q, t1 - q, [(-sink, 0.0), (-sink + 0.016, 0.008), (-sink + 0.02, 0.022), (-sink + 0.016, 0.036), (-sink, 0.044)])
            flower(mv, v, (s0 + s1) / 2, (t0 + t1) / 2, 0.52, sink, 0.62)
        frame(gl, s0, t0, s1, t1, [(0.02, 0.092), (0.032, 0.1), (0.036, 0.116), (0.032, 0.134), (0.02, 0.142)])
    for s, t, r in rounds:
        n_, ax = -v.dir(s), v.ax
        ey = (v.ac * math.sin(s / v.r) + UP * math.cos(s / v.r))
        for prof, mm, rr in ((PANEL_EDGE, mv, r), ([(0.02, 0.092), (0.034, 0.105), (0.034, 0.13), (0.02, 0.142)], gl, r)):
            st = []
            for i in range(72):
                a = 2 * math.pi * i / 72
                e = ey * math.cos(a) + ax * math.sin(a)
                st.append(Station(v.at(s + rr * math.cos(a), t + rr * math.sin(a)), n_, e))
            sweep(mm, st, prof, closed_path=True)
        flower(mv, v, s, t, r * 0.86, 0.0)


def flower(m, v, s, t, r, sink, long=1.0):
    """A carved flower on a vault: two whorls of acanthus about a boss; long < 1 draws it out along the axis."""
    n = -v.dir(s)
    ey = v.ac * math.sin(s / v.r) + UP * math.cos(s / v.r)
    c = v.at(s, t, sink)
    for count, ln, lw, turn in ((8, 0.98, 0.56, 0.0), (8, 0.62, 0.4, math.pi / 8)):
        for i in range(count):
            a = 2 * math.pi * i / count + turn
            e = ey * (math.cos(a) * long) + v.ax * math.sin(a)
            k = e.length
            petal(m, c + n * (0.0 if ln > 0.7 else 0.03), e / k, n, ln * r * k, lw * r * math.sqrt(k * long))
    rosette(m, c + n * 0.06, n, r * 0.2, petals=6)


def petal(m, foot, e, n, ln, w):
    """One leaf of a ceiling flower lying on its field: ribbed, lobed, its tip lifting off."""
    ax = n.cross(e).normalized()
    nx, ny = 6, 10
    g = []
    for j in range(ny + 1):
        t = j / ny
        half = w / 2 * math.sin(math.pi * min(1.0, 0.12 + 0.88 * t) ** 0.9) ** 0.8 * (0.85 + 0.15 * abs(math.sin(math.pi * 3 * t + 0.5))) if t < 1 else 0.004
        lift = 0.03 + 0.05 * math.sin(math.pi * t) + 0.09 * t ** 4
        g.append([m.vert(foot + e * (ln * t) + ax * (half * x) + n * (lift + 0.05 * w * (math.exp(-((x / 0.18) ** 2)) - 0.9 * abs(x) ** 2))) for x in (i / nx * 2 - 1 for i in range(nx + 1))])
    for j in range(ny):
        for i in range(nx):
            m.face([g[j][i], g[j][i + 1], g[j + 1][i + 1], g[j + 1][i]], [(0, 0)] * 4, n)


def band(v, t0, t1, proj=0.1, n=56):
    """A plain rib across the vault, its edges moulded, one long sunk panel along its soffit."""
    st, mv = M_("stone"), M_("marble", "vc")
    r = v.r - proj
    arc = math.pi * v.r
    e = 0.3
    q = 0.022  # each strip stops under its moulding
    for x0, x1, d in ((t0 + q, t0 + e - q, 0.0), (t0 + e + q, t1 - e - q, 0.035), (t1 - e + q, t1 - q, 0.0)):
        ids = [[st.vert(v.at(arc * i / n, x, d - proj)) for x in (x0, (x0 + x1) / 2, x1)] for i in range(n + 1)]
        for i in range(n):
            a, b = arc * i / n, arc * (i + 1) / n
            for k, (xa, xb) in enumerate(((x0, (x0 + x1) / 2), ((x0 + x1) / 2, x1))):
                st.face([ids[i][k], ids[i + 1][k], ids[i + 1][k + 1], ids[i][k + 1]], [(a, xa), (b, xa), (b, xb), (a, xb)], -v.dir((a + b) / 2))
    for t, s in ((t0, -1), (t1, 1)):
        sta = [Station(v.at(arc * i / n, t), -v.dir(arc * i / n), v.ax * s) for i in range(n + 1)]
        sweep(mv, sta, [(proj + 0.0, -0.03), (proj + 0.022, -0.02), (proj + 0.022, 0.0), (proj, 0.012), (proj - 0.03, 0.02), (0.03, 0.03), (0.02, 0.06), (0.0, 0.07)])
    a0, a1 = 0.0, arc
    for t, s in ((t0 + e, 1), (t1 - e, -1)):
        sta = [Station(v.at(a0 + (a1 - a0) * i / n, t), -v.dir(a0 + (a1 - a0) * i / n), v.ax * s) for i in range(n + 1)]
        sweep(mv, sta, [(proj, -0.03), (proj + 0.01, -0.012), (proj - 0.004, 0.0), (proj - 0.012, 0.022), (proj - 0.035, 0.03)])


def rib(v, t0, t1, inset=RIB, n=56):
    """A plain arch standing in from the vault, its soffit banded with the painted key pattern."""
    st, me = M_("stone"), M_("meander")
    r = v.r - inset
    V2 = Barrel(v.o, v.ax, v.ac, r)
    arc = math.pi * r
    e = 0.11
    span = t1 - t0 - 2 * e
    for mm, x0, x1 in ((st, t0, t0 + e), (me, t0 + e, t1 - e), (st, t1 - e, t1)):
        ids = [(mm.vert(V2.at(arc * i / n, x0)), mm.vert(V2.at(arc * i / n, x1))) for i in range(n + 1)]
        w0, w1 = ((x0 - t0 - e) / span, (x1 - t0 - e) / span) if mm is me else (x0, x1)
        for i in range(n):
            a, b = arc * i / n, arc * (i + 1) / n
            mm.face([ids[i][0], ids[i + 1][0], ids[i + 1][1], ids[i][1]], [(a, w0), (b, w0), (b, w1), (a, w1)], -v.dir((a + b) / 2 * v.r / r))
    for t, sg in ((t0, -1), (t1, 1)):
        ids = [(st.vert(V2.at(arc * i / n, t)), st.vert(V2.at(arc * i / n, t, inset))) for i in range(n + 1)]
        for i in range(n):
            a, b = arc * i / n, arc * (i + 1) / n
            st.face([ids[i][0], ids[i + 1][0], ids[i + 1][1], ids[i][1]], [(a, 0), (b, 0), (b, inset), (a, inset)], v.ax * sg)
    # Both edges carved, facing the hall either side.
    for t, sg in ((t0, -1), (t1, 1)):
        sta = [Station(V2.at(arc * i / n, t), v.ax * sg, v.dir(arc * i / n * v.r / r)) for i in range(n + 1)]
        sweep(M_("marble", "vc"), sta, [(0.0, 0.0), (0.025, 0.01), (0.03, 0.045), (0.015, 0.06), (0.015, 0.13), (0.04, 0.14), (0.05, 0.18), (0.04, 0.21), (0.0, 0.22)])


# ---- walls ------------------------------------------------------------------------------------


def wall_path(pl, u0, u1, piers, d=0.0):
    """The wall's foot from u0 to u1 breaking forward round each pier (centre, half width, projection)."""
    pts = [(u0, d)]
    for c, h, pr in sorted(piers):
        a, b = max(u0, c - h), min(u1, c + h)
        if a <= u0 + 1e-6:
            pts = [(u0, d), (u0, d + pr)]
        else:
            pts += [(a, d), (a, d + pr)]
        pts.append((b, d + pr))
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
    dentils(path, side)


def dentils(path, side, y=ENT0 + 0.615, out=0.095, size=0.075, pitch=0.125):
    """A row of small square blocks under the cornice, along each straight of the wall."""
    mv = M_("marble", "vc")
    for (ax, az), (bx, bz) in zip(path, path[1:]):
        a, b = V(ax, 0, az), V(bx, 0, bz)
        ln = (b - a).length
        if ln < 0.3:
            continue
        t = (b - a) / ln
        n = V(-t.z, 0, t.x) * side
        k = max(1, int((ln + 0.02) / pitch))
        for i in range(k):
            c = a + t * (ln / 2 + (i - (k - 1) / 2) * pitch) + n * (out + 0.02) + UP * (y + 0.035)
            box(mv, frame_at(c, UP.cross(n), UP), size, 0.075, 0.07, skip=("-z", "+y"))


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


def medallion(pl, u, v, r, mat="rosso", d=0.0):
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
    holes = [None, None, arched(-BAYS[2], 0.95, 1.1, 3.75)]
    ub = -BAYS[1]
    west = sx < 0
    open_ = arched(ub, LOG[0], LOG[1], LOG[2]) if west else arched(ub, 1.5, 0.0, 3.6)
    # The wall is cut in three so its long triangles stay in their own bay.
    cuts = [u0, 9.0, 15.0, u1]
    for i, h in enumerate((holes[0], open_, holes[2])):
        outer = rect(cuts[i], 0, cuts[i + 1], SP)
        if h is None:
            flat(st, pl, outer)
        elif h[0][1] == 0.0:  # down to the floor: part of the outline
            outer = [(cuts[i], 0), (cuts[i], SP), (cuts[i + 1], SP), (cuts[i + 1], 0)] + list(reversed(h))
            flat(st, pl, outer)
        else:
            flat(st, pl, outer, [h])
    # The first bay is all marble: a tall book-matched slab over a low one. The last holds a statue.
    u = -BAYS[0]
    panel(pl, u - 1.25, 0.62, u + 1.25, 1.12, "rosso")
    panel(pl, u - 1.25, 1.5, u + 1.25, 6.1, "verde")
    u = -BAYS[2]
    niche(pl, u, 0.95, 1.1, 3.75)
    panel(pl, u - 1.0, 0.5, u + 1.0, 0.845, "rosso")
    panel(pl, u - 1.0, 5.45, u + 1.0, 6.45, "verde")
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
    medallion(pl, ub, 6.12, 0.48, "rosso")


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
    """The window Bacchus and Ariadne stand in: a deep arch in the west wall, a low marble sill, the open sea."""
    h, foot, spring = LOG
    dp = 1.1
    st = M_("stone")
    reveal(st, pl, line, 0, -dp, (u, 2.5))
    m = M_("marble")
    m.face([m.vert(p) for p in (pl.at(u - h, foot, 0.0), pl.at(u + h, foot, 0.0), pl.at(u + h, foot, -dp), pl.at(u - h, foot, -dp))], [(0, 0), (2 * h, 0), (2 * h, dp), (0, dp)], UP)
    ledge(pl, u - h - 0.3, u + h + 0.3, foot - 0.15)
    mv = M_("marble", "vc")
    arc_run(mv, pl, u, spring, h, ARCHIVOLT, n=48)
    for s in (-1, 1):
        q = [Station(pl.at(u + s * h, foot + 0.01 + (spring - foot - 0.01) * i / 8), pl.n, pl.u * s) for i in range(9)]
        sweep(mv, q, ARCHIVOLT)
        # The impost the arch springs from, carried through the thickness of the wall.
        box(mv, pl.frame(u + s * (h - 0.036), spring, -dp / 2 + 0.03), 0.07, 0.12, dp + 0.06)
        # Sunk panels in the jambs.
        P2 = Plane(pl.at(u + s * h, 0, 0), pl.n, pl.u * -s)
        rect_run(mv, P2, -dp + 0.25, foot + 0.35, -0.25, spring - 0.35, [(0.0, 0.0), (0.02, 0.012), (0.02, 0.035), (0.0, 0.05)])
    keystone(pl, u, spring + h)
    # Two gilt rests hold the painting's foot on the sill (its place: src/content/rooms/temple.ts).
    g = M_("gilt", "vc")
    for x in (-0.62, 0.62):
        box(g, pl.frame(BACCHUS + x, foot + 0.012, 0.03), 0.08, 0.024, 0.22)
        box(g, pl.frame(BACCHUS + x, foot + 0.045, 0.125), 0.08, 0.09, 0.022)


def keystone(pl, u, v):
    """A scrolled block at the crown of an arch."""
    mv = M_("marble", "vc")
    pts = [(0.0, 0.0), (0.12, 0.0), (0.15, 0.05), (0.13, 0.12), (0.15, 0.2), (0.2, 0.28), (0.2, 0.34), (0.0, 0.34)]
    for (o0, y0), (o1, y1) in zip(pts, pts[1:]):
        w0, w1 = 0.1 + 0.12 * y0, 0.1 + 0.12 * y1
        mv.face([mv.vert(pl.at(u - w0, v + y0 - 0.02, o0)), mv.vert(pl.at(u + w0, v + y0 - 0.02, o0)), mv.vert(pl.at(u + w1, v + y1 - 0.02, o1)), mv.vert(pl.at(u - w1, v + y1 - 0.02, o1))], [(0, 0)] * 4, pl.n * (y1 - y0) - UP * (o1 - o0))
    for s in (-1, 1):
        mv.face([mv.vert(pl.at(u + s * (0.1 + 0.12 * y), v + y - 0.02, o)) for o, y in pts], [(0, 0)] * len(pts), pl.u * s)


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
    box(mm, pl.frame(u, 0.06, 0.3), 3.7, 0.12, 0.85)
    P2 = Plane(pl.at(u, 0, 0.29), pl.u, pl.n)
    for x in (-0.8, 0.0, 0.8):
        panel(P2, x - 0.3, 0.26, x + 0.3, 0.74, "rosso")
    # The rod and the curtains.
    g = M_("gilt", "vc")
    y, d = 4.12, 0.3
    tube(g, [pl.at(u - 1.86, y, d), pl.at(u + 1.86, y, d)], 0.022, sides=10)
    for s in (-1, 1):
        c = pl.at(u + s * 1.89, y, d)
        lathe(g, [(0.0, -0.05), (0.03, -0.04), (0.05, 0.0), (0.03, 0.04), (0.0, 0.06)], T(c.x, c.y, c.z), sides=12)
        tube(g, [pl.at(u + s * 1.82, y, d), pl.at(u + s * 1.82, y, 0)], 0.018, sides=8)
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
            inner = 1.14 + (1.56 - 1.14) * (k ** 2.1)
            sag = 0.0
        else:
            k = (f - tie) / (1 - tie)
            inner = 1.56 - 0.14 * math.sin(min(1.0, k * 1.5) * math.pi / 2)
            sag = 0.0
        outer = 1.8
        for i in range(nx + 1):
            q = i / nx
            x = inner + (outer - inner) * q
            wdt = outer - inner
            folds = 7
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
    for k in range(7):
        x = 1.17 + (1.78 - 1.17) * k / 6
        c = pl.at(u + s * x, y - 0.012, d)
        st = [Station(c + (UP * math.cos(a) + pl.n * math.sin(a)) * 0.034, UP * math.cos(a) + pl.n * math.sin(a), pl.u) for a in (2 * math.pi * i / 12 for i in range(12))]
        sweep(g, st, [(-0.005, -0.005), (0.005, -0.005), (0.005, 0.005), (-0.005, 0.005)], closed_profile=True, closed_path=True)
    yt = y - 0.03 - H * tie
    pts = [pl.at(u + s * (1.52 + 0.3 * k / 8), yt + 0.07 * math.cos(math.pi * k / 8), d + 0.13 * math.sin(math.pi * (0.25 + 0.75 * k / 8))) for k in range(9)]
    tube(g, pts, 0.016, sides=8)


def statues():
    """Two standing figures in the nave's niches, before the crossing (scans: see README, credits)."""
    for name, sx, b, h, turn, ped in (
        ("DancingGirl", -1, 2, 2.25, 0.12, 0.16),
        ("Maria", 1, 2, 2.3, -0.1, 0.16),
    ):
        pl = Plane((sx * A, 0, 0), (0, 0, -1), (-sx, 0, 0))
        u = -BAYS[b]
        c = pl.at(u, 1.1, -0.36)
        lathe(M_("marble", "vc"), [(0.0, 0.0), (0.5, 0.0), (0.5, 0.05), (0.47, 0.07), (0.46, ped - 0.03), (0.44, ped), (0.0, ped)], T(c.x, c.y, c.z), sides=48, smooth=False)
        statue(name, c + UP * ped, pl.n, h, turn)


def statue(name, foot, n, height, turn):
    src = STATUES[name]
    v = src["v"].copy()
    lo, hi = v.min(0), v.max(0)
    k = height / (hi[1] - lo[1])
    v = (v - np.array([(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2])) * k
    # Deep figures are kept clear of the niche's back.
    v[:, 2] += max(0.0, (hi[2] - lo[2]) * k / 2 - 0.5)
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
    for name in ("DancingGirl", "Maria"):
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
        run(M_("marble", "vc"), wall_path(pl, 0, 3, []), [(a * 0.6, b * 0.6) for a, b in CORN[0:]], side_of(pl), 3.2 - 0.96 * 0.6, caps=True)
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
        panel(pl, s * 3.2 - 0.75, 0.62, s * 3.2 + 0.75, 1.12, "rosso")
        panel(pl, s * 3.2 - 0.75, 1.5, s * 3.2 + 0.75, 6.1, "verde")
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
        panel(pl, u - 1.25, 0.9, u + 1.25, 1.55, "rosso")
        panel(pl, u - 1.25, 1.95, u + 1.25, 6.1, "verde")
        entablature(wall_path(pl, A, AX, [(A + 0.275, 0.275, RIB), (AX - 0.3, 0.3, RIB)]), side_of(pl))
        run(M_("marble", "vc"), wall_path(pl, A + 0.55, AX - 0.6, []), BASE, side_of(pl))
    v = Barrel((sx * A, SP, CZ), (sx, 0, 0), (0, 0, 1), A)
    arc, L = math.pi * A, AX - A
    vault(v, L, [(arc * a0, 1.15, arc * a1, L - 1.2, "sky", None) for a0, a1 in ((0.12, 0.32), (0.39, 0.61), (0.68, 0.88))])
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
    box(b, T(AX + 0.1, -0.05, CZ), 0.56, 0.2, 4.2)
    rect_run(M_("marble", "vc"), Plane((AX - 0.12, 0, CZ), (0, 0, 1), (-1, 0, 0)), -1.8, 0.14, 1.8, 0.24, BEAD)
    # A low kerb between the marble and the grass.
    box(b, T(x + 0.1, 0.0, CZ), 0.26, 0.16, abs(ZN - Z1))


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
        el = math.radians(28)
        nr = (d * math.cos(el) + UP * math.sin(el))
        c = V(0, SP, CZ) + nr * (R - 0.02)
        up = (UP * math.cos(el) - d * math.sin(el)).normalized()
        P = Plane(c, UP.cross(d).normalized(), -nr)
        P.at = (lambda c=c, uu=P.u, up=up, nn=-nr: (lambda u, v, dd=0.0: c + uu * u + up * v + nn * dd))()
        disc_ = [(0.9 * math.cos(2 * math.pi * i / 40), 0.9 * math.sin(2 * math.pi * i / 40)) for i in range(40)]
        fr_ = M_("fresco")
        cu, cv = 0.125 + 0.25 * q, 0.25
        fr_.face([fr_.vert(P.at(*p, 0.17)) for p in disc_], [(cu + p[0] / 0.93 * 0.125 * TURN, cv + p[1] / 0.93 * 0.25) for p in disc_], P.n)
        ring_st = [Station(c + (P.u * math.cos(t) + up * math.sin(t)) * 0.9 - nr * 0.13, -nr, P.u * math.cos(t) + up * math.sin(t)) for t in (2 * math.pi * i / 48 for i in range(48))]
        sweep(M_("marble", "vc"), ring_st, [(o * 1.3, w * 1.3) for o, w in FRAME], closed_path=True)
        sweep(M_("gilt", "vc"), [Station(c + (P.u * math.cos(t) + up * math.sin(t)) * 0.885 - nr * 0.17, -nr, P.u * math.cos(t) + up * math.sin(t)) for t in (2 * math.pi * i / 48 for i in range(48))], [(0.0, 0.0), (0.02, 0.006), (0.02, 0.024), (0.0, 0.03)], closed_path=True)
    # The ring, the drum with its windows, the cornice under the open sky.
    yr = SP + A
    ring = lambda r, prof, y, mm: sweep(mm, [Station(V(r * math.cos(a), y, CZ + r * math.sin(a)), V(-math.cos(a), 0, -math.sin(a)), UP) for a in (2 * math.pi * i / 72 for i in range(72))], prof, closed_path=True)  # noqa: E731
    mv = M_("marble", "vc")
    ring(A, [(a, b - 0.58) for a, b in CORN], yr - 0.1, mv)
    ring(A, [(0.1, 0.06), (0.118, 0.07), (0.118, 0.095), (0.1, 0.105)], yr - 0.1, M_("gilt", "vc"))
    y0, y1 = yr + 0.25, yr + 3.4
    nw = 8
    seg = 72
    w0, w1 = y0 + 0.45, y1 - 0.4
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
        a = 2 * math.pi * (q + 0.5) / nw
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
        run(M_("marble", "vc"), wall_path(pl, -z0, -z1, []), BASE, side_of(pl), caps=True)
        run(M_("marble", "vc"), wall_path(pl, -z0, -z1, []), [(a * 0.55, (b - 0.58) * 0.8) for a, b in CORN], side_of(pl), cy - 0.29, caps=True)
        n = 3
        for k in range(n):
            w = (L - 0.4) / n
            a = -z0 + 0.2 + w * k
            panel(pl, a + 0.2, 0.55, a + w - 0.2, 1.1, "rosso" if k % 2 == 0 else "verde")
    # Step back from the archway's edge to the vault.
    pl = Plane((0, 0, z0), (1, 0, 0), (0, 0, -1))
    r = c - 0.12
    ring = arched(0, c, 0, cy, 48)
    flat(st, pl, ring + list(reversed(arched(0, r, 0, cy, 48))))
    v = Barrel((0, cy, z0), (0, 0, -1), (1, 0, 0), c)
    arc = math.pi * c
    vault(v, L, [(arc * a0, 0.55, arc * a1, L - 0.55, "sky", None) for a0, a1 in ((0.07, 0.31), (0.38, 0.62), (0.69, 0.93))])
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
    panel(P2, -w / 2 + 0.17, 0.17, w / 2 - 0.17, nt["y"] - 0.24, "rosso")


def nave_vault(v):
    """Three bays between broad ribs: Raphael's wedding feast and council of the gods, and a carved flower between."""
    arc = math.pi * A
    L = Z0 - Z1 - 0.55
    ribs = ((5.2, 6.8), (11.2, 12.8))
    mids = [2.6, 9.0, 15.3]
    half, deep = 3.55, 1.52
    fields = []
    for t, uv in ((mids[0], (0.5, 0.5, 1.0, 1.0)), (mids[2], (0.0, 0.5, 0.5, 1.0))):
        # Upright to a visitor walking in: its foot toward the crossing.
        fields.append((arc / 2 - half, t - deep, arc / 2 + half, t + deep, "fresco", (uv[2], uv[3], uv[0], uv[1]) if FLIP else (uv[0], uv[3], uv[2], uv[1])))
    for t in mids:
        for a0, a1 in ((0.09, 0.205), (0.795, 0.91)):
            fields.append((arc * a0, t - deep, arc * a1, t + deep, "sky", None))
    vault(v, L, fields, [(arc / 2, mids[1], 1.55)], ribs=ribs)
    for a, b in ribs:
        band(v, a, b)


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
nave_vault(nv)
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
    "niche": (0.72, 0.68, 0.6),
    "sky": (0.6, 0.64, 0.66),
    "azure": (0.4, 0.47, 0.54),
    "fresco": (0.6, 0.55, 0.48),
    "meander": (0.72, 0.66, 0.55),
    "marble": (0.9, 0.87, 0.81),
    "frieze": (0.8, 0.76, 0.68),
    "rosso": (0.45, 0.36, 0.34),
    "verde": (0.3, 0.35, 0.31),
    "gilt": (0.8, 0.6, 0.28),
    "floor": (0.76, 0.73, 0.68),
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
    ld.color = (1.0, 0.9, 0.76)
    o = bpy.data.objects.new("sun", ld)
    o.rotation_euler = Vector(TB.to_blender(SUN_DIR)).to_track_quat("Z", "Y").to_euler()
    sc.collection.objects.link(o)

    # Two shafts of the same sun into the nave, through the loggia's arch and the round window over the door
    # (each its own lamp: the high sun of the dome would never reach in there).
    for name, through, to, half, energy in (
        ("loggia", V(-5.3, 3.4, -11.9), V(1.2, 0.0, -13.4), 8.0, 26000),
        ("oculus", V(0, SP + 2.15, Z0 + 0.3), V(1.9, 0.0, -12.0), 5.6, 30000),
    ):
        d = (through - to).normalized()
        sp = bpy.data.lights.new(name, "SPOT")
        sp.energy = energy
        sp.color = (1.0, 0.88, 0.7)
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
    k = min(n, 64)
    dist, idx = cKDTree(P).query(P, k=k, workers=-1)
    agree = np.clip(np.einsum("ijk,ik->ij", N[idx], N), 0, 1)
    lum = rgb.max(axis=1)
    chroma = rgb / np.maximum(lum, 1e-5)[:, None]
    wl = np.exp(-((dist / (0.3 if o.name in ("vc:niche", "vc:stone") else 0.08)) ** 2)) * agree ** 12 + 1e-6 * (dist < 1e-6)
    wc = np.exp(-((dist / 0.7) ** 2)) * (0.05 + agree ** 2) * lum[idx]
    lum = (wl * lum[idx]).sum(1) / wl.sum(1)
    chroma = (wc[..., None] * chroma[idx]).sum(1) / np.maximum(wc.sum(1), 1e-9)[:, None]
    chroma /= np.maximum(chroma.max(axis=1), 1e-5)[:, None]
    return lum[:, None] * chroma


def statue_light(o, name, rng):
    """
    A statue's own light, drawn on its scan's texture sheet with the scan's fine relief in it, so a fold
    or an eyelid falls into shade as carved: public/models/temple/<name>_light.jpg.
    """
    size = max(512, RES // 4)
    mat = o.active_material
    nt = mat.node_tree
    nm = nt.nodes.new("ShaderNodeNormalMap")
    tx = nt.nodes.new("ShaderNodeTexImage")
    tx.image = bpy.data.images.load(os.path.abspath(os.path.join(OUT, f"{name}_n.jpg")))
    tx.image.colorspace_settings.name = "Non-Color"
    nm.uv_map = "UVMap"
    nt.links.new(tx.outputs["Color"], nm.inputs["Color"])
    nt.links.new(nm.outputs["Normal"], nt.nodes["Principled BSDF"].inputs["Normal"])
    image = bpy.data.images.new(name, size, size, float_buffer=True, alpha=False)
    tgt = nt.nodes.new("ShaderNodeTexImage")
    tgt.image = image
    nt.nodes.active = tgt
    sc = bpy.context.scene
    sc.cycles.samples = SAMPLES * 3
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    sc.render.bake.target = "IMAGE_TEXTURES"
    bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"}, use_clear=True, margin=6, uv_layer="UVMap")
    px = np.array(image.pixels[:], dtype=np.float32).reshape(size, size, 4)
    px = TB.denoise(px, size, OUT)[..., :3]
    out = bpy.data.images.new(name + "-out", size, size, alpha=False)
    out.pixels[:] = np.concatenate([TB.srgb(px / rng), np.ones((size, size, 1), np.float32)], axis=2).ravel()
    out.filepath_raw = os.path.abspath(os.path.join(OUT, f"{name}_light.png"))
    out.file_format = "PNG"
    out.save()
    from PIL import Image

    Image.open(out.filepath_raw).convert("RGB").save(os.path.join(OUT, f"{name}_light.jpg"), quality=92, subsampling=0)
    os.remove(out.filepath_raw)
    print(f"  statue light {name} {size}px", flush=True)


def bake():
    sc = bpy.context.scene
    TB.LAYERS = ("r", "g", "b")
    TB.ALBEDO = ALBEDO
    TB.GLTF_NAME = "temple.gltf.json"
    TB.GENERATOR = "scripts/blender/temple.py"
    TB.VC_UV = tuple(k for k in ALBEDO if k.startswith("statue"))
    objs = TB.make_objects(MESHES)
    lm = [o for k, o in objs.items() if k.startswith("lm:")]
    vc = [o for k, o in objs.items() if k.startswith("vc:") and "statue" not in k]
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
    far, near = ndimage.distance_transform_edt(dead, return_indices=True)
    lit = np.median(px[~dead], axis=0) * 0.5
    px = px[near[0], near[1]]
    px[far > RES / 256] = lit  # (beyond that the nearest is some other wall)
    # Colour noise left in narrow strips reads as rust and moss: the hue is averaged over a wider patch than the light.
    lum = px.max(axis=2)
    soft = [ndimage.gaussian_filter(px[..., c], RES / 600) for c in range(3)]
    hue = np.stack(soft, axis=2) / np.maximum(np.max(soft, axis=0), 1e-6)[..., None]
    px = np.where((lum > 1e-4)[..., None], ndimage.median_filter(lum, 3)[..., None] * hue, px)
    print("baking vertices", flush=True)
    sc.cycles.samples = SAMPLES * 20
    TB.bake(vc, "VERTEX_COLORS", "all")
    vcd = {}
    for o in vc:
        a = o.data.color_attributes["bake-all"]
        arr = np.zeros(len(a.data) * 4, np.float32)
        a.data.foreach_get("color", arr)
        rgb = smooth_light(o, arr.reshape(-1, 4)[:, :3])
        for i, ch in enumerate(TB.LAYERS):
            vcd[(o.name, ch)] = rgb[:, i]
    for name in STATUES:
        o = objs[f"vc:statue{name}"]
        for ch in TB.LAYERS:
            vcd[(o.name, ch)] = np.ones(len(o.data.vertices), np.float32)
    lum = px.max(axis=2)
    rng = float(np.percentile(lum[lum > 1e-4], 99.3))
    print(f"range {rng:.3f}, median {float(np.median(lum[lum > 1e-4])):.3f}", flush=True)
    img = bpy.data.images.new("out", RES, RES, alpha=False)
    img.pixels[:] = np.concatenate([TB.srgb(px / rng), np.ones((RES, RES, 1), np.float32)], axis=2).ravel()
    img.filepath_raw = os.path.abspath(os.path.join(OUT, "lightmap.png"))
    img.file_format = "PNG"
    img.save()
    for name in STATUES:
        statue_light(objs[f"vc:statue{name}"], name, rng)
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
