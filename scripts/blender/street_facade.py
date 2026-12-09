"""
The Little Street's main house front, modelled brick by brick in Blender and
baked down to textures for the page's flat wall (src/scene/themes/delft/Street.tsx).

  npx esbuild scripts/street-facade-spec.ts --bundle --platform=node --log-level=warning | node
  blender -b --factory-startup --python-exit-code 1 -P scripts/blender/street_facade.py -- [px_per_m] [ao_samples]

Reads bake/input/street-facade.json (the plan from streetPlan.ts) and writes
public/models/street-facade/{albedo,normal,ao}.jpg plus meta.json
(the rectangle the textures cover, room-local z and y).

What is modelled, after Vermeer's picture: small orange-red bricks in cross
bond with pale mortar; flat rowlock arches over the windows and a round one
over the door's niche; two projecting string courses; limewash over the foot
of the wall, its top edge ragged; white mortar repairs scattered over the
brick; grime under the ledges. Model frame: X = room z, Z = room y, the front
faces -Y (toward the viewer across the street).
"""
import bpy
import bmesh
import json
import math
import os
import random
import sys

from mathutils import Vector

args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
PX_PER_M = int(args[0]) if len(args) > 0 else 320
AO_SAMPLES = int(args[1]) if len(args) > 1 else 64
SPEC = json.load(open(os.path.join("bake", "input", "street-facade.json")))
OUT = os.path.join("public", "models", "street-facade")
os.makedirs(OUT, exist_ok=True)
rng = random.Random(1658)

# Brick sizes (Delft's small hand-made bricks), metres.
BRICK_L, BRICK_H, HEADER_L = 0.19, 0.044, 0.09
JOINT = 0.011
COURSE = BRICK_H + JOINT
DEPTH = 0.09

outline = [tuple(p) for p in SPEC["outline"]]
H = SPEC["house"]
NICHE = SPEC["niche"]
Z0 = min(p[0] for p in outline)
Z1 = max(p[0] for p in outline)
Y0 = min(p[1] for p in outline)
Y1 = max(p[1] for p in outline)
W, HT = Z1 - Z0, Y1 - Y0

# ---- plan ------------------------------------------------------------------------


def inside_spans(y):
    """Horizontal spans of the outline at height y (scanline over the polygon)."""
    xs = []
    n = len(outline)
    for i in range(n):
        (x0, y0), (x1, y1) = outline[i], outline[(i + 1) % n]
        if (y0 <= y < y1) or (y1 <= y < y0):
            xs.append(x0 + (y - y0) * (x1 - x0) / (y1 - y0))
    xs.sort()
    return [(xs[i], xs[i + 1]) for i in range(0, len(xs) - 1, 2)]


def subtract(spans, cut):
    a, b = cut
    out = []
    for s0, s1 in spans:
        if b <= s0 or a >= s1:
            out.append((s0, s1))
            continue
        if a > s0:
            out.append((s0, a))
        if b < s1:
            out.append((b, s1))
    return out


OPENINGS = [H[k] for k in ("bigWindow", "door", "rightWindow", "upperL", "upperR", "gableWindow")]
# Round-headed niche over the door: straight sides from y0 to the spring, half round above.
NZ = (NICHE["z0"] + NICHE["z1"]) / 2


def niche_chord(y, r_extra=0.0):
    r = NICHE["r"] + r_extra
    if y < NICHE["y0"] or y > NICHE["spring"] + r:
        return None
    if y <= NICHE["spring"]:
        return (NZ - r, NZ + r)
    h = math.sqrt(max(0.0, r * r - (y - NICHE["spring"]) ** 2))
    return (NZ - h, NZ + h)


class Arch:
    """A segmental (or, with rise = r, round) arch of rowlock bricks: intrados centre, radius, angles, ring depth."""

    def __init__(self, cz, cy, r, a0, a1, ring):
        self.cz, self.cy, self.r, self.a0, self.a1, self.ring = cz, cy, r, a0, a1, ring

    def hits(self, z, y):
        """Whether a point lies on the ring (with its joints)."""
        dz, dy = z - self.cz, y - self.cy
        d = math.hypot(dz, dy)
        if d < self.r - JOINT or d > self.r + self.ring + JOINT:
            return False
        ang = math.atan2(dy, dz)
        pad = JOINT / self.r
        return self.a0 - pad <= ang <= self.a1 + pad


