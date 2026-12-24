"""
Gallery III, the garden of light: Monet's pond, modelled and lit in Blender.

  npx esbuild scripts/garden-spec.ts --bundle --platform=node --log-level=warning | node
  blender -b --factory-startup --python-exit-code 1 -P scripts/blender/garden.py -- [lightmap_px] [samples]
  (or: /opt/bpyenv/bin/python scripts/blender/garden.py -- 2048 96)

Reads bake/input/garden.json (the plan in src/content/rooms/garden.ts) and the
Poly Haven CC0 plants under public/models/ (scripts/fetch-assets.mjs), and writes
public/models/garden/:

  garden.gltf.json   the built garden, buffers embedded:
                       baked:*  boards, the bridge and the banks, with a second UV
                                set on one lightmap atlas
                       willow:* trunks and hanging strands (COLOR_0: r = way down
                                the strand, g = phase, b = shade), lit live, sway
                       asset:*  lily pads (lilypad.png), a water lily and a clump of reeds, at the
                                origin, for the page to scatter (see meta.json)
  lightmap.png       the atlas: sun, sky and their bounce (8-bit sRGB / range)
  willow.png         a strand of willow leaves, alpha cut out
  meta.json          the atlas's range, the sun, and where every scattered thing
                     goes (lilies, reeds, Poly Haven plants), room-local

Room-local coordinates are three.js's (x right, y up, z toward the viewer;
north is -z); Blender's are (x, -z, y). Everything is built in Blender's frame
through B(), and the exporter turns it back (export_yup).

The light is a summer morning: the sun low in the south-east, a clear sky, and
the willows' dappled shade on the boards.
"""
import bpy
import bmesh
import json
import math
import os
import random
import sys

import numpy as np
from mathutils import Matrix, Vector, noise

args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
RES = int(args[0]) if len(args) > 0 else 2048
SAMPLES = int(args[1]) if len(args) > 1 else 96
SPEC = json.load(open(os.path.join("bake", "input", "garden.json")))
OUT = os.path.join("public", "models", "garden")
MODELS = os.path.join("public", "models")
os.makedirs(OUT, exist_ok=True)
rng = random.Random(1899)
WATER = SPEC["waterY"]
BED = -1.1  # pond bed under the boards, where the piles stand

# The morning sun: from the south-east, 26 degrees up (room-local direction toward the sun).
SUN_ELEV = math.radians(26)
SUN_AZ = math.radians(128)  # measured from north (-z) toward east (+x)
SUN_DIR = (math.sin(SUN_AZ) * math.cos(SUN_ELEV), math.sin(SUN_ELEV), -math.cos(SUN_AZ) * math.cos(SUN_ELEV))
SUN_STRENGTH = 2.6
SKY_STRENGTH = 0.17
# Noon over the second pond: high in the south, a little east of it.
NOON_ELEV = math.radians(62)
NOON_AZ = math.radians(165)
NOON_DIR = (math.sin(NOON_AZ) * math.cos(NOON_ELEV), math.sin(NOON_ELEV), -math.cos(NOON_AZ) * math.cos(NOON_ELEV))
NOON_STRENGTH = 2.9
NOON_SKY = 0.24
NOON_COLOR = (1.0, 0.97, 0.9)


def B(x, y, z):
    """Room-local (three.js) point to Blender."""
    return Vector((x, -z, y))


# ---- plan helpers --------------------------------------------------------------


def inside(poly, x, z):
    c = False
    n = len(poly)
    for i in range(n):
        (x0, z0), (x1, z1) = poly[i], poly[(i + 1) % n]
        if (z0 > z) != (z1 > z) and x < x0 + (z - z0) * (x1 - x0) / (z1 - z0):
            c = not c
    return c


def seg_dist(px, pz, a, b):
    ax, az = a
    bx, bz = b
    dx, dz = bx - ax, bz - az
    t = max(0.0, min(1.0, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz)))
    return math.hypot(px - ax - t * dx, pz - az - t * dz)


def signed_dist(poly, x, z):
    """Distance to the outline, positive inside."""
    d = min(seg_dist(x, z, poly[i], poly[(i + 1) % len(poly)]) for i in range(len(poly)))
    return d if inside(poly, x, z) else -d


BANKS = {k: [tuple(p) for p in v] for k, v in SPEC["banks"].items()}
# The walkable outline of the morning garden alone: the noon boardwalk's far points (east of
# the island, x > 10) are left out.
OUTLINE_ALL = [tuple(p) for p in SPEC["outline"]]
OUTLINE = [p for p in OUTLINE_ALL if p[0] <= 10.0]
BR = SPEC["bridge"]
HB = SPEC["harbour"]
J = SPEC["jetty"]
CH = SPEC["channel"]
TOP = -SPEC["floor"]  # the terrace at the door, at the lobby's floor (the garden's own 0 is below it)


def deck_y(x):
    t = 2 * (x - BR["x0"]) / (BR["x1"] - BR["x0"]) - 1
    return 0.0 if x < BR["x0"] or x > BR["x1"] else BR["rise"] * (1 - t * t)


def on_boards(x, z, margin=0.0):
    """Over the harbour's boards, the jetty or the bridge (room-local), with a margin."""
    for r in (HB["quay"], HB["stairs"], HB["terrace"], J):
        if r["x0"] - margin <= x <= r["x1"] + margin and r["z0"] - margin <= z <= r["z1"] + margin:
            return True
    return BR["x0"] - margin <= x <= BR["x1"] + margin and BR["zN"] - margin <= z <= BR["zS"] + margin


def in_channel(x, z, m=0.0):
    """On the channel's water or the harbour at its head (room-local)."""
    return CH["x0"] - m <= x <= CH["x1"] + m and z >= CH["z0"] - m


def bank_dist(x, z):
    return max(signed_dist(p, x, z) for p in BANKS.values())


# ---- mesh building --------------------------------------------------------------


class Builder:
    """Collects boxes and quads into one bmesh, with metre-scaled UVs (uv0) for tiling textures."""

    def __init__(self, name):
        self.name = name
        self.bm = bmesh.new()
        self.uv = self.bm.loops.layers.uv.new("UVMap")

    def box(self, m, sx, sy, sz, uv_scale=0.35, uv_off=(0.0, 0.0)):
        """A box of size (sx, sy, sz) in its own frame (length along x), placed by matrix m.
        UVs follow its own frame, so wood grain runs along the length."""
        hx, hy, hz = sx / 2, sy / 2, sz / 2
        corners = [Vector((x, y, z)) for x in (-hx, hx) for y in (-hy, hy) for z in (-hz, hz)]
        verts = [self.bm.verts.new(m @ c) for c in corners]
        faces = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
        for f in faces:
            face = self.bm.faces.new([verts[i] for i in f])
            local = [corners[i] for i in f]
            n = (local[1] - local[0]).cross(local[2] - local[0])
            ax = max(range(3), key=lambda k: abs(n[k]))
            a, b = [(0, 1), (0, 2), (0, 1)][ax] if ax != 0 else (1, 2)
            if ax == 1:
                a, b = 0, 2
            for loop, c in zip(face.loops, local):
                loop[self.uv].uv = (c[a] * uv_scale + uv_off[0], c[b] * uv_scale + uv_off[1])

    def prism(self, path, w, h, uv_scale=0.5):
        """A beam of section w x h swept along a list of Blender points (its top edge on the path)."""
        for p0, p1 in zip(path, path[1:]):
            d = p1 - p0
            length = d.length
            mid = (p0 + p1) / 2
            rot = d.to_track_quat("X", "Z").to_matrix().to_4x4()
            m = Matrix.Translation(mid) @ rot @ Matrix.Translation((0, 0, -h / 2))
            self.box(m, length + 0.01, w, h, uv_scale)

    def cylinder(self, p0, p1, r, sides=8, uv_scale=0.5):
        d = p1 - p0
        rot = d.to_track_quat("Z", "X").to_matrix().to_4x4()
        ring0, ring1 = [], []
        for i in range(sides):
            a = 2 * math.pi * i / sides
            off = rot @ Vector((math.cos(a) * r, math.sin(a) * r, 0))
            ring0.append(self.bm.verts.new(p0 + off))
            ring1.append(self.bm.verts.new(p1 + off))
        for i in range(sides):
            j = (i + 1) % sides
            f = self.bm.faces.new([ring0[i], ring0[j], ring1[j], ring1[i]])
            for loop, (u, v) in zip(f.loops, [(i, 0), (i + 1, 0), (i + 1, 1), (i, 1)]):
                loop[self.uv].uv = (u / sides * 2 * math.pi * r * uv_scale * 4, v * d.length * uv_scale)
        self.bm.faces.new(list(reversed(ring0)))
        self.bm.faces.new(ring1)

    def finish(self, collection, props=None):
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        me = bpy.data.meshes.new(self.name)
        self.bm.to_mesh(me)
        self.bm.free()
        obj = bpy.data.objects.new(self.name, me)
        collection.objects.link(obj)
        for k, v in (props or {}).items():
            obj[k] = v
        return obj


def tube(bm, uv, pts, r0, r1, sides=7):
    rings = []
    for i, p in enumerate(pts):
        d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        rot = d.to_track_quat("Z", "X").to_matrix()
        r = r0 + (r1 - r0) * i / (len(pts) - 1)
        ring = [bm.verts.new(p + rot @ Vector((math.cos(a) * r, math.sin(a) * r, 0))) for a in np.linspace(0, 2 * math.pi, sides, endpoint=False)]
        rings.append(ring)
    for k in range(len(rings) - 1):
        for i in range(sides):
            j = (i + 1) % sides
            f = bm.faces.new([rings[k][i], rings[k][j], rings[k + 1][j], rings[k + 1][i]])
            for loop, (a, b) in zip(f.loops, [(i, k), (i + 1, k), (i + 1, k + 1), (i, k + 1)]):
                loop[uv].uv = (a / sides, b * 0.5)


def collection(name):
    c = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(c)
    return c


# ---- scene -----------------------------------------------------------------------
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
BAKED = collection("baked")
LIVE = collection("live")
ASSETS = collection("assets")
SHADOWS = collection("shadow-casters")


def place(x, z, y, yaw=0.0, pitch=0.0, roll=0.0):
    """Matrix at room-local (x, y, z), turned by yaw about up, then pitch about the length's side axis."""
    return (
        Matrix.Translation(B(x, y, z))
        @ Matrix.Rotation(yaw, 4, "Z")
        @ Matrix.Rotation(pitch, 4, "Y")
        @ Matrix.Rotation(roll, 4, "X")
    )


# ---- boards: the harbour --------------------------------------------------------
PLANK_W, PLANK_GAP, PLANK_T = 0.145, 0.012, 0.036


def deck(builder, x0, x1, z0, z1, joists, y=0.0):
    """Planks running across x (the walk goes along z), joists under them, piles under the joists; its top at y."""
    z = z1 - 0.005
    while z - PLANK_W > z0 - 0.01:
        zc = z - PLANK_W / 2
        over = 0.04
        # Boards of uneven length, butted at random joints on wide decks.
        cuts = [x0 - over, x1 + over]
        if x1 - x0 > 3:
            cuts.insert(1, rng.uniform(x0 + 1.2, x1 - 1.2))
        for a, b in zip(cuts, cuts[1:]):
            w = PLANK_W - rng.uniform(0, 0.012)
            sag = rng.uniform(-0.004, 0.003)
            m = place((a + b) / 2, zc, y - PLANK_T / 2 + sag, yaw=0, pitch=rng.uniform(-0.004, 0.004), roll=rng.uniform(-0.012, 0.012))
            builder.box(m, b - a - 0.006, w, PLANK_T, uv_off=(rng.random(), rng.random()))
        z -= PLANK_W + PLANK_GAP
    for jx in joists:
        m = place(jx, (z0 + z1) / 2, y - PLANK_T - 0.075)
        builder.box(Matrix.Translation(m.translation) @ Matrix.Rotation(math.pi / 2, 4, "Z"), z1 - z0, 0.07, 0.15)
        n = max(2, round((z1 - z0) / 1.6) + 1)
        for i in range(n):
            pz = z1 - 0.15 - (z1 - z0 - 0.3) * i / (n - 1)
            builder.cylinder(B(jx, BED, pz), B(jx, y - PLANK_T - 0.15, pz), 0.075 + rng.uniform(-0.01, 0.01))
    # Fascia boards along the long sides.
    for fx in (x0 - 0.05, x1 + 0.05):
        m = place(fx, (z0 + z1) / 2, y - 0.09)
        builder.box(Matrix.Translation(m.translation) @ Matrix.Rotation(math.pi / 2, 4, "Z"), z1 - z0, 0.03, 0.16)


# The harbour behind the door: a terrace at the lobby's level, steps down, the quay the boat waits at.
harbour = Builder("baked:harbour")
T, S, Q = HB["terrace"], HB["stairs"], HB["quay"]
deck(harbour, T["x0"], T["x1"], T["z0"] - 0.02, T["z1"], [T["x0"] + 0.2, 0.0, T["x1"] - 0.2], y=TOP)
deck(harbour, Q["x0"], Q["x1"], Q["z0"], Q["z1"] + 0.02, [Q["x0"] + 0.2, -0.9, 0.5, Q["x1"] - 0.2])
n_steps = S["steps"]
rise = TOP / (n_steps + 1)
run = (S["z1"] - S["z0"]) / n_steps
for i in range(n_steps):
    top = TOP - rise * (i + 1)
    zc = S["z1"] - run * (i + 0.5)
    # A thick oak tread with a little nosing, and the riser board under its front edge.
    harbour.box(place((S["x0"] + S["x1"]) / 2, zc - 0.02, top - 0.025, pitch=rng.uniform(-0.004, 0.004)), S["x1"] - S["x0"] - 0.1, run + 0.06, 0.05, uv_off=(rng.random(), rng.random()))
    harbour.box(place((S["x0"] + S["x1"]) / 2, S["z1"] - run * i - 0.01, top + rise / 2 - 0.03), S["x1"] - S["x0"] - 0.14, 0.03, rise + 0.01, uv_off=(rng.random(), rng.random()))
# The last riser, down onto the quay, and stringers along both sides from terrace to quay.
harbour.box(place((S["x0"] + S["x1"]) / 2, S["z0"] + 0.01, rise / 2 - 0.03), S["x1"] - S["x0"] - 0.14, 0.03, rise + 0.01)
for sx in (S["x0"] + 0.02, S["x1"] - 0.02):
    harbour.prism([B(sx, TOP + 0.04, S["z1"] + 0.05), B(sx, 0.04, S["z0"] - 0.05)], 0.06, 0.3)
harbour.finish(BAKED, {"mat": "planks"})

