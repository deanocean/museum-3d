/**
 * Makes the built site lighter to download, leaving public/ (what the Blender
 * scripts write and what `npm run dev` serves) as it is. Run by vite.config.ts
 * at the end of a build, on dist/:
 *
 *   x.gltf.json  ->  x.glb   the same model; its buffer binary, not base64, and
 *                            compressed (EXT_meshopt_compression)
 *   x.png        ->  x.webp  lightmaps and cut-out sheets (near-lossless)
 *
 * Nothing is simplified: triangles are only put in another order (it packs better), positions keep 18 bits (well
 * under a millimetre), texture coordinates 17, normals 11.
 *
 * The page knows which files were packed from `packable`, which vite.config.ts
 * passes to it as __PACKED__ (src/lib/fresh.ts swaps the names).
 */
import { readdirSync, statSync } from 'node:fs';
import { readFile, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';

/** Smaller than this, a file is left alone (bytes). */
const WORTH = 100_000;

/** The files under `dir` that packing replaces, as the page names them (relative, forward slashes). */
export function packable(dir) {
  return readdirSync(dir, { recursive: true })
    .map((f) => String(f).split(path.sep).join('/'))
    .filter((f) => /\.gltf\.json$|\.png$/.test(f) && statSync(path.join(dir, f)).size > WORTH)
    .sort();
}

/** The name a packed file goes by. */
export const packedName = (f) => f.replace(/\.gltf\.json$/, '.glb').replace(/\.png$/, '.webp');

export async function packDist(dist, files) {
  await MeshoptEncoder.ready;
  let before = 0;
  let after = 0;
  await Promise.all(
    files.map(async (f) => {
      const from = path.join(dist, f);
      const source = await readFile(from);
      const out = f.endsWith('.png') ? await packPicture(source) : packModel(JSON.parse(source.toString('utf8')), f);
      before += source.length;
      after += out.length;
      await writeFile(path.join(dist, packedName(f)), out);
      await unlink(from);
    }),
  );
  console.log(`packed ${files.length} files: ${(before / 1e6).toFixed(1)} MB -> ${(after / 1e6).toFixed(1)} MB`);
}

/** Near-lossless: no value moves by more than 2 of 255 (an ordinary lossy setting smears the edges of light in a lightmap). */
const packPicture = (png) => sharp(png).webp({ nearLossless: true, quality: 60, effort: 4 }).toBuffer();

const FLOAT = 5126;
const PARTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const BYTES = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };

/** One of our .gltf.json models (one buffer, embedded, one accessor to a buffer view) as a compressed GLB. */
function packModel(gltf, name) {
  if (gltf.buffers?.length !== 1 || !gltf.buffers[0].uri?.startsWith('data:')) throw new Error(`${name}: not one embedded buffer`);
  const source = Buffer.from(gltf.buffers[0].uri.slice(gltf.buffers[0].uri.indexOf(',') + 1), 'base64');
  const indices = new Set();
  const role = new Map();
  for (const mesh of gltf.meshes ?? [])
    for (const p of mesh.primitives) {
      if (p.indices !== undefined && (p.mode ?? 4) === 4) indices.add(p.indices);
      for (const [k, a] of Object.entries(p.attributes)) role.set(a, k);
    }
  const accessorsOf = gltf.bufferViews.map(() => []);
  gltf.accessors.forEach((a, i) => a.bufferView !== undefined && accessorsOf[a.bufferView].push(i));

  reorder(gltf, source, name);

  const chunks = [];
  let size = 0;
  const put = (bytes) => {
    const at = size;
    const pad = (4 - (bytes.length % 4)) % 4;
    chunks.push(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.length), Buffer.alloc(pad));
    size += bytes.length + pad;
    return at;
  };
  let unpacked = 0;
  gltf.bufferViews = gltf.bufferViews.map((view, v) => {
    const raw = new Uint8Array(source.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength));
    const plain = { ...view, buffer: 0 };
    const done = () => {
      plain.byteOffset = put(raw);
      return plain;
    };
    if (accessorsOf[v].length !== 1) return done();
    const id = accessorsOf[v][0];
    const a = gltf.accessors[id];
    const element = PARTS[a.type] * BYTES[a.componentType];
    const stride = view.byteStride ?? element;
    const isIndex = indices.has(id) && BYTES[a.componentType] >= 2;
    if (a.byteOffset || raw.length < a.count * stride - (stride - element) || (!isIndex && stride % 4 !== 0)) return done();
    let data = new Uint8Array(a.count * stride);
    data.set(raw.subarray(0, data.length));
    let filter;
    if (!isIndex && a.componentType === FLOAT && role.has(id) && stride === element) {
      const bits = role.get(id) === 'POSITION' ? 18 : role.get(id).startsWith('TEXCOORD') ? 17 : 11;
      data = MeshoptEncoder.encodeFilterExp(new Float32Array(data.buffer), a.count, stride, bits, 'SharedComponent');
      filter = 'EXPONENTIAL';
    }
    const mode = isIndex ? 'TRIANGLES' : 'ATTRIBUTES';
    const packed = MeshoptEncoder.encodeGltfBuffer(data, a.count, stride, mode);
    const byteOffset = put(packed);
    const at = unpacked;
    unpacked += (a.count * stride + 3) & ~3;
    return {
      ...view,
      buffer: 1,
      byteOffset: at,
      byteLength: a.count * stride,
      extensions: { EXT_meshopt_compression: { buffer: 0, byteOffset, byteLength: packed.length, byteStride: stride, count: a.count, mode, ...(filter && { filter }) } },
    };
  });
  gltf.buffers = [{ byteLength: size }, { byteLength: unpacked, extensions: { EXT_meshopt_compression: { fallback: true } } }];
  const add = (key) => (gltf[key] = [...new Set([...(gltf[key] ?? []), 'EXT_meshopt_compression'])]);
  add('extensionsUsed');
  add('extensionsRequired');

  const json = Buffer.from(JSON.stringify(gltf));
  const head = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 0x20)]);
  const words = Buffer.alloc(20);
  words.write('glTF', 0, 'latin1');
  words.writeUInt32LE(2, 4);
  words.writeUInt32LE(28 + head.length + size, 8);
  words.writeUInt32LE(head.length, 12);
  words.write('JSON', 16, 'latin1');
  const bin = Buffer.alloc(8);
  bin.writeUInt32LE(size, 0);
  bin.write('BIN\0', 4, 'latin1');
  return Buffer.concat([words, head, bin, ...chunks]);
}

