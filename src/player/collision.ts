import type { Segment } from '../lib/geometry';

/** Doors that are shut just now, by name: whoever draws a door puts it here while no one can walk through it. */
export const gates = new Map<string, Segment>();

/**
 * Pushes a circle (the visitor's body, seen from above) out of every wall
 * segment it overlaps. A few passes settle corners where two walls meet.
 * Mutates and returns `pos`.
 */
export function resolveCollisions(pos: [number, number], radius: number, walls: readonly Segment[], passes = 3) {
  for (let pass = 0; pass < passes; pass++) {
    let moved = false;
    for (const { a, b } of walls) {
      const abx = b[0] - a[0];
      const abz = b[1] - a[1];
      const len2 = abx * abx + abz * abz;
      const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((pos[0] - a[0]) * abx + (pos[1] - a[1]) * abz) / len2));
      const cx = a[0] + abx * t;
      const cz = a[1] + abz * t;
      const dx = pos[0] - cx;
      const dz = pos[1] - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 < radius * radius) {
        const d = Math.sqrt(d2) || 1e-6;
        const push = radius - d;
        pos[0] += (dx / d) * push;
        pos[1] += (dz / d) * push;
        moved = true;
      }
    }
    if (!moved) break;
  }
  return pos;
}
