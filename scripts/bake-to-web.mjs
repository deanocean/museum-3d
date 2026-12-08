#!/usr/bin/env node
/**
 * Step 2b of the light bake (CI): turns Blender's output into files the page
 * host serves (it serves neither .glb nor .hdr):
 *   public/bake/<id>.glb  ->  public/bake/<id>.gltf.json  (same glTF, buffer embedded as base64)
 *   public/bake/<id>.hdr  ->  public/bake/<id>.lightmap.png (8-bit sRGB, divided by a per-bake range)
 * and prints the range, which the manifest multiplies into the bake's scale.
 *   node scripts/bake-to-web.mjs <id>
 *
 * sRGB gives the 8 bits a perceptual spread, so dark corners keep their
 * gradations; light above the range (a few emitter texels) is clipped.
 */
import { readFile, writeFile, unlink } from 'node:fs/promises';
import { deflateSync } from 'node:zlib';

const id = process.argv[2];
if (!id || !/^[a-z0-9_-]+$/.test(id)) throw new Error('usage: bake-to-web.mjs <id>');
const base = `public/bake/${id}`;

// ---- glb -> embedded glTF JSON -------------------------------------------
{
  const glb = await readFile(`${base}.glb`);
  if (glb.readUInt32LE(0) !== 0x46546c67) throw new Error(`${base}.glb is not a glb`);
  let off = 12;
  let json;
  let bin;
  while (off < glb.length) {
    const len = glb.readUInt32LE(off);
    const type = glb.readUInt32LE(off + 4);
    const chunk = glb.subarray(off + 8, off + 8 + len);
    if (type === 0x4e4f534a) json = JSON.parse(chunk.toString('utf8'));
    else if (type === 0x004e4942) bin = chunk;
    off += 8 + len;
  }
  if (bin) json.buffers[0].uri = `data:application/octet-stream;base64,${bin.toString('base64')}`;
  await writeFile(`${base}.gltf.json`, JSON.stringify(json));
}

// ---- Radiance HDR -> sRGB PNG --------------------------------------------
function readHdr(buf) {
  let p = 0;
  const line = () => {
    const e = buf.indexOf(0x0a, p);
    const s = buf.subarray(p, e).toString('latin1');
    p = e + 1;
    return s;
  };
  if (!line().startsWith('#?')) throw new Error('not a Radiance file');
  for (let l = line(); l !== ''; l = line()) if (l.startsWith('FORMAT=') && l !== 'FORMAT=32-bit_rle_rgbe') throw new Error(l);
  const m = /^-Y (\d+) \+X (\d+)$/.exec(line());
  if (!m) throw new Error('unsupported orientation');
  const h = +m[1];
  const w = +m[2];
  const rgbe = new Uint8Array(w * h * 4);
  const row = new Uint8Array(w * 4);
  for (let y = 0; y < h; y++) {
    if (buf[p] === 2 && buf[p + 1] === 2 && ((buf[p + 2] << 8) | buf[p + 3]) === w && w >= 8 && w < 32768) {
      p += 4;
      for (let c = 0; c < 4; c++) {
        for (let x = 0; x < w; ) {
          let n = buf[p++];
          if (n > 128) {
            n -= 128;
            const v = buf[p++];
            while (n--) row[(x++) * 4 + c] = v;
          } else {
            while (n--) row[(x++) * 4 + c] = buf[p++];
          }
        }
      }
    } else {
      row.set(buf.subarray(p, p + w * 4));
      p += w * 4;
    }
    rgbe.set(row, y * w * 4);
  }
  const f = new Float32Array(w * h * 3);
  for (let i = 0; i < w * h; i++) {
    const e = rgbe[i * 4 + 3];
    const s = e ? Math.pow(2, e - 136) : 0;
    f[i * 3] = rgbe[i * 4] * s;
    f[i * 3 + 1] = rgbe[i * 4 + 1] * s;
    f[i * 3 + 2] = rgbe[i * 4 + 2] * s;
  }
  return { w, h, f };
}

const CRC = new Int32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
const crc32 = (b) => {
  let c = -1;
  for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
};
function png(w, h, rgb) {
  const raw = Buffer.alloc(h * (w * 3 + 1));
  for (let y = 0; y < h; y++) Buffer.from(rgb.buffer, y * w * 3, w * 3).copy(raw, y * (w * 3 + 1) + 1);
  const chunk = (type, data) => {
    const td = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const out = Buffer.alloc(8 + data.length + 4);
    out.writeUInt32BE(data.length, 0);
    td.copy(out, 4);
    out.writeUInt32BE(crc32(td), 8 + data.length);
    return out;
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const { w, h, f } = readHdr(await readFile(`${base}.hdr`));
// Range: the 99.95th percentile of lit texels' brightest channel.
const peaks = [];
for (let i = 0; i < w * h; i++) {
  const v = Math.max(f[i * 3], f[i * 3 + 1], f[i * 3 + 2]);
  if (v > 0) peaks.push(v);
}
peaks.sort((a, b) => a - b);
const range = peaks.length ? peaks[Math.min(peaks.length - 1, Math.floor(peaks.length * 0.9995))] : 1;
const toSrgb = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);
const out = new Uint8Array(w * h * 3);
let seed = 1;
const rand = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
for (let i = 0; i < out.length; i++) {
  const v = toSrgb(Math.min(1, f[i] / range)) * 255 + rand() - 0.5; // dither against banding
  out[i] = Math.max(0, Math.min(255, Math.round(v)));
}
await writeFile(`${base}.lightmap.png`, png(w, h, out));
await unlink(`${base}.glb`);
await unlink(`${base}.hdr`);
console.log(range);
