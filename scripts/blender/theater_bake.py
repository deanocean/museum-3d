"""
Bake and export for the theatre (scripts/blender/theater.py): turns the built
meshes into Blender objects, bakes three layers of light (house candles,
footlights, the faint fill from the dark above) into a lightmap atlas for the
big surfaces and into the vertices of the small ones, and writes a compact
glTF of our own (quantized: KHR_mesh_quantization) plus the atlas and meta.json.
"""
import base64
import json
import math
import os

import bpy
import numpy as np

LAYERS = ("house", "stage", "fill")
# Set by other rooms built on this module (temple.py): the glTF's name, and vertex-lit materials that keep their UVs.
GLTF_NAME = "theater.gltf.json"
GENERATOR = "scripts/blender/theater.py"
VC_UV = ()

# Albedo for the bounce (sRGB, as picked by eye); the page draws its own materials.
ALBEDO = {
    "wood": (0.2, 0.12, 0.07),
    "lacquer": (0.05, 0.04, 0.035),
    "boards": (0.09, 0.075, 0.065),
    "gilt": (0.62, 0.45, 0.2),
    "velvet": (0.02, 0.018, 0.018),
    "canvas": (0.26, 0.22, 0.17),
    "drape": (0.16, 0.03, 0.025),
    "scenery": (0.36, 0.3, 0.22),
    "wax": (0.85, 0.8, 0.68),
    "iron": (0.05, 0.05, 0.05),
}
CANDLE_W = {"house": 2.2, "stage": 2.6}


def lin(c):
    return tuple((x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4) for x in c)


def to_blender(p):
    return (p.x, -p.z, p.y)


def make_objects(meshes):
    coll = bpy.data.collections.new("theatre")
    bpy.context.scene.collection.children.link(coll)
    objs = {}
    mats = {}
    for key, m in meshes.items():
        if not m.f:
            continue
        me = bpy.data.meshes.new(key)
        me.from_pydata([to_blender(p) for p in m.v], [], [list(f) for f in m.f])
        uv = me.uv_layers.new(name="UVMap")
        flat = [c for face in m.uv for corner in face for c in corner]
        uv.data.foreach_set("uv", flat)
        me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
        me.validate(clean_customdata=False)
        if len(me.polygons) != len(m.f):
            print(f"  ! {key}: {len(m.f) - len(me.polygons)} faces dropped by validate")
        if m.mat not in mats:
            mat = bpy.data.materials.new(m.mat)
            mat.use_nodes = True
            bsdf = mat.node_tree.nodes["Principled BSDF"]
            bsdf.inputs["Base Color"].default_value = (*lin(ALBEDO[m.mat]), 1)
            bsdf.inputs["Roughness"].default_value = 1.0
            mats[m.mat] = mat
        me.materials.append(mats[m.mat])
        obj = bpy.data.objects.new(key, me)
        coll.objects.link(obj)
        objs[key] = obj
    return objs


def add_lights(flames):
    out = {}
    for layer, pts in flames.items():
        coll = bpy.data.collections.new(f"lights-{layer}")
        bpy.context.scene.collection.children.link(coll)
        for i, p in enumerate(pts):
            ld = bpy.data.lights.new(f"{layer}{i}", "POINT")
            ld.energy = CANDLE_W[layer] * (p[3] if len(p) > 3 else 1.0)
            ld.shadow_soft_size = 0.012
            ld.color = (1, 1, 1)
            o = bpy.data.objects.new(f"{layer}{i}", ld)
            o.location = (p[0], -p[2], p[1])
            coll.objects.link(o)
        out[layer] = coll
    return out


def set_layer(layer, light_colls, bg):
    for name, coll in light_colls.items():
        for o in coll.objects:
            o.hide_render = name != layer
    bg.inputs["Strength"].default_value = 1.0 if layer == "fill" else 0.0


def lightmap_uvs(lm_objs, res):
    bpy.ops.object.select_all(action="DESELECT")
    for obj in lm_objs:
        uvs = obj.data.uv_layers
        uvs.new(name="lightmap")
        uvs.active = uvs["lightmap"]
        obj.select_set(True)
    bpy.context.view_layer.objects.active = lm_objs[0]
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(40), island_margin=0.0, scale_to_bounds=False)
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(margin=4 / res, rotate=True)
    bpy.ops.object.mode_set(mode="OBJECT")


