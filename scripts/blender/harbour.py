"""
The harbour outside the lobby's west door, the way into the garden of light:
modelled and lit in Blender.

  npx esbuild scripts/harbour-spec.ts --bundle --platform=node --log-level=warning | node
  /opt/bpyenv/bin/python scripts/blender/harbour.py -- [lightmap_px] [samples]
  (HARBOUR_ROSES=0 keeps the rose sheet there is; HARBOUR_DRY=1 stops before the bake)

Reads bake/input/harbour.json (src/content/rooms/harbour.ts) and, for the willows,
reeds and lilies, the garden's own model (public/models/garden/garden.gltf.json).
Writes public/models/harbour/:

  harbour.gltf.json  baked:*   quay, stone, wall and banks, second UV set on one lightmap
                     live:*    the arch and the cards of roses (COLOR_0: shade)
                     plant:*   two willows, a reed clump, a lily pad and flower, at the origin
  lightmap.png       sky, low sun and the lobby's light through the door (8-bit sRGB / range)
  roses.png          four sprays of climbing rose, rendered from modelled blooms and leaves
  meta.json          the lightmap's range

Room-local three.js coordinates (x right, y up, -z out over the water) go to
Blender's through B(); the exporter turns them back.
"""
import base64
import json
import math
import os
import random
import struct
import sys

import bpy  # before bmesh and mathutils: it brings them
import bmesh
import numpy as np
from mathutils import Matrix, Vector, noise

args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
RES = int(args[0]) if args else 2048
SAMPLES = int(args[1]) if len(args) > 1 else 96
H = json.load(open(os.path.join("bake", "input", "harbour.json")))
OUT = os.path.join("public", "models", "harbour")
GARDEN = os.path.join("public", "models", "garden", "garden.gltf.json")
os.makedirs(OUT, exist_ok=True)
rng = random.Random(1872)
WATER, QUAY = H["waterY"], H["quayY"]
BED = WATER - 0.9


def B(x, y, z):
    return Vector((x, -z, y))


def fresh():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    s.cycles.device = "CPU"
    s.view_settings.view_transform = "Standard"
    return s


def collection(name):
    c = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(c)
    return c


def flat(name, rgb, rough=1.0, vertex=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*rgb, 1)
    b.inputs["Roughness"].default_value = rough
    if vertex:
        a = m.node_tree.nodes.new("ShaderNodeVertexColor")
        a.layer_name = vertex
        m.node_tree.links.new(a.outputs["Color"], b.inputs["Base Color"])
    return m


# ---- the roses: four sprays, rendered from real geometry -----------------------------------
def petal_mesh(bm, col, centre, axis, spin, open_, size, tint):
    """One cupped petal of a rose: a patch curling out from the bloom's heart, its lip rolled back."""
    q = axis.to_track_quat("Z", "Y").to_matrix() @ Matrix.Rotation(spin, 3, "Z")
    n = 6
    grid = []
    for i in range(n + 1):
        v = i / n
        row = []
        for j in range(n + 1):
            u = j / n * 2 - 1
            wide = size * (0.35 + 0.75 * math.sin(min(1, v * 1.15) * math.pi * 0.55)) * (1 - 0.35 * max(0, v - 0.8) / 0.2 * abs(u))
            tilt = open_ * (0.35 + 0.65 * v)
            r = size * 0.12 + size * v * math.sin(tilt)
            z = size * v * math.cos(tilt) - size * 0.22 * max(0, v - 0.72) ** 1.2 * open_ * 2
            a = u * wide / (r + size * 0.55)
            p = Vector((math.cos(a) * r, math.sin(a) * (r + size * 0.4), z))
            row.append(bm.verts.new(centre + q @ p))
        grid.append(row)
    for i in range(n):
        for j in range(n):
            f = bm.faces.new([grid[i][j], grid[i][j + 1], grid[i + 1][j + 1], grid[i + 1][j]])
            f.smooth = True
            for loop, vv in zip(f.loops, (i, i, i + 1, i + 1)):
                k = vv / n
                loop[col] = tuple(tint[c] * (0.72 + 0.28 * k) + (0.10 * (1 - k) if c == 0 else 0) for c in range(3)) + (1,)


def bloom(bm, col, centre, axis, size, r):
    base = r.choice([(0.86, 0.50, 0.52), (0.90, 0.62, 0.60), (0.93, 0.76, 0.70), (0.80, 0.38, 0.42)])
    spin = r.uniform(0, 6.28)
    for ring, (count, open_, s) in enumerate([(3, 0.18, 0.62), (4, 0.42, 0.78), (5, 0.75, 0.92), (6, 1.12, 1.0)]):
        for k in range(count):
            t = tuple(min(1, c * (0.9 + 0.05 * ring) * r.uniform(0.95, 1.05)) for c in base)
            petal_mesh(bm, col, centre, axis, spin + ring * 0.7 + k * 6.283 / count, open_ * r.uniform(0.9, 1.1), size * s, t)


def leaflet(bm, col, root, d, up, length, tint):
    side = d.cross(up).normalized()
    n = 5
    rows = []
    for i in range(n + 1):
        t = i / n
        w = length * 0.33 * math.sin(math.pi * min(1, t ** 0.75)) + 0.0004
        mid = root + d * length * t - up * length * 0.22 * t * t
        rows.append([bm.verts.new(mid - side * w + up * w * 0.35), bm.verts.new(mid), bm.verts.new(mid + side * w + up * w * 0.35)])
    for i in range(n):
        for j in range(2):
            f = bm.faces.new([rows[i][j], rows[i][j + 1], rows[i + 1][j + 1], rows[i + 1][j]])
            f.smooth = True
            for loop in f.loops:
                loop[col] = (*tint, 1)


def leaf(bm, col, root, d, up, size, r):
    """A rose leaf: five leaflets on a stalk."""
    g = r.random()
    tint = (0.045 + 0.075 * g, 0.115 + 0.12 * g, 0.03 + 0.03 * g)
    if r.random() < 0.10:
        tint = (0.20, 0.13, 0.06)
    side = d.cross(up).normalized()
    leaflet(bm, col, root + d * size * 0.9, d, up, size * 0.75, tint)
    for t in (0.45, 0.8):
        for s in (-1, 1):
            leaflet(bm, col, root + d * size * t, (d * 0.55 + side * s).normalized(), up, size * 0.6, tint)


