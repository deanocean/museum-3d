// Screenshots of named views in the Delft house: node scripts/shots-views.mjs outDir "name,x,z,yaw,pitch" ...  (room-local)
import { openMuseum } from './lib/headless.mjs';
const [out, ...views] = process.argv.slice(2);
const { page, close } = await openMuseum();
await page.setViewportSize({ width: 1200, height: 750 });
await page.evaluate(() => window.__museum.teleportLocal('figurative', 9, 5, 0, 0));
await page.waitForTimeout(34000);
for (const v of views) {
  const [name, x, z, yaw, pitch] = v.split(',');
  await page.evaluate(([x, z, yaw, pitch]) => window.__museum.teleportLocal('figurative', x, z, yaw, pitch), [+x, +z, +yaw, +pitch]);
  await page.waitForTimeout(2000);
  await page.screenshot({ path: `${out}/${name}.png` });
}
await close(); process.exit(0);
