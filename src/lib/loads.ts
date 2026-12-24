import * as THREE from 'three';

/**
 * Loads still in flight anywhere (textures, models, bakes): every three.js
 * loader made without its own manager reports to the default one.
 */
let inFlight = 0;
let lastChange = performance.now();
let begun = 0;
let ended = 0;
{
  const m = THREE.DefaultLoadingManager;
  const start = m.itemStart.bind(m);
  const end = m.itemEnd.bind(m);
  const error = m.itemError.bind(m);
  m.itemStart = (url) => {
    inFlight++;
    begun++;
    lastChange = performance.now();
    start(url);
  };
  m.itemEnd = (url) => {
    inFlight = Math.max(0, inFlight - 1);
    ended++;
    lastChange = performance.now();
    end(url);
  };
  m.itemError = (url) => {
    lastChange = performance.now();
    error(url);
  };
}

/** How much of what has been asked for so far is in, 0..1. */
export const loadsDone = () => (begun ? ended / begun : 0);

/**
 * Counts as one more load until the returned function is called: for work with
 * gaps in it (a file, then building from it, then more files), which settled()
 * would otherwise take for the end.
 */
export function holdLoads(): () => void {
  let held = true;
  inFlight++;
  return () => {
    if (!held) return;
    held = false;
    inFlight--;
    lastChange = performance.now();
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
