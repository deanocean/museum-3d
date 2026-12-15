"""
Mesh building for the theatre (scripts/blender/theater.py): plain Python on
mathutils, in three.js space (x right, y up, z toward the viewer; north is -z).

Everything is a Mesh: vertices, polygons (n-gons are fine: Blender tessellates
them) and a texture coordinate per polygon corner, in metres, so tiling
textures keep their scale. Vertices are shared inside a smooth surface and
duplicated across a hard edge; Blender's smooth shading then gives the right
normals.

Profiles (sweeps, lathes) are 2D (a, b): a to the right, b up. A closed
profile runs counter-clockwise; an open one runs with its visible side on the
right. Each face is checked against that rule, so its winding (and normal)
always points out of the solid.
"""
import math

from mathutils import Matrix, Vector

UP = Vector((0, 1, 0))


class Mesh:
    def __init__(self, name, mat, mode, **props):
        self.name = name
        self.mat = mat
        self.mode = mode  # 'lm': lightmapped; 'vc': light baked to its vertices
        self.v = []
        self.f = []
        self.uv = []
        self.props = props

    def vert(self, p):
        self.v.append(Vector(p))
        return len(self.v) - 1

    def face(self, ids, uvs, expect=None):
        """A polygon; if expect (a 3D direction) is given, wound so its normal points that way."""
        if expect is not None:
            n = newell([self.v[i] for i in ids])
            if n.dot(expect) < 0:
                ids = list(reversed(ids))
                uvs = list(reversed(uvs))
        self.f.append(tuple(ids))
        self.uv.append(tuple(tuple(u) for u in uvs))

    def extend(self, other, M=None):
        """Copy another mesh in (placed by M)."""
        base = len(self.v)
        if M is None:
            self.v += [p.copy() for p in other.v]
        else:
            self.v += [M @ p for p in other.v]
            if M.determinant() < 0:
                self.f += [tuple(base + i for i in reversed(f)) for f in other.f]
                self.uv += [tuple(reversed(u)) for u in other.uv]
                return
        self.f += [tuple(base + i for i in f) for f in other.f]
        self.uv += list(other.uv)


def newell(pts):
    n = Vector((0, 0, 0))
    for i in range(len(pts)):
        a, b = pts[i], pts[(i + 1) % len(pts)]
        n.x += (a.y - b.y) * (a.z + b.z)
        n.y += (a.z - b.z) * (a.x + b.x)
        n.z += (a.x - b.x) * (a.y + b.y)
    return n


def lengths(pts):
    out = [0.0]
    for a, b in zip(pts, pts[1:]):
        out.append(out[-1] + (b - a).length)
    return out


# ---- frames ---------------------------------------------------------------------------


class Station:
    """A point on a path with the frame its profile is laid out in: p + ex * a + ey * b."""

    __slots__ = ("p", "ex", "ey")

    def __init__(self, p, ex, ey):
        self.p, self.ex, self.ey = Vector(p), Vector(ex).normalized(), Vector(ey).normalized()

    def at(self, a, b):
        return self.p + self.ex * a + self.ey * b


def polyline(points, outward, step=0.4):
    """Stations along a horizontal polyline (three.js points), each segment cut to step;
    outward(p, tangent) gives the horizontal direction a points to."""
    pts = [Vector(p) for p in points]
    out = []
    for i in range(len(pts) - 1):
        a, b = pts[i], pts[i + 1]
        n = max(1, math.ceil((b - a).length / step))
        for k in range(n + (1 if i == len(pts) - 2 else 0)):
            p = a.lerp(b, k / n)
            out.append(Station(p, outward(p, (b - a).normalized()), UP))
    return out


# ---- primitives --------------------------------------------------------------------------