def bake(objs, target, layer, image=None):
    scene = bpy.context.scene
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    scene.render.bake.use_pass_color = False
    scene.render.bake.target = target
    if target == "VERTEX_COLORS":
        for o in objs:
            attrs = o.data.color_attributes
            a = attrs.get(f"bake-{layer}") or attrs.new(f"bake-{layer}", "FLOAT_COLOR", "POINT")
            attrs.active_color = a
        bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"}, target="VERTEX_COLORS")
    else:
        bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"}, use_clear=True, margin=6, uv_layer="lightmap")


def denoise(arr, res, tmpdir):
    """Through the compositor's denoiser when it is there; the raw bake otherwise."""
    scene = bpy.context.scene
    try:
        img = bpy.data.images.new("dn-src", res, res, float_buffer=True, alpha=False)
        img.pixels[:] = arr.ravel()
        cam = bpy.data.objects.get("dn-cam") or bpy.data.objects.new("dn-cam", bpy.data.cameras.new("dn-cam"))
        if cam.name not in scene.collection.objects:
            scene.collection.objects.link(cam)
        scene.camera = cam
        samples = scene.cycles.samples
        scene.cycles.samples = 1
        scene.render.resolution_x = scene.render.resolution_y = res
        scene.render.resolution_percentage = 100
        scene.view_settings.view_transform = "Standard"
        hide = [o for o in scene.objects if not o.hide_render]
        for o in hide:
            o.hide_render = True
        tree = bpy.data.node_groups.new("dn", "CompositorNodeTree")
        scene.compositing_node_group = tree
        src = tree.nodes.new("CompositorNodeImage")
        src.image = img
        dn = tree.nodes.new("CompositorNodeDenoise")
        out = tree.nodes.new("NodeGroupOutput")
        tree.interface.new_socket("Image", in_out="OUTPUT", socket_type="NodeSocketColor")
        tree.links.new(src.outputs["Image"], dn.inputs["Image"])
        tree.links.new(dn.outputs["Image"], out.inputs[0])
        path = os.path.abspath(os.path.join(tmpdir, "_dn.exr"))
        scene.render.image_settings.file_format = "OPEN_EXR"
        scene.render.filepath = path
        bpy.ops.render.render(write_still=True)
        for o in hide:
            o.hide_render = False
        scene.cycles.samples = samples
        res_img = bpy.data.images.load(path)
        out_px = np.array(res_img.pixels[:], dtype=np.float32).reshape(res, res, 4)
        os.remove(path)
        bpy.data.images.remove(res_img)
        bpy.data.images.remove(img)
        print("  denoised", flush=True)
        return out_px
    except Exception as e:  # noqa: BLE001
        print(f"  denoise skipped ({e})", flush=True)
        return arr


def srgb(x):
    x = np.clip(x, 0, 1)
    return np.where(x <= 0.0031308, x * 12.92, 1.055 * np.power(x, 1 / 2.4) - 0.055)