def rose_sheet():
    s = fresh()
    r = random.Random(1880)
    bm = bmesh.new()
    col = bm.loops.layers.color.new("Col")
    # Tiles (2 x 2, each 1 m): leaves with three blooms; leaves alone; a cluster in bloom; a hanging spray.
    for tile in range(4):
        ox, oy = tile % 2, tile // 2
        def spread(k):
            while True:
                x, y = r.uniform(-0.44, 0.44), r.uniform(-0.44, 0.44)
                if tile == 3:
                    x *= 0.42 * (1 - 0.5 * (0.44 - y) / 0.88)
                # A ragged, lobed outline rather than a disc.
                a = math.atan2(y, x)
                lim = 0.34 + 0.07 * math.sin(3 * a + tile) + 0.04 * math.sin(7 * a + 2 * tile)
                if tile == 3 or math.hypot(x, y) < lim:
                    return Vector((ox + 0.5 + x, oy + 0.5 + y, r.uniform(-0.1, 0.06)))
        for k in range((150, 190, 120, 105)[tile]):
            p = spread(k)
            a = r.uniform(0, 6.283)
            d = Vector((math.cos(a), math.sin(a) - (0.6 if tile == 3 else 0.25), r.uniform(-0.2, 0.35))).normalized()
            up = Vector((r.uniform(-0.4, 0.4), r.uniform(-0.1, 0.6), 1)).normalized()
            leaf(bm, col, p, d, up, r.uniform(0.045, 0.075), r)
        for k in range((5, 0, 12, 7)[tile]):
            p = spread(k)
            p.z = 0.09 + 0.02 * r.random()
            ax = Vector((r.uniform(-0.6, 0.6), r.uniform(-0.5, 0.5), 1)).normalized()
            bloom(bm, col, p, ax, r.uniform(0.045, 0.068), r)
    me = bpy.data.meshes.new("roses")
    bm.to_mesh(me)
    ob = bpy.data.objects.new("roses", me)
    s.collection.objects.link(ob)
    m = flat("rose", (1, 1, 1), 0.75, vertex="Col")
    m.use_backface_culling = False
    ob.data.materials.append(m)
    w = bpy.data.worlds.new("w")
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (1, 1, 1, 1)
    w.node_tree.nodes["Background"].inputs[1].default_value = 0.85
    s.world = w
    ld = bpy.data.lights.new("k", "SUN")
    ld.energy = 1.3
    ld.angle = 0.6
    lo = bpy.data.objects.new("k", ld)
    lo.rotation_euler = Vector((0.2, -0.75, -0.7)).to_track_quat("-Z", "Y").to_euler()
    s.collection.objects.link(lo)
    cd = bpy.data.cameras.new("c")
    cd.type = "ORTHO"
    cd.ortho_scale = 2
    co = bpy.data.objects.new("c", cd)
    co.location = (1, 1, 3)
    s.collection.objects.link(co)
    s.camera = co
    s.render.film_transparent = True
    s.render.resolution_x = s.render.resolution_y = 1024
    s.cycles.samples = 48
    s.cycles.use_denoising = False
    s.render.image_settings.file_format = "PNG"
    s.render.image_settings.color_mode = "RGBA"
    path = os.path.abspath(os.path.join(OUT, "roses.png"))
    s.render.filepath = path
    bpy.ops.render.render(write_still=True)
    # Colour bled outward under the clear pixels, so no edge goes dark or pale when the sheet is scaled down.
    from PIL import Image
    from scipy import ndimage as nd
    im = np.asarray(Image.open(path)).copy()
    solid = im[..., 3] > 200
    idx = nd.distance_transform_edt(~solid, return_distances=False, return_indices=True)
    im[..., :3] = im[..., :3][idx[0], idx[1]]
    Image.fromarray(im, "RGBA").save(path)
    print("roses.png", round(float(solid.mean()), 3), flush=True)


if os.environ.get("HARBOUR_ROSES", "1") != "0" or not os.path.exists(os.path.join(OUT, "roses.png")):
    rose_sheet()

# ---- the harbour -----------------------------------------------------------------------------
scene = fresh()
BAKED, LIVE, PLANTS, CASTERS = (collection(n) for n in ("baked", "live", "plants", "casters"))

# Where each board of the weathered planks scan lies across it (u from, to), its seams left out.
BOARDS = [(130, 340), (354, 570), (586, 799), (815, 1024), (1040, 1256), (1271, 1486), (1501, 1718), (1734, 1942)]


