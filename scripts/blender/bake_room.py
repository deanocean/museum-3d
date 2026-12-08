"""
Step 2 of the light bake, run by Blender in GitHub Actions:

  blender -b -P scripts/blender/bake_room.py -- <id> [resolution] [samples]

Reads bake/input/<id>.glb and <id>.lights.json (written by scripts/export-bake.mjs),
lays every receiving mesh out on one lightmap atlas, bakes with Cycles, and writes
public/bake/<id>.glb (geometry + lightmap UVs) and public/bake/<id>.hdr (the atlas).

What the atlas holds: the light the page cannot compute live. That is
  - everything from glowing surfaces (star dome, cove strips, skylight), direct and bounced;
  - only the bounce of the spotlights, whose direct light the page already draws live.
Values are Blender diffuse-pass values (outgoing radiance for white); the page
multiplies by pi to turn them into irradiance for three.js lightMaps.
"""
import bpy
import json
import math
import os
import sys

import numpy as np
from mathutils import Vector

args = sys.argv[sys.argv.index("--") + 1:]
ROOM = args[0]
RES = int(args[1]) if len(args) > 1 else 1024
SAMPLES = int(args[2]) if len(args) > 2 else 128
SRC = os.path.join("bake", "input")
OUT = os.path.join("public", "bake")
os.makedirs(OUT, exist_ok=True)


def to_blender(v):
    """three.js (y up) to Blender (z up), as the glTF importer converts."""
    return Vector((v[0], -v[2], v[1]))


def prop(obj, name):
    for holder in (obj, obj.data):
        if holder is not None and name in holder.keys():
            return holder[name]
    return None


# ---- scene -----------------------------------------------------------------
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=os.path.join(SRC, f"{ROOM}.glb"))
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = SAMPLES
scene.cycles.max_bounces = 6
scene.cycles.diffuse_bounces = 4
world = bpy.data.worlds.new("black")
world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = (0, 0, 0, 1)
scene.world = world

receivers, emitters = [], []
for obj in list(scene.objects):
    if obj.type != "MESH":
        continue
    role = prop(obj, "role") or obj.name.split(":")[0]
    mat = bpy.data.materials.new(f"{role}-{obj.name}")
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    bsdf = nodes.get("Principled BSDF")
    if role == "emitter":
        emit = list(prop(obj, "emit") or (1, 1, 1))
        strength = max(emit) or 1.0
        nodes.remove(bsdf)
        node = nodes.new("ShaderNodeEmission")
        node.inputs["Color"].default_value = (*[c / strength for c in emit], 1)
        node.inputs["Strength"].default_value = strength
        mat.node_tree.links.new(node.outputs[0], nodes["Material Output"].inputs["Surface"])
        emitters.append((obj, node, strength))
    else:
        albedo = list(prop(obj, "albedo") or (0.5, 0.5, 0.5))
        bsdf.inputs["Base Color"].default_value = (*albedo, 1)
        bsdf.inputs["Roughness"].default_value = 1.0
        if role == "receiver":
            receivers.append(obj)
    obj.data.materials.clear()
    obj.data.materials.append(mat)

lights = []
for spec in json.load(open(os.path.join(SRC, f"{ROOM}.lights.json"))):
    kind = "SPOT" if spec["type"] == "spot" else "POINT"
    data = bpy.data.lights.new(f"light{len(lights)}", kind)
    # three.js candela to Blender watts: Blender's radiant intensity is W / (4 pi) per steradian.
    data.energy = spec["intensity"] * 4 * math.pi
    data.color = spec["color"][:3]
    data.shadow_soft_size = 0.05
    if kind == "SPOT":
        data.spot_size = 2 * spec["angle"]
        data.spot_blend = spec.get("penumbra", 0.5)
    obj = bpy.data.objects.new(data.name, data)
    scene.collection.objects.link(obj)
    obj.location = to_blender(spec["position"])
    if kind == "SPOT":
        direction = to_blender(spec["target"]) - obj.location
        obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    lights.append(data)