def sweep(m, stations, profile, closed_profile=False, closed_path=False, smooth_profile=False, uv_scale=1.0, caps=False, clip=None):
    """A profile swept along stations. Hard edges at every profile corner unless smooth_profile.
    clip: (index, plane_point, plane_normal): slide that end station's ring along the path to the plane."""
    rings = [[s.at(a, b) for a, b in profile] for s in stations]
    if clip:
        for idx, q, n in clip:
            s0, s1 = (stations[0], stations[1]) if idx == 0 else (stations[-1], stations[-2])
            d = (s1.p - s0.p).normalized()
            ring = rings[0 if idx == 0 else -1]
            for k, p in enumerate(ring):
                den = d.dot(n)
                if abs(den) > 1e-6:
                    ring[k] = p + d * ((q - p).dot(n) / den)
    along = lengths([s.p for s in stations])
    np_ = len(profile)
    segs = list(range(np_ if closed_profile else np_ - 1))
    nstat = len(stations)
    path_pairs = list(range(nstat if closed_path else nstat - 1))
    prof_len = lengths([Vector((a, b, 0)) for a, b in profile] + ([Vector((*profile[0], 0))] if closed_profile else []))

    def expect(i, j):
        a0, b0 = profile[j]
        a1, b1 = profile[(j + 1) % np_]
        s = stations[i]
        return s.ex * (b1 - b0) - s.ey * (a1 - a0)

    if smooth_profile:
        ids = [[m.vert(p) for p in ring] for ring in rings]
        for i in path_pairs:
            i1 = (i + 1) % nstat
            for j in segs:
                j1 = (j + 1) % np_
                uvs = [(along[i] * uv_scale, prof_len[j] * uv_scale), (along[i1 if i1 else nstat - 1] * uv_scale, prof_len[j] * uv_scale), (along[i1 if i1 else nstat - 1] * uv_scale, prof_len[j + 1] * uv_scale), (along[i] * uv_scale, prof_len[j + 1] * uv_scale)]
                m.face([ids[i][j], ids[i1][j], ids[i1][j1], ids[i][j1]], uvs, expect(i, j))
    else:
        for j in segs:
            j1 = (j + 1) % np_
            col0 = [m.vert(r[j]) for r in rings]
            col1 = [m.vert(r[j1]) for r in rings]
            for i in path_pairs:
                i1 = (i + 1) % nstat
                ai, ai1 = along[i], along[i1] if i1 else along[-1]
                uvs = [(ai * uv_scale, prof_len[j] * uv_scale), (ai1 * uv_scale, prof_len[j] * uv_scale), (ai1 * uv_scale, prof_len[j + 1] * uv_scale), (ai * uv_scale, prof_len[j + 1] * uv_scale)]
                m.face([col0[i], col0[i1], col1[i1], col1[i]], uvs, expect(i, j))
    if caps and closed_profile and not closed_path:
        for idx, sign in ((0, -1), (-1, 1)):
            s = stations[idx]
            d = (stations[-1].p - stations[-2].p) if idx == -1 else (stations[1].p - stations[0].p)
            ring = rings[idx]
            ids = [m.vert(p) for p in ring]
            m.face(ids, [(a * uv_scale, b * uv_scale) for a, b in profile], d.normalized() * sign)


def lathe(m, profile, M, sides=16, smooth=True, radius=None, uv_scale=1.0, arc=(0.0, 2 * math.pi)):
    """Turned solid: profile [(r, y)] from the axis at the bottom, out and up, back to the axis.
    radius(r, angle) may vary the radius round the axis (flutes)."""
    full = abs(arc[1] - arc[0] - 2 * math.pi) < 1e-6
    n = sides if full else sides + 1
    angs = [arc[0] + (arc[1] - arc[0]) * k / sides for k in range(n)]
    stations = []
    for t in angs:
        c, s = math.cos(t), math.sin(t)
        stations.append((c, s))
    rot = M.to_3x3()

    def pt(r, y, k):
        c, s = stations[k]
        rr = radius(r, angs[k]) if radius else r
        return M @ Vector((rr * c, y, rr * s))

    np_ = len(profile)
    prof_len = lengths([Vector((r, y, 0)) for r, y in profile])
    groups = [list(range(np_))] if smooth else [[j, j + 1] for j in range(np_ - 1)]
    for g in groups:
        ids = [[m.vert(pt(profile[j][0], profile[j][1], k)) for j in g] for k in range(n)]
        for k in range(n if full else n - 1):
            k1 = (k + 1) % n
            for jj in range(len(g) - 1):
                j = g[jj]
                r0, y0 = profile[j]
                r1, y1 = profile[j + 1]
                if r0 < 1e-6 and r1 < 1e-6:
                    continue
                tm = (angs[k] + (angs[k1] if k1 else angs[k] + (arc[1] - arc[0]) / sides)) / 2
                exp = rot @ Vector(((y1 - y0) * math.cos(tm), -(r1 - r0), (y1 - y0) * math.sin(tm)))
                u0 = angs[k] * max(r0, r1, 0.05) * uv_scale
                u1 = (angs[k] + (arc[1] - arc[0]) / sides) * max(r0, r1, 0.05) * uv_scale
                uvs = [(u0, prof_len[j] * uv_scale), (u1, prof_len[j] * uv_scale), (u1, prof_len[j + 1] * uv_scale), (u0, prof_len[j + 1] * uv_scale)]
                quad = [ids[k][jj], ids[k1][jj], ids[k1][jj + 1], ids[k][jj + 1]]
                if r0 < 1e-6:
                    m.face([quad[0], quad[2], quad[3]], [uvs[0], uvs[2], uvs[3]], exp)
                elif r1 < 1e-6:
                    m.face([quad[0], quad[1], quad[2]], uvs[:3], exp)
                else:
                    m.face(quad, uvs, exp)