# ---- the Japanese bridge ---------------------------------------------------------------
bridge_wood = Builder("baked:bridge-deck")
bridge_paint = Builder("baked:bridge-paint")
zN, zS = BR["zN"], BR["zS"]
zc = (zN + zS) / 2
width = zS - zN


def arc_points(offset, n=48, x0=None, x1=None):
    x0 = BR["x0"] if x0 is None else x0
    x1 = BR["x1"] if x1 is None else x1
    return [(x0 + (x1 - x0) * i / n) for i in range(n + 1)], offset


def slope(x):
    t = 2 * (x - BR["x0"]) / (BR["x1"] - BR["x0"]) - 1
    return -BR["rise"] * 2 * t * 2 / (BR["x1"] - BR["x0"])


# Deck planks across the span, spaced along the arc.
x = BR["x0"] + 0.02
while x < BR["x1"] - 0.05:
    ang = math.atan(slope(x))
    m = place(x, zc, deck_y(x) - PLANK_T / 2, yaw=math.pi / 2, roll=-ang)
    bridge_wood.box(m, width - 0.02, PLANK_W - rng.uniform(0, 0.01), PLANK_T, uv_off=(rng.random(), rng.random()))
    step = (PLANK_W + PLANK_GAP) * math.cos(ang)
    x += step

# Along both edges a deep painted fascia, as in the 1899 canvas: one smooth green band sweeping
# over the water, standing a little proud of the deck and hiding the planks' ends.
# One continuous swept band per side (not a row of boxes, whose seams would stripe it), drawn
# live so its paint takes the sun as one smooth sweep.
fascia = Builder("live:bridge-fascia")
for ez, out in ((zN - 0.03, -1), (zS + 0.03, 1)):
    rows = []
    for x in np.linspace(BR["x0"] - 0.15, BR["x1"] + 0.15, 72):
        x = float(x)
        top, bot = deck_y(x) + 0.04, deck_y(x) - 0.3
        zo, zi = ez + out * 0.04, ez - out * 0.04
        rows.append([fascia.bm.verts.new(B(x, top, zo)), fascia.bm.verts.new(B(x, bot, zo)), fascia.bm.verts.new(B(x, bot, zi)), fascia.bm.verts.new(B(x, top, zi))])
    for r0, r1 in zip(rows, rows[1:]):
        for k in range(4):
            q = [r0[k], r0[(k + 1) % 4], r1[(k + 1) % 4], r1[k]]
            f = fascia.bm.faces.new(q if out > 0 else list(reversed(q)))
            for loop in f.loops:
                loop[fascia.uv].uv = (loop.vert.co.x * 0.3, loop.vert.co.z * 0.3)
fascia.finish(LIVE, {"mat": "fascia"})

# Railings as in the 1899 painting: three long, smooth rails following the arch, thin and
# rounded, held by only a few slender posts (about two metres apart), so the bridge reads as
# sweeping lines, not a lattice of boxes.
RAIL_H = 1.0
n_posts = 5
for ez in (zN - 0.02, zS + 0.02):
    for i in range(n_posts):
        px = BR["x0"] + 0.1 + (BR["x1"] - BR["x0"] - 0.2) * i / (n_posts - 1)
        end = i in (0, n_posts - 1)
        h = RAIL_H + (0.06 if end else 0.02)
        base = deck_y(px) - 0.2
        bridge_paint.box(place(px, ez, base + (h + 0.2) / 2), 0.085, 0.085, h + 0.2)
    for hgt, r in ((RAIL_H, 0.045), (0.62, 0.036), (0.26, 0.034)):
        pts = [B(float(x), deck_y(float(x)) + hgt, ez) for x in np.linspace(BR["x0"] + 0.02, BR["x1"] - 0.02, 64)]
        tube(bridge_paint.bm, bridge_paint.uv, pts, r, r, sides=8)

# No piles under the arch: in the painting the span is clear, the water running on under it.
# Hidden cross beams under the deck only, set back from the fascia.
for t in (0.25, 0.5, 0.75):
    px = BR["x0"] + (BR["x1"] - BR["x0"]) * t
    bridge_paint.box(place(px, zc, deck_y(px) - PLANK_T - 0.08, yaw=math.pi / 2), width - 0.1, 0.1, 0.14)
# The deck boards are painted too, a worn grey-green under the visitor's feet.
bridge_wood.finish(BAKED, {"mat": "planks", "tone": "painted"})
bridge_paint.finish(BAKED, {"mat": "paint"})

# ---- banks -----------------------------------------------------------------------------
WALKABLE_GROUND = [p for p in OUTLINE]


def bank_height(x, z, poly):
    sd = signed_dist(poly, x, z)
    if sd < 0:
        # Under the water: a soft slope down to the bed.
        t = min(1.0, -sd / 1.4)
        top = WATER + 0.035
        return top + (BED + 0.2 - top) * (t * t * (3 - 2 * t))
    # The last half metre before the water slopes gently down to it: a soft, wet margin, never a step.
    beach = sd / 0.5
    shelf = WATER + 0.035 + (0.0 - WATER - 0.035) * (beach * beach * (3 - 2 * beach)) if beach < 1 else None
    lawn = inside(OUTLINE, x, z) or signed_dist(OUTLINE, x, z) > -0.5
    if lawn:
        y = -0.02 + 0.015 * noise.noise(Vector((x * 0.9, z * 0.9, 0.3)))
        return y if shelf is None else min(y, shelf)
    # Away from the path the ground swells gently.
    swell = min(1.0, sd / 2.5)
    y = -0.03 + swell * (0.16 + 0.18 * (noise.noise(Vector((x * 0.25, z * 0.25, 1.7))) + 0.5))
    return y if shelf is None else min(y, shelf)


def ground_colour(x, z, poly):
    """Broad patches, never speckle: lush green, olive, a little straw, and a wet dark band at the water."""
    sd = signed_dist(poly, x, z)
    n1 = noise.noise(Vector((x * 0.18, z * 0.18, 3.1)))
    n2 = noise.noise(Vector((x * 0.45, z * 0.45, 7.7)))
    lush, olive, straw = Vector((0.28, 0.40, 0.17)), Vector((0.34, 0.40, 0.19)), Vector((0.44, 0.45, 0.24))
    c = lush.lerp(olive, min(1, max(0, 0.5 + n1)))
    c = c.lerp(straw, min(1, max(0, n2 * 0.6 - 0.25)))
    wet = Vector((0.25, 0.26, 0.16))  # damp, mossy, never a black ring
    t = min(1, max(0, (0.25 - sd) / 0.45))
    c = c.lerp(wet, t)
    return (c.x, c.y, c.z, 1)


def bank_mesh(name, poly, step=0.25):
    xs = [p[0] for p in poly]
    zs = [p[1] for p in poly]
    gx = np.arange(min(xs) - 1.6, max(xs) + 1.6 + step, step)
    gz = np.arange(min(zs) - 1.6, max(zs) + 1.6 + step, step)
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    col = bm.loops.layers.color.new("Col")
    grid = {}
    for i, x in enumerate(gx):
        for j, z in enumerate(gz):
            # Jitter the lattice so the shoreline does not stair-step.
            jx = x + (noise.noise(Vector((x, z, 5.0))) * 0.08)
            jz = z + (noise.noise(Vector((x, z, 9.0))) * 0.08)
            y = bank_height(jx, jz, poly)
            grid[i, j] = (bm.verts.new(B(jx, y, jz)), y, jx, jz)
    for i in range(len(gx) - 1):
        for j in range(len(gz) - 1):
            q = [grid[i, j], grid[i + 1, j], grid[i + 1, j + 1], grid[i, j + 1]]
            if all(c[1] < BED + 0.25 for c in q):
                continue
            f = bm.faces.new([c[0] for c in q])
            for loop, c in zip(f.loops, q):
                loop[uv].uv = (c[2] / 4.5, -c[3] / 4.5)
                loop[col] = ground_colour(c[2], c[3], poly)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        if f.normal.z < 0:
            f.normal_flip()
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    obj = bpy.data.objects.new(name, me)
    BAKED.objects.link(obj)
    obj["mat"] = "ground"
    return obj


for key, poly in BANKS.items():
    bank_mesh(f"baked:bank-{key}", poly, step=0.2)


# ---- willows ---------------------------------------------------------------------------
def willow_texture():
    """Willow foliage, 1024 x 2048, two halves:
    left (u 0-0.5): the crown's dark inner mass, short hanging leaf strokes over each other,
      nearly opaque, breaking into a ragged fringe at the bottom;
    right (u 0.5-1): two hanging branchlets (u 0.5-0.75, 0.75-1), a wavy stem thick with
      narrow leaves angled down, thinning to a loose tip: the strands of the curtain."""
    W, h = 1024, 2048
    img = np.zeros((h, W, 4), np.float32)
    r = np.random.default_rng(7)
    palette = np.array([
        (0.30, 0.36, 0.16), (0.38, 0.44, 0.20), (0.46, 0.50, 0.24), (0.22, 0.29, 0.14),
        (0.52, 0.55, 0.30), (0.34, 0.33, 0.17), (0.27, 0.34, 0.22), (0.58, 0.60, 0.34),
    ], np.float32)

    def dab(x_lo, x_hi, cx, cy, ln, wd, rgb, ang=0.0):
        """A leaf: a filled ellipse ln long, wd wide, tilted ang from hanging straight down,
        kept within columns x_lo..x_hi."""
        ext = ln + wd + 2
        x0, x1 = max(x_lo, int(cx - ext)), min(x_hi, int(cx + ext))
        y0, y1 = max(0, int(cy - ext)), min(h, int(cy + ext))
        if x1 <= x0 or y1 <= y0:
            return
        gy, gx = np.mgrid[y0:y1, x0:x1]
        dx, dy = gx - cx, gy - cy
        ca, sa = math.cos(ang), math.sin(ang)
        a_ = dx * ca - dy * sa
        b_ = dx * sa + dy * ca
        m = (a_ / wd) ** 2 + (b_ / ln) ** 2 <= 1.0
        sl = img[y0:y1, x0:x1]
        sl[m, :3] = rgb
        sl[m, 3] = 1.0

    # Four leaf clumps, 512 x 512 each, stacked down the left half: hanging leaves crowded into a
    # lobed, ragged blob, lit at the top and shaded under, thinning to loose leaves at its edge so
    # no card ever shows a straight side.
    for slot in range(4):
        y0c = slot * 512
        cx0, cy0 = 256, y0c + 256
        lobes = [r.uniform(0, 6.283) for _ in range(3)]
        def radius(th):
            return 185 * (1 + 0.13 * math.sin(3 * th + lobes[0]) + 0.08 * math.sin(5 * th + lobes[1]) + 0.05 * math.sin(8 * th + lobes[2]))
        for _ in range(5200):
            th = r.uniform(0, 2 * math.pi)
            # Denser at the heart, a loose scatter of single leaves at the rim.
            rr = radius(th) * (r.random() ** 0.62)
            cx = cx0 + math.cos(th) * rr
            cy = cy0 + math.sin(th) * rr * 0.92
            up = (cy0 - cy) / 200.0  # +1 at the top of the clump
            k = r.integers(len(palette))
            lift = 0.78 + 0.32 * max(-1.0, min(1.0, up)) + 0.1 * (1 - rr / 185)
            ang = math.radians(r.uniform(-38, 38))
            dab(0, 512, cx, cy, r.uniform(13, 21), r.uniform(3.0, 4.8), palette[k] * lift * r.uniform(0.88, 1.1), ang)
    # Two branchlets, each a bundle of three stems so a strand reads full, not a single line.
    for slot in range(2):
        lo, hi = 512 + slot * 256, 512 + (slot + 1) * 256
        for stem in range(3):
            x_c = lo + 128 + (stem - 1) * r.uniform(40, 60)
            end = h * r.uniform(0.82, 0.99)
            amp, freq, ph = r.uniform(4, 10), r.uniform(1.0, 2.5), r.uniform(0, 6.28)
            tone = r.uniform(0.7, 1.15)
            y = r.uniform(0, 60)
            side = 1
            while y < end:
                t = y / end
                sx = x_c + amp * math.sin(freq * t * 6.28 + ph)
                if r.random() < 0.97 - 0.45 * t * t:
                    k = r.integers(len(palette))
                    ln = r.uniform(22, 34) * (1 - 0.35 * t)
                    ang = side * math.radians(r.uniform(18, 40))
                    off = math.sin(ang) * ln * 0.9
                    dab(lo, hi, sx + off, y + math.cos(ang) * ln * 0.9, ln, r.uniform(4.0, 6.5), palette[k] * tone * r.uniform(0.85, 1.12), ang)
                    side = -side
                y += r.uniform(5, 9)
            # The stem itself, thin and brownish-green.
            for yy in range(int(end)):
                sx = int(x_c + amp * math.sin(freq * yy / end * 6.28 + ph))
                img[yy, max(lo, sx - 1):min(hi, sx + 2), :3] = (0.24, 0.26, 0.15)
                img[yy, max(lo, sx - 1):min(hi, sx + 2), 3] = 1.0
    img = img[::-1]  # Blender images start at the bottom row
    im = bpy.data.images.new("willow-leaves", W, h, alpha=True)
    im.pixels[:] = np.clip(img, 0, 1).ravel()
    im.filepath_raw = os.path.abspath(os.path.join(OUT, "willow.png"))
    im.file_format = "PNG"
    im.save()
    print(f"willow texture: mass {float(img[:, :512, 3].mean()):.2f}, strands {float(img[:, 512:, 3].mean()):.2f} opaque", flush=True)
    return im


WILLOW_IMG = willow_texture()


def bezier(p0, p1, p2, t):
    t = float(t)
    return (1 - t) ** 2 * p0 + 2 * (1 - t) * t * p1 + t * t * p2


