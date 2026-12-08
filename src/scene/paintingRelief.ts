import * as THREE from 'three';

/**
 * A normal map for a painting's surface, made from its own image: the
 * brighter the paint, the thicker it is taken to be. That is not how paint
 * really piles up, but at gallery distance it gives the strokes of a Van Gogh
 * a raking-light relief, and spotlights glint along them. Computed once per
 * image, at most 1024 px on the long edge.
 * The close-view image reuses it rather than making a larger one.
 */
const cache = new Map<string, THREE.Texture>();

/** Made once per painting from its room-size image, and kept: five works are about 2 MB of GPU memory each. */
export function reliefFor(paintingId: string, image: CanvasImageSource & { width: number; height: number }): THREE.Texture {
  const hit = cache.get(paintingId);
  if (hit) return hit;
  const scale = Math.min(1, 1024 / Math.max(image.width, image.height));
  const W = Math.max(2, Math.round(image.width * scale));
  const H = Math.max(2, Math.round(image.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(image, 0, 0, W, H);
  const src = ctx.getImageData(0, 0, W, H);
  const height = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) {
    const r = src.data[i * 4], g = src.data[i * 4 + 1], b = src.data[i * 4 + 2];
    height[i] = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  }
  const out = ctx.createImageData(W, H);
  const at = (x: number, y: number) => height[Math.min(H - 1, Math.max(0, y)) * W + Math.min(W - 1, Math.max(0, x))];
  // Sobel slopes, scaled for a 1024 px image; the material's normalScale sets the strength.
  const k = 2.5;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const dx = at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x - 1, y) - at(x - 1, y + 1);
      // Rows run with v (the image is stored bottom-up, as the texture is), so +y is up the canvas.
      const dy = at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x, y - 1) - at(x + 1, y - 1);
      let nx = -dx * k, ny = -dy * k;
      const nz = 1;
      const len = Math.hypot(nx, ny, nz);
      nx /= len;
      ny /= len;
      const o = (y * W + x) * 4;
      out.data[o] = (nx * 0.5 + 0.5) * 255;
      out.data[o + 1] = (ny * 0.5 + 0.5) * 255;
      out.data[o + 2] = (nz / len * 0.5 + 0.5) * 255;
      out.data[o + 3] = 255;
    }
  }
  ctx.putImageData(out, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.flipY = false;
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = 4;
  cache.set(paintingId, tex);
  return tex;
}