def segmental(o, lift=0.17, rise=0.16, overhang=0.12):
    """Flat arch over an opening `o`: springs `lift` above its head, `overhang` past its sides."""
    half = (o["z1"] - o["z0"]) / 2 + overhang
    R = (half * half + rise * rise) / (2 * rise)
    cz = (o["z0"] + o["z1"]) / 2
    spring = o["y1"] + lift
    cy = spring + rise - R
    a = math.asin(half / R)
    return Arch(cz, cy, R, math.pi / 2 - a, math.pi / 2 + a, 0.19)


ARCHES = [segmental(H[k]) for k in ("bigWindow", "rightWindow", "upperL", "upperR")]
ARCHES.append(Arch(NZ, NICHE["spring"], NICHE["r"] + 0.005, 0.0, math.pi, 0.19))
# Projecting string courses: between the floors and at the gable's shoulders (heights after the painting).
LEDGES = SPEC["ledges"]

# ---- model -----------------------------------------------------------------------
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

bm = bmesh.new()
col_layer = bm.loops.layers.color.new("col")


def brick(z0, z1, y0, y1, color, proud=0.0, tilt=0.0, depth=DEPTH):
    """A box from z0..z1, y0..y1, its face at -proud (toward the viewer), rotated `tilt` about its centre in the wall plane."""
    cz, cy = (z0 + z1) / 2, (y0 + y1) / 2
    hz, hy = (z1 - z0) / 2, (y1 - y0) / 2
    c, s = math.cos(tilt), math.sin(tilt)
    jitter = rng.uniform(-0.0025, 0.0025)
    verts = []
    for dy in (-proud + jitter, -proud + jitter + depth):
        for sz, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            lz, ly = sz * hz, sy * hy
            verts.append(bm.verts.new((cz + lz * c - ly * s, dy, cy + lz * s + ly * c)))
    f, b = verts[:4], verts[4:]
    # Wound so normals face out (the front, toward -Y, first).
    faces = [
        [f[0], f[1], f[2], f[3]],
        [b[0], b[3], b[2], b[1]],
        [f[0], b[0], b[1], f[1]],
        [f[1], b[1], b[2], f[2]],
        [f[2], b[2], b[3], f[3]],
        [f[3], b[3], b[0], f[0]],
    ]
    for fv in faces:
        face = bm.faces.new(fv)
        for loop in face.loops:
            loop[col_layer] = color


def brick_color():
    """Vermeer's warm orange-red (sRGB, as the colour layer stores it), gently varied: a few fired darker, some paler."""
    r = rng.random()
    if r < 0.06:
        base = (0.44, 0.20, 0.13)  # over-fired, dark
    elif r < 0.2:
        base = (0.74, 0.43, 0.29)  # pale salmon
    elif r < 0.23:
        base = (0.42, 0.24, 0.20)  # purple-brown
    else:
        base = (0.68, 0.34, 0.20)
    k = rng.uniform(0.92, 1.07)
    return (base[0] * k, base[1] * k * rng.uniform(0.95, 1.05), base[2] * k * rng.uniform(0.94, 1.06), 1.0)


def clear_of_arches(z0, z1, y0, y1, parts=8):
    """Runs of a brick's length (in eighths) that touch no arch ring."""
    out, start = [], None
    step = (z1 - z0) / parts
    for i in range(parts):
        a, b = z0 + i * step, z0 + (i + 1) * step
        hit = any(arch.hits(z, y) for arch in ARCHES for z in (a, (a + b) / 2, b) for y in (y0, (y0 + y1) / 2, y1))
        if hit:
            if start is not None:
                out.append((start, a - JOINT / 2))
                start = None
        elif start is None:
            start = a if i == 0 else a + JOINT / 2
    if start is not None:
        out.append((start, z1))
    return out