def willow(index, spec):
    """A weeping willow as a mass, not a spray of twigs: three nested skirts of foliage
    strips falling from the crown's dome (inner ones darker), each strip a strip of the
    painted foliage texture, with normals taken from the crown's ellipsoid so it shades
    like one soft cloud, lit on top and dark within."""
    fx, fz = spec["at"]
    H, R = spec["height"], spec["radius"]
    lean, toward = spec["lean"], spec["toward"]
    lean_dir = Vector((math.sin(toward), math.cos(toward), 0))
    foot = B(fx, -0.05, fz)
    top = foot + Vector((0, 0, H * 0.42)) + lean_dir * H * 0.42 * math.tan(lean)

    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    trunk = [bezier(foot, foot + Vector((0, 0, H * 0.25)) + lean_dir * 0.2, top, t) for t in np.linspace(0, 1, 7)]
    tube(bm, uv, trunk, 0.36, 0.22, sides=9)
    # Root flare: a few short buttresses into the bank.
    for k in range(5):
        a = 2 * math.pi * k / 5 + rng.uniform(-0.3, 0.3)
        out = Vector((math.cos(a), math.sin(a), 0))
        tube(bm, uv, [foot + Vector((0, 0, 0.7)), foot + out * 0.35 + Vector((0, 0, 0.2)), foot + out * 0.7 + Vector((0, 0, -0.1))], 0.16, 0.05, sides=5)
    crown_c = top + Vector((0, 0, H * 0.18))
    limb_tips, branches = [], []
    # A few heavy limbs spreading from the fork, not a bundle of poles: they lean well out
    # before they rise into the crown.
    for k in range(5):
        a = 2 * math.pi * k / 5 + rng.uniform(-0.35, 0.35)
        out = Vector((math.cos(a), math.sin(a), 0))
        tip = crown_c + out * R * rng.uniform(0.5, 0.7) + Vector((0, 0, H * rng.uniform(0.2, 0.32)))
        mid = top + out * R * rng.uniform(0.3, 0.4) + Vector((0, 0, H * 0.1))
        # The bare limb stops short of its tip, inside the foliage: no dark stick pokes out over the crown.
        pts = [bezier(top, mid, tip, t) for t in np.linspace(0, 0.82, 7)]
        tube(bm, uv, pts, 0.17, 0.06, sides=8)
        limb_tips.append((tip, a))
    # Secondary branches arch out from each limb over the dome, to a lobed, uneven rim:
    # the strands of the curtain hang from them.
    seed = rng.uniform(0, 100)
    z_peak = crown_c.z + H * 0.5
    for tip, a in limb_tips:
        for j in range(rng.randint(4, 6)):
            b = a + rng.uniform(-0.7, 0.7)
            out = Vector((math.cos(b), math.sin(b), 0))
            lobe = 1 + 0.25 * noise.noise(Vector((math.cos(b) * 1.4 + seed, math.sin(b) * 1.4, 0.3)))
            reach = R * rng.uniform(0.75, 1.05) * lobe
            end = crown_c + out * reach + Vector((0, 0, H * rng.uniform(0.0, 0.18)))
            ctrl = tip + out * reach * 0.45 + Vector((0, 0, rng.uniform(0.05, 0.35)))
            pts = [bezier(tip, ctrl, end, t) for t in np.linspace(0, 1, 6)]
            branches.append(pts)  # drawn leafy, with the strands (below)
    me = bpy.data.meshes.new(f"willow:trunk-{index}")
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    trunk_obj = bpy.data.objects.new(f"willow:trunk-{index}", me)
    LIVE.objects.link(trunk_obj)
    trunk_obj["mat"] = "bark"

    # The crown's ellipsoid: centre and radii (Blender frame), for shading normals.
    top_z = crown_c.z + H * 0.6
    ell_c = Vector((crown_c.x, crown_c.y, (top_z + WATER + 0.6) / 2))
    ell_r = Vector((R * 1.05, R * 1.05, (top_z - WATER) / 2))

    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    col = bm.loops.layers.color.new("Col")
    normals = {}

    def ell_normal(co):
        q = co - ell_c
        return Vector((q.x / ell_r.x ** 2, q.y / ell_r.y ** 2, max(q.z, -ell_r.z * 0.3) / ell_r.z ** 2)).normalized()

    def clump(c, facing, size, shade, sway, roll):
        """A square card of one of the four leaf clumps, centred on c, turned to `facing`
        and rolled about it; its normals are the crown's, so all of them shade as one cloud."""
        f = facing.normalized()
        right = f.cross(Vector((0, 0, 1)))
        if right.length < 0.2:
            right = Vector((1, 0, 0))
        right.normalize()
        up = right.cross(f).normalized()
        rot = Matrix.Rotation(roll, 3, f)
        right, up = rot @ right, rot @ up
        slot = rng.randrange(4)
        v_lo, v_hi = 1 - (slot + 1) * 0.25, 1 - slot * 0.25
        h = size / 2
        corners = [c - right * h - up * h, c + right * h - up * h, c + right * h + up * h, c - right * h + up * h]
        vs = [bm.verts.new(p) for p in corners]
        for v in vs:
            normals[v] = ell_normal(v.co)
        face = bm.faces.new(vs)
        phase = rng.random()
        for loop, (u_, v_) in zip(face.loops, ((0.0, v_lo), (0.5, v_lo), (0.5, v_hi), (0.0, v_hi))):
            loop[uv].uv = (u_ * 0.98 + 0.005, v_ * 0.995 + 0.0025)
            loop[col] = (sway, phase, shade, 1)

    # The crown: overlapping clumps over a lobed dome, from the shoulder (where the strands
    # leave it) to the top, facing outward; darker ones within so the heart is never sky.
    # Low and broad, no higher than the branches the strands fall from: a willow is a fountain, not a cap.
    dome_c = crown_c + Vector((0, 0, H * 0.1))
    dome_r, dome_h = R * 0.76, H * 0.27
    # Not one cap: a crown of several rounded heads at different heights, the tallest off-centre,
    # so the top reads as a broken, billowing line against the sky (as Monet's willows rise in
    # tufts), never a level lid over a curtain.
    heads = [(dome_c, dome_r, dome_h)]
    for k in range(rng.randint(3, 4)):
        a = 2 * math.pi * k / 4 + rng.uniform(-0.5, 0.5)
        off = R * rng.uniform(0.22, 0.5)
        r_ = R * rng.uniform(0.38, 0.55)
        lift = H * rng.uniform(0.04, 0.24) * (1.25 if k == 0 else 1.0)
        heads.append((dome_c + Vector((math.cos(a) * off, math.sin(a) * off, lift)), r_, r_ * rng.uniform(0.7, 0.95)))
    n_out = int(13 * R * R)
    for i_ in range(n_out):
        hc, hr, hh = heads[0] if rng.random() < 0.45 else rng.choice(heads[1:])
        a = rng.uniform(0, 2 * math.pi)
        el = math.asin(rng.uniform(-0.25, 1.0))
        lobe = 1 + 0.18 * noise.noise(Vector((math.cos(a) * 1.3 + seed, math.sin(a) * 1.3, el)))
        d = Vector((math.cos(a) * math.cos(el) * hr * lobe, math.sin(a) * math.cos(el) * hr * lobe, math.sin(el) * hh))
        c = hc + d * rng.uniform(0.86, 1.02)
        facing = Vector((d.x / hr, d.y / hr, d.z / hh * 0.45)) + Vector((rng.uniform(-0.4, 0.4), rng.uniform(-0.4, 0.4), rng.uniform(-0.2, 0.3)))
        size = rng.uniform(1.1, 1.7) * (R / 3.6) ** 0.5
        shade = 0.68 + 0.32 * max(0.0, math.sin(el))
        clump(c, facing, size, min(1.0, shade * rng.uniform(0.9, 1.08)), 0.04 + 0.06 * (1 - math.sin(el)), rng.uniform(0, 6.283))

    # The curtain: strands hanging from the secondary branches, each a card of the
    # branchlet texture facing outward, the outer ones nearly to the water, so the
    # silhouette is ragged and light comes through between them.
    n_strands = int(110 * R)
    for _ in range(n_strands):
        r_pick = rng.random()
        if r_pick < 0.2:
            # From the shoulders of the crown's heads, so the curtain falls in tiers from a broken top.
            hc, hr, hh = rng.choice(heads[1:])
            ia = rng.uniform(0, 2 * math.pi)
            el = rng.uniform(0.0, 0.5)
            root = hc + Vector((math.cos(ia) * math.cos(el) * hr, math.sin(ia) * math.cos(el) * hr, math.sin(el) * hh))
        elif r_pick < 0.42:
            # Under the dome too, shorter: the crown hangs as one curtain, never a cap on a bare pole.
            ia = rng.uniform(0, 2 * math.pi)
            ir = R * rng.uniform(0.15, 0.55)
            root = crown_c + Vector((math.cos(ia) * ir, math.sin(ia) * ir, H * rng.uniform(0.02, 0.18)))
        else:
            pts = rng.choice(branches)
            t0 = rng.uniform(0.0, 1.0) ** 0.6
            i0 = min(len(pts) - 2, int(t0 * (len(pts) - 1)))
            f0 = t0 * (len(pts) - 1) - i0
            root = pts[i0].lerp(pts[i0 + 1], f0) + Vector((rng.uniform(-0.15, 0.15), rng.uniform(-0.15, 0.15), 0))
        rel = root - crown_c
        rel.z = 0
        d = rel.length
        out = rel.normalized() if d > 0.05 else Vector((1, 0, 0))
        if d > R * 0.65 and rng.random() < 0.8:
            bottom = WATER + rng.uniform(0.15, 2.4)
        else:
            bottom = root.z - rng.uniform(1.2, 3.2)
        length = max(0.8, root.z - bottom)
        twist = rng.uniform(-0.55, 0.55)
        side = Vector((-out.y, out.x, 0))
        side = (side * math.cos(twist) + out * math.sin(twist)).normalized()
        hw = rng.uniform(0.17, 0.28)
        slot = rng.randrange(2)
        u_lo, u_hi = 0.5 + slot * 0.25, 0.75 + slot * 0.25
        phase = rng.random()
        drift = rng.uniform(0.05, 0.35)
        shade = min(1.0, 0.62 + 0.38 * d / R)
        prev = None
        segs = 7
        for i in range(segs + 1):
            t = i / segs
            arch = min(1.0, t * length / 0.6)
            p = root + out * (0.25 * math.sin(arch * math.pi * 0.5) + drift * t) + Vector((0, 0, 0.18 * math.sin(arch * math.pi) - length * t))
            w_here = hw * (1 - 0.35 * t)
            v0, v1 = bm.verts.new(p - side * w_here), bm.verts.new(p + side * w_here)
            for v in (v0, v1):
                q = v.co - ell_c
                normals[v] = Vector((q.x / ell_r.x ** 2, q.y / ell_r.y ** 2, max(q.z, -ell_r.z * 0.3) / ell_r.z ** 2)).normalized()
            if prev:
                quad = [prev[0], prev[1], v1, v0]
                gn = (prev[1].co - prev[0].co).cross(v0.co - prev[0].co)
                if gn.dot(out) < 0:
                    quad = list(reversed(quad))
                f = bm.faces.new(quad)
                for loop in f.loops:
                    lv = loop.vert
                    tt = prev[2] if lv in (prev[0], prev[1]) else t
                    uu = u_hi if lv in (prev[1], v1) else u_lo
                    loop[uv].uv = (uu, 1 - tt)
                    loop[col] = (tt, phase, min(1.0, shade + (0.1 if tt < 0.15 else 0.0)), 1)
            prev = (v0, v1, t)
    me = bpy.data.meshes.new(f"willow:strands-{index}")
    bm.to_mesh(me)
    vn = [normals[v] for v in bm.verts]
    bm.free()
    me.normals_split_custom_set_from_vertices(vn)
    obj = bpy.data.objects.new(f"willow:strands-{index}", me)
    LIVE.objects.link(obj)
    obj["mat"] = "willow"
    return trunk_obj, obj


def willow_materials():
    bark = bpy.data.materials.new("bark")
    bark.use_nodes = True
    bark.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.09, 0.075, 0.06, 1)
    leaf = bpy.data.materials.new("willow")
    leaf.use_nodes = True
    nt = leaf.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = WILLOW_IMG
    tex.extension = "REPEAT"
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(tex.outputs["Alpha"], bsdf.inputs["Alpha"])
    bsdf.inputs["Roughness"].default_value = 0.7
    # Leaves let a little light through.
    if "Transmission Weight" in bsdf.inputs:
        bsdf.inputs["Transmission Weight"].default_value = 0.0
    if "Subsurface Weight" in bsdf.inputs:
        pass
    leaf.blend_method = "CLIP" if hasattr(leaf, "blend_method") else None
    return bark, leaf


BARK_MAT, WILLOW_MAT = willow_materials()


def arch_frame(cx, cz, half, along_x=True):
    """Map (u across the arch, y, w through it) to Blender: the arch spans x (along_x) or z, centred at (cx, cz)."""
    def F(u, y, w):
        return B(cx + u, y, cz + w) if along_x else B(cx + w, y, cz + u)
    return F


ARCHES = [
    # Over the quay's water edge in the harbour (drawn only with the harbour), and over the jetty's end, answering it.
    ("", arch_frame(0.0, HB["arch"], 1.5), 1.5),
    ("-jetty", arch_frame(J["arch"], (J["z0"] + J["z1"]) / 2, (J["z1"] - J["z0"]) / 2 - 0.08, along_x=False), (J["z1"] - J["z0"]) / 2 - 0.08),
]


