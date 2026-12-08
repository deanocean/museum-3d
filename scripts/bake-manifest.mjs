#!/usr/bin/env node
/**
 * Step 3 of the light bake (CI): records which bakes exist, with the hash of
 * the inputs they were made from, in src/content/generated/bake-manifest.json.
 *   node scripts/bake-manifest.mjs stale        prints ids whose inputs changed since their bake
 *   node scripts/bake-manifest.mjs record <id>  records a finished bake
 */
import { readFile, writeFile, readdir, access } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const PATH = 'src/content/generated/bake-manifest.json';
/** Blender's diffuse-pass values are radiance for white; three.js lightMaps want irradiance. */
const SCALE = Math.PI;

const manifest = JSON.parse(await readFile(PATH, 'utf8').catch(() => '{"bakes":{}}'));
const inputHash = async (id) => {
  const h = createHash('sha256');
  for (const f of [`bake/input/${id}.glb`, `bake/input/${id}.lights.json`, 'scripts/blender/bake_room.py']) h.update(await readFile(f));
  return h.digest('hex').slice(0, 16);
};

const [cmd, id] = process.argv.slice(2);
if (cmd === 'stale') {
  const ids = (await readdir('bake/input')).filter((f) => f.endsWith('.glb')).map((f) => f.slice(0, -4));
  const stale = [];
  for (const i of ids) {
    const built = (await access(`public/bake/${i}.hdr`).then(() => true, () => false)) && (await access(`public/bake/${i}.glb`).then(() => true, () => false));
    if (!built || manifest.bakes[i]?.input !== (await inputHash(i))) stale.push(i);
  }
  console.log(stale.join(' '));
} else if (cmd === 'record') {
  manifest.bakes[id] = { glb: `bake/${id}.glb`, hdr: `bake/${id}.hdr`, scale: SCALE, input: await inputHash(id) };
  await writeFile(PATH, JSON.stringify(manifest, null, 2) + '\n');
}