class Builder:
    """Boxes, sweeps and turned pieces in one mesh, UVs in metres (or a board of the planks scan)."""

    def __init__(self, name):
        self.name = name
        self.bm = bmesh.new()
        self.uv = self.bm.loops.layers.uv.new("UVMap")

    def box(self, m, sx, sy, sz, bevel=0.0, board=False):
        """Length along the box's own x. Bevelled along every edge, so edges catch the light."""
        t = bmesh.new()
        bmesh.ops.create_cube(t, size=1)
        for v in t.verts:
            v.co = Vector((v.co.x * sx, v.co.y * sy, v.co.z * sz))
        if bevel:
            bmesh.ops.bevel(t, geom=list(t.edges), offset=bevel, segments=2, affect="EDGES", profile=0.6)
        b = rng.choice(BOARDS)
        off = (rng.random() * 3, rng.random() * 3)
        t.normal_update()
        vs = {}
        for v in t.verts:
            vs[v] = self.bm.verts.new(m @ v.co)
        for f in t.faces:
            g = self.bm.faces.new([vs[v] for v in f.verts])
            g.smooth = bevel > 0 and f.calc_area() < 4 * bevel * max(sx, sy, sz)
            n = f.normal
            for loop, v in zip(g.loops, f.verts):
                c = v.co
                across = c.y / sy if abs(n.z) >= max(abs(n.x), abs(n.y)) else c.z / sz * min(1, sz / sy)
                if board:
                    loop[self.uv].uv = ((b[0] + (b[1] - b[0]) * (0.5 + across)) / 2048, c.x / 2.0 + off[0])
                elif abs(n.z) >= max(abs(n.x), abs(n.y)):
                    loop[self.uv].uv = (c.x + off[0], c.y + off[1])
                elif abs(n.y) >= abs(n.x):
                    loop[self.uv].uv = (c.x + off[0], c.z + off[1])
                else:
                    loop[self.uv].uv = (c.y + off[0], c.z + off[1])
        t.free()

    def at(self, x, y, z, sx, sy, sz, **kw):
        """A box by its centre and size in room axes (x, y up, z)."""
        self.box(Matrix.Translation(B(x, y, z)), sx, sz, sy, **kw)

    def lathe(self, x, z, profile, sides=20, board=False):
        """Turned about a vertical axis: profile [(radius, y)]."""
        rings = [[self.bm.verts.new(B(x + math.cos(a) * r, y, z + math.sin(a) * r)) for a in np.linspace(0, 2 * math.pi, sides, endpoint=False)] for r, y in profile]
        b = rng.choice(BOARDS)
        for k in range(len(rings) - 1):
            for i in range(sides):
                j = (i + 1) % sides
                f = self.bm.faces.new([rings[k][i], rings[k][j], rings[k + 1][j], rings[k + 1][i]])
                f.smooth = True
                for loop, (a, y) in zip(f.loops, ((i, profile[k][1]), (i + 1, profile[k][1]), (i + 1, profile[k + 1][1]), (i, profile[k + 1][1]))):
                    u = a / sides
                    loop[self.uv].uv = ((b[0] + (b[1] - b[0]) * abs(2 * (u % 1) - 1)) / 2048, y / 2) if board else (u * 6.283 * profile[k][0], y)
        self.bm.faces.new(rings[-1])

    def sweep(self, pts, radius, sides=8, closed=False):
        """A round rod or rope along room-local points."""
        P = [B(*p) for p in pts]
        n = len(P)
        rings = []
        for i, p in enumerate(P):
            d = (P[(i + 1) % n] - P[i - 1]) if closed else (P[min(i + 1, n - 1)] - P[max(i - 1, 0)])
            q = d.normalized().to_track_quat("Z", "Y").to_matrix()
            rings.append([self.bm.verts.new(p + q @ Vector((math.cos(a) * radius, math.sin(a) * radius, 0))) for a in np.linspace(0, 2 * math.pi, sides, endpoint=False)])
        run = 0.0
        for k in range(n if closed else n - 1):
            k2 = (k + 1) % n
            step = (P[k2] - P[k]).length
            for i in range(sides):
                j = (i + 1) % sides
                f = self.bm.faces.new([rings[k][i], rings[k][j], rings[k2][j], rings[k2][i]])
                f.smooth = True
                for loop, (a, v) in zip(f.loops, ((i, run), (i + 1, run), (i + 1, run + step), (i, run + step))):
                    loop[self.uv].uv = (a / sides, v * 8)
            run += step

    def moulding(self, profile, x0, x1, y, returns=True):
        """A moulding along the wall (its face at z = 0): profile [(out, up)] from its foot, run from x0 to x1."""
        prof = [(o, y + u) for o, u in profile]
        ends = []
        for x, s in ((x0, -1), (x1, 1)):
            ends.append([self.bm.verts.new(B(x + (s * o if returns else 0), v, -o)) for o, v in prof])
        length = 0.0
        for i in range(len(prof) - 1):
            step = math.hypot(prof[i + 1][0] - prof[i][0], prof[i + 1][1] - prof[i][1])
            f = self.bm.faces.new([ends[0][i], ends[1][i], ends[1][i + 1], ends[0][i + 1]])
            for loop, (u, v) in zip(f.loops, ((x0, length), (x1, length), (x1, length + step), (x0, length + step))):
                loop[self.uv].uv = (u, v)
            if returns:
                for e, x in zip(ends, (x0, x1)):
                    back0 = self.bm.verts.new(B(x, prof[i][1], 0))
                    back1 = self.bm.verts.new(B(x, prof[i + 1][1], 0))
                    f = self.bm.faces.new([e[i], e[i + 1], back1, back0])
                    for loop in f.loops:
                        loop[self.uv].uv = (length, 0)
            length += step

    def finish(self, coll, props=None):
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        me = bpy.data.meshes.new(self.name)
        self.bm.to_mesh(me)
        self.bm.free()
        ob = bpy.data.objects.new(self.name, me)
        coll.objects.link(ob)
        for k, v in (props or {}).items():
            ob[k] = v
        return ob


# The quay: old boards laid out from the wall toward the water, on beams and piles, a timber kerb along the edge.
Q = H["quay"]
planks = Builder("baked:planks")
x = Q["x0"]
while x < Q["x1"] - 0.05:
    w = min(rng.uniform(0.155, 0.2), Q["x1"] - x)
    cuts = [Q["z1"] - 0.004, Q["z0"] + 0.05]
    if rng.random() < 0.55:
        cuts.insert(1, rng.uniform(Q["z0"] + 0.7, Q["z1"] - 0.7))
    for a, b in zip(cuts, cuts[1:]):
        m = (
            Matrix.Translation(B(x + w / 2, QUAY - 0.024 + rng.uniform(-0.004, 0.003), (a + b) / 2))
            @ Matrix.Rotation(math.pi / 2, 4, "Z")
            @ Matrix.Rotation(rng.uniform(-0.012, 0.012), 4, "X")
        )
        planks.box(m, a - b - 0.007, w - 0.009, 0.045, bevel=0.005, board=True)
    x += w
# The kerb leaves the way aboard open, under the arch.
gap = H["arch"]["half"] + 0.02
for sx in (-1, 1):
    planks.at(sx * (gap + Q["x1"]) / 2, QUAY + 0.035, Q["z0"] + 0.06, Q["x1"] - gap, 0.13, 0.14, bevel=0.018, board=True)
planks.at(0, QUAY - 0.16, Q["z0"] + 0.05, Q["x1"] - Q["x0"] + 0.06, 0.2, 0.07, bevel=0.01, board=True)
for s in (Q["x0"] - 0.02, Q["x1"] + 0.02):
    planks.box(Matrix.Translation(B(s, QUAY - 0.1, (Q["z0"] + Q["z1"]) / 2)) @ Matrix.Rotation(math.pi / 2, 4, "Z"), Q["z1"] - Q["z0"], 0.06, 0.24, bevel=0.01, board=True)
for bz in (Q["z0"] + 1.8, Q["z0"] + 0.9):
    planks.at(0, QUAY - 0.13, bz, Q["x1"] - Q["x0"], 0.17, 0.12, board=True)