def garden_arch(tag, F, half):
    """A green iron arch, after the arches of Monet's Grande Allee: two hoops joined by bars."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    rise = 2.55
    for w in (0.2, -0.2):
        pts = [F(-half, -0.02, w), F(-half, rise, w)]
        pts += [F(-half * math.cos(a), rise + half * 0.62 * math.sin(a), w) for a in np.linspace(0.12, math.pi - 0.12, 15)]
        pts += [F(half, rise, w), F(half, -0.02, w)]
        tube(bm, uv, pts, 0.032, 0.032, sides=6)
    for a in np.linspace(0, math.pi, 7):
        u, y = -half * math.cos(float(a)), rise + half * 0.62 * math.sin(float(a))
        tube(bm, uv, [F(u, y, 0.2), F(u, y, -0.2)], 0.02, 0.02, sides=5)
    for y in (0.6, 1.3, 2.0):
        for u in (-half, half):
            tube(bm, uv, [F(u, y, 0.2), F(u, y, -0.2)], 0.02, 0.02, sides=5)
    me = bpy.data.meshes.new(f"live:arch{tag}")
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(f"live:arch{tag}", me)
    LIVE.objects.link(obj)
    obj["mat"] = "iron"
    obj.data.materials.append(BARK_MAT)


for tag, F, half in ARCHES:
    garden_arch(tag, F, half)


def rose_texture():
    """A spray of rose leaves with a few pale pink blooms, 512 x 512, alpha cut out."""
    s = 512
    img = np.zeros((s, s, 4), np.float32)
    yy, xx = np.mgrid[0:s, 0:s].astype(np.float32)
    r = random.Random(11)
    for _ in range(120):
        cx, cy = r.uniform(40, s - 40), r.uniform(40, s - 40)
        if math.hypot(cx - s / 2, cy - s / 2) > s * 0.45:
            continue
        ln, wd, ang = r.uniform(20, 34), r.uniform(10, 16), r.uniform(0, math.pi)
        ca, sa = math.cos(ang), math.sin(ang)
        u = (xx - cx) * ca + (yy - cy) * sa
        v = -(xx - cx) * sa + (yy - cy) * ca
        t = np.clip(u / ln, -1, 1)
        m = (np.abs(v) < wd * np.sqrt(np.clip(1 - t * t, 0, 1))) & (np.abs(u) < ln)
        g = r.uniform(0, 1)
        img[m, :3] = [0.13 + 0.08 * g, 0.24 + 0.1 * g, 0.09 + 0.04 * g]
        img[m, 3] = 1
    for _ in range(9):
        cx, cy, rad = r.uniform(90, s - 90), r.uniform(90, s - 90), r.uniform(18, 30)
        d = np.hypot(xx - cx, yy - cy)
        petals = rad * (0.82 + 0.18 * np.cos(5 * np.arctan2(yy - cy, xx - cx) + r.uniform(0, 6)))
        m = d < petals
        shade = np.clip(0.75 + 0.25 * (d / rad), 0, 1)[m]
        img[m, 0] = 0.95 * shade
        img[m, 1] = 0.70 * shade
        img[m, 2] = 0.72 * shade
        img[m, 3] = 1
    img = img[::-1]
    im = bpy.data.images.new("roses", s, s, alpha=True)
    im.pixels[:] = img.ravel()
    im.filepath_raw = os.path.abspath(os.path.join(OUT, "roses.png"))
    im.file_format = "PNG"
    im.save()


def rose_cards(tag, F, half):
    """Cards of rose leaves crowding the arch's hoops and top, every way round."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    rise = 2.55
    spots = []
    for a in np.linspace(0.0, math.pi, 22):
        spots.append((-half * math.cos(float(a)), rise + half * 0.62 * math.sin(float(a))))
    for y in np.linspace(0.5, 2.5, 7):
        spots += [(-half, float(y)), (half, float(y))]
    for u, y in spots:
        for _ in range(3):
            c = F(u + rng.uniform(-0.12, 0.12), y + rng.uniform(-0.12, 0.12), rng.uniform(-0.3, 0.3))
            size = rng.uniform(0.35, 0.6)
            rot = Matrix.Rotation(rng.uniform(0, math.pi), 3, "Z") @ Matrix.Rotation(rng.uniform(-0.6, 0.6), 3, "X")
            corners = [rot @ Vector((dx * size, 0, dz * size)) for dx, dz in ((-0.5, -0.5), (0.5, -0.5), (0.5, 0.5), (-0.5, 0.5))]
            f = bm.faces.new([bm.verts.new(c + k) for k in corners])
            for loop, (uu, vv) in zip(f.loops, ((0, 0), (1, 0), (1, 1), (0, 1))):
                loop[uv].uv = (uu, vv)
    me = bpy.data.meshes.new(f"live:roses{tag}")
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(f"live:roses{tag}", me)
    LIVE.objects.link(obj)
    obj["mat"] = "roses"
    obj.data.materials.append(WILLOW_MAT)


rose_texture()
for tag, F, half in ARCHES:
    rose_cards(tag, F, half)
for i, spec in enumerate(SPEC["willows"]):
    t, s = willow(i, spec)
    t.data.materials.append(BARK_MAT)
    s.data.materials.append(WILLOW_MAT)
# The north bank's two, behind the bridge (5 and 6: noon's are 3 and 4).
for i, spec in enumerate(SPEC["northWillows"]):
    t, s = willow(5 + i, spec)
    t.data.materials.append(BARK_MAT)
    s.data.materials.append(WILLOW_MAT)