n_bricks = 0
course = 0
y = Y0
while y < Y1:
    yb, yt = y + JOINT / 2, y + JOINT / 2 + BRICK_H
    ym = (yb + yt) / 2
    spans = inside_spans(ym)
    for o in OPENINGS:
        if yt > o["y0"] - 0.004 and yb < o["y1"] + 0.004:
            spans = subtract(spans, (o["z0"], o["z1"]))
    nc = niche_chord(ym)
    if nc:
        spans = subtract(spans, nc)
    header_course = course % 2 == 1
    unit = HEADER_L if header_course else BRICK_L
    shift = 0.0 if header_course else (0.5 * (BRICK_L + JOINT) if course % 4 == 2 else 0.0)
    for s0, s1 in spans:
        if s1 - s0 < 0.03:
            continue
        # Joints on a grid fixed to the wall (so bond lines run true across openings), cut at the span's ends.
        z = Z0 - 1.0 + shift
        while z < s1:
            a, b = z + JOINT / 2, z + JOINT / 2 + unit
            a2, b2 = max(a, s0 + JOINT / 2), min(b, s1 - JOINT / 2)
            # Where an arch's ring crosses the course, keep only the pieces of the brick clear of it (cut bricks).
            for p0, p1 in clear_of_arches(a2, b2, yb, yt):
                if p1 - p0 > 0.025:
                    brick(p0, p1, yb, yt, brick_color(), tilt=rng.uniform(-0.006, 0.006))
                    n_bricks += 1
            z += unit + JOINT
    course += 1
    y += COURSE

# Rowlock arches: bricks set on edge, radiating from the arch's centre.
for a in ARCHES:
    arc = a.r * (a.a1 - a.a0)
    n = max(3, round(arc / COURSE))
    da = (a.a1 - a.a0) / n
    for i in range(n):
        ang = a.a0 + da * (i + 0.5)
        half = (BRICK_H / 2) / a.r
        # A thin box from r to r + ring, BRICK_H wide at the intrados.
        rr0, rr1 = a.r, a.r + a.ring
        cz = a.cz + (rr0 + rr1) / 2 * math.cos(ang)
        cy = a.cy + (rr0 + rr1) / 2 * math.sin(ang)
        tilt = ang - math.pi / 2
        col = brick_color()
        col = (col[0] * 0.92, col[1] * 0.9, col[2] * 0.9, 1)
        brick(cz - BRICK_H / 2, cz + BRICK_H / 2, cy - a.ring / 2, cy + a.ring / 2, col, proud=0.004, tilt=tilt)
        n_bricks += 1

# String courses: two courses of headers standing 3 cm proud, darker with grime.
for ly in LEDGES:
    for k in range(2):
        yb = ly + k * COURSE
        for s0, s1 in inside_spans(yb + COURSE / 2):
            z = s0
            while z < s1 - 0.03:
                b = min(z + HEADER_L, s1)
                c = brick_color()
                brick(z, b, yb, yb + BRICK_H, (c[0] * 0.7, c[1] * 0.68, c[2] * 0.68, 1), proud=0.03 - 0.012 * k)
                n_bricks += 1
                z = b + JOINT

mesh = bpy.data.meshes.new("bricks")
bm.to_mesh(mesh)
bm.free()
bricks = bpy.data.objects.new("bricks", mesh)
scene.collection.objects.link(bricks)
bev = bricks.modifiers.new("bevel", "BEVEL")
bev.width = 0.004
bev.segments = 2
bev.limit_method = "NONE"
print(f"{n_bricks} bricks", flush=True)

# Mortar bed behind the bricks.
bpy.ops.mesh.primitive_plane_add(size=1)
mortar = bpy.context.active_object
mortar.name = "mortar"
mortar.scale = (W + 0.4, HT + 0.4, 1)
mortar.rotation_euler = (math.pi / 2, 0, 0)
mortar.location = ((Z0 + Z1) / 2, 0.009, (Y0 + Y1) / 2)

# Under the limewash the joints are half filled: a skin of lime a few millimetres behind the brick faces.
bpy.ops.mesh.primitive_plane_add(size=1)
skin = bpy.context.active_object
skin.name = "lime-skin"
skin_top = H["limeTop"] - 0.2
skin.scale = (W + 0.4, skin_top - Y0 + 0.2, 1)
skin.rotation_euler = (math.pi / 2, 0, 0)
skin.location = ((Z0 + Z1) / 2, 0.0025, (Y0 - 0.2 + skin_top) / 2)

# ---- materials -------------------------------------------------------------------