for px in (-3.2, -1.1, 1.1, 3.2):
    planks.lathe(px, Q["z0"] + 0.14, [(0.1, BED), (0.095, QUAY - 0.2)], 14, board=True)
# Mooring posts, worn round at the head, standing in the water at the quay's edge, a turn of rope about each.
rope = Builder("baked:rope")
for px, pz in H["posts"]:
    planks.lathe(px, pz + 0.02, [(0.095, BED), (0.092, QUAY + 0.5), (0.088, QUAY + 0.6), (0.07, QUAY + 0.64), (0.03, QUAY + 0.655)], 18, board=True)
    for k in range(4):
        rope.sweep([(px + math.cos(a) * 0.105, QUAY + 0.3 + 0.03 * k + 0.012 * math.sin(a + k), pz + 0.02 + math.sin(a) * 0.105) for a in np.linspace(0, 6.283, 20, endpoint=False)], 0.0145, 7, closed=True)
# A coil of spare rope on the boards.
spiral = []
for a in np.arange(0, 6.283 * 5.2, 0.3):
    lay = a / 6.283
    r = 0.235 - 0.022 * (lay % 2.6)
    spiral.append((2.72 + math.cos(a) * r, QUAY + 0.016 + 0.026 * (lay // 2.6) + 0.004 * lay, Q["z0"] + 0.85 + math.sin(a) * r))
rope.sweep(spiral, 0.0145, 7)
# The lamp's post at the corner: turned wood, an iron bracket (the lantern itself is the page's).
lx, lz = H["lamp"]
planks.lathe(lx, lz, [(0.085, BED), (0.08, QUAY + 0.05), (0.065, QUAY + 0.12), (0.055, QUAY + 2.05), (0.07, QUAY + 2.08), (0.07, QUAY + 2.13), (0.03, QUAY + 2.2)], 16, board=True)
rope.finish(BAKED, {"mat": "rope"})
planks.finish(BAKED, {"mat": "planks"})

# Stone: the landing and tread, the door's lining and surround, a plinth in big blocks down into the water, cornice.
stone = Builder("baked:stone")
D, L, T, W = H["door"], H["landing"], H["treads"], H["wall"]
dw, dh, dd = D["width"] / 2, D["height"], D["depth"]
# Threshold through the wall and out onto the landing, in three slabs with fine joints.
for a, b in ((-L["half"], -0.55), (-0.55, 0.62), (0.62, L["half"])):
    stone.at((a + b) / 2, -0.11, L["z"] / 2, b - a - 0.005, 0.22, -L["z"], bevel=0.012)
back = L["z"]
for k, t in enumerate(T):
    joint = (0.2, -0.45)[k % 2]
    for a, b in ((-t["half"], joint), (joint, t["half"])):
        stone.at((a + b) / 2, t["y"] - 0.11, (t["z"] + back) / 2 + 0.02, b - a - 0.005, 0.22, back - t["z"] + 0.04, bevel=0.012)
    back = t["z"]
# The path: big worn flagstones, two or three to a course, grass in the joints, their outer edges uneven.
P = H["path"]
z = P["z1"] + 0.02
while z > P["z0"] + 0.25:
    run = min(rng.uniform(0.62, 0.95), z - P["z0"])
    if z - run - P["z0"] < 0.4:
        run = z - P["z0"]
    left, right = -P["half"] + rng.uniform(0.02, 0.26), P["half"] - rng.uniform(0.02, 0.26)
    n = rng.choice([2, 2, 3])
    cuts = [left] + sorted(left + (right - left) * (k / n + rng.uniform(-0.09, 0.09)) for k in range(1, n)) + [right]
    for a, b in zip(cuts, cuts[1:]):
        m = Matrix.Translation(B((a + b) / 2, QUAY - 0.05 + rng.uniform(-0.006, 0.004), z - run / 2)) @ Matrix.Rotation(rng.uniform(-0.035, 0.035), 4, "Z") @ Matrix.Rotation(rng.uniform(-0.006, 0.006), 4, "X")
        stone.box(m, b - a - rng.uniform(0.02, 0.07), run - rng.uniform(0.02, 0.06), 0.1, bevel=0.022)
    z -= run
stone.at(0, -0.06, dd / 2 + 0.002, 2 * dw + 0.02, 0.12, dd)
# Lining of the opening: jambs and head, a sunk panel in each jamb.
for s in (-1, 1):
    stone.at(s * (dw + 0.054), dh / 2, dd / 2, 0.1, dh, dd)
    for y0, y1 in ((0.32, 1.35), (1.55, 3.5)):
        for sx, cy, cz, sy, sz in ((0.03, y0, dd / 2, 0.05, dd - 0.2), (0.03, y1, dd / 2, 0.05, dd - 0.2), (0.03, (y0 + y1) / 2, 0.11, y1 - y0, 0.05), (0.03, (y0 + y1) / 2, dd - 0.11, y1 - y0, 0.05)):
            stone.at(s * (dw - 0.004), cy, cz, sx, sy, sz, bevel=0.008)
stone.at(0, dh + 0.054, dd / 2, 2 * dw + 0.2, 0.1, dd)
# Surround: a stepped architrave, a frieze, and a hood on two scrolls.
band = 0.36
# (Each layer's inner face a hair behind the next one's, so none lies in the same plane as another.)
for w_, out, back in ((band, 0.06, 0.006), (band - 0.12, 0.09, 0.003), (0.09, 0.115, 0.0)):
    for s in (-1, 1):
        stone.at(s * (dw + back + w_ / 2), dh / 2, -out / 2, w_, dh, out, bevel=0.008)
    stone.at(0, dh + back + w_ / 2, -out / 2, 2 * (dw + w_), w_, out, bevel=0.008)
stone.at(0, dh + band + 0.2, -0.04, 2 * (dw + band), 0.4, 0.08)
HOOD = [(0.08, 0), (0.1, 0.04), (0.17, 0.07), (0.2, 0.12), (0.38, 0.13), (0.38, 0.22), (0.42, 0.25), (0.45, 0.3), (0.45, 0.33), (0.0, 0.42)]
stone.moulding(HOOD, -(dw + band), dw + band, dh + band + 0.38)
for s in (-1, 1):
    cx = s * (dw + band - 0.1)
    for k in range(9):
        t = k / 8
        out = 0.3 * (1 - t) ** 1.5 + 0.07 + 0.05 * math.exp(-((t - 0.88) / 0.1) ** 2)
        stone.at(cx, dh + band + 0.36 - 0.52 * t, -out / 2, 0.17, 0.075, out, bevel=0.01)
# Plinth: two courses of large blocks standing in the water, and a rounded string over them.
for row, (y0, y1) in enumerate(((BED, -0.3), (-0.3, 0.5))):
    for side in (-1, 1):
        x = L["half"] + 0.02 if y1 <= 0.51 and row == 0 else dw + band + 0.01
        while x < W["half"]:
            w = rng.uniform(1.25, 1.9)
            stone.at(side * (x + w / 2), (y0 + y1) / 2, -0.09, w - 0.008, y1 - y0 - 0.008, 0.18 + rng.uniform(-0.006, 0.006), bevel=0.014)
            x += w
for side in (-1, 1):
    a, b = sorted((side * (dw + band + 0.02), side * W["half"]))
    stone.moulding([(0.0, 0), (0.2, 0.0), (0.22, 0.03), (0.22, 0.08), (0.2, 0.11), (0.05, 0.17)], a, b, 0.5, returns=False)
# Flat pilasters and the cornice the wall ends in.
for px in (-11.6, -7.1, -3.6, 3.6, 7.1, 11.6):
    stone.at(px, 3.4, -0.06, 0.72, 5.55, 0.12, bevel=0.012)
    stone.at(px, 0.78, -0.09, 0.86, 0.24, 0.18, bevel=0.02)
    for cy, cw, ch, co in ((6.24, 0.8, 0.08, 0.15), (6.42, 0.86, 0.26, 0.17), (6.6, 0.98, 0.1, 0.23)):
        stone.at(px, cy, -co / 2, cw, ch, co, bevel=0.015)
stone.at(0, 6.86, -0.08, 2 * W["half"], 0.42, 0.16)
stone.moulding([(0.16, 0), (0.2, 0.05), (0.3, 0.1), (0.34, 0.2), (0.62, 0.24), (0.62, 0.42), (0.68, 0.48), (0.74, 0.6), (0.74, 0.66), (0.0, 0.8)], -W["half"], W["half"], 7.06, returns=False)
stone.at(0, (7.8 + W["height"]) / 2, 0.02, 2 * W["half"], W["height"] - 7.8, 0.1)
stone.finish(BAKED, {"mat": "stone"})

# The wall itself, plastered, the door cut through it.
wall = Builder("baked:wall")
hw = W["half"]
for (x0, x1, y0, y1) in ((-hw, -dw - 0.02, 0.3, 7.2), (dw + 0.02, hw, 0.3, 7.2), (-dw - 0.02, dw + 0.02, dh + 0.02, 7.2)):
    nx, ny = max(1, round((x1 - x0) / 1.0)), max(1, round((y1 - y0) / 1.0))
    grid = [[wall.bm.verts.new(B(x0 + (x1 - x0) * i / nx, y0 + (y1 - y0) * j / ny, 0)) for i in range(nx + 1)] for j in range(ny + 1)]
    for j in range(ny):
        for i in range(nx):
            f = wall.bm.faces.new([grid[j][i], grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]])
            for loop in f.loops:
                p = loop.vert.co
                loop[wall.uv].uv = (p.x, p.z)
wo = wall.finish(BAKED, {"mat": "wall"})
for p in wo.data.polygons:
    if p.normal.y < 0:
        p.flip()


# Low banks either side, grassed, sinking under the water at their edges.
def seg(px, pz, a, b):
    ax, az, bx, bz = *a, *b
    t = max(0, min(1, ((px - ax) * (bx - ax) + (pz - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2)))
    return math.hypot(px - ax - t * (bx - ax), pz - az - t * (bz - az))


def inside(poly, px, pz):
    r = False
    for (ax, az), (bx, bz) in zip(poly, poly[1:] + poly[:1]):
        if (az > pz) != (bz > pz) and px < (bx - ax) * (pz - az) / (bz - az) + ax:
            r = not r
    return r


def bank_y(poly, px, pz):
    d = min(seg(px, pz, a, b) for a, b in zip(poly, poly[1:] + poly[:1]))
    d = d if inside(poly, px, pz) else -d
    d += 0.35 * noise.noise(Vector((px * 0.6, pz * 0.6, 3)))
    k = max(0, min(1, (d + 0.9) / 2.8))
    return WATER - 0.45 + 0.95 * k * k * (3 - 2 * k) + 0.09 * noise.noise(Vector((px * 0.9, pz * 0.9, 7))) * k


def lawn_y(poly, px, pz):
    """The strip of lawn: just under the flagstones beside the path, swelling a little away from it, down into the water at its edge."""
    d = min(seg(px, pz, a, b) for a, b in zip(poly, poly[1:] + poly[:1]))
    d = d if inside(poly, px, pz) else -d
    d += 0.3 * noise.noise(Vector((px * 0.6, pz * 0.6, 5)))
    k = max(0, min(1, (d + 0.7) / 1.3))
    away = max(0, min(1, (abs(px) - 1.3) / 2.6))
    top = QUAY - 0.014 + 0.17 * away * away * (3 - 2 * away) + 0.05 * away * noise.noise(Vector((px * 0.5, pz * 0.5, 9)))
    if pz < Q["z1"] + 0.35 and abs(px) < Q["x1"] + 0.3:
        top = min(top, QUAY - 0.07)
    return WATER - 0.5 + (top - WATER + 0.5) * k * k * (3 - 2 * k)


for i, poly in enumerate(H["banks"] + [H["lawn"]]):
    lawn = i == len(H["banks"])
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    col = bm.loops.layers.color.new("Col")
    xs, zs = [p[0] for p in poly], [p[1] for p in poly]
    step = 0.3 if lawn else 0.4
    nx, nz = int((max(xs) - min(xs) + 3) / step), int((max(zs) - min(zs) + 3) / step)
    V = {}
    for a in range(nx + 1):
        for b in range(nz + 1):
            px, pz = min(xs) - 1.5 + a * step, min(zs) - 1.5 + b * step
            if pz > (0.1 if lawn else -0.6):
                continue
            y = (lawn_y if lawn else bank_y)(poly, px, pz)
            if y > WATER - 0.42:
                V[a, b] = (bm.verts.new(B(px, y, pz)), px, y, pz)
    for (a, b) in V:
        c = [(a, b), (a + 1, b), (a + 1, b + 1), (a, b + 1)]
        if all(k in V for k in c):
            f = bm.faces.new([V[k][0] for k in c])
            f.smooth = True
            for loop, k in zip(f.loops, c):
                _, px, y, pz = V[k]
                loop[uv].uv = (px * 0.5, pz * 0.5)
                g = noise.noise(Vector((px * 0.35, pz * 0.35, 1))) * 0.5 + 0.5
                wet = max(0, min(1, (y - WATER) / 0.16))
                grass = Vector((0.13 + 0.09 * g, 0.18 + 0.07 * g, 0.075))
                mud = Vector((0.085, 0.075, 0.055))
                loop[col] = (*(mud.lerp(grass, wet)), 1)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new("baked:lawn" if lawn else f"baked:bank-{i}")
    bm.to_mesh(me)
    ob = bpy.data.objects.new(me.name, me)
    ob["mat"] = "ground"
    if sum(p.normal.z for p in me.polygons) < 0:
        me.flip_normals()
    BAKED.objects.link(ob)

# The arch: two slim iron hoops joined by bars, and roses climbing both sides and meeting over the top.
A = H["arch"]


def hoop(t, grow=0.0):
    """Along the arch, t 0 … 1 from the left foot over to the right: (x, y)."""
    side = A["spring"]
    top = math.pi * math.sqrt((A["half"] ** 2 + A["rise"] ** 2) / 2)
    s = t * (2 * side + top)
    h = A["half"] + grow
    if s < side:
        return -h, QUAY + s
    if s > side + top:
        return h, QUAY + (2 * side + top - s)
    a = (s - side) / top * math.pi
    return -h * math.cos(a), QUAY + side + (A["rise"] + grow) * math.sin(a)


arch = Builder("live:arch")
for dz in (-0.17, 0.17):
    arch.sweep([(*hoop(t), A["z"] + dz) for t in np.linspace(0, 1, 60)], 0.009, 6)
for t in np.linspace(0.05, 0.95, 13):
    hx, hy = hoop(float(t))
    arch.sweep([(hx, hy, A["z"] - 0.17), (hx, hy, A["z"] + 0.17)], 0.006, 5)
arch.finish(LIVE, {"mat": "iron"})


class Cards:
    """Cards of the rose sheet. COLOR_0: r = shade (deep in the bush 0 … outside 1), g = a phase for the breeze."""

    def __init__(self, name):
        self.name, self.bm = name, bmesh.new()
        self.uv = self.bm.loops.layers.uv.new("UVMap")
        self.col = self.bm.loops.layers.color.new("Col")

    def add(self, c, facing, size, tile, shade, turn=0.0, tall=1.0):
        f = Vector(facing).normalized()
        up = Vector((0, 0, 1))
        right = up.cross(f)
        right = right.normalized() if right.length > 0.05 else Vector((1, 0, 0))
        up = f.cross(right)
        ca, sa = math.cos(turn), math.sin(turn)
        r2, u2 = right * ca + up * sa, up * ca - right * sa
        v = [self.bm.verts.new(c + r2 * dx * size + u2 * dy * size * tall) for dx, dy in ((-0.5, -0.5), (0.5, -0.5), (0.5, 0.5), (-0.5, 0.5))]
        face = self.bm.faces.new(v)
        ox, oy = tile % 2 * 0.5, tile // 2 * 0.5
        ph = rng.random()
        flip = rng.random() < 0.5 and tile != 3
        for loop, (a, b) in zip(face.loops, ((0, 0), (1, 0), (1, 1), (0, 1))):
            loop[self.uv].uv = (ox + (1 - a if flip else a) * 0.5, oy + b * 0.5)
            loop[self.col] = (shade, ph, 0, 1)

    def finish(self):
        me = bpy.data.meshes.new(self.name)
        self.bm.to_mesh(me)
        ob = bpy.data.objects.new(self.name, me)
        ob["mat"] = "roses"
        LIVE.objects.link(ob)


roses = Cards("live:roses")
for i in range(860):
    t = rng.random()
    # Fullest at the shoulders and over the crown, thin at the feet, uneven all along.
    full = (0.35 + 0.65 * min(1, min(t, 1 - t) * 4.5)) * (0.75 + 0.35 * math.sin(t * 17 + 1) * math.sin(t * 7))
    if rng.random() > full + 0.12:
        continue
    hx, hy = hoop(t)
    cx, cy = hoop(t, 0.3)
    outv = Vector((cx - hx, cy - hy)).normalized()
    a = rng.uniform(0, 6.283)
    rad = abs(rng.gauss(0, 0.15)) * full
    o = Vector((outv.x * math.cos(a) * rad, math.sin(a) * rad * 1.1, outv.y * math.cos(a) * rad))
    c = B(hx, hy, A["z"]) + Vector((o.x, o.y + rng.choice((-0.16, 0, 0.16)), o.z))
    # The faces look toward the door or the water, and a little out from the arch.
    towards = -1 if o.y < 0.02 and rng.random() < 0.8 else 1
    facing = (o.x * 3 + outv.x * 0.25 + rng.uniform(-0.5, 0.5), towards * 1.0, o.z * 3 + outv.y * 0.25 + rng.uniform(-0.25, 0.45))
    outer = min(1, rad / 0.16)
    tile = 1 if outer < 0.35 else rng.choice([0, 0, 1, 1, 2])
    roses.add(c, facing, rng.uniform(0.3, 0.46), tile, 0.35 + 0.65 * outer, rng.uniform(0, 6.283))
for i in range(26):
    t = rng.uniform(0.27, 0.73)
    hx, hy = hoop(t)
    s = rng.uniform(0.3, 0.45)
    roses.add(B(hx, hy - s * 0.42, A["z"] + rng.uniform(-0.22, 0.22)), (rng.uniform(-0.4, 0.4), rng.choice([-1, 1]), 0.1), s, 3, 0.85)
# Up the wall beside the door, on one side only, and along over its hood: an old climber.
for i in range(420):
    t = rng.random() ** 0.8
    path = [(-2.75, -0.2), (-2.5, 1.5), (-2.3, 3.2), (-2.25, 4.55), (-1.2, 5.15), (0.4, 5.2), (1.5, 5.02)]
    k = t * (len(path) - 1)
    a, b = path[int(k)], path[min(int(k) + 1, len(path) - 1)]
    f = k - int(k)
    px, py = a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f
    spread = 0.42 * (1 - 0.55 * t) * (0.6 + 0.6 * abs(math.sin(t * 14)))
    px += rng.gauss(0, spread * (0.6 if t < 0.55 else 0.35))
    py += rng.gauss(0, spread * (0.6 if t < 0.55 else 0.3))
    if -dw - band * 0.75 < px < dw + band and py < dh + band + 0.05:
        px = -dw - band * 0.75 - abs(rng.gauss(0, 0.2))
    out = rng.uniform(0.03, 0.24) + (0.4 if py > dh + band + 0.4 and abs(px) < dw + band + 0.3 and py < 5.1 else 0.08)
    roses.add(B(px, py, -out), (rng.uniform(-0.5, 0.5), 1, rng.uniform(-0.2, 0.5)), rng.uniform(0.3, 0.46), rng.choice([0, 1, 1, 1, 2]), 0.45 + 0.55 * min(1, out / 0.3), rng.uniform(0, 6.283))
# Low bushes on the lawn, a loose few either side of the path, none opposite another.
for bx, bz, r, h in ((-2.45, -3.3, 0.62, 0.72), (-2.15, -4.25, 0.42, 0.5), (2.5, -5.5, 0.66, 0.78), (2.15, -2.5, 0.4, 0.5), (3.7, -4.6, 0.6, 0.66), (-4.3, -5.0, 0.7, 0.75), (-4.6, -1.5, 0.6, 0.8), (4.9, -2.2, 0.75, 0.85)):
    for k in range(int(95 * r)):
        a, u = rng.uniform(0, 6.283), rng.random() ** 0.5
        up = rng.random() ** 0.7
        w = r * u * math.sqrt(max(0.05, 1 - (up * 0.92) ** 2))
        d = Vector((math.cos(a), math.sin(a), 0))
        c = B(bx, QUAY - 0.02 + h * up, bz) + d * w
        roses.add(c, (d.x + rng.uniform(-0.6, 0.6), d.y + rng.uniform(-0.6, 0.6), 0.3), rng.uniform(0.26, 0.4), rng.choice([0, 1, 1, 1, 2]), 0.35 + 0.65 * min(1, u * (0.4 + up)), rng.uniform(0, 6.283))
roses.finish()

# ---- plants borrowed from the garden's model ---------------------------------------------------
tmp = os.path.join(OUT, "_garden.gltf")
with open(GARDEN) as f, open(tmp, "w") as g:
    g.write(f.read())
before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=tmp)
os.remove(tmp)
wanted = {
    "willow:strands-0": "plant:willow-0", "willow:trunk-0": "plant:trunk-0",
    "willow:strands-5": "plant:willow-1", "willow:trunk-5": "plant:trunk-1",
    "asset:reeds": "plant:reeds", "asset:lily-pad-0": "plant:pad", "asset:lily-flower": "plant:flower",
}
garden_spec = json.load(open(os.path.join("bake", "input", "garden.json")))
feet = {"0": garden_spec["willows"][0]["at"], "5": garden_spec["northWillows"][0]["at"]}
for o in [o for o in bpy.data.objects if o not in before]:
    if o.name not in wanted:
        bpy.data.objects.remove(o)
        continue
    old = o.name
    o.data.transform(o.matrix_world)
    o.matrix_world = Matrix()
    if old.startswith("willow"):
        fx, fz = feet[old[-1]]
        o.data.transform(Matrix.Translation(-B(fx, 0, fz)))
    o.name = wanted[old]
    for c in list(o.users_collection):
        c.objects.unlink(o)
    PLANTS.objects.link(o)
print("plants:", sorted(o.name for o in PLANTS.objects), flush=True)
if os.environ.get("HARBOUR_DRY"):
    bpy.ops.wm.save_as_mainfile(filepath="/tmp/harbour.blend")
    sys.exit(0)

# ---- light: an even grey-blue dawn, a low orange sun out over the water, the lobby's warm light at the door --------
ALBEDO = {"planks": (0.30, 0.25, 0.2), "stone": (0.55, 0.5, 0.42), "wall": (0.6, 0.55, 0.46), "rope": (0.45, 0.36, 0.24), "ground": (0.12, 0.14, 0.07)}
receivers = list(BAKED.objects)
for o in receivers:
    o.data.materials.clear()
    o.data.materials.append(flat(f"bake-{o.name}", ALBEDO[o["mat"]]))
leafy = flat("leafy", (0.08, 0.13, 0.05))
ln = leafy.node_tree
tex = ln.nodes.new("ShaderNodeTexImage")
tex.image = bpy.data.images.load(os.path.abspath(os.path.join(OUT, "roses.png")))
ln.links.new(tex.outputs["Alpha"], ln.nodes["Principled BSDF"].inputs["Alpha"])
for o in LIVE.objects:
    o.data.materials.append(leafy if o["mat"] == "roses" else flat("iron", (0.05, 0.07, 0.05)))
for o in PLANTS.objects:
    o.hide_render = True
bpy.ops.mesh.primitive_plane_add(size=160, location=B(0, WATER, -80.3))
water = bpy.context.active_object
water.data.materials.append(flat("water", (0.05, 0.07, 0.08), 0.12))

world = bpy.data.worlds.new("dawn")
world.use_nodes = True
nt = world.node_tree
geo = nt.nodes.new("ShaderNodeTexCoord")
sep = nt.nodes.new("ShaderNodeSeparateXYZ")
ramp = nt.nodes.new("ShaderNodeValToRGB")
ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[0].color = 0.45, (0.62, 0.68, 0.74, 1)
ramp.color_ramp.elements[1].position, ramp.color_ramp.elements[1].color = 0.95, (0.42, 0.55, 0.72, 1)
mr = nt.nodes.new("ShaderNodeMath")
mr.operation = "MULTIPLY_ADD"
mr.inputs[1].default_value = mr.inputs[2].default_value = 0.5
nt.links.new(geo.outputs["Generated"], sep.inputs[0])
nt.links.new(sep.outputs["Z"], mr.inputs[0])
nt.links.new(mr.outputs[0], ramp.inputs[0])
nt.links.new(ramp.outputs[0], nt.nodes["Background"].inputs[0])
nt.nodes["Background"].inputs[1].default_value = 1.0
scene.world = world

r_, u_ = math.radians(H["sun"]["right"]), math.radians(H["sun"]["up"] + 5)
to_sun = B(math.sin(r_) * math.cos(u_), math.sin(u_), -math.cos(r_) * math.cos(u_))
sd = bpy.data.lights.new("sun", "SUN")
sd.energy, sd.angle, sd.color = 2.0, math.radians(9), (1.0, 0.62, 0.36)
so = bpy.data.objects.new("sun", sd)
so.rotation_euler = (-to_sun).to_track_quat("-Z", "Y").to_euler()
scene.collection.objects.link(so)
ad = bpy.data.lights.new("door", "AREA")
ad.shape, ad.size, ad.size_y, ad.energy, ad.color = "RECTANGLE", 2.4, 3.6, 38, (1.0, 0.82, 0.6)
ao = bpy.data.objects.new("door", ad)
ao.location = B(0, 1.9, dd - 0.02)
ao.rotation_euler = B(0, -0.12, -1).to_track_quat("-Z", "Y").to_euler()
scene.collection.objects.link(ao)

# ---- lightmap ------------------------------------------------------------------------------------------
bpy.ops.object.select_all(action="DESELECT")
for o in receivers:
    o.data.uv_layers.new(name="lightmap")
    o.data.uv_layers.active = o.data.uv_layers["lightmap"]
    o.select_set(True)
bpy.context.view_layer.objects.active = receivers[0]
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.uv.smart_project(angle_limit=math.radians(50), island_margin=0.001, scale_to_bounds=False)
bpy.ops.uv.average_islands_scale()
bpy.ops.object.mode_set(mode="OBJECT")
# Texels where the visitor stands: boards and the door's stone full size, the far wall and banks less.
SCALE = {"planks": 1.6, "stone": 1.0, "wall": 0.6, "ground": 0.4, "rope": 0.7}
for o in receivers:
    for d in o.data.uv_layers["lightmap"].data:
        d.uv = d.uv * SCALE[o["mat"]]
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.uv.pack_islands(margin=2.5 / RES, rotate=True)
bpy.ops.object.mode_set(mode="OBJECT")
image = bpy.data.images.new("lm", RES, RES, float_buffer=True, alpha=False)
for o in receivers:
    t = o.active_material.node_tree
    n = t.nodes.new("ShaderNodeTexImage")
    n.image = image
    u = t.nodes.new("ShaderNodeUVMap")
    u.uv_map = "lightmap"
    t.links.new(u.outputs["UV"], n.inputs["Vector"])
    t.nodes.active = n
    o.select_set(True)
scene.cycles.samples = SAMPLES
scene.cycles.max_bounces = 5
scene.cycles.transparent_max_bounces = 12
scene.render.bake.use_pass_color = False
print(f"baking {RES}px, {SAMPLES} samples", flush=True)
bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"}, use_clear=True, margin=5, uv_layer="lightmap")
px = np.array(image.pixels[:], dtype=np.float32).reshape(RES, RES, 4)

# Denoised by the compositor.
src = bpy.data.images.new("src", RES, RES, float_buffer=True, alpha=False)
src.pixels[:] = px.ravel()
scene.cycles.samples = 1
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
scene.collection.objects.link(cam)
scene.camera = cam
scene.render.resolution_x = scene.render.resolution_y = RES
tree = bpy.data.node_groups.new("dn", "CompositorNodeTree")
scene.compositing_node_group = tree
a = tree.nodes.new("CompositorNodeImage")
a.image = src
b = tree.nodes.new("CompositorNodeDenoise")
c = tree.nodes.new("NodeGroupOutput")
tree.interface.new_socket("Image", in_out="OUTPUT", socket_type="NodeSocketColor")
tree.links.new(a.outputs["Image"], b.inputs["Image"])
tree.links.new(b.outputs["Image"], c.inputs[0])
exr = os.path.abspath(os.path.join(OUT, "_dn.exr"))
scene.render.image_settings.file_format = "OPEN_EXR"
scene.render.filepath = exr
bpy.ops.render.render(write_still=True)
px = np.array(bpy.data.images.load(exr).pixels[:], dtype=np.float32).reshape(RES, RES, 4)
os.remove(exr)

rgb = np.clip(px[..., :3], 0, None)
lit = rgb[rgb.max(axis=2) > 1e-4].max(axis=1)
top = float(np.percentile(lit, 99.5))
lin = np.clip(rgb / top, 0, 1)
srgb = np.where(lin <= 0.0031308, lin * 12.92, 1.055 * np.power(lin, 1 / 2.4) - 0.055)
from PIL import Image

Image.fromarray((srgb[::-1] * 255 + 0.5).astype(np.uint8), "RGB").save(os.path.join(OUT, "lightmap.png"))
print("range", round(top, 3), "median", round(float(np.median(lit)), 3), flush=True)

# ---- export ---------------------------------------------------------------------------------------------
bpy.ops.object.select_all(action="DESELECT")
for o in list(BAKED.objects) + list(LIVE.objects) + list(PLANTS.objects):
    o.hide_render = False
    o.select_set(True)
    o.data.materials.clear()
glb = os.path.join(OUT, "_h.glb")
bpy.ops.export_scene.gltf(filepath=glb, export_format="GLB", use_selection=True, export_extras=True, export_materials="PLACEHOLDER", export_texcoords=True, export_normals=True, export_vertex_color="ACTIVE", export_yup=True)
data = open(glb, "rb").read()
os.remove(glb)
off, js, binc = 12, None, None
while off < len(data):
    size, typ = struct.unpack_from("<II", data, off)
    chunk = data[off + 8:off + 8 + size]
    if typ == 0x4E4F534A:
        js = json.loads(chunk)
    elif typ == 0x004E4942:
        binc = chunk
    off += 8 + size
js["buffers"][0]["uri"] = "data:application/octet-stream;base64," + base64.b64encode(binc).decode()
json.dump(js, open(os.path.join(OUT, "harbour.gltf.json"), "w"), separators=(",", ":"))
json.dump({"range": top}, open(os.path.join(OUT, "meta.json"), "w"))
print(f"wrote {OUT}: {len(binc) // 1024} KB", flush=True)