# ---- assets for the page to scatter: lily pads, a water lily, reeds ----------------------
def lily_pad_texture():
    """Lily pads, 512 x 512, four in a 2 x 2 atlas: round, notched to the centre, veins
    running out from it, mottled with bronze and lighter green, the rim a little darker
    and turned up into the light. Alpha soft over a pixel or two at the outline."""
    s_ = 512
    img = np.zeros((s_, s_, 4), np.float32)
    r = np.random.default_rng(31)
    yy, xx = np.mgrid[0:256, 0:256].astype(np.float32)
    bases = [(0.24, 0.40, 0.13), (0.20, 0.34, 0.16), (0.30, 0.42, 0.14), (0.26, 0.33, 0.12)]
    for k in range(4):
        dx, dy = xx - 128, yy - 128
        rad = np.hypot(dx, dy) / 118.0
        ang = np.arctan2(dy, dx)
        notch_at = r.uniform(0, 2 * math.pi)
        notch_w = math.radians(r.uniform(14, 22))
        da = np.angle(np.exp(1j * (ang - notch_at)))
        wob = 1 + 0.012 * np.sin(ang * 3 + k) + 0.006 * np.sin(ang * 7 + 2 * k)
        # Inside the disc, and outside the notch's wedge (which narrows to the centre).
        edge = wob - rad
        notch = np.abs(da) - notch_w * np.clip(rad, 0.0, 1.0) ** 0.3
        alpha = np.clip(edge * 70, 0, 1) * np.clip(notch * 40 + 0.5 * (rad < 0.06), 0, 1)
        base = np.array(bases[k], np.float32)
        # Mottling: soft blotches at three scales (smooth value noise, no grid in it).
        def smooth_noise(cells):
            g = r.random((cells + 2, cells + 2)).astype(np.float32)
            fx, fy = xx / 256 * cells, yy / 256 * cells
            ix, iy = fx.astype(int), fy.astype(int)
            tx, ty = fx - ix, fy - iy
            tx, ty = tx * tx * (3 - 2 * tx), ty * ty * (3 - 2 * ty)
            a0 = g[iy, ix] * (1 - tx) + g[iy, ix + 1] * tx
            a1 = g[iy + 1, ix] * (1 - tx) + g[iy + 1, ix + 1] * tx
            return a0 * (1 - ty) + a1 * ty - 0.5
        n1 = 1.1 * smooth_noise(4) + 0.6 * smooth_noise(9) + 0.3 * smooth_noise(19)
        c = base[None, None, :] * (1 + 0.22 * n1[..., None])
        bronze = np.array((0.42, 0.30, 0.14), np.float32)
        c = c + (bronze - c) * np.clip((n1 - 0.2) * 2.5, 0, 1)[..., None] * 0.7
        # Veins: fine light lines out from the centre.
        vein = np.abs(np.sin(ang * 9 + 0.5 * np.sin(rad * 4 + k)))
        c *= (1 + 0.07 * np.clip(1 - vein / 0.1, 0, 1) * np.clip(rad * 3, 0, 1) * (1 - rad * 0.6))[..., None]
        # Towards the rim a little darker, then the upturned rim catching light.
        c *= (1 - 0.18 * np.clip((rad - 0.7) / 0.25, 0, 1))[..., None]
        rim = np.clip(1 - np.abs(edge) * 30, 0, 1)
        c = c + (np.array((0.55, 0.52, 0.26)) - c) * (rim * 0.55)[..., None]
        oy, ox = (k // 2) * 256, (k % 2) * 256
        img[oy:oy + 256, ox:ox + 256, :3] = np.clip(c, 0, 1)
        img[oy:oy + 256, ox:ox + 256, 3] = alpha
    img = img[::-1]
    im = bpy.data.images.new("lilypads", s_, s_, alpha=True)
    im.pixels[:] = img.ravel()
    im.filepath_raw = os.path.abspath(os.path.join(OUT, "lilypad.png"))
    im.file_format = "PNG"
    im.save()


def lily_pad(index):
    """A pad of radius 1 (scaled per instance): one textured quad (lilypad.png, quadrant
    `index`), so its outline is round and its face mottled, never a fan of facets."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    u0, v0 = (index % 2) * 0.5, (index // 2) * 0.5
    vs = [bm.verts.new((x, y, 0.004)) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    f = bm.faces.new(vs)
    # Image rows run top-down in the atlas (it was flipped on save); glTF's v runs down too.
    for loop, (a_, b_) in zip(f.loops, ((0, 1), (1, 1), (1, 0), (0, 0))):
        loop[uv].uv = (u0 + a_ * 0.5, 1 - (v0 + b_ * 0.5))
    me = bpy.data.meshes.new(f"asset:lily-pad-{index}")
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(me.name, me)
    ASSETS.objects.link(obj)
    return obj


def lily_flower():
    """A water lily, 0.14 m across: two rings of cupped, pointed petals round a yellow heart."""
    bm = bmesh.new()
    col = bm.loops.layers.color.new("Col")

    def petal(yaw, tilt, length, wdt, tip_col, base_col):
        pts = []
        for i in range(4):
            t = i / 3
            for s in (-1, 0, 1):
                half = wdt * math.sin(math.pi * min(0.999, t * 0.9 + 0.05)) * (1 - t * 0.35)
                cup = 0.25 * half * (1 - s * s)  # the middle line sits lower: cupped
                x = t * length
                z = t * length * math.tan(tilt) + (-cup if s else 0) - 0.0
                y = s * half
                p = Matrix.Rotation(yaw, 3, "Z") @ Vector((x, y, z + 0.01))
                pts.append((p, t))
        vs = [bm.verts.new(p) for p, _ in pts]
        for i in range(3):
            for s in range(2):
                a, b = i * 3 + s, i * 3 + s + 1
                q = [vs[a], vs[a + 3], vs[b + 3], vs[b]]
                f = bm.faces.new(q)
                for loop, idx in zip(f.loops, [a, a + 3, b + 3, b]):
                    t = pts[idx][1]
                    c = [base_col[k] + (tip_col[k] - base_col[k]) * t ** 2 for k in range(3)]
                    loop[col] = (*c, 1)

    for i in range(10):
        petal(2 * math.pi * i / 10, math.radians(22), 0.075, 0.017, (0.86, 0.62, 0.66), (0.95, 0.92, 0.88))
    for i in range(8):
        petal(2 * math.pi * (i + 0.5) / 8, math.radians(48), 0.06, 0.015, (0.93, 0.74, 0.78), (0.97, 0.95, 0.92))
    for i in range(12):
        petal(2 * math.pi * i / 12, math.radians(70), 0.022, 0.004, (0.95, 0.72, 0.12), (0.9, 0.6, 0.1))
    me = bpy.data.meshes.new("asset:lily-flower")
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(me.name, me)
    ASSETS.objects.link(obj)
    return obj


def reed_clump():
    """Flag irises and reeds at the water's edge: tapering blades, some bending over."""
    bm = bmesh.new()
    col = bm.loops.layers.color.new("Col")
    for b in range(34):
        a = rng.uniform(0, 2 * math.pi)
        r = rng.uniform(0, 0.22)
        root = Vector((math.cos(a) * r, math.sin(a) * r, -0.05))
        h = rng.uniform(0.55, 1.35)
        lean = Vector((math.cos(a), math.sin(a), 0)) * rng.uniform(0.05, 0.35)
        bend = rng.uniform(0.0, 0.5)
        wdt = rng.uniform(0.012, 0.026)
        side = Vector((-math.sin(a + 1.2), math.cos(a + 1.2), 0))
        prev = None
        segs = 6
        g = rng.uniform(0, 1)
        for i in range(segs + 1):
            t = i / segs
            p = root + Vector((0, 0, h * t)) + lean * t * h + Vector((0, 0, -bend * h * t ** 3)) + lean.normalized() * bend * h * 0.4 * t ** 2
            hw = wdt * (1 - t) + 0.001
            v0, v1 = bm.verts.new(p - side * hw), bm.verts.new(p + side * hw)
            if prev:
                f = bm.faces.new([prev[0], prev[1], v1, v0])
                for loop, tt in zip(f.loops, [prev[2], prev[2], t, t]):
                    c = (0.16 + 0.12 * g + 0.15 * tt * tt, 0.27 + 0.1 * g + 0.05 * tt, 0.09 + 0.02 * g, 1)
                    loop[col] = c
            prev = (v0, v1, t)
        # Now and then a flag iris: a yellow or violet bloom on a stalk among the blades.
        if b % 29 == 0:
            top = root + Vector((0, 0, h * 0.95)) + lean * h * 0.6
            hue = (0.36, 0.32, 0.5)  # violet only: the yellow ones read as scraps of paper
            for k in range(3):
                a2 = a + k * 2.094
                d = Vector((math.cos(a2), math.sin(a2), 0))
                vs = [bm.verts.new(top), bm.verts.new(top + d * 0.03 + Vector((0, 0, 0.022)) + Vector((-d.y, d.x, 0)) * 0.012),
                      bm.verts.new(top + d * 0.045 - Vector((0, 0, 0.025))), bm.verts.new(top + d * 0.03 + Vector((0, 0, 0.022)) - Vector((-d.y, d.x, 0)) * 0.012)]
                f = bm.faces.new(vs)
                for loop in f.loops:
                    loop[col] = (*hue, 1)
    me = bpy.data.meshes.new("asset:reeds")
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(me.name, me)
    ASSETS.objects.link(obj)
    return obj


lily_pad_texture()
for i in range(3):
    lily_pad(i)
lily_flower()
reed_clump()

# ---- where things grow (room-local) ------------------------------------------------------
meta = {"lilies": [], "flowers": [], "reeds": [], "plants": {}}

# Lily pads in long drifts across the water, parallel to the bridge, with clear lanes between,
# as in the 1899 painting: each band wavers and thins at its ends.
bands = []
zc = 5.0
while zc > -30:
    bands.append((zc, rng.uniform(1.6, 3.4), rng.uniform(-20, 0), rng.uniform(20, 40), rng.uniform(0, 6.283)))
    zc -= rng.uniform(2.3, 3.6)


def lily_spot(x, z):
    for zc, w, xa, length, ph in bands:
        if not xa < x < xa + length:
            continue
        t = (x - xa) / length
        half = w / 2 * math.sin(math.pi * t) ** 0.4 * (0.75 + 0.35 * noise.noise(Vector((x * 0.35, zc, 0.5))))
        if abs(z - (zc + 0.7 * math.sin(x * 0.28 + ph))) < half:
            return True
    return False


def in_pond(x, z, k=0.97):
    P_ = SPEC["pond"]
    return math.hypot((x - P_["cx"]) / P_["rx"], (z - P_["cz"]) / P_["rz"]) < k


z = 3.0
while z > -21:
    x = -15.0
    while x < 14:
        px, pz = x + rng.uniform(-0.2, 0.2), z + rng.uniform(-0.2, 0.2)
        x += rng.uniform(0.16, 0.27)
        if in_channel(px, pz, 0.5) or not lily_spot(px, pz) or not in_pond(px, pz):
            continue
        if on_boards(px, pz, 0.35) or bank_dist(px, pz) > -0.3:
            continue
        # Many small pads and a few big ones, as Monet lays them in: short dabs, not a carpet of plates.
        s = rng.uniform(0.06, 0.17) if rng.random() < 0.85 else rng.uniform(0.17, 0.26)
        meta["lilies"].append([round(px, 3), round(pz, 3), round(s, 3), round(rng.uniform(0, 6.283), 3), rng.randrange(3)])
        if rng.random() < 0.09:
            meta["flowers"].append([round(px + rng.uniform(-0.1, 0.1), 3), round(pz + rng.uniform(-0.1, 0.1), 3), round(rng.uniform(0.6, 1.1), 3), round(rng.uniform(0, 6.283), 3)])
    z -= 0.22

# Layers between the drifts: a scatter of single small pads on the open water, and a few
# rafts of big old pads near the boards and bridge with buds and full blooms, so near,
# middle and far water each read differently.
for _ in range(900):
    px, pz = rng.uniform(-15, 14), rng.uniform(-21, 1.5)
    if lily_spot(px, pz) or rng.random() < 0.6 or on_boards(px, pz, 0.35) or bank_dist(px, pz) > -0.3 or not in_pond(px, pz) or in_channel(px, pz, 0.5):
        continue
    meta["lilies"].append([round(px, 3), round(pz, 3), round(rng.uniform(0.08, 0.2), 3), round(rng.uniform(0, 6.283), 3), rng.randrange(3)])
# The foreground of the 1899 view (between the jetty and the bridge, in drifts across it, open
# water between them for the sky), north of the bridge, and east of the island.
for cx, cz in ((0.9, -3.7), (-1.9, -4.7), (2.8, -5.1), (-0.5, -6.5), (1.9, -7.7), (0.4, -8.9), (2.8, -9.2), (-2.0, -9.3), (5.4, -6.4), (-1.5, -13.4), (11.6, -9.2)):
    for _ in range(70):
        # Each raft spread along the bridge (wider than deep), as the painting's drifts lie across the view.
        a, rr = rng.uniform(0, 6.283), 1.3 * math.sqrt(rng.random())
        px, pz = cx + math.cos(a) * rr * 1.5, cz + math.sin(a) * rr * 0.7
        if on_boards(px, pz, 0.3) or bank_dist(px, pz) > -0.25:
            continue
        meta["lilies"].append([round(px, 3), round(pz, 3), round(rng.uniform(0.07, 0.18), 3), round(rng.uniform(0, 6.283), 3), rng.randrange(3)])
        if rng.random() < 0.16:
            meta["flowers"].append([round(px, 3), round(pz, 3), round(rng.choice((0.5, 0.8, 1.1)), 3), round(rng.uniform(0, 6.283), 3)])

# As in the 1899 canvas: a bed of tall grasses seen under and through the bridge, behind it on
# the north bank's foot, and a mass of them at the bridge's east end spilling over the water.
for x0_, x1_, z0_, z1_, n_ in ((-4.6, 3.8, -13.9, -12.25, 70), (3.0, 5.4, -12.4, -9.4, 34)):
    for _ in range(n_):
        x, z = rng.uniform(x0_, x1_), rng.uniform(z0_, z1_)
        if on_boards(x, z, 0.3) or bank_dist(x, z) > 0.6:
            continue
        meta["reeds"].append([round(x, 3), round(z, 3), round(rng.uniform(0.9, 1.45), 3), round(rng.uniform(0, 6.283), 3)])

# Reeds and irises along the shores, thinning out toward the boards.
for key, poly in BANKS.items():
    n = len(poly)
    for i in range(n):
        (x0, z0), (x1, z1) = poly[i], poly[(i + 1) % n]
        length = math.hypot(x1 - x0, z1 - z0)
        for k in range(int(length / 0.32)):
            t = rng.random()
            x = x0 + (x1 - x0) * t + rng.uniform(-0.3, 0.3)
            z = z0 + (z1 - z0) * t + rng.uniform(-0.3, 0.3)
            if on_boards(x, z, 0.45) or inside(OUTLINE, x, z) or signed_dist(OUTLINE, x, z) > -0.4:
                continue
            # Nothing tall right in front of the jetty, between the visitor and the lilies.
            if -3.7 < x < 0 and -6.4 < z < 0.4:
                continue
            meta["reeds"].append([round(x, 3), round(z, 3), round(rng.uniform(0.7, 1.25), 3), round(rng.uniform(0, 6.283), 3)])


def scatter(model, count, ok, scale=(0.8, 1.2), y=None, tries=40, r=None):
    r = r or rng
    out = []
    for _ in range(count * tries):
        if len(out) >= count:
            break
        x = r.uniform(-12, 11)
        z = r.uniform(-19, 2.0)
        if not ok(x, z):
            continue
        gy = y if y is not None else ground_y(x, z)
        out.append([round(x, 3), round(gy, 3), round(z, 3), round(r.uniform(0, 6.283), 3), round(r.uniform(*scale), 3)])
    meta["plants"].setdefault(model, []).extend(out)


def ground_y(x, z):
    best = None
    for poly in BANKS.values():
        if signed_dist(poly, x, z) > -0.2:
            h = bank_height(x, z, poly)
            best = h if best is None else max(best, h)
    return best if best is not None else WATER


def off_path(x, z, m=0.45):
    return not inside(OUTLINE, x, z) and signed_dist(OUTLINE, x, z) < -m and not on_boards(x, z, 0.3)


def near_willow(x, z, r=3.0):
    return any(math.hypot(x - w["at"][0], z - w["at"][1]) < r for w in SPEC["willows"])


scatter("grass_medium_01", 30, lambda x, z: 0.1 < bank_dist(x, z) and off_path(x, z, 0.3))
scatter("grass_medium_02", 140, lambda x, z: 0.2 < bank_dist(x, z) and off_path(x, z, 0.3))
scatter("fern_02", 16, lambda x, z: 0.8 < bank_dist(x, z) and off_path(x, z, 0.8) and near_willow(x, z, 2.6), (0.6, 0.9))
scatter("shrub_02", 7, lambda x, z: 2.0 < bank_dist(x, z) and off_path(x, z, 1.5), (0.35, 0.55))
scatter("shrub_03", 18, lambda x, z: 0.6 < bank_dist(x, z) and off_path(x, z, 0.6), (0.9, 1.3))
scatter("periwinkle_plant", 14, lambda x, z: 0.3 < bank_dist(x, z) and off_path(x, z, 0.35), (1.0, 1.5))
scatter("nettle_plant", 12, lambda x, z: 0.0 < bank_dist(x, z) < 1.0 and off_path(x, z, 0.5), (0.9, 1.3))
scatter("rock_moss_set_02", 0, lambda x, z: 0.0 < bank_dist(x, z) < 0.6 and off_path(x, z, 0.4) and abs(z - (BR["zN"] + BR["zS"]) / 2) < 3, (0.25, 0.35))
# Each spot shows one plant of a model's row (the page used to draw the whole row
# at every spot): more spots on the near banks keep them as full. Their own
# random stream, so everything placed after this (the willow ring) stays put.
more = random.Random(1907)
scatter("grass_medium_01", 40, lambda x, z: 0.1 < bank_dist(x, z) and off_path(x, z, 0.3), r=more)
scatter("grass_medium_02", 120, lambda x, z: 0.2 < bank_dist(x, z) and off_path(x, z, 0.3), r=more)
scatter("fern_02", 24, lambda x, z: 0.8 < bank_dist(x, z) and off_path(x, z, 0.8) and near_willow(x, z, 2.6), (0.6, 0.9), r=more)
scatter("shrub_03", 18, lambda x, z: 0.6 < bank_dist(x, z) and off_path(x, z, 0.6), (0.9, 1.3), r=more)
scatter("periwinkle_plant", 30, lambda x, z: 0.3 < bank_dist(x, z) and off_path(x, z, 0.35), (1.0, 1.5), r=more)
scatter("nettle_plant", 14, lambda x, z: 0.0 < bank_dist(x, z) < 1.0 and off_path(x, z, 0.5), (0.9, 1.3), r=more)
# Trees round the far shore of the pond, lost in the morning haze.
# ---- the pond's far shore: a ring of rising bank closing the garden in -----------------------
P = SPEC["pond"]


NOON = SPEC["noon"]
P2 = NOON["pond"]
NW = NOON["walk"]


def pond_e0(x, z):
    """Ellipse distance from the morning pond's centre (1 on its shore), the shore wavering a little."""
    e = math.hypot((x - P["cx"]) / P["rx"], (z - P["cz"]) / P["rz"])
    return e + 0.06 * noise.noise(Vector((x * 0.12, z * 0.12, 4.4)))


def noon_e(x, z):
    """The same for the noon pond."""
    e = math.hypot((x - P2["cx"]) / P2["rx"], (z - P2["cz"]) / P2["rz"])
    return e + 0.06 * noise.noise(Vector((x * 0.12, z * 0.12, 6.1)))


def pond_e(x, z):
    """Both ponds as one water: the nearer shore counts."""
    return min(pond_e0(x, z), noon_e(x, z))


def under_noon_walk(x, z, m=0.0):
    return NW["x0"] - m <= x <= NW["x1"] + m and NW["z0"] - m <= z <= NW["z1"] + m


def shore_y(x, z):
    e = pond_e(x, z)
    if e < 1:
        y = -0.06 - min(1.0, (1 - e) * 9) * 0.9
        # The pond's rim stands a little above the water: where the channel comes in it is cut through.
        return harbour_cut(x, z, y) if z > -1.0 else y
    y = -0.04 + min(1.0, (e - 1) * 2.5) * (1.2 + 1.4 * (noise.noise(Vector((x * 0.1, z * 0.1, 2.0))) + 0.5))
    # Round the noon pond the far bank lies low, a line of reeds and grass sinking into the haze.
    if noon_e(x, z) < pond_e0(x, z):
        y = -0.04 + (y + 0.04) * 0.3
    if z > 0:
        y = harbour_cut(x, z, y)
    # The neck between the ponds is cut down where the boardwalk crosses it, the banks rising on either side.
    dz = abs(z - (NW["z0"] + NW["z1"]) / 2)
    if NW["x0"] < x < NW["x1"] and dz < 2.6:
        y = min(y, -0.12 + max(0.0, dz - 1.1) * 0.55)
    # Round the neck the banks stay low and soft either side of the pergola, no ridge beside the walk;
    # the lowering fades out over a few metres, so it never leaves a cliff where it stops.
    ox = max(NW["x0"] - x, x - NW["x1"], 0.0)
    w = min(1.0, ox / 5.0) ** 2 + min(1.0, max(0.0, dz - 6.0) / 6.0) ** 2
    if w < 1.0:
        low = min(y, -0.1 + max(0.0, dz - 1.1) * 0.09)
        y = low + (y - low) * min(1.0, w)
    return y


def rect_sd(x, z, r):
    """Signed distance to a box (x0 … x1, z0 … z1), positive inside."""
    dx = max(r["x0"] - x, x - r["x1"])
    dz = max(r["z0"] - z, z - r["z1"])
    if dx <= 0 and dz <= 0:
        return -max(dx, dz)
    return -math.hypot(max(dx, 0.0), max(dz, 0.0))


def harbour_cut(x, z, y):
    """The channel and the harbour cut down through the pond's southern bank: water between banks
    of earth that rise either side, the quay over water, and the steps down a cutting from the door."""
    BANK = 0.85  # how steeply the cut's sides rise
    # The channel and the basin under the quay: water, its bed shelving away from the sides.
    for r in (dict(x0=CH["x0"], x1=CH["x1"], z0=CH["z0"] - 4.0, z1=CH["z1"]), HB["quay"]):
        sd = rect_sd(x, z, r)
        h = WATER - 0.08 - min(1.0, sd * 1.4) * 0.5 if sd > 0 else WATER + 0.05 + (-sd) * BANK
        y = min(y, h)
    # Under the steps and terrace the ground follows the boards, a little below them.
    for r in (HB["stairs"], HB["terrace"]):
        sd = rect_sd(x, z, r)
        t = min(1.0, max(0.0, (z - HB["stairs"]["z0"]) / (HB["stairs"]["z1"] - HB["stairs"]["z0"])))
        base = TOP * t - 0.08
        h = base if sd > 0 else base + (-sd) * BANK
        y = min(y, h)
    # Along the museum's outer wall the ground is held just under the door's sill, so the wall
    # stands on it and no bank climbs its face; away from the wall it rises back to the banks.
    if z > 13.0:
        y = min(y, TOP - 0.12 + max(0.0, 15.4 - z) * 0.6)
    return y


def shore_mesh(step=0.7):
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    col = bm.loops.layers.color.new("Col")
    gx = np.arange(P["cx"] - P["rx"] * 2.2, P2["cx"] + P2["rx"] * 2.2, step)
    gz = np.arange(min(P["cz"] - P["rz"] * 2.2, P2["cz"] - P2["rz"] * 2.2), max(P["cz"] + P["rz"] * 2.2, P2["cz"] + P2["rz"] * 2.2), step)
    grid = {}
    for i, x in enumerate(gx):
        for j, z in enumerate(gz):
            x, z = float(x), float(z)
            grid[i, j] = (bm.verts.new(B(x, shore_y(x, z), z)), pond_e(x, z), x, z)
    for i in range(len(gx) - 1):
        for j in range(len(gz) - 1):
            q = [grid[i, j], grid[i + 1, j], grid[i + 1, j + 1], grid[i, j + 1]]
            if all(c[1] < 0.9 for c in q) or all(c[1] > 2.4 for c in q):
                continue
            f = bm.faces.new([c[0] for c in q])
            for loop, c in zip(f.loops, q):
                loop[uv].uv = (c[2] / 4.5, -c[3] / 4.5)
                sd = (c[1] - 1) * min(P["rx"], P["rz"])
                n1 = noise.noise(Vector((c[2] * 0.15, c[3] * 0.15, 3.3)))
                base = Vector((0.27, 0.36, 0.16)).lerp(Vector((0.34, 0.35, 0.2)), min(1, max(0, 0.5 + n1)))
                base = base.lerp(Vector((0.2, 0.22, 0.12)), min(1, max(0, (0.25 - sd) / 0.4)) * 0.8)
                loop[col] = (base.x, base.y, base.z, 1)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces:
        if f.normal.z < 0:
            f.normal_flip()
    me = bpy.data.meshes.new("live:shore")
    bm.to_mesh(me)
    bm.free()
    for poly in me.polygons:
        poly.use_smooth = True
    obj = bpy.data.objects.new("live:shore", me)
    LIVE.objects.link(obj)
    obj["mat"] = "shore"
    obj.data.materials.append(BARK_MAT)


shore_mesh()


def ring_spots(count, e0, e1, behind_door_clear=True):
    out = []
    for _ in range(count * 30):
        if len(out) >= count:
            break
        a = rng.uniform(0, 2 * math.pi)
        e = rng.uniform(e0, e1)
        x, z = P["cx"] + math.cos(a) * P["rx"] * e, P["cz"] + math.sin(a) * P["rz"] * e
        if pond_e0(x, z) < 1.04:
            continue
        if behind_door_clear and abs(x) < 3.6 and z > 0.5:
            continue  # the channel and the harbour come in here
        out.append((x, z))
    return out


# Willows all round the shore, near ones big, the next row back lost in the haze.
willow_ring = []
for x, z in ring_spots(34, 1.06, 1.35):
    willow_ring.append([round(x, 2), round(z, 2), round(rng.uniform(0.85, 1.25), 3), round(rng.uniform(0, 6.283), 3)])
for x, z in ring_spots(46, 1.4, 2.1):
    willow_ring.append([round(x, 2), round(z, 2), round(rng.uniform(1.0, 1.5), 3), round(rng.uniform(0, 6.283), 3)])
meta["farWillows"] = willow_ring


def add_shore(model, count, e0, e1, scale):
    for x, z in ring_spots(count, e0, e1):
        meta["plants"].setdefault(model, []).append(
            [round(x, 3), round(shore_y(x, z), 3), round(z, 3), round(rng.uniform(0, 6.283), 3), round(rng.uniform(*scale), 3)]
        )


add_shore("shrub_02", 18, 1.1, 1.7, (0.7, 1.1))
add_shore("shrub_03", 46, 1.04, 1.4, (1.2, 1.8))
add_shore("grass_medium_02", 40, 1.02, 1.3, (1.0, 1.4))
add_shore("nettle_plant", 12, 1.02, 1.15, (1.0, 1.4))
for x, z in ring_spots(70, 1.0, 1.06):
    meta["reeds"].append([round(x, 3), round(z, 3), round(rng.uniform(0.8, 1.3), 3), round(rng.uniform(0, 6.283), 3)])


# ---- the painter's easel on the island --------------------------------------------------
def easel(E=None, ground=None, tag=""):
    """A French field easel where Monet might have stood: three legs, a paint box
    under the canvas, the ledge it rests on and the clamp over its top; a palette
    on the folding stool beside it. The page hangs the real canvas on it
    (GARDEN.easel); here are only the wood, the palette's paint and their shadows."""
    E = E or SPEC["easel"]
    ground = ground or (lambda x, z: 0.0 if on_boards(x, z, 0.05) else ground_y(x, z))
    ax, az = E["at"]
    yaw, tilt, C = E["yaw"], E["tilt"], E["centre"]
    cw, ch = E["canvas"]
    gy = ground(ax, az)
    f = (math.sin(yaw), math.cos(yaw))  # the way the canvas faces
    r = (math.cos(yaw), -math.sin(yaw))  # its right, seen from behind... the canvas's own +x

    def L(u, y, v):
        return B(ax + u * r[0] + v * f[0], y, az + u * r[1] + v * f[1])

    def P(u, y, back=0.07):
        """On the plane just behind the leaning canvas."""
        return L(u, y, -back - (y - C) * math.tan(tilt))

    wood = Builder(f"live:easel{tag}")
    bm, uv = wood.bm, wood.uv
    y_b = C - ch / 2 * math.cos(tilt)
    y_t = C + ch / 2 * math.cos(tilt)
    # Front legs splay from the ground up to the mast head; the back leg props it.
    for s in (-1, 1):
        tube(bm, uv, [P(s * 0.34, gy - 0.02), P(s * 0.05, y_t + 0.22)], 0.017, 0.013, sides=6)
    tube(bm, uv, [P(0, y_b - 0.2), P(0, y_t + 0.26)], 0.016, 0.014, sides=6)
    head = P(0, y_t + 0.18)
    tube(bm, uv, [head, L(0, gy - 0.02, -0.78)], 0.015, 0.012, sides=6)
    # Cross bar between the front legs, and the paint box on it, its lid open behind.
    tube(bm, uv, [P(-0.27, 0.32 + gy), P(0.27, 0.32 + gy)], 0.011, 0.011, sides=5)
    m_rot = Matrix.Rotation(yaw, 4, "Z")
    def boxat(u, y, v, sx, sy, sz, pitch=0.0):
        wood.box(Matrix.Translation(L(u, y, v)) @ m_rot @ Matrix.Rotation(pitch, 4, "X"), sx, sy, sz, uv_scale=1.2, uv_off=(rng.random(), rng.random()))
    box_y = y_b - 0.13
    boxat(0, box_y, -0.04, 0.46, 0.3, 0.085)
    boxat(0, box_y + 0.15, -0.21, 0.46, 0.02, 0.3, pitch=-0.35)  # lid
    # The ledge the canvas stands on, and the clamp sliding down the mast onto its top.
    lv = -(y_b - C) * math.tan(tilt)
    boxat(0, y_b - 0.012, lv - 0.005, 0.34, 0.06, 0.024)
    for s in (-1, 1):
        boxat(s * 0.12, y_b + 0.008, lv + 0.024, 0.03, 0.012, 0.04)
    tv = -(y_t - C) * math.tan(tilt)
    boxat(0, y_t + 0.015, tv - 0.02, 0.09, 0.07, 0.05)
    # Brushes laid across the front of the paint box, below the canvas.
    for k in range(4):
        y = box_y + 0.048
        v = 0.07 + 0.012 * k
        a0, a1 = -0.2 + 0.03 * k, 0.12 + 0.05 * k
        tube(bm, uv, [L(a0, y, v), L(a1, y, v + 0.01)], 0.0045, 0.003, sides=5)
    obj = wood.finish(LIVE, {"mat": "easel"})
    obj.data.materials.append(BARK_MAT)

    # The stool to the canvas's right, the palette on it, a basket in the grass.
    su, sv = E.get("stool", (0.55, 0.85))
    sx_, sz_ = ax + su * r[0] + sv * f[0], az + su * r[1] + sv * f[1]
    sy_ = ground(sx_, sz_)
    meta["plants"].setdefault("folding_wooden_stool", []).append([round(sx_, 3), round(sy_, 3), round(sz_, 3), round(yaw + 0.5, 3), 1.0])
    bu, bv = E.get("basket", (-0.75, 0.35))
    bx, bz = ax + bu * r[0] + bv * f[0], az + bu * r[1] + bv * f[1]
    meta["plants"].setdefault("wicker_basket_01", []).append([round(bx, 3), round(ground(bx, bz), 3), round(bz, 3), round(yaw - 0.4, 3), 1.0])

    # Palette: a kidney of thin board with a thumb hole, and the morning's colours on it.
    pb = bmesh.new()
    puv = pb.loops.layers.uv.new("UVMap")
    col = pb.loops.layers.color.new("Col")
    top = sy_ + 0.445
    centre = Vector(B(sx_, top, sz_))
    ring = []
    for k in range(28):
        a = 2 * math.pi * k / 28
        rad = 0.2 * (1 - 0.18 * math.cos(a) ** 8) + 0.02 * math.sin(2 * a)
        ring.append(Vector((math.cos(a) * rad * 1.15, math.sin(a) * rad * 0.85, 0)))
    rot = Matrix.Rotation(yaw + 0.9, 3, "Z")
    for dz in (0.0, 0.007):
        vs = [pb.verts.new(centre + rot @ (p + Vector((0, 0, dz)))) for p in ring]
        face = pb.faces.new(vs if dz else list(reversed(vs)))
        for loop in face.loops:
            loop[col] = (0.42, 0.3, 0.18, 1)
            co = loop.vert.co - centre
            loop[puv].uv = (co.x * 2 + 0.5, co.y * 2 + 0.5)
    paints = [(0.9, 0.88, 0.8), (0.36, 0.45, 0.3), (0.55, 0.62, 0.42), (0.3, 0.38, 0.45), (0.7, 0.58, 0.64), (0.78, 0.7, 0.42), (0.26, 0.34, 0.24), (0.6, 0.7, 0.7)]
    for k, rgb in enumerate(paints):
        a = 0.4 + k * 0.62
        p = centre + rot @ Vector((math.cos(a) * 0.16, math.sin(a) * 0.12, 0.012))
        dab = bmesh.ops.create_icosphere(pb, subdivisions=1, radius=0.013, matrix=Matrix.Translation(p) @ Matrix.Diagonal((1.2, 1.0, 0.45, 1)))
        for v in dab["verts"]:
            for loop in v.link_loops:
                loop[col] = (*rgb, 1)
    me = bpy.data.meshes.new(f"live:palette{tag}")
    pb.to_mesh(me)
    pb.free()
    pobj = bpy.data.objects.new(f"live:palette{tag}", me)
    LIVE.objects.link(pobj)
    pobj["mat"] = "palette"
    pobj.data.materials.append(BARK_MAT)

    # The canvas itself, for its shadow on the grass (the page draws the painting).
    cb = Builder(f"canvas-shadow{tag}")
    m = Matrix.Translation(L(0, C, -0.02)) @ m_rot @ Matrix.Rotation(-tilt, 4, "X")
    cb.box(m, cw, 0.02, ch)
    cb.finish(SHADOWS)

    # Keep the island's scattered plants clear of where the painter worked.
    vx, vz = E["view"]
    for model, spots in meta["plants"].items():
        if model in ("folding_wooden_stool", "wicker_basket_01"):
            continue
        meta["plants"][model] = [s for s in spots if math.hypot(s[0] - ax, s[2] - az) > 1.3 and math.hypot(s[0] - vx, s[2] - vz) > 1.0]
    print(f"easel at ground {gy:.3f}, stool {sy_:.3f}", flush=True)


easel()


# ==== noon among the lilies (GARDEN.noon) ======================================================
# Everything for the noon pond is placed from its own random stream, after all of the morning's,
# so the morning garden comes out exactly as before.
rng = random.Random(1906)
NOON_OBJECTS = []
# How much of each list the morning filled, so its spots can be cleared from the noon pond afterwards.
morning_counts = {"farWillows": len(meta["farWillows"]), "reeds": len(meta["reeds"]), "lilies": len(meta["lilies"]), "flowers": len(meta["flowers"])}
morning_plants = {k: len(v) for k, v in meta["plants"].items()}
NP = NOON["pergola"]
ND = NOON["deck"]
WZC = (NW["z0"] + NW["z1"]) / 2
ISLETS = [[tuple(p) for p in poly] for poly in NOON["islets"]]


def boardwalk_x(builder, x0, x1, z0, z1, piles=True):
    """Boards laid across a walk that runs along x (planks along z), two stringers under them, piles to the bed."""
    x = x0 + 0.005
    while x + PLANK_W < x1 + 0.01:
        w = PLANK_W - rng.uniform(0, 0.012)
        m = place(x + PLANK_W / 2, (z0 + z1) / 2, -PLANK_T / 2 + rng.uniform(-0.004, 0.003), yaw=math.pi / 2, pitch=rng.uniform(-0.004, 0.004), roll=rng.uniform(-0.012, 0.012))
        builder.box(m, z1 - z0 + 0.08 - rng.uniform(0, 0.03), w, PLANK_T, uv_off=(rng.random(), rng.random()))
        x += PLANK_W + PLANK_GAP
    for sz in (z0 + 0.18, z1 - 0.18):
        builder.box(place((x0 + x1) / 2, sz, -PLANK_T - 0.075), x1 - x0, 0.07, 0.15)
        if piles:
            n = max(2, round((x1 - x0) / 1.7) + 1)
            for i in range(n):
                px = x0 + 0.15 + (x1 - x0 - 0.3) * i / (n - 1)
                builder.cylinder(B(px, BED, sz), B(px, -PLANK_T - 0.15, sz), 0.07 + rng.uniform(-0.01, 0.01))
    for fz in (z0 - 0.04, z1 + 0.04):
        builder.box(place((x0 + x1) / 2, fz, -0.09), x1 - x0, 0.03, 0.16)


# The jetty off the west shore, the boat's landing on the pond (morning boards, the morning's light).
jetty = Builder("baked:jetty")
boardwalk_x(jetty, J["x0"] - 0.3, J["x1"], J["z0"], J["z1"])
jetty.finish(BAKED, {"mat": "planks"})

noon_boards = Builder("baked:noon-boards")
boardwalk_x(noon_boards, NW["x0"], NW["x1"], NW["z0"], NW["z1"])
deck(noon_boards, ND["x0"], ND["x1"], ND["z0"], ND["z1"], [ND["x0"] + 0.2, ND["x0"] + 1.8, (ND["x0"] + ND["x1"]) / 2 + 0.4, ND["x1"] - 1.6, ND["x1"] - 0.2])
NOON_OBJECTS.append(noon_boards.finish(BAKED, {"mat": "planks", "tone": "weathered"}))

for i, poly in enumerate(ISLETS):
    NOON_OBJECTS.append(bank_mesh(f"baked:noon-islet-{i}", poly, step=0.3))


def noon_ground(x, z):
    """Ground (or water) height in the noon pond: boards at 0, islets, else the water."""
    if under_noon_walk(x, z) or (ND["x0"] <= x <= ND["x1"] and ND["z0"] <= z <= ND["z1"]):
        return 0.0
    best = None
    for poly in ISLETS:
        if signed_dist(poly, x, z) > -0.2:
            h = bank_height(x, z, poly)
            best = h if best is None else max(best, h)
    return best if best is not None else WATER


def on_noon_boards(x, z, m=0.0):
    return under_noon_walk(x, z, m) or (ND["x0"] - m <= x <= ND["x1"] + m and ND["z0"] - m <= z <= ND["z1"] + m)


def islet_dist(x, z):
    return max(signed_dist(p, x, z) for p in ISLETS)


# ---- the pergola: green iron hoops over the walk, hung with wisteria ----------------------------
PG_W, PG_H = NP["width"], NP["height"]
PG_RISE = 0.42
hoops = [NP["x0"] + (NP["x1"] - NP["x0"]) * i / 6 for i in range(7)]


def hoop_point(a, x):
    """Point on a hoop at angle a (0 = south foot of the arch, pi = north), at x."""
    return B(x, PG_H + PG_RISE * math.sin(a), WZC + PG_W / 2 * math.cos(a))


pbm = bmesh.new()
puv = pbm.loops.layers.uv.new("UVMap")
for hx in hoops:
    for side in (-1, 1):
        zf = WZC + side * PG_W / 2
        tube(pbm, puv, [B(hx, BED, zf), B(hx, PG_H, zf)], 0.035, 0.03, sides=7)
    tube(pbm, puv, [hoop_point(float(a), hx) for a in np.linspace(0, math.pi, 13)], 0.03, 0.03, sides=6)
for a in np.linspace(0, math.pi, 5):
    tube(pbm, puv, [hoop_point(float(a), NP["x0"] - 0.15), hoop_point(float(a), NP["x1"] + 0.15)], 0.02, 0.02, sides=5)
me = bpy.data.meshes.new("live:pergola")
pbm.to_mesh(me)
pbm.free()
pergola = bpy.data.objects.new("live:pergola", me)
LIVE.objects.link(pergola)
pergola["mat"] = "iron"
pergola.data.materials.append(BARK_MAT)


def wisteria_texture():
    """Wisteria, 512 x 1024, two halves: left a spray of pinnate leaves; right one raceme,
    hanging from a short stalk, florets lilac and violet at its top, paler toward the tip."""
    W_, H_ = 512, 1024
    img = np.zeros((H_, W_, 4), np.float32)
    yy, xx = np.mgrid[0:H_, 0:W_].astype(np.float32)
    r = random.Random(23)

    def ell(cx, cy, ln, wd, ang, rgb, lo, hi):
        x0, x1 = max(lo, int(cx - ln - 2)), min(hi, int(cx + ln + 2))
        y0, y1 = max(0, int(cy - ln - 2)), min(H_, int(cy + ln + 2))
        if x1 <= x0 or y1 <= y0:
            return
        dx, dy = xx[y0:y1, x0:x1] - cx, yy[y0:y1, x0:x1] - cy
        ca, sa = math.cos(ang), math.sin(ang)
        a_, b_ = dx * ca + dy * sa, -dx * sa + dy * ca
        m = (a_ / ln) ** 2 + (b_ / wd) ** 2 <= 1
        sl = img[y0:y1, x0:x1]
        sl[m, :3] = rgb
        sl[m, 3] = 1

    # Leaves: stems fanning out, leaflets in pairs along them.
    for _ in range(26):
        sx, sy = r.uniform(60, 196), r.uniform(80, 940)
        ang = r.uniform(0, 2 * math.pi)
        for k in range(9):
            t = k * 13
            px, py = sx + math.cos(ang) * t, sy + math.sin(ang) * t
            g = r.uniform(0, 1)
            rgb = (0.30 + 0.12 * g, 0.42 + 0.12 * g, 0.16 + 0.05 * g)
            for s in (-1, 1):
                a2 = ang + s * 1.0
                ell(px + math.cos(a2) * 11, py + math.sin(a2) * 11, 12, 5, a2, rgb, 0, 256)
    # Raceme: a stalk, then florets in a cone narrowing downward.
    cx = 384
    for y in range(20, 60):
        img[y, cx - 2 : cx + 2, :3] = (0.25, 0.28, 0.14)
        img[y, cx - 2 : cx + 2, 3] = 1
    for k in range(260):
        t = (k / 260) ** 0.9
        y = 60 + t * 900
        half = 95 * (1 - t) ** 0.8 + 10
        x = cx + r.uniform(-half, half)
        lil = np.array((0.56, 0.46, 0.80)), np.array((0.83, 0.78, 0.93))
        c = lil[0] * (1 - t) + lil[1] * t
        c = c * r.uniform(0.8, 1.08)
        rad = 17 * (1 - 0.5 * t)
        ell(x, y + r.uniform(-8, 8), rad, rad * 0.75, r.uniform(0, 3.1), tuple(c), 256, 512)
        if r.random() < 0.3:
            ell(x + 3, y - 3, rad * 0.45, rad * 0.35, 0.0, tuple(np.minimum(c * 1.25, 1)), 256, 512)
    img = img[::-1]
    im = bpy.data.images.new("wisteria", W_, H_, alpha=True)
    im.pixels[:] = img.ravel()
    im.filepath_raw = os.path.abspath(os.path.join(OUT, "wisteria.png"))
    im.file_format = "PNG"
    im.save()
    return im


WISTERIA_IMG = wisteria_texture()
wmat = WILLOW_MAT.copy()
wmat.name = "wisteria"
for n in wmat.node_tree.nodes:
    if n.type == "TEX_IMAGE":
        n.image = WISTERIA_IMG

wbm = bmesh.new()
wuv = wbm.loops.layers.uv.new("UVMap")
wcol = wbm.loops.layers.color.new("Col")


def card(c, right, down, w, h, u0, u1, along0, along1, phase, shade):
    """A quad centred on its top edge's middle c, w wide along `right`, h long along `down`."""
    vs = [c - right * w / 2, c + right * w / 2, c + right * w / 2 + down * h, c - right * w / 2 + down * h]
    f = wbm.faces.new([wbm.verts.new(v) for v in vs])
    for loop, (u, v, al) in zip(f.loops, ((u0, 1, along0), (u1, 1, along0), (u1, 0, along1), (u0, 0, along1))):
        loop[wuv].uv = (u, v)
        loop[wcol] = (al, phase, shade, 1)


# A thick canopy of leaf sprays over the hoops (a dim, dappled tunnel), and racemes hanging from it.
x = NP["x0"] - 0.5
while x < NP["x1"] + 0.5:
    for a in np.linspace(0.0, math.pi, 9):
        if rng.random() < 0.12:
            continue
        a = float(a) + rng.uniform(-0.12, 0.12)
        p = hoop_point(a, x + rng.uniform(-0.2, 0.2)) + Vector((0, 0, rng.uniform(0.0, 0.12)))
        out = (p - B(x, PG_H - 0.4, WZC)).normalized()
        right = Vector((1, 0, 0)).cross(out).normalized() if abs(out.x) < 0.9 else Vector((0, 1, 0))
        tangent = Vector((0, PG_W / 2 * math.sin(a), PG_RISE * math.cos(a))).normalized()
        tw = Matrix.Rotation(rng.uniform(-0.8, 0.8), 3, out)
        size = rng.uniform(0.55, 0.85)
        down = tw @ tangent
        card(p - down * size / 2, tw @ Vector((1, 0, 0)), down, size, size, 0.0, 0.5, 0.05, 0.12, rng.random(), rng.uniform(0.55, 0.95))
    x += 0.33
# Racemes: under the canopy (clear of the head: their tips stay above ~2.05 m over the walk's middle),
# longer on the sides where they hang beside the walker, and in curtains at both mouths.
for _ in range(520):
    x = rng.uniform(NP["x0"] - 0.6, NP["x1"] + 0.6)
    a = rng.uniform(0.05, math.pi - 0.05)
    top = hoop_point(a, x) + Vector((0, 0, -0.05))
    zoff = abs(math.cos(a))
    length = rng.uniform(0.15, 0.5) * rng.choice((0.6, 1.0, 1.0, 1.4)) + 0.4 * zoff ** 2
    if top.z - length < 2.0 and zoff < 0.6:
        length = max(0.15, top.z - 2.05)
    w = length * rng.uniform(0.3, 0.38)
    yaw = rng.uniform(0, math.pi)
    right = Vector((math.cos(yaw), math.sin(yaw), 0))
    ph = rng.random()
    for k in range(2):
        rr = Matrix.Rotation(k * math.pi / 2, 3, "Z") @ right
        card(top, rr, Vector((0, 0, -1)), w, length, 0.5 + 0.02, 1.0 - 0.02, 0.15, 1.0, ph, rng.uniform(0.75, 1.0))
# Old twisting trunks up two posts at each end (bark, not swaying).
tbm = bmesh.new()
tuv = tbm.loops.layers.uv.new("UVMap")
for hx in (hoops[0], hoops[-1]):
    for side in (-1, 1):
        zf = WZC + side * (PG_W / 2 + 0.08)
        pts = [B(hx + 0.1 * math.sin(t * 5), -0.3 + t * (PG_H + 0.3), zf + 0.08 * math.cos(t * 5)) for t in np.linspace(0, 1, 10)]
        tube(tbm, tuv, pts, 0.07, 0.035, sides=6)
me = bpy.data.meshes.new("live:wisteria-trunks")
tbm.to_mesh(me)
tbm.free()
tobj = bpy.data.objects.new("live:wisteria-trunks", me)
LIVE.objects.link(tobj)
tobj["mat"] = "bark"
tobj.data.materials.append(BARK_MAT)
me = bpy.data.meshes.new("live:wisteria")
wbm.to_mesh(me)
wbm.free()
wobj = bpy.data.objects.new("live:wisteria", me)
LIVE.objects.link(wobj)
wobj["mat"] = "wisteria"
wobj.data.materials.append(wmat)

# ---- willows on the islets, and the easel on the deck -----------------------------------------
for i, spec in enumerate(NOON["willows"]):
    t, s_ = willow(3 + i, spec)
    t.data.materials.append(BARK_MAT)
    s_.data.materials.append(WILLOW_MAT)

easel(NOON["easel"], ground=lambda x, z: 0.0, tag="-noon")

# ---- lilies in rafts, as in the 1906 painting: open blue water between them -------------------
NE = NOON["easel"]
# Keep a lane of open water in front of the painting, where the sky lies in the pond.
lane_dir = Vector((NE["at"][0] - NE["view"][0], NE["at"][1] - NE["view"][1])).normalized()


def in_open_lane(x, z):
    d = Vector((x - NE["at"][0], z - NE["at"][1]))
    along = d.dot(lane_dir)
    side = abs(d.x * -lane_dir.y + d.y * lane_dir.x)
    return 0.8 < along < 14 and side < 1.2 + along * 0.18


rafts = []
for _ in range(400):
    if len(rafts) >= 60:
        break
    cx, cz = rng.uniform(P2["cx"] - P2["rx"], P2["cx"] + P2["rx"]), rng.uniform(P2["cz"] - P2["rz"], P2["cz"] + P2["rz"])
    if noon_e(cx, cz) > 0.9 or on_noon_boards(cx, cz, 0.6) or in_open_lane(cx, cz):
        continue
    # Long across the view from the deck (along z), as the drifts lie in the painting.
    rafts.append((cx, cz, rng.uniform(1.8, 4.5), rng.uniform(0.5, 1.1), rng.uniform(-0.25, 0.25)))
# Rafts hugging the deck's edges, so lilies are close enough to look down into.
for cx, cz, a, b in ((21.8, -15.0, 1.8, 0.7), (27.2, -14.9, 1.4, 0.6), (28.6, -8.8, 0.7, 1.5), (20.4, -7.8, 1.9, 0.8), (24.6, -7.3, 1.2, 0.6), (18.8, -13.0, 2.2, 0.8), (18.2, -8.8, 1.8, 0.7)):
    rafts.append((cx, cz, b, a, 0.0))
noon_pads = 0
for cx, cz, hz, hx, rot in rafts:
    ca, sa = math.cos(rot), math.sin(rot)
    n = int(hz * hx * 40)
    for _ in range(n):
        u, v = rng.uniform(-1, 1), rng.uniform(-1, 1)
        if u * u + v * v > 1 - 0.25 * rng.random():
            continue
        px, pz = cx + (v * hx) * ca - (u * hz) * sa, cz + (v * hx) * sa + (u * hz) * ca
        if on_noon_boards(px, pz, 0.3) or noon_e(px, pz) > 0.96 or islet_dist(px, pz) > -0.3 or in_open_lane(px, pz):
            continue
        meta["lilies"].append([round(px, 3), round(pz, 3), round(rng.uniform(0.16, 0.42), 3), round(rng.uniform(0, 6.283), 3), rng.randrange(3)])
        noon_pads += 1
        if rng.random() < 0.14:
            meta["flowers"].append([round(px + rng.uniform(-0.1, 0.1), 3), round(pz + rng.uniform(-0.1, 0.1), 3), round(rng.uniform(0.85, 1.3), 3), round(rng.uniform(0, 6.283), 3)])
# Single pads drifting on the open water.
for _ in range(500):
    px, pz = rng.uniform(P2["cx"] - P2["rx"], P2["cx"] + P2["rx"]), rng.uniform(P2["cz"] - P2["rz"], P2["cz"] + P2["rz"])
    if noon_e(px, pz) > 0.95 or on_noon_boards(px, pz, 0.3) or islet_dist(px, pz) > -0.3 or rng.random() < 0.4:
        continue
    meta["lilies"].append([round(px, 3), round(pz, 3), round(rng.uniform(0.1, 0.22), 3), round(rng.uniform(0, 6.283), 3), rng.randrange(3)])
    noon_pads += 1

# ---- the noon pond's shore: reeds, the willow ring and shrubs -------------------------
for poly in ISLETS:
    n = len(poly)
    for i in range(n):
        (x0, z0), (x1, z1) = poly[i], poly[(i + 1) % n]
        for k in range(int(math.hypot(x1 - x0, z1 - z0) / 0.4)):
            t = rng.random()
            x, z = x0 + (x1 - x0) * t + rng.uniform(-0.3, 0.3), z0 + (z1 - z0) * t + rng.uniform(-0.3, 0.3)
            meta["reeds"].append([round(x, 3), round(z, 3), round(rng.uniform(0.7, 1.2), 3), round(rng.uniform(0, 6.283), 3)])


def noon_ring(count, e0, e1):
    out = []
    for _ in range(count * 30):
        if len(out) >= count:
            break
        a = rng.uniform(0, 2 * math.pi)
        e = rng.uniform(e0, e1)
        x, z = P2["cx"] + math.cos(a) * P2["rx"] * e, P2["cz"] + math.sin(a) * P2["rz"] * e
        # Not in the morning pond, nor on the neck where the boardwalk comes through.
        if pond_e(x, z) < 1.04 or abs(z - WZC) < 5.5 and x < P2["cx"]:
            continue
        out.append((x, z))
    return out


# No willow ring round the noon pond: the water runs on into the haze, holding sky, not trees;
# the only willows are the two on the islets. A low fringe of grass and shrubs marks the far bank.
for model, count, e0, e1, sc in (("shrub_03", 24, 1.04, 1.3, (0.9, 1.3)), ("grass_medium_02", 30, 1.02, 1.3, (1.0, 1.4))):
    for x, z in noon_ring(count, e0, e1):
        meta["plants"].setdefault(model, []).append([round(x, 3), round(shore_y(x, z), 3), round(z, 3), round(rng.uniform(0, 6.283), 3), round(rng.uniform(*sc), 3)])
for x, z in noon_ring(70, 1.0, 1.06):
    meta["reeds"].append([round(x, 3), round(z, 3), round(rng.uniform(0.8, 1.3), 3), round(rng.uniform(0, 6.283), 3)])
# Grass and irises on the islets, round the willows' feet.
for poly in ISLETS:
    xs, zs = [p[0] for p in poly], [p[1] for p in poly]
    for model, count, sc in (("grass_medium_02", 14, (0.9, 1.3)), ("shrub_03", 3, (0.9, 1.2)), ("periwinkle_plant", 6, (1.0, 1.4))):
        k = 0
        for _ in range(count * 30):
            if k >= count:
                break
            x, z = rng.uniform(min(xs), max(xs)), rng.uniform(min(zs), max(zs))
            if signed_dist(poly, x, z) < 0.3:
                continue
            meta["plants"].setdefault(model, []).append([round(x, 3), round(noon_ground(x, z), 3), round(z, 3), round(rng.uniform(0, 6.283), 3), round(rng.uniform(*sc), 3)])
            k += 1

# ---- the morning's scatter, cleared from where the noon pond and its walk now are ------------
def morning_ok(x, z):
    """Off the noon pond's water and off the neck the walk cuts through (east of the island)."""
    return noon_e(x, z) >= 1.04 and not (abs(z - WZC) < 2.4 and NW["x0"] + 1.2 < x < NW["x1"]) and not under_noon_walk(x, z, 0.45)


def crown_ok(x, z):
    """A willow (crown radius up to ~5 m) whose strands would hang into the pergola or onto the walk is left out."""
    return morning_ok(x, z) and not (abs(z - WZC) < 5.5 and NW["x0"] + 1.5 < x < NW["x1"] + 2)


def water_ok(x, z):
    """A pad or flower: anywhere on the morning pond but under the boards."""
    return noon_e(x, z) >= 1.0 and not under_noon_walk(x, z, 0.35)


def clear(lst, n, xi, zi, ok=morning_ok):
    return [e for k, e in enumerate(lst) if k >= n or ok(e[xi], e[zi])]


meta["farWillows"] = clear(meta["farWillows"], morning_counts["farWillows"], 0, 1, crown_ok)
meta["reeds"] = clear(meta["reeds"], morning_counts["reeds"], 0, 1)
meta["lilies"] = clear(meta["lilies"], morning_counts["lilies"], 0, 1, water_ok)
meta["flowers"] = clear(meta["flowers"], morning_counts["flowers"], 0, 1, water_ok)
for model, n in morning_plants.items():
    meta["plants"][model] = clear(meta["plants"][model], n, 0, 2)
print(f"noon: {noon_pads} pads, {len(rafts)} rafts", flush=True)


# ---- materials for the bake: albedo only, roughly the colours the page draws -------------
def flat(name, rgb):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*rgb, 1)
    bsdf.inputs["Roughness"].default_value = 1.0
    return m