def run(meshes, flames, out_dir, res, samples, extra_meta):
    scene = bpy.context.scene
    objs = make_objects(meshes)
    lm_objs = [o for k, o in objs.items() if k.startswith("lm:")]
    vc_objs = [o for k, o in objs.items() if k.startswith("vc:")]
    print(f"objects: {len(lm_objs)} lightmapped, {len(vc_objs)} vertex-lit", flush=True)

    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = samples
    scene.cycles.max_bounces = 4
    scene.cycles.diffuse_bounces = 3
    scene.cycles.glossy_bounces = 0
    scene.cycles.transparent_max_bounces = 2
    world = bpy.data.worlds.new("dark")
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs["Color"].default_value = (1, 1, 1, 1)
    scene.world = world
    light_colls = add_lights(flames)

    lightmap_uvs(lm_objs, res)
    for o in lm_objs:
        o.data.uv_layers.active = o.data.uv_layers["lightmap"]
    image = bpy.data.images.new("lightmap", res, res, float_buffer=True, alpha=False)
    for o in lm_objs:
        mat = o.active_material
        nodes = mat.node_tree.nodes
        tex = nodes.get("bake-target") or nodes.new("ShaderNodeTexImage")
        tex.name = "bake-target"
        tex.image = image
        uvn = nodes.get("bake-uv") or nodes.new("ShaderNodeUVMap")
        uvn.name = "bake-uv"
        uvn.uv_map = "lightmap"
        mat.node_tree.links.new(uvn.outputs["UV"], tex.inputs["Vector"])
        nodes.active = tex

    lm = {}
    vc = {}
    for layer in LAYERS:
        set_layer(layer, light_colls, bg)
        print(f"baking {layer}: lightmap {res}px at {samples} samples", flush=True)
        bake(lm_objs, "IMAGE_TEXTURES", layer, image)
        px = np.array(image.pixels[:], dtype=np.float32).reshape(res, res, 4)
        lm[layer] = denoise(px, res, out_dir)[..., :3].mean(axis=2)
        print(f"baking {layer}: vertices", flush=True)
        scene.cycles.samples = samples * 4
        bake(vc_objs, "VERTEX_COLORS", layer)
        scene.cycles.samples = samples
        for o in vc_objs:
            a = o.data.color_attributes[f"bake-{layer}"]
            arr = np.zeros(len(a.data) * 4, dtype=np.float32)
            a.data.foreach_get("color", arr)
            vc[(o.name, layer)] = arr.reshape(-1, 4)[:, :3].mean(axis=1)

    # Ranges: each layer over the brightest of the big surfaces it lights (99.5th percentile);
    # what is brighter (the candles' own cups and wax, right by the flame) clips.
    ranges = {}
    for layer in LAYERS:
        v = lm[layer][lm[layer] > 1e-5].ravel()
        ranges[layer] = float(np.percentile(v, 99.5)) if v.size else 1.0
        print(f"  {layer}: range {ranges[layer]:.4f}, median {float(np.median(v)) if v.size else 0:.5f}", flush=True)

    rgb = np.stack([srgb(lm[layer] / ranges[layer]) for layer in LAYERS], axis=2)
    out_img = bpy.data.images.new("lightmap-out", res, res, alpha=False)
    out_img.pixels[:] = np.concatenate([rgb, np.ones((res, res, 1), np.float32)], axis=2).ravel()
    out_img.filepath_raw = os.path.abspath(os.path.join(out_dir, "lightmap.png"))
    out_img.file_format = "PNG"
    out_img.save()

    write_gltf(objs, vc, ranges, out_dir)
    meta = {
        "layers": list(LAYERS),
        "range": ranges,
        "res": res,
        "samples": samples,
        "candleW": CANDLE_W,
        "flames": flames,
        **extra_meta,
    }
    with open(os.path.join(out_dir, "meta.json"), "w") as f:
        json.dump(meta, f, separators=(",", ":"))
    print("wrote", out_dir, flush=True)


# ---- glTF ----------------------------------------------------------------------------------------------------------


