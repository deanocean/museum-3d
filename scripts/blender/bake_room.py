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
SRC = os.path.join("bake", "input")
# Optional per-group settings (scripts/export-bake.mjs writes them from the group's userData.bakeSettings);
# they win over the command line, so CI bakes every group as the group asks.
_settings_path = os.path.join(SRC, f"{ROOM}.settings.json")
SETTINGS = json.load(open(_settings_path)) if os.path.exists(_settings_path) else {}
FULL = SETTINGS.get("mode") == "full"
RES = int(SETTINGS.get("res") or (args[1] if len(args) > 1 else 1024))
SAMPLES = int(SETTINGS.get("samples") or (args[2] if len(args) > 2 else 128))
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
if FULL:
    # Full bake: daylight comes in through the openings as the sky (the world) and the sun.
    sky = SETTINGS.get("sky") or (1, 1, 1)
    peak = max(sky) or 1.0
    bg = world.node_tree.nodes["Background"]
    bg.inputs["Color"].default_value = (*[c / peak for c in sky], 1)
    bg.inputs["Strength"].default_value = peak
    sun_spec = SETTINGS.get("sun")
    if sun_spec:
        sun = bpy.data.lights.new("sun", "SUN")
        sun.energy = sun_spec["strength"]
        sun.color = sun_spec["color"][:3]
        sun.angle = math.radians(sun_spec.get("angle", 1.0))
        sun_obj = bpy.data.objects.new("sun", sun)
        scene.collection.objects.link(sun_obj)
        # A sun lamp shines along its -Z; point -Z away from the sun.
        sun_obj.rotation_euler = (-to_blender(sun_spec["dir"])).to_track_quat("-Z", "Y").to_euler()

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
    kind = {"spot": "SPOT", "area": "AREA"}.get(spec["type"], "POINT")
    data = bpy.data.lights.new(f"light{len(lights)}", kind)
    if kind == "AREA":
        # Radiance (as the world's strength) to watts: an area lamp's radiance is W / (area * pi).
        data.shape = "RECTANGLE"
        data.size, data.size_y = spec["width"], spec["height"]
        data.energy = spec["intensity"] * spec["width"] * spec["height"] * math.pi
        if spec.get("portal"):
            data.cycles.is_portal = True
    else:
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
    elif kind == "AREA":
        # The rectangle's width runs across the opening: keep the lamp's local X horizontal.
        normal = to_blender(spec["normal"])
        obj.rotation_euler = normal.to_track_quat("-Z", "Z").to_euler()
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


if FULL:
    # Everything at once: sky, sun, glowing surfaces and lamps, direct and bounced.
    total = bake({"DIRECT", "INDIRECT"})
else:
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
    # Any engine drives the compositor; Cycles at one sample needs no GPU (Workbench does, and aborts without one).
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 1
    if hasattr(scene.render, "compositor_device"):
        scene.render.compositor_device = "CPU"
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    scene.collection.objects.link(cam)
    scene.camera = cam
    scene.render.resolution_x = scene.render.resolution_y = RES
    scene.render.resolution_percentage = 100
    scene.view_settings.view_transform = "Standard"
    if hasattr(scene, "compositing_node_group"):
        # Blender 5: the compositor is a node group with a group output.
        tree = bpy.data.node_groups.new("denoise", "CompositorNodeTree")
        tree.interface.new_socket("Image", in_out="OUTPUT", socket_type="NodeSocketColor")
        scene.compositing_node_group = tree
        out = tree.nodes.new("NodeGroupOutput")
    else:
        scene.use_nodes = True
        tree = scene.node_tree
        tree.nodes.clear()
        out = tree.nodes.new("CompositorNodeComposite")
    src = tree.nodes.new("CompositorNodeImage")
    src.image = image
    dn = tree.nodes.new("CompositorNodeDenoise")
    if "use_hdr" in dn.bl_rna.properties:
        dn.use_hdr = True
    tree.links.new(src.outputs["Image"], dn.inputs["Image"])
    tree.links.new(dn.outputs["Image"], out.inputs[0])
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
