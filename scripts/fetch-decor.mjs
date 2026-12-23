#!/usr/bin/env node
/**
 * Downloads the pictures listed in src/content/decor.json (frescoes that are part of a building) from
 * Wikimedia Commons into bake/input/decor/<id>.jpg, with their source and licence in decor-manifest.json.
 * Runs in CI with the paintings (.github/workflows/fetch-paintings.yml).
 */
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import { getJson, politeFetch, resolveCommons } from './lib/commons.mjs';

const sharp = (await import('sharp')).default;
const OUT = 'bake/input/decor';
const MANIFEST = `${OUT}/decor-manifest.json`;
await mkdir(OUT, { recursive: true });
const manifest = JSON.parse(await readFile(MANIFEST, 'utf8').catch(() => '{}'));
const { pictures, list } = JSON.parse(await readFile('src/content/decor.json', 'utf8'));
// A category to choose from: its files' names and sizes, in the log.
for (const category of list ?? []) {
  const api = `https://commons.wikimedia.org/w/api.php?${new URLSearchParams({ action: 'query', format: 'json', generator: 'categorymembers', gcmtitle: `Category:${category}`, gcmtype: 'file', gcmlimit: '100', prop: 'imageinfo', iiprop: 'size|extmetadata', iiextmetadatafilter: 'LicenseShortName' })}`;
  console.log(`## ${category}`);
  for (const p of Object.values((await getJson(api)).query?.pages ?? {})) console.log(p.imageinfo[0].width, p.imageinfo[0].height, p.imageinfo[0].extmetadata?.LicenseShortName?.value, p.title);
}
let failed = 0;
for (const { id, file, search, edge } of pictures) {
  const out = `${OUT}/${id}.jpg`;
  if (manifest[id]?.asked === file && (await access(out).then(() => true, () => false))) continue;
  try {
    const { url, pageUrl, licence } = await resolveCommons(file, search);
    const buf = Buffer.from(await (await politeFetch(url)).arrayBuffer());
    const { width, height } = await sharp(buf, { limitInputPixels: false }).resize({ width: edge, height: edge, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 88, mozjpeg: true }).toFile(out);
    manifest[id] = { asked: file, width, height, sourceUrl: pageUrl, licence };
    console.log(`ok    ${id} ${width}×${height} ${licence} ${pageUrl}`);
  } catch (e) {
    failed++;
    console.error(`FAIL  ${id}: ${e.message}`);
  }
}
await writeFile(MANIFEST, JSON.stringify(manifest, null, 2) + '\n');
process.exit(failed ? 1 : 0);