def box(m, M, sx, sy, sz, uv_scale=1.0, skip=()):
    """A box of size sx, sy, sz centred on M's origin. skip: faces to leave out ('-x', '+y', ...)."""
    hx, hy, hz = sx / 2, sy / 2, sz / 2
    faces = {
        "+x": ([(hx, -hy, hz), (hx, -hy, -hz), (hx, hy, -hz), (hx, hy, hz)], (1, 0, 0), (2, 1)),
        "-x": ([(-hx, -hy, -hz), (-hx, -hy, hz), (-hx, hy, hz), (-hx, hy, -hz)], (-1, 0, 0), (2, 1)),
        "+y": ([(-hx, hy, hz), (hx, hy, hz), (hx, hy, -hz), (-hx, hy, -hz)], (0, 1, 0), (0, 2)),
        "-y": ([(-hx, -hy, -hz), (hx, -hy, -hz), (hx, -hy, hz), (-hx, -hy, hz)], (0, -1, 0), (0, 2)),
        "+z": ([(-hx, -hy, hz), (hx, -hy, hz), (hx, hy, hz), (-hx, hy, hz)], (0, 0, 1), (0, 1)),
        "-z": ([(hx, -hy, -hz), (-hx, -hy, -hz), (-hx, hy, -hz), (hx, hy, -hz)], (0, 0, -1), (0, 1)),
    }
    rot = M.to_3x3()
    for key, (corners, n, (ua, va)) in faces.items():
        if key in skip:
            continue
        ids = [m.vert(M @ Vector(c)) for c in corners]
        uvs = [(c[ua] * uv_scale, c[va] * uv_scale) for c in corners]
        m.face(ids, uvs, rot @ Vector(n))


def quad(m, pts, expect, uv_axes=None, uv_scale=1.0):
    pts = [Vector(p) for p in pts]
    if uv_axes is None:
        n = Vector(expect)
        ax = max(range(3), key=lambda k: abs(n[k]))
        uv_axes = [(2, 1), (0, 2), (0, 1)][ax]
    ids = [m.vert(p) for p in pts]
    m.face(ids, [(p[uv_axes[0]] * uv_scale, p[uv_axes[1]] * uv_scale) for p in pts], Vector(expect))


def tube(m, pts, r, sides=8, r1=None):
    """A round tube along 3D points (radius r, tapering to r1), smooth, open ends."""
    pts = [Vector(p) for p in pts]
    r1 = r if r1 is None else r1
    stations = []
    prev = None
    for i, p in enumerate(pts):
        d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        ref = prev if prev is not None else (UP if abs(d.dot(UP)) < 0.9 else Vector((1, 0, 0)))
        ex = d.cross(ref).cross(d).normalized()
        prev = ex
        ey = d.cross(ex).normalized()
        stations.append((p, ex, ey, r + (r1 - r) * i / max(1, len(pts) - 1)))
    rings = []
    for p, ex, ey, rr in stations:
        rings.append([m.vert(p + (ex * math.cos(t) + ey * math.sin(t)) * rr) for t in (2 * math.pi * k / sides for k in range(sides))])
    al = lengths(pts)
    for i in range(len(pts) - 1):
        for k in range(sides):
            k1 = (k + 1) % sides
            p, ex, ey, _ = stations[i]
            t = 2 * math.pi * (k + 0.5) / sides
            exp = ex * math.cos(t) + ey * math.sin(t)
            m.face([rings[i][k], rings[i + 1][k], rings[i + 1][k1], rings[i][k1]], [(k / sides, al[i]), (k / sides, al[i + 1]), ((k + 1) / sides, al[i + 1]), ((k + 1) / sides, al[i])], exp)


def T(x, y, z):
    return Matrix.Translation((x, y, z))


def Ry(a):
    return Matrix.Rotation(a, 4, "Y")


def Rx(a):
    return Matrix.Rotation(a, 4, "X")


def Rz(a):
    return Matrix.Rotation(a, 4, "Z")


def S(x, y=None, z=None):
    y = x if y is None else y
    z = x if z is None else z
    return Matrix.Diagonal((x, y, z, 1))


def frame_at(p, ex, ey):
    """Matrix placing local x along ex, y along ey (z = ex x ey) at p."""
    ex, ey = Vector(ex).normalized(), Vector(ey).normalized()
    ez = ex.cross(ey)
    M = Matrix((ex, ey, ez)).transposed().to_4x4()
    M.translation = Vector(p)
    return M
