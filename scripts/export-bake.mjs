#!/usr/bin/env node
/**
 * Step 1 of the light bake: packs each bake group of the built site into
 * bake/input/<id>.glb plus <id>.lights.json, for scripts/blender/bake_room.py
 * (run by .github/workflows/bake-lighting.yml once these are pushed).
 *
 * Usage: npm run build && node scripts/export-bake.mjs [id ...]   (default: every bake group on the page)
 * The page is opened with ?nobake, so what is exported is the page's own geometry,
 * never geometry from an earlier bake.
 * Re-run after changing a room's geometry; unchanged inputs are left as they are.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { openMuseum } from './lib/headless.mjs';

await mkdir('bake/input', { recursive: true });
const { page, errors, close } = await openMuseum({ query: 'debug&nobake' });
// Let lazily built meshes and textures settle.
await page.evaluate(() => window.__museum.teleport(0, 5.5, 0, 0));
await page.waitForTimeout(4000);
const ids = process.argv.slice(2).length ? process.argv.slice(2) : await page.evaluate(() => window.__museum.bakeGroups());

for (const id of ids) {
  // Groups whose models load late are exported from inside, once those have arrived.
  const inside = { 'figurative-house': ['figurative', 0, 5], 'figurative-courtyard': ['figurative', 0, 5], 'figurative-street': ['figurative', 0, 5] }[id];
  if (inside) {
    await page.evaluate(([room, x, z]) => window.__museum.teleportLocal(room, x, z, 0, 0), inside);
    await page.waitForTimeout(25000);
  }
  const { glb, lights, counts, settings } = await page.evaluate((id) => window.__museum.exportBake(id), id);
  const bytes = Buffer.from(glb, 'base64');
  const lightsJson = JSON.stringify(lights, null, 1) + '\n';
  const glbPath = `bake/input/${id}.glb`;
  const old = await readFile(glbPath).catch(() => null);
  const same = old && createHash('sha256').update(old).digest('hex') === createHash('sha256').update(bytes).digest('hex');
  if (!same) await writeFile(glbPath, bytes);
  await writeFile(`bake/input/${id}.lights.json`, lightsJson);
  if (settings) await writeFile(`bake/input/${id}.settings.json`, JSON.stringify(settings, null, 1) + '\n');
  console.log(`${id}: ${JSON.stringify(counts)}, ${lights.length} lights, ${(bytes.length / 1024).toFixed(0)} KB${same ? ' (unchanged)' : ''}`);
}
if (errors.length) console.log('PAGE ERRORS:\n' + errors.join('\n'));
await close();
process.exit(0);
