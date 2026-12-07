import * as THREE from 'three';

let cached: THREE.Texture | null = null;

/** Soft grey ripple field used to distort the water reflection. */
export function waterRipples(): THREE.Texture {
  if (cached) return cached;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x / size) * Math.PI * 2;
      const v = (y / size) * Math.PI * 2;
      const n =
        Math.sin(u * 3 + Math.sin(v * 2) * 1.5) * 0.4 +
        Math.sin(v * 5 + Math.cos(u * 3) * 1.2) * 0.3 +
        Math.sin((u + v) * 7) * 0.15;
      const g = 128 + n * 90;
      const i = (y * size + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = g;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  cached = new THREE.CanvasTexture(canvas);
  cached.wrapS = cached.wrapT = THREE.RepeatWrapping;
  cached.repeat.set(3, 3);
  return cached;
}