ALBEDO = {"planks": (0.30, 0.24, 0.17), "paint": (0.12, 0.22, 0.10), "ground": (0.10, 0.12, 0.05)}
receivers = []
for obj in BAKED.objects:
    obj.data.materials.append(flat(f"bake-{obj.name}", ALBEDO[obj["mat"]]))
    receivers.append(obj)

for obj in ASSETS.objects:
    obj.hide_render = True

# Poly Haven plants, for the shadows they cast on the bake (the page draws its own copies).
for model, spots in meta["plants"].items():
    src = os.path.join(MODELS, f"{model}.gltf.json")
    if not os.path.exists(src) or not spots:
        print(f"(no {model} yet: its shadows are left out)", flush=True)
        continue
    tmp = os.path.join(MODELS, f"_tmp_{model}.gltf")
    with open(src) as f, open(tmp, "w") as g:
        g.write(f.read())
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=tmp)
    os.remove(tmp)
    new = [o for o in bpy.data.objects if o not in before]
    # The file holds several plants side by side (shrub_03_a … _d): spot k gets
    # variant k mod n, sorted by name, as the page draws them (loadModelParts).
    tops = sorted((o for o in new if o.parent is None or o.parent not in new), key=lambda o: o.name)
    variants = []
    for v, top in enumerate(tops):
        col = bpy.data.collections.new(f"plant-{model}-{v}")
        stack = [top]
        while stack:
            o = stack.pop()
            for c in o.users_collection:
                c.objects.unlink(o)
            col.objects.link(o)
            stack.extend(ch for ch in o.children if ch in new)
        loc = top.matrix_world.translation
        col.instance_offset = (loc.x, loc.y, 0)
        variants.append(col)
    for k, (x, y, z, yaw, s) in enumerate(spots):
        inst = bpy.data.objects.new(f"{model}-inst", None)
        inst.instance_type = "COLLECTION"
        inst.instance_collection = variants[k % len(variants)]
        inst.matrix_world = Matrix.Translation(B(x, y, z)) @ Matrix.Rotation(yaw, 4, "Z") @ Matrix.Scale(s, 4)
        SHADOWS.objects.link(inst)