/** Puts each mesh's triangles and vertices in the order that packs best (in place), where its accessors are its own and tightly laid out. */
function reorder(gltf, source, name) {
  const uses = new Map();
  const prims = gltf.meshes.flatMap((m) => m.primitives);
  const accessorsIn = (p) => [p.indices, ...Object.values(p.attributes), ...(p.targets ?? []).flatMap((t) => Object.values(t))];
  // Primitives that share one set of accessors (the same mesh in two materials) are left as they are.
  for (const p of prims) for (const a of accessorsIn(p)) uses.set(a, (uses.get(a) ?? 0) + 1);
  const bytesOf = (id) => {
    const a = gltf.accessors[id];
    const view = gltf.bufferViews[a.bufferView];
    const element = PARTS[a.type] * BYTES[a.componentType];
    const stride = view.byteStride ?? element;
    const at = (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
    return { a, stride, bytes: source.subarray(at, at + (a.count - 1) * stride + element) };
  };
  for (const p of prims) {
    if (p.indices === undefined || (p.mode ?? 4) !== 4 || p.targets || accessorsIn(p).some((a) => uses.get(a) !== 1 || gltf.accessors[a].sparse)) continue;
    const index = bytesOf(p.indices);
    const wide = index.a.componentType === 5125;
    if (!wide && index.a.componentType !== 5123) continue;
    const read = (i) => (wide ? index.bytes.readUInt32LE(i * 4) : index.bytes.readUInt16LE(i * 2));
    const order = Uint32Array.from({ length: index.a.count }, (_, i) => read(i));
    const attributes = Object.values(p.attributes).map(bytesOf);
    const count = attributes[0].a.count;
    // (reorderMesh rewrites `order`; vertices no triangle uses are given 0xffffffff.)
    const [remap] = MeshoptEncoder.reorderMesh(order, true, true);
    if (remap.length > count) throw new Error(`${name}: index past the last vertex`);
    let next = 0;
    for (const to of remap) if (to !== 0xffffffff) next = Math.max(next, to + 1);
    const place = Array.from({ length: count }, (_, i) => (i < remap.length && remap[i] !== 0xffffffff ? remap[i] : next++));
    for (const { bytes, stride } of attributes) {
      const element = bytes.length - (count - 1) * stride;
      const old = Buffer.from(bytes);
      for (let i = 0; i < count; i++) old.copy(bytes, place[i] * stride, i * stride, i * stride + element);
    }
    order.forEach((v, i) => (wide ? index.bytes.writeUInt32LE(v, i * 4) : index.bytes.writeUInt16LE(v, i * 2)));
  }
}
