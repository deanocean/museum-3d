"""
A seamless tile of Delft brick, modelled brick by brick in Blender and baked to
textures, for the Little Street's other house fronts and side walls (the main
house front has its own, scripts/blender/street_facade.py).

  blender -b --factory-startup --python-exit-code 1 -P scripts/blender/brick_tile.py -- [px_per_m] [ao_samples]

Writes public/models/brick-tile/{albedo,normal,ao}.jpg covering TILE_W x TILE_H
metres (see meta.json). The bond repeats exactly across the tile, and each
brick's colour depends only on its place in the repeat, so the tile has no seams.
Model frame: X along the wall, Z up, the face toward -Y.
"""
import bpy
import bmesh
import json
import math
import os
import random
import sys

args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
PX_PER_M = int(args[0]) if len(args) > 0 else 1024
AO_SAMPLES = int(args[1]) if len(args) > 1 else 64
OUT = os.path.join("public", "models", "brick-tile")
os.makedirs(OUT, exist_ok=True)

BRICK_L, BRICK_H, JOINT = 0.19, 0.044, 0.011
HEADER_L = (BRICK_L - JOINT) / 2  # two headers and their joint make one stretcher: the bond repeats
COURSE = BRICK_H + JOINT
UNIT = BRICK_L + JOINT
TILE_W = 10 * UNIT
TILE_H = 32 * COURSE  # a multiple of the bond's four-course repeat
DEPTH = 0.09

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
bm = bmesh.new()
col_layer = bm.loops.layers.color.new("col")


def color_for(key):
    """Vermeer's warm orange-red (sRGB, as the colour layer stores it), fixed per place in the repeat."""
    r = random.Random(hash(key) & 0xFFFFFFFF)
    x = r.random()
    if x < 0.06:
        base = (0.52, 0.23, 0.13)
    elif x < 0.2:
        base = (0.80, 0.45, 0.26)
    elif x < 0.23:
        base = (0.42, 0.24, 0.20)
    else:
        base = (0.74, 0.35, 0.17)
    k = r.uniform(0.78, 0.95)
    return (base[0] * k, base[1] * k * r.uniform(0.95, 1.05), base[2] * k * r.uniform(0.94, 1.06), 1.0), r.uniform(-0.0025, 0.0025), r.uniform(-0.006, 0.006)


def brick(z0, z1, y0, y1, key):
    color, jitter, tilt = color_for(key)
    cz, cy = (z0 + z1) / 2, (y0 + y1) / 2
    hz, hy = (z1 - z0) / 2, (y1 - y0) / 2
    c, s = math.cos(tilt), math.sin(tilt)
    verts = []
    for dy in (jitter, jitter + DEPTH):
        for sz, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            lz, ly = sz * hz, sy * hy
            verts.append(bm.verts.new((cz + lz * c - ly * s, dy, cy + lz * s + ly * c)))
    f, b = verts[:4], verts[4:]
    for fv in ([f[0], f[1], f[2], f[3]], [b[0], b[3], b[2], b[1]], [f[0], b[0], b[1], f[1]], [f[1], b[1], b[2], f[2]], [f[2], b[2], b[3], f[3]], [f[3], b[3], b[0], f[0]]):
        face = bm.faces.new(fv)
        for loop in face.loops:
            loop[col_layer] = color


# Courses from one course below the tile to one above, bricks from one unit left to one right: the bake window sees whole bricks at its edges.
n_courses = round(TILE_H / COURSE)
for c in range(-1, n_courses + 1):
    header = c % 2 == 1
    unit = HEADER_L + JOINT if header else UNIT
    shift = UNIT / 2 if (c % 4 == 2) else 0.0
    per_tile = round(TILE_W / unit)
    y = c * COURSE + JOINT / 2
    for i in range(-2, per_tile + 2):
        z = shift + i * unit + JOINT / 2
        length = HEADER_L if header else BRICK_L
        brick(z, z + length, y, y + BRICK_H, (c % n_courses, i % per_tile))

