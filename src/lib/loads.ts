import * as THREE from 'three';

/**
 * Loads still in flight anywhere (textures, models, bakes): every three.js
 * loader made without its own manager reports to the default one.
 */
let inFlight = 0;
let lastChange = performance.now();
{
  const m = THREE.DefaultLoadingManager;
  const start = m.itemStart.bind(m);
  const end = m.itemEnd.bind(m);
  const error = m.itemError.bind(m);
  m.itemStart = (url) => {
    inFlight++;
    lastChange = performance.now();
    start(url);
  };
  m.itemEnd = (url) => {
    inFlight = Math.max(0, inFlight - 1);
    lastChange = performance.now();
    end(url);
  };
  m.itemError = (url) => {
    lastChange = performance.now();
    error(url);
  };
}

/** Resolves after n animation frames. */
export const frames = (n: number) =>
  new Promise<void>((resolve) => {
    const step = () => (--n <= 0 ? resolve() : requestAnimationFrame(step));
    requestAnimationFrame(step);
  });

/** Resolves once nothing has been loading for `calm` ms, or after `cap` ms whatever happens. */
export async function settled(calm: number, cap: number) {
  const t0 = performance.now();
  while (performance.now() - t0 < cap) {
    if (inFlight === 0 && performance.now() - lastChange > calm) return;
    await new Promise((r) => setTimeout(r, 100));
  }
}
