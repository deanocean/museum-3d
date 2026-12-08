import { milkmaidWorld } from './milkmaid';
import type { PaintingWorldDef } from './types';

/** Every painting that can be walked into. Its window is the painting's place in a room. */
export const PAINTING_WORLDS: readonly PaintingWorldDef[] = [milkmaidWorld];

export function worldForPainting(paintingId: string): PaintingWorldDef | undefined {
  return PAINTING_WORLDS.find((w) => w.paintingId === paintingId);
}
