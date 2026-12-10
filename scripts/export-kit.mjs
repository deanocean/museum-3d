#!/usr/bin/env node
/**
 * Lays out a Blender kit (see src/scene/kit/exportKit.ts) from the built page:
 * writes bake/input/<id>-kit.json for the kit's Blender script.
 * Usage: npm run build && node scripts/export-kit.mjs [id]   (default: street)
 * The page is opened with ?nokit, so the layout comes from the page's own simple parts.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { openMuseum } from './lib/headless.mjs';

const id = process.argv[2] ?? 'street';
await mkdir('bake/input', { recursive: true });
const { page, errors, close } = await openMuseum({ query: 'debug&nobake&nokit&nofacade' });
await page.evaluate(() => window.__museum.teleportLocal('figurative', 0, 5, 0, 0));
await page.waitForTimeout(20000);
const kit = await page.evaluate((id) => window.__museum.exportKit(id), id);
const path = `bake/input/${id}-kit.json`;
await writeFile(path, JSON.stringify(kit) + '\n');
const types = {};
for (const p of kit.parts) types[p.tag.type] = (types[p.tag.type] ?? 0) + 1;
console.log(`${path}: ${JSON.stringify(types)}, ${kit.context.length} context meshes`);
if (errors.length) console.log('PAGE ERRORS:\n' + errors.join('\n'));
await close();
process.exit(0);