def write_gltf(objs, vc, ranges, out_dir):
    bin_parts = []
    views, accessors, meshes_, nodes, materials = [], [], [], [], []
    mat_index = {}

    def add_view(arr, target, stride=None):
        off = sum(len(b) for b in bin_parts)
        data = arr.tobytes()
        bin_parts.append(data + b"\0" * ((-len(data)) % 4))
        v = {"buffer": 0, "byteOffset": off, "byteLength": len(data), "target": target}
        if stride:
            v["byteStride"] = stride
        views.append(v)
        return len(views) - 1

    def add_acc(view, ctype, count, typ, normalized=False, mn=None, mx=None):
        a = {"bufferView": view, "componentType": ctype, "count": count, "type": typ}
        if normalized:
            a["normalized"] = True
        if mn is not None:
            a["min"], a["max"] = mn, mx
        accessors.append(a)
        return len(accessors) - 1

    total = 0
    for key, o in sorted(objs.items()):
        me = o.data
        mode, mat, *part = key.split(":")
        me.calc_loop_triangles()
        nl = len(me.loops)
        co = np.zeros(len(me.vertices) * 3, np.float32)
        me.vertices.foreach_get("co", co)
        co = co.reshape(-1, 3)
        lv = np.zeros(nl, np.int32)
        me.loops.foreach_get("vertex_index", lv)
        cn = np.zeros(nl * 3, np.float32)
        me.corner_normals.foreach_get("vector", cn)
        cn = cn.reshape(-1, 3)
        uv0 = np.zeros(nl * 2, np.float32)
        me.uv_layers["UVMap"].data.foreach_get("uv", uv0)
        uv0 = uv0.reshape(-1, 2)
        tri_loops = np.zeros(len(me.loop_triangles) * 3, np.int32)
        me.loop_triangles.foreach_get("loops", tri_loops)
        if mode == "lm":
            uv1 = np.zeros(nl * 2, np.float32)
            me.uv_layers["lightmap"].data.foreach_get("uv", uv1)
            uv1 = uv1.reshape(-1, 2)
        # One vertex per distinct (position, normal, uv0, uv1) corner.
        nq = np.round(np.clip(cn, -1, 1) * 127).astype(np.int8)
        keycols = [lv[:, None].astype(np.float64), nq.astype(np.float64)]
        if mode == "lm" or mat in VC_UV:
            keycols.append(np.round(uv0 * 2048))
        if mode == "lm":
            keycols.append(np.round(uv1 * 65535))
        keys = np.concatenate(keycols, axis=1)
        uniq, first, inv = np.unique(keys, axis=0, return_index=True, return_inverse=True)
        inv = inv.ravel()
        loops = first
        # three.js space: (x, y, z) = (xb, zb, -yb)
        P = co[lv[loops]][:, [0, 2, 1]] * np.array([1, 1, -1], np.float32)
        N = nq[loops][:, [0, 2, 1]].astype(np.int16) * np.array([1, 1, -1], np.int16)
        N = np.clip(N, -127, 127).astype(np.int8)
        idx = inv[tri_loops]
        lo, hi = P.min(0), P.max(0)
        centre = (lo + hi) / 2
        half = np.maximum((hi - lo) / 2, 1e-4)
        q = np.round((P - centre) / half * 32767).astype(np.int16)
        q4 = np.zeros((len(P), 4), np.int16)
        q4[:, :3] = q
        attrs = {}
        attrs["POSITION"] = add_acc(add_view(q4, 34962, 8), 5122, len(P), "VEC3", True, [int(x) for x in q.min(0)], [int(x) for x in q.max(0)])
        n4 = np.zeros((len(P), 4), np.int8)
        n4[:, :3] = N
        attrs["NORMAL"] = add_acc(add_view(n4, 34962, 4), 5120, len(P), "VEC3", True)
        if (mode == "lm" and mat not in ("velvet",)) or mat in VC_UV:
            t0 = uv0[loops].copy()
            t0[:, 1] = -t0[:, 1] if mat != "scenery" else 1 - t0[:, 1]
            attrs["TEXCOORD_0"] = add_acc(add_view(t0.astype(np.float32), 34962, 8), 5126, len(P), "VEC2")
        if mode == "lm":
            t1 = uv1[loops].copy()
            t1[:, 1] = 1 - t1[:, 1]
            t1q = np.round(np.clip(t1, 0, 1) * 65535).astype(np.uint16)
            attrs["TEXCOORD_1"] = add_acc(add_view(t1q, 34962, 4), 5123, len(P), "VEC2", True)
        else:
            # sRGB-encoded 8-bit, like the atlas (the page decodes it): dark light keeps its steps fine.
            cols = np.stack([srgb(vc[(o.name, layer)] / ranges[layer]) for layer in LAYERS], axis=1)
            c4 = np.full((len(P), 4), 255, np.uint8)
            c4[:, :3] = np.round(cols[lv[loops]] * 255).astype(np.uint8)
            attrs["COLOR_0"] = add_acc(add_view(c4, 34962, 4), 5121, len(P), "VEC4", True)
        big = len(P) > 65535
        ia = add_acc(add_view(idx.astype(np.uint32 if big else np.uint16), 34963), 5125 if big else 5123, len(idx), "SCALAR")
        if mat not in mat_index:
            materials.append({"name": mat})
            mat_index[mat] = len(materials) - 1
        meshes_.append({"name": key, "primitives": [{"attributes": attrs, "indices": ia, "material": mat_index[mat]}]})
        nodes.append({"name": key, "mesh": len(meshes_) - 1, "translation": [float(x) for x in centre], "scale": [float(x) for x in half], "extras": {"mode": mode, "mat": mat, **({"part": part[0]} if part else {})}})
        total += len(P)
        print(f"  {key}: {len(P)} verts, {len(idx) // 3} tris")
    binc = b"".join(bin_parts)
    doc = {
        "asset": {"version": "2.0", "generator": GENERATOR},
        "extensionsUsed": ["KHR_mesh_quantization"],
        "extensionsRequired": ["KHR_mesh_quantization"],
        "scene": 0,
        "scenes": [{"nodes": list(range(len(nodes)))}],
        "nodes": nodes,
        "meshes": meshes_,
        "materials": materials,
        "accessors": accessors,
        "bufferViews": views,
        "buffers": [{"byteLength": len(binc), "uri": "data:application/octet-stream;base64," + base64.b64encode(binc).decode()}],
    }
    path = os.path.join(out_dir, GLTF_NAME)
    json.dump(doc, open(path, "w"), separators=(",", ":"))
    print(f"wrote {path}: {total} verts, {os.path.getsize(path) / 1e6:.1f} MB", flush=True)
