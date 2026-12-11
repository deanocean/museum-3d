#!/usr/bin/env node
/**
 * Cost of Gallery III (the garden of light) from a few viewpoints: draw calls
 * and triangles of a whole frame (every pass), and which things in view cost most.
 * Usage: npm run build && node scripts/perf-garden.mjs [out.json]
 */
import { writeFile } from 'node:fs/promises';
import { openMuseum } from './lib/headless.mjs';

const VIEWS = process.env.VIEWS ? JSON.parse(process.env.VIEWS) : [
  ['01-landing', 0, -3.0, 0, 0.0],
  ['02-painting-view', 0.1, -4.2, -0.12, -0.02],
  ['04-on-bridge', -1.6, -11.1, -Math.PI / 2, 0.0],
  ['09-pergola-inside', 14.4, -11.1, -Math.PI / 2, 0.05],
  ['11-noon-easel-view', 23.25, -11.4, -1.855, -0.04],
];

const { page, errors, close } = await openMuseum({ viewport: { width: 1280, height: 720 } });
await page.waitForTimeout(Number(process.env.WAIT ?? 60000));
const out = {};
for (const [name, x, z, yaw, pitch] of VIEWS) {
  await page.evaluate(([x, z, yaw, pitch]) => window.__museum.teleportLocal('garden', x, z, yaw, pitch), [x, z, yaw, pitch]);
  await page.waitForTimeout(2500);
  const frame = await page.evaluate(() => window.__museum.frameStats());
  // What is in view, by kind: triangles × instances, for meshes the camera draws.
  const parts = await page.evaluate(() => {
    const THREE = window.__museum.scene().constructor; // unused; three is not global
    const scene = window.__museum.scene();
    let cam = null;
    scene.traverse(() => {});
    const by = {};
    const shown = (o) => {
      for (let p = o; p; p = p.parent) if (!p.visible) return false;
      return true;
    };
    scene.traverse((o) => {
      if (!o.isMesh || !shown(o)) return;
      const g = o.geometry;
      const tris = (g.index ? g.index.count : g.attributes.position.count) / 3;
      const n = o.isInstancedMesh ? o.count : 1;
      let key = o.name || '';
      if (!key) {
        for (let p = o.parent; p && !key; p = p.parent) key = p.name;
      }
      key = `${o.isInstancedMesh ? 'inst ' : ''}${o.material?.type ?? '?'} ${key || '(anon)'} L${o.layers.mask}`;
      const e = (by[key] ??= { meshes: 0, tris: 0 });
      e.meshes += 1;
      e.tris += tris * n;
    });
    return Object.entries(by)
      .sort((a, b) => b[1].tris - a[1].tris)
      .slice(0, 25)
      .map(([k, v]) => `${(v.tris / 1e3).toFixed(0).padStart(6)}k ${String(v.meshes).padStart(4)}× ${k}`);
  });
  out[name] = { frame, parts };
  console.log(name, JSON.stringify(frame));
}
console.log(out[VIEWS[0][0]].parts.join('\n'));
if (process.argv[2]) await writeFile(process.argv[2], JSON.stringify(out, null, 2));
if (errors.length) console.log('PAGE ERRORS:\n' + errors.slice(0, 10).join('\n'));
await close();
process.exit(0);