print(f"{ROOM}: {len(receivers)} receivers, {len(emitters)} emitters, {len(lights)} lights", flush=True)

# ---- lightmap UVs ------------------------------------------------------------
if not receivers:
    sys.exit(f"{ROOM}: nothing to bake (no receivers in the input)")
bpy.ops.object.select_all(action="DESELECT")
for obj in receivers:
    uvs = obj.data.uv_layers
    if len(uvs) == 0:
        uvs.new(name="UVMap")
    uvs.new(name="lightmap")
    uvs.active = uvs["lightmap"]
    obj.select_set(True)
bpy.context.view_layer.objects.active = receivers[0]
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.002, scale_to_bounds=False)
bpy.ops.uv.average_islands_scale()
bpy.ops.uv.pack_islands(margin=4 / RES, rotate=True)
bpy.ops.object.mode_set(mode="OBJECT")

# ---- bake --------------------------------------------------------------------
image = bpy.data.images.new(f"{ROOM}-lightmap", RES, RES, float_buffer=True, alpha=False)
for obj in receivers:
    nodes = obj.active_material.node_tree.nodes
    tex = nodes.new("ShaderNodeTexImage")
    tex.image = image
    nodes.active = tex

scene.render.bake.use_pass_color = False
scene.render.bake.margin = 8


def bake(pass_filter):
    print(f"baking {sorted(pass_filter)}", flush=True)
    bpy.ops.object.bake(type="DIFFUSE", pass_filter=pass_filter, use_clear=True, margin=8)
    return np.array(image.pixels[:], dtype=np.float32).reshape(RES, RES, 4)


# Glowing surfaces, direct and bounced; spotlights off.
energies = [l.energy for l in lights]
for l in lights:
    l.energy = 0
glow = bake({"DIRECT", "INDIRECT"})
# Spotlight bounce only; glowing surfaces off.
for l, e in zip(lights, energies):
    l.energy = e
for _, node, _ in emitters:
    node.inputs["Strength"].default_value = 0
bounce = bake({"INDIRECT"}) if lights else np.zeros_like(glow)
total = glow + bounce
total[..., 3] = 1
image.pixels[:] = total.ravel()

raw_path = os.path.abspath(os.path.join(OUT, f"{ROOM}.hdr"))
image.filepath_raw = raw_path
image.file_format = "HDR"
image.save()


def denoise():
    """Runs the atlas through Open Image Denoise in the compositor."""
    scene.render.engine = "BLENDER_WORKBENCH"
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    scene.collection.objects.link(cam)
    scene.camera = cam
    scene.render.resolution_x = scene.render.resolution_y = RES
    scene.render.resolution_percentage = 100
    scene.view_settings.view_transform = "Standard"
    scene.use_nodes = True
    tree = scene.node_tree
    tree.nodes.clear()
    src = tree.nodes.new("CompositorNodeImage")
    src.image = image
    dn = tree.nodes.new("CompositorNodeDenoise")
    dn.use_hdr = True
    out = tree.nodes.new("CompositorNodeComposite")
    tree.links.new(src.outputs["Image"], dn.inputs["Image"])
    tree.links.new(dn.outputs["Image"], out.inputs["Image"])
    scene.render.image_settings.file_format = "HDR"
    scene.render.filepath = raw_path
    bpy.ops.render.render(write_still=True)


try:
    denoise()
    print("denoised")
except Exception as e:  # keep the raw bake if the compositor is unavailable
    print(f"::warning::{ROOM}: denoise skipped, the raw bake is used ({e})", flush=True)

# ---- export geometry -----------------------------------------------------------
bpy.ops.object.select_all(action="DESELECT")
for obj in receivers:
    obj.select_set(True)
bpy.ops.export_scene.gltf(
    filepath=os.path.join(OUT, f"{ROOM}.glb"),
    export_format="GLB",
    use_selection=True,
    export_extras=True,
    export_materials="NONE",
    export_texcoords=True,
    export_normals=True,
    export_yup=True,
)
print(f"wrote {OUT}/{ROOM}.glb and {ROOM}.hdr")