def node_mat(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    return m, m.node_tree.nodes, m.node_tree.links


def mix_rgba(nodes, blend="MIX"):
    """A colour Mix node and its (factor, A, B, result) sockets: the node also has float and vector sockets of the same names."""
    m = nodes.new("ShaderNodeMix")
    m.data_type = "RGBA"
    m.blend_type = blend
    ins = [i for i in m.inputs if i.type == "RGBA"]
    out = [o for o in m.outputs if o.type == "RGBA"][0]
    return m, m.inputs["Factor"], ins[0], ins[1], out


def noise(nodes, scale, detail=6, roughness=0.6):
    n = nodes.new("ShaderNodeTexNoise")
    n.inputs["Scale"].default_value = scale
    n.inputs["Detail"].default_value = detail
    n.inputs["Roughness"].default_value = roughness
    return n


def facade_layers(nodes, links, base_socket, bsdf, is_mortar):
    """Over the base colour: grime, white mortar repairs, and the limewash on the foot of the wall."""
    # Patterns run in world space, so brick and mortar share them.
    geo = nodes.new("ShaderNodeNewGeometry")
    pos = nodes.new("ShaderNodeSeparateXYZ")
    links.new(geo.outputs["Position"], pos.inputs[0])

    # Mottling.
    n1 = noise(nodes, 3.0, 8, 0.65)
    links.new(geo.outputs["Position"], n1.inputs["Vector"])
    _, f, a, b, out = mix_rgba(nodes, "MULTIPLY")
    f.default_value = 0.25
    links.new(base_socket, a)
    links.new(n1.outputs["Color"], b)
    cur = out
    bright = nodes.new("ShaderNodeBrightContrast")
    bright.inputs["Bright"].default_value = 0.1
    links.new(cur, bright.inputs["Color"])
    cur = bright.outputs["Color"]

    # White repairs and lime splashes (Vermeer's white flecks over the brick).
    n2 = noise(nodes, 7.0, 10, 0.7)
    links.new(geo.outputs["Position"], n2.inputs["Vector"])
    ramp2 = nodes.new("ShaderNodeValToRGB")
    ramp2.color_ramp.elements[0].position = 0.62 if not is_mortar else 0.56
    ramp2.color_ramp.elements[1].position = 0.67 if not is_mortar else 0.62
    links.new(n2.outputs["Fac"], ramp2.inputs["Fac"])
    _, f, a, b, out = mix_rgba(nodes)
    links.new(ramp2.outputs["Color"], f)
    links.new(cur, a)
    b.default_value = (0.78, 0.76, 0.70, 1)
    cur = out

    # Limewash: below limeTop, its edge ragged and thinning, a little dirt at the foot.
    lime_top = H["limeTop"]
    n3 = noise(nodes, 2.2, 6, 0.6)
    links.new(geo.outputs["Position"], n3.inputs["Vector"])
    edge = nodes.new("ShaderNodeMath")
    edge.operation = "MULTIPLY_ADD"
    links.new(n3.outputs["Fac"], edge.inputs[0])
    edge.inputs[1].default_value = 0.35
    edge.inputs[2].default_value = lime_top - 0.18
    m_lime = nodes.new("ShaderNodeMapRange")
    links.new(pos.outputs["Z"], m_lime.inputs["Value"])
    links.new(edge.outputs[0], m_lime.inputs["From Min"])
    sub = nodes.new("ShaderNodeMath")
    sub.operation = "SUBTRACT"
    links.new(edge.outputs[0], sub.inputs[0])
    sub.inputs[1].default_value = 0.06
    links.new(sub.outputs[0], m_lime.inputs["From Max"])
    # 1 below the edge, 0 above.
    _, lf, la, lb, lout = mix_rgba(nodes)
    links.new(m_lime.outputs["Result"], lf)
    links.new(cur, la)
    n4 = noise(nodes, 6.0, 8, 0.6)
    links.new(geo.outputs["Position"], n4.inputs["Vector"])
    _, f, a, b, out = mix_rgba(nodes)
    links.new(n4.outputs["Fac"], f)
    a.default_value = (0.80, 0.79, 0.74, 1)
    b.default_value = (0.70, 0.68, 0.62, 1)
    links.new(out, lb)
    cur = lout

    # Grime: darker toward the ground and in a band under each ledge.
    g = nodes.new("ShaderNodeMapRange")
    links.new(pos.outputs["Z"], g.inputs["Value"])
    g.inputs["From Min"].default_value = Y0
    g.inputs["From Max"].default_value = Y0 + 0.5
    g.inputs["To Min"].default_value = 0.72
    g.inputs["To Max"].default_value = 1.0
    _, f, a, b, out = mix_rgba(nodes, "MULTIPLY")
    f.default_value = 1.0
    links.new(cur, a)
    comb = nodes.new("ShaderNodeCombineColor")
    for k in ("Red", "Green", "Blue"):
        links.new(g.outputs["Result"], comb.inputs[k])
    links.new(comb.outputs["Color"], b)
    cur = out
    links.new(cur, bsdf.inputs["Base Color"])

    # Pitted surface.
    n5 = noise(nodes, 60.0, 4, 0.5)
    links.new(geo.outputs["Position"], n5.inputs["Vector"])
    bump = nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.35 if not is_mortar else 0.6
    bump.inputs["Distance"].default_value = 0.002
    links.new(n5.outputs["Fac"], bump.inputs["Height"])
    links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])


