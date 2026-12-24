import * as THREE from 'three';
import { fresh } from './fresh';
import { MeshoptDecoder } from 'meshoptimizer';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';

/**
 * Loads one of our .gltf.json files (glTF with its buffer embedded as a
 * data: URI). Where the page is hosted, the content policy does not let a
 * page fetch data: URIs, so GLTFLoader cannot read the buffer itself. Here
 * the buffer is decoded in place and the whole model is packed into a GLB in
 * memory, which the loader parses without fetching anything; images named by
 * relative paths still load from beside the file.
 *
 * A build ships the larger ones packed instead (scripts/pack-dist.mjs): the
 * file that comes is then a compressed GLB already.
 */
export async function loadGltf(url: string): Promise<GLTF> {
  // Counted by the default loading manager, like any three.js load (the loading screen waits on it).
  const manager = THREE.DefaultLoadingManager;
  manager.itemStart(url);
  try {
    const res = await fetch(fresh(url));
    if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
    const base = url.slice(0, url.lastIndexOf('/') + 1);
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const file = await res.arrayBuffer();
    if (new DataView(file).getUint32(0, true) === GLB) return await loader.parseAsync(file, base);
    const json = JSON.parse(new TextDecoder().decode(file));
    const buffers = json.buffers as { uri?: string; byteLength: number }[] | undefined;
    const DATA = /^data:[^;,]*;base64,/;
    if (buffers?.length === 1 && buffers[0].uri && DATA.test(buffers[0].uri)) {
      const bin = base64Bytes(buffers[0].uri.replace(DATA, ''));
      delete buffers[0].uri;
      return await loader.parseAsync(packGlb(json, bin), base);
    }
    return await loader.parseAsync(JSON.stringify(json), base);
  } catch (e) {
    manager.itemError(url);
    throw e;
  } finally {
    manager.itemEnd(url);
  }
}

/** The first word of a GLB file, 'glTF'. */
const GLB = 0x46546c67;

function base64Bytes(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

/** A GLB: 12-byte header, the JSON chunk (space-padded), the BIN chunk (zero-padded). */
function packGlb(json: unknown, bin: Uint8Array): ArrayBuffer {
  const enc = new TextEncoder().encode(JSON.stringify(json));
  const jsonLen = (enc.length + 3) & ~3;
  const binLen = (bin.length + 3) & ~3;
  const total = 12 + 8 + jsonLen + 8 + binLen;
  const buf = new ArrayBuffer(total);
  const dv = new DataView(buf);
  const u8 = new Uint8Array(buf);
  dv.setUint32(0, GLB, true);
  dv.setUint32(4, 2, true);
  dv.setUint32(8, total, true);
  dv.setUint32(12, jsonLen, true);
  dv.setUint32(16, 0x4e4f534a, true); // 'JSON'
  u8.set(enc, 20);
  u8.fill(0x20, 20 + enc.length, 20 + jsonLen);
  const b = 20 + jsonLen;
  dv.setUint32(b, binLen, true);
  dv.setUint32(b + 4, 0x004e4942, true); // 'BIN\0'
  u8.set(bin, b + 8);
  return buf;
}
