#!/usr/bin/env node
/**
 * Fetches CC0 assets from Poly Haven (https://polyhaven.com/license) and
 * commits them, like fetch-paintings.mjs. Runs in GitHub Actions, because the
 * development sandbox cannot reach polyhaven.
 *
 *   node scripts/fetch-assets.mjs catalog   writes scripts/catalog/*.json (what exists, to choose ids from)
 *   node scripts/fetch-assets.mjs           downloads what src/content/assets.json lists into public/textures/<id>/
 *
 * Each texture is stored as <map>.jpg at the listed resolution: diff (sRGB colour),
 * nor_gl (OpenGL normal), rough, ao. A manifest records the source and licence.
 */
import { mkdir, readFile, writeFile, access } from 'node:fs/promises';
import path from 'node:path';

const API = 'https://api.polyhaven.com';
// Poly Haven asks API users for a descriptive User-Agent.
const HEADERS = { 'User-Agent': 'museum-3d-asset-fetch (non-commercial virtual gallery)' };
const MAPS = ['diff', 'nor_gl', 'rough', 'ao'];
/**
 * Stored sizes: the colour map at the listed resolution, the surface maps at
 * half of it (they read at a glance, and this halves the download). Bump
 * PROCESS when this changes, so existing sets are fetched again.
 */
const PROCESS = 2;
const sharp = (await import('sharp')).default;
async function store(buf, map, file) {
  const img = sharp(buf);
  const { width } = await img.metadata();
  const size = map === 'diff' ? width : Math.max(256, Math.round(width / 2));
  await img.resize(size, size).jpeg({ quality: map === 'diff' ? 84 : 88, mozjpeg: true }).toFile(file);
}

async function politeFetch(url, attempts = 5) {
  for (let i = 0; ; i++) {
    const res = await fetch(url, { headers: HEADERS });
    if (res.ok) return res;
    if (i >= attempts - 1 || (res.status !== 429 && res.status < 500)) throw new Error(`${res.status} ${url}`);
    const wait = Number(res.headers.get('retry-after')) * 1000 || 2000 * 2 ** i;
    console.warn(`${res.status} on ${url}, retrying in ${wait} ms`);
    await new Promise((r) => setTimeout(r, wait));
  }
}

async function catalog() {
  await mkdir('scripts/catalog', { recursive: true });
  for (const type of ['textures', 'models']) {
    const all = await (await politeFetch(`${API}/assets?t=${type}`)).json();
    const compact = Object.fromEntries(
      Object.entries(all)
        .map(([id, a]) => [id, { name: a.name, categories: a.categories, tags: a.tags, dims: a.dimensions }])
        .sort(([a], [b]) => a.localeCompare(b)),
    );
    await writeFile(`scripts/catalog/polyhaven-${type}.json`, JSON.stringify(compact, null, 0).replace(/\],"/g, '],\n"').replace(/\},"/g, '},\n"'));
    console.log(`${type}: ${Object.keys(compact).length}`);
  }
}

const exists = (p) => access(p).then(() => true, () => false);

async function fetchTextures() {
  const { textures } = JSON.parse(await readFile('src/content/assets.json', 'utf8'));
  const manifestPath = 'src/content/generated/asset-manifest.json';
  const manifest = (await exists(manifestPath)) ? JSON.parse(await readFile(manifestPath, 'utf8')) : { textures: {} };
  let failed = 0;
  for (const { id, res = '2k' } of textures) {
    const dir = path.join('public/textures', id);
    if (manifest.textures[id]?.res === res && manifest.textures[id]?.process === PROCESS && (await exists(path.join(dir, 'diff.jpg')))) continue;
    try {
      const files = await (await politeFetch(`${API}/files/${id}`)).json();
      await mkdir(dir, { recursive: true });
      const got = [];
      for (const map of MAPS) {
        const key = Object.keys(files).find((k) => k.toLowerCase() === map) ?? (map === 'diff' ? 'Diffuse' : null);
        const entry = key && files[key]?.[res]?.jpg;
        if (!entry) continue;
        const buf = Buffer.from(await (await politeFetch(entry.url)).arrayBuffer());
        await store(buf, map, path.join(dir, `${map}.jpg`));
        got.push(map);
        await new Promise((r) => setTimeout(r, 500));
      }
      if (!got.includes('diff')) throw new Error(`no diff map at ${res}`);
      manifest.textures[id] = { res, process: PROCESS, maps: got, source: `https://polyhaven.com/a/${id}`, licence: 'CC0' };
      console.log(`${id}: ${got.join(', ')}`);
    } catch (e) {
      failed++;
      console.error(`${id}: ${e.message}`);
    }
  }
  await mkdir(path.dirname(manifestPath), { recursive: true });
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
  if (failed) process.exitCode = 1;
}

if (process.argv[2] === 'catalog') await catalog();
else await fetchTextures();
