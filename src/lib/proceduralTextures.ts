import * as THREE from 'three';

/**
 * Surface textures generated on a canvas at start-up, so the museum ships no
 * texture files for walls and floors. Every generator is deterministic (seeded)
 * and cached, so a texture is built once however many meshes use it.
 */

const cache = new Map<string, THREE.Texture>();

function cached(key: string, build: () => THREE.Texture): THREE.Texture {
  let tex = cache.get(key);
  if (!tex) {
    tex = build();
    cache.set(key, tex);
  }
  return tex;
}

/** Small seeded PRNG (mulberry32). */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Tileable value-noise fBm on a size×size grid, values 0..1. */
function fbm(size: number, seed: number, octaves = 5, baseCells = 4): Float32Array {
  const out = new Float32Array(size * size);
  const random = rng(seed);
  let amplitude = 1;
  let total = 0;
  for (let o = 0; o < octaves; o++) {
    const cells = baseCells << o;
    const grid = new Float32Array(cells * cells).map(() => random());
    const step = size / cells;
    for (let y = 0; y < size; y++) {
      const gy = y / step;
      const y0 = Math.floor(gy) % cells;
      const y1 = (y0 + 1) % cells;
      const fy = smooth(gy - Math.floor(gy));
      for (let x = 0; x < size; x++) {
        const gx = x / step;
        const x0 = Math.floor(gx) % cells;
        const x1 = (x0 + 1) % cells;
        const fx = smooth(gx - Math.floor(gx));
        const top = lerp(grid[y0 * cells + x0], grid[y0 * cells + x1], fx);
        const bottom = lerp(grid[y1 * cells + x0], grid[y1 * cells + x1], fx);
        out[y * size + x] += lerp(top, bottom, fy) * amplitude;
      }
    }
    total += amplitude;
    amplitude *= 0.5;
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

const smooth = (t: number) => t * t * (3 - 2 * t);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function toTexture(
  size: number,
  paint: (i: number, x: number, y: number) => [number, number, number],
  colorSpace: THREE.ColorSpace,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const [r, g, b] = paint(i, x, y);
      img.data[i * 4] = r;
      img.data[i * 4 + 1] = g;
      img.data[i * 4 + 2] = b;
      img.data[i * 4 + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = colorSpace;
  tex.anisotropy = 8;
  return tex;
}

const rgb = (hex: string) => {
  const c = new THREE.Color(hex);
  return [c.r * 255, c.g * 255, c.b * 255] as const;
};

/** Hand-troweled plaster: soft mottling around a base colour. */
export function plaster(base: string, seed = 1, contrast = 0.08): { map: THREE.Texture; roughness: THREE.Texture } {
  const size = 512;
  return {
    map: cached(`plaster-map-${base}-${seed}-${contrast}`, () => {
      const n = fbm(size, seed, 6, 3);
      const fine = fbm(size, seed + 7, 3, 64);
      const [r, g, b] = rgb(base);
      return toTexture(
        size,
        (i) => {
          const k = 1 + (n[i] - 0.5) * contrast * 2 + (fine[i] - 0.5) * contrast * 0.6;
          return [r * k, g * k, b * k];
        },
        THREE.SRGBColorSpace,
      );
    }),
    roughness: cached(`plaster-rough-${seed}`, () => {
      const n = fbm(size, seed + 3, 5, 6);
      return toTexture(
        size,
        (i) => {
          const v = 200 + (n[i] - 0.5) * 70;
          return [v, v, v];
        },
        THREE.NoColorSpace,
      );
    }),
  };
}

/**
 * Polished marble with soft, low-contrast veins. The texture holds a 2 × 2
 * block of tiles with fine joints, so set the UV tile to two tiles' width.
 */
export function marble(base: string, vein: string, seed = 11): { map: THREE.Texture; roughness: THREE.Texture } {
  const size = 1024;
  const joint = (x: number, y: number) => {
    const half = size / 2;
    const dx = Math.min(x % half, half - (x % half));
    const dy = Math.min(y % half, half - (y % half));
    return Math.min(dx, dy) < 1.6 ? 0.78 : 1;
  };
  return {
    map: cached(`marble-${base}-${vein}-${seed}`, () => {
      const warp = fbm(size, seed, 6, 2);
      const cloud = fbm(size, seed + 5, 5, 4);
      const [br, bg, bb] = rgb(base);
      const [vr, vg, vb] = rgb(vein);
      return toTexture(
        size,
        (i, x, y) => {
          const t = (x + y * 0.6) / size;
          const s = Math.abs(Math.sin((t * 3 + warp[i] * 4.5) * Math.PI));
          const v = Math.pow(1 - s, 22) * 0.45 + Math.pow(1 - s, 120) * 0.35;
          const shade = 0.96 + (cloud[i] - 0.5) * 0.1;
          const j = joint(x, y);
          return [lerp(br * shade, vr, v) * j, lerp(bg * shade, vg, v) * j, lerp(bb * shade, vb, v) * j];
        },
        THREE.SRGBColorSpace,
      );
    }),
    roughness: cached(`marble-rough-${seed}`, () => {
      const n = fbm(size, seed + 9, 4, 8);
      return toTexture(
        size,
        (i, x, y) => {
          const v = joint(x, y) < 1 ? 200 : 45 + n[i] * 35;
          return [v, v, v];
        },
        THREE.NoColorSpace,
      );
    }),
  };
}

/** Oiled oak planks, running along the texture's V axis. */
export function woodPlanks(base: string, seed = 21, planks = 6): { map: THREE.Texture; roughness: THREE.Texture } {
  const size = 1024;
  return {
    map: cached(`wood-${base}-${seed}-${planks}`, () => {
      const grain = fbm(size, seed, 5, 4);
      const random = rng(seed);
      const plankTone = Array.from({ length: planks }, () => 0.85 + random() * 0.3);
      const plankShift = Array.from({ length: planks }, () => random());
      const [r, g, b] = rgb(base);
      const plankW = size / planks;
      return toTexture(
        size,
        (_i, x, y) => {
          const p = Math.floor(x / plankW);
          const u = (x % plankW) / plankW;
          const yy = (y + plankShift[p] * size) % size;
          const gi = Math.floor(yy) * size + x;
          const rings = 0.5 + 0.5 * Math.sin((u * 18 + grain[gi] * 14) * Math.PI);
          const k = plankTone[p] * (0.86 + rings * 0.16 + (grain[gi] - 0.5) * 0.18);
          const seam = u < 0.008 || u > 0.992 ? 0.45 : 1;
          return [r * k * seam, g * k * seam, b * k * seam];
        },
        THREE.SRGBColorSpace,
      );
    }),
    roughness: cached(`wood-rough-${seed}`, () => {
      const n = fbm(size / 2, seed + 4, 4, 16);
      return toTexture(
        size / 2,
        (i) => {
          const v = 120 + n[i] * 60;
          return [v, v, v];
        },
        THREE.NoColorSpace,
      );
    }),
  };
}

/** Punctuation that may not start a line (CJK line-breaking rules): it stays on the line before, slightly over width. */
const NO_LINE_START = new Set(Array.from('，。、；：？！」』）》〉,.;:?!)'));

/** Wraps text for a canvas context into lines no wider than maxWidth. Splits CJK per character. */
export function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const ch of Array.from(text)) {
    if (ctx.measureText(line + ch).width > maxWidth && line && !NO_LINE_START.has(ch)) {
      lines.push(line);
      line = ch.trim() ? ch : '';
    } else {
      line += ch;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * A canvas texture of text that redraws itself whenever more web-font glyphs
 * arrive. Google Fonts serves CJK fonts in many unicode-range slices that can
 * land after the first draw; without the redraw, late glyphs would stay in a
 * fallback font, mid-line.
 */
export function textTexture(width: number, height: number, draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const redraw = () => {
    ctx.save();
    ctx.clearRect(0, 0, width, height);
    draw(ctx, width, height);
    ctx.restore();
    tex.needsUpdate = true;
  };
  redraw();
  document.fonts.addEventListener('loadingdone', redraw);
  tex.addEventListener('dispose', () => document.fonts.removeEventListener('loadingdone', redraw));
  return tex;
}