brick_mat, nodes, links = node_mat("brick")
bsdf = nodes["Principled BSDF"]
attr = nodes.new("ShaderNodeAttribute")
attr.attribute_name = "col"
facade_layers(nodes, links, attr.outputs["Color"], bsdf, False)
bricks.data.materials.append(brick_mat)

mortar_mat, nodes, links = node_mat("mortar")
bsdf = nodes["Principled BSDF"]
rgb = nodes.new("ShaderNodeRGB")
rgb.outputs[0].default_value = (0.55, 0.50, 0.43, 1)
facade_layers(nodes, links, rgb.outputs[0], bsdf, True)
mortar.data.materials.append(mortar_mat)
skin.data.materials.append(mortar_mat)

# ---- bake to the flat wall ---------------------------------------------------------
bpy.ops.mesh.primitive_plane_add(size=1)
low = bpy.context.active_object
low.name = "facade"
low.scale = (W, HT, 1)
low.rotation_euler = (math.pi / 2, 0, 0)
low.location = ((Z0 + Z1) / 2, -0.0, (Y0 + Y1) / 2)
bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
# Plane UVs already run 0..1 over it; make sure u runs with +X and v with +Z.
low_mat, nodes, links = node_mat("low")
low.data.materials.append(low_mat)

RES_X = int(round(W * PX_PER_M / 64)) * 64
RES_Y = int(round(HT * PX_PER_M / 64)) * 64
print(f"textures {RES_X}x{RES_Y}", flush=True)


def target(name, non_color):
    img = bpy.data.images.new(name, RES_X, RES_Y, alpha=False, float_buffer=False)
    if non_color:
        img.colorspace_settings.name = "Non-Color"
    for n in list(nodes):
        if n.type == "TEX_IMAGE":
            nodes.remove(n)
    t = nodes.new("ShaderNodeTexImage")
    t.image = img
    nodes.active = t
    return img


scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.render.bake.use_selected_to_active = True
scene.render.bake.cage_extrusion = 0.08
scene.render.bake.max_ray_distance = 0.2
scene.render.bake.margin = 4
world = bpy.data.worlds.new("w")
world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = (1, 1, 1, 1)
scene.world = world

bpy.ops.object.select_all(action="DESELECT")
bricks.select_set(True)
mortar.select_set(True)
skin.select_set(True)
low.select_set(True)
bpy.context.view_layer.objects.active = low


def save(img, fname, fmt):
    img.filepath_raw = os.path.abspath(os.path.join(OUT, fname))
    img.file_format = fmt
    if fmt == "JPEG":
        scene.render.image_settings.quality = 94
    img.save()
    print("wrote", fname, flush=True)


scene.cycles.samples = 4
img = target("albedo", False)
bpy.ops.object.bake(type="DIFFUSE", pass_filter={"COLOR"}, use_clear=True)
save(img, "albedo.jpg", "JPEG")

img = target("normal", True)
bpy.ops.object.bake(type="NORMAL", normal_space="TANGENT", use_clear=True)
# JPEG at high quality: a PNG of this size is several times larger for no visible gain.
save(img, "normal.jpg", "JPEG")

scene.cycles.samples = AO_SAMPLES
scene.world.light_settings.distance = 0.25
img = target("ao", True)
bpy.ops.object.bake(type="AO", use_clear=True)
save(img, "ao.jpg", "JPEG")

json.dump({"z0": Z0, "z1": Z1, "y0": Y0, "y1": Y1, "size": [RES_X, RES_Y]}, open(os.path.join(OUT, "meta.json"), "w"), indent=1)
print("done", flush=True)