mesh = bpy.data.meshes.new("bricks")
bm.to_mesh(mesh)
bm.free()
bricks = bpy.data.objects.new("bricks", mesh)
scene.collection.objects.link(bricks)
bev = bricks.modifiers.new("bevel", "BEVEL")
bev.width = 0.004
bev.segments = 2
bev.limit_method = "NONE"

bpy.ops.mesh.primitive_plane_add(size=1)
mortar = bpy.context.active_object
mortar.scale = (TILE_W + 1, TILE_H + 1, 1)
mortar.rotation_euler = (math.pi / 2, 0, 0)
mortar.location = (TILE_W / 2, 0.009, TILE_H / 2)


def material(name, base_socket_fn):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nodes, links = m.node_tree.nodes, m.node_tree.links
    bsdf = nodes["Principled BSDF"]
    links.new(base_socket_fn(nodes), bsdf.inputs["Base Color"])
    # Pitting: fine noise in the bump only (a small seam in it does not show).
    n = nodes.new("ShaderNodeTexNoise")
    n.inputs["Scale"].default_value = 60.0
    n.inputs["Detail"].default_value = 4
    geo = nodes.new("ShaderNodeNewGeometry")
    links.new(geo.outputs["Position"], n.inputs["Vector"])
    bump = nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.35
    bump.inputs["Distance"].default_value = 0.002
    links.new(n.outputs["Fac"], bump.inputs["Height"])
    links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return m


def brick_col(nodes):
    a = nodes.new("ShaderNodeAttribute")
    a.attribute_name = "col"
    return a.outputs["Color"]


def mortar_col(nodes):
    r = nodes.new("ShaderNodeRGB")
    r.outputs[0].default_value = (0.62, 0.57, 0.49, 1)
    return r.outputs[0]


bricks.data.materials.append(material("brick", brick_col))
mortar.data.materials.append(material("mortar", mortar_col))

bpy.ops.mesh.primitive_plane_add(size=1)
low = bpy.context.active_object
low.scale = (TILE_W, TILE_H, 1)
low.rotation_euler = (math.pi / 2, 0, 0)
low.location = (TILE_W / 2, 0, TILE_H / 2)
bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
lm = bpy.data.materials.new("low")
lm.use_nodes = True
low.data.materials.append(lm)
nodes = lm.node_tree.nodes

RES_X = int(round(TILE_W * PX_PER_M / 8)) * 8
RES_Y = int(round(TILE_H * PX_PER_M / 8)) * 8

scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.render.bake.use_selected_to_active = True
scene.render.bake.cage_extrusion = 0.05
scene.render.bake.max_ray_distance = 0.15
scene.render.bake.margin = 0
world = bpy.data.worlds.new("w")
world.use_nodes = True
scene.world = world
bpy.ops.object.select_all(action="DESELECT")
bricks.select_set(True)
mortar.select_set(True)
low.select_set(True)
bpy.context.view_layer.objects.active = low


def bake(name, kind, non_color, **kw):
    img = bpy.data.images.new(name, RES_X, RES_Y, alpha=False)
    if non_color:
        img.colorspace_settings.name = "Non-Color"
    for n in list(nodes):
        if n.type == "TEX_IMAGE":
            nodes.remove(n)
    t = nodes.new("ShaderNodeTexImage")
    t.image = img
    nodes.active = t
    bpy.ops.object.bake(type=kind, use_clear=True, **kw)
    img.filepath_raw = os.path.abspath(os.path.join(OUT, f"{name}.jpg"))
    img.file_format = "JPEG"
    img.save()
    print("wrote", name, flush=True)


scene.cycles.samples = 4
bake("albedo", "DIFFUSE", False, pass_filter={"COLOR"})
bake("normal", "NORMAL", True, normal_space="TANGENT")
scene.cycles.samples = AO_SAMPLES
scene.world.light_settings.distance = 0.25
bake("ao", "AO", True)
json.dump({"width": TILE_W, "height": TILE_H, "size": [RES_X, RES_Y]}, open(os.path.join(OUT, "meta.json"), "w"), indent=1)
print("done", flush=True)