print(f"bake scene: {len(receivers)} receivers, {sum(len(v) for v in meta['plants'].values())} plants", flush=True)

# Water: a dark, glossy plane that throws a little light back up under the bridge.
bpy.ops.mesh.primitive_plane_add(size=200, location=B(0, WATER, 0))
water = bpy.context.active_object
wm = bpy.data.materials.new("water")
wm.use_nodes = True
wb = wm.node_tree.nodes["Principled BSDF"]
wb.inputs["Base Color"].default_value = (0.03, 0.05, 0.04, 1)
wb.inputs["Roughness"].default_value = 0.08
water.data.materials.append(wm)
for c in water.users_collection:
    c.objects.unlink(water)
SHADOWS.objects.link(water)

# ---- light ---------------------------------------------------------------------------------
scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = SAMPLES
scene.cycles.max_bounces = 6
scene.cycles.diffuse_bounces = 3
scene.cycles.transparent_max_bounces = 16
world = bpy.data.worlds.new("morning")
world.use_nodes = True
nt = world.node_tree
sky = nt.nodes.new("ShaderNodeTexSky")
sky.sky_type = "MULTIPLE_SCATTERING"
sky.sun_disc = False
sky.sun_elevation = SUN_ELEV
# Blender's sun_rotation: 0 = sun toward +X (east) in Blender, counter-clockwise.
blender_sun = B(*SUN_DIR)
sky.sun_rotation = math.atan2(blender_sun.y, blender_sun.x)
bg = nt.nodes["Background"]
bg.inputs["Strength"].default_value = SKY_STRENGTH
nt.links.new(sky.outputs["Color"], bg.inputs["Color"])
scene.world = world

sun_data = bpy.data.lights.new("sun", "SUN")
sun_data.energy = SUN_STRENGTH
sun_data.angle = math.radians(7)  # morning haze: soft-edged shade
sun_data.color = (1.0, 0.9, 0.76)
sun = bpy.data.objects.new("sun", sun_data)
scene.collection.objects.link(sun)
sun.rotation_euler = (-blender_sun).to_track_quat("-Z", "Y").to_euler()

# ---- lightmap UVs ----------------------------------------------------------------------------
bpy.ops.object.select_all(action="DESELECT")
for obj in receivers:
    uvs = obj.data.uv_layers
    uvs.new(name="lightmap")
    uvs.active = uvs["lightmap"]
    obj.select_set(True)
bpy.context.view_layer.objects.active = receivers[0]
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.uv.smart_project(angle_limit=math.radians(50), island_margin=0.001, scale_to_bounds=False)
bpy.ops.uv.average_islands_scale()
bpy.ops.object.mode_set(mode="OBJECT")
# The banks fill most of the view and carry the willows' dappled shade: give them more texels.
for obj in receivers:
    if obj["mat"] == "ground":
        for d in obj.data.uv_layers["lightmap"].data:
            d.uv = d.uv * 1.8
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.uv.pack_islands(margin=3 / RES, rotate=True)
bpy.ops.object.mode_set(mode="OBJECT")
for obj in receivers:
    obj.data.uv_layers.active = obj.data.uv_layers["lightmap"]

image = bpy.data.images.new("garden-lightmap", RES, RES, float_buffer=True, alpha=False)
for obj in receivers:
    nodes = obj.active_material.node_tree.nodes
    tex = nodes.new("ShaderNodeTexImage")
    tex.image = image
    uvn = nodes.new("ShaderNodeUVMap")
    uvn.uv_map = "lightmap"
    obj.active_material.node_tree.links.new(uvn.outputs["UV"], tex.inputs["Vector"])
    nodes.active = tex

print(f"baking {RES}px at {SAMPLES} samples", flush=True)
scene.render.bake.use_pass_color = False


def bake_set(objs, clear):
    """Bake only these receivers into the shared lightmap (the rest of it is kept unless clear)."""
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"}, use_clear=clear, margin=6, uv_layer="lightmap")


# The morning garden by the morning sun; then the noon pond's boards and islets by the noon sun,
# high in the south, whiter and stronger, its shade crisper (the same lightmap, other texels).
bake_set([o for o in receivers if "noon-" not in o.name], True)
sky.sun_elevation = NOON_ELEV
noon_blender = B(*NOON_DIR)
sky.sun_rotation = math.atan2(noon_blender.y, noon_blender.x)
bg.inputs["Strength"].default_value = NOON_SKY
sun_data.energy = NOON_STRENGTH
sun_data.angle = math.radians(2.5)
sun_data.color = NOON_COLOR
sun.rotation_euler = (-noon_blender).to_track_quat("-Z", "Y").to_euler()
bake_set([o for o in receivers if "noon-" in o.name], False)
px = np.array(image.pixels[:], dtype=np.float32).reshape(RES, RES, 4)


# Denoise through the compositor when it is there; keep the raw bake otherwise.
def denoise(arr):
    try:
        img = bpy.data.images.new("dn-src", RES, RES, float_buffer=True, alpha=False)
        img.pixels[:] = arr.ravel()
        # A one-sample Cycles render of nothing, just to run the compositor (needs libEGL on Linux).
        scene.render.engine = "CYCLES"
        scene.cycles.samples = 1
        cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
        scene.collection.objects.link(cam)
        scene.camera = cam
        scene.render.resolution_x = scene.render.resolution_y = RES
        scene.render.resolution_percentage = 100
        scene.view_settings.view_transform = "Standard"
        if hasattr(scene, "compositing_node_group"):
            tree = bpy.data.node_groups.new("dn", "CompositorNodeTree")
            scene.compositing_node_group = tree
            src = tree.nodes.new("CompositorNodeImage")
            src.image = img
            dn = tree.nodes.new("CompositorNodeDenoise")
            out = tree.nodes.new("NodeGroupOutput")
            tree.interface.new_socket("Image", in_out="OUTPUT", socket_type="NodeSocketColor")
            tree.links.new(src.outputs["Image"], dn.inputs["Image"])
            tree.links.new(dn.outputs["Image"], out.inputs[0])
        else:
            scene.use_nodes = True
            tree = scene.node_tree
            tree.nodes.clear()
            src = tree.nodes.new("CompositorNodeImage")
            src.image = img
            dn = tree.nodes.new("CompositorNodeDenoise")
            out = tree.nodes.new("CompositorNodeComposite")
            tree.links.new(src.outputs["Image"], dn.inputs["Image"])
            tree.links.new(dn.outputs["Image"], out.inputs["Image"])
        path = os.path.abspath(os.path.join(OUT, "_dn.exr"))
        scene.render.image_settings.file_format = "OPEN_EXR"
        scene.render.filepath = path
        bpy.ops.render.render(write_still=True)
        res = bpy.data.images.load(path)
        out_px = np.array(res.pixels[:], dtype=np.float32).reshape(RES, RES, 4)
        os.remove(path)
        print("denoised", flush=True)
        return out_px
    except Exception as e:  # noqa: BLE001
        print(f"denoise skipped ({e})", flush=True)
        return arr


px = denoise(px)
for obj in receivers:
    pass
print("sky vs sun check: median lit texel", float(np.median(px[..., :3][px[..., :3].max(axis=2) > 1e-4].max(axis=1))), flush=True)

# 8-bit sRGB over a range that keeps the sunlit boards just below white.
rgb = np.clip(px[..., :3], 0, None)
lit = rgb[rgb.max(axis=2) > 1e-4]
rng_max = float(np.percentile(lit.max(axis=1), 99.7)) if lit.size else 1.0
lin = np.clip(rgb / rng_max, 0, 1)
srgb = np.where(lin <= 0.0031308, lin * 12.92, 1.055 * np.power(lin, 1 / 2.4) - 0.055)
out_img = bpy.data.images.new("lightmap-out", RES, RES, alpha=False)
rgba = np.concatenate([srgb, np.ones((RES, RES, 1), np.float32)], axis=2)
out_img.pixels[:] = rgba.ravel()
out_img.filepath_raw = os.path.abspath(os.path.join(OUT, "lightmap.png"))
out_img.file_format = "PNG"
out_img.save()

# ---- export -------------------------------------------------------------------------------------
for obj in list(SHADOWS.all_objects):
    obj.hide_select = False
bpy.ops.object.select_all(action="DESELECT")
for obj in list(BAKED.objects) + list(LIVE.objects) + list(ASSETS.objects):
    # The harbour is a place of its own now (scripts/blender/harbour.py); here it only shapes the banks.
    obj.select_set(obj.name not in ("baked:harbour", "live:arch", "live:roses"))
    # Keep both UV sets; drop the bake-only image nodes from what the exporter sees.
for obj in BAKED.objects:
    obj.data.materials.clear()
glb = os.path.join(OUT, "_garden.glb")
bpy.ops.export_scene.gltf(
    filepath=glb,
    export_format="GLB",
    use_selection=True,
    export_extras=True,
    export_materials="PLACEHOLDER",
    export_texcoords=True,
    export_normals=True,
    export_vertex_color="ACTIVE",
    export_yup=True,
)

# GLB -> glTF JSON with the buffer embedded (the page host serves no .glb).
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
with open(os.path.join(OUT, "garden.gltf.json"), "w") as f:
    json.dump(js, f, separators=(",", ":"))

meta["lightmap"] = {"range": rng_max, "res": RES, "samples": SAMPLES}
meta["sun"] = {"dir": [round(v, 4) for v in SUN_DIR], "strength": SUN_STRENGTH, "color": [1.0, 0.9, 0.76], "sky": SKY_STRENGTH}
meta["noonSun"] = {"dir": [round(v, 4) for v in NOON_DIR], "strength": NOON_STRENGTH, "color": list(NOON_COLOR), "sky": NOON_SKY}
with open(os.path.join(OUT, "meta.json"), "w") as f:
    json.dump(meta, f, separators=(",", ":"))
# The suns the page lights live things by, bundled with the code (meta.json is fetched).
with open(os.path.join("src", "content", "generated", "garden-light.json"), "w") as f:
    json.dump({"sun": meta["sun"], "noonSun": meta["noonSun"]}, f, indent=1)
print(f"wrote {OUT}: {len(meta['lilies'])} pads, {len(meta['flowers'])} flowers, {len(meta['reeds'])} reed clumps, range {rng_max:.3f}")
