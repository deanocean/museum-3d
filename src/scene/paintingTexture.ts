import { useEffect, useState } from 'react';
import * as THREE from 'three';
import manifest from '../content/generated/image-manifest.json';
import type { Painting } from '../content/types';
import { wrapText } from '../lib/proceduralTextures';

interface ManifestEntry {
  file: string;
  width: number;
  height: number;
  sourceUrl: string;
  licence: string;
}

const MANIFEST = manifest as Record<string, ManifestEntry | undefined>;

export function imageEntry(id: string): ManifestEntry | undefined {
  return MANIFEST[id];
}

const loader = new THREE.TextureLoader();
const loaded = new Map<string, Promise<THREE.Texture>>();

function loadImage(entry: ManifestEntry, maxAnisotropy: number): Promise<THREE.Texture> {
  let promise = loaded.get(entry.file);
  if (!promise) {
    promise = loader.loadAsync(`${import.meta.env.BASE_URL}${entry.file}`).then((tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = maxAnisotropy;
      tex.generateMipmaps = true;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      return tex;
    });
    loaded.set(entry.file, promise);
  }
  return promise;
}

/**
 * The painting's texture: a quiet placeholder at once, swapped for the real
 * image when it has loaded. Images come from scripts/fetch-paintings.mjs.
 */
export function usePaintingTexture(painting: Painting, maxAnisotropy: number): THREE.Texture {
  const [texture, setTexture] = useState(() => placeholder(painting));
  useEffect(() => {
    const entry = imageEntry(painting.id);
    if (!entry) return;
    let alive = true;
    loadImage(entry, maxAnisotropy)
      .then((tex) => alive && setTexture(tex))
      .catch((err) => console.warn(`Could not load image for ${painting.id}`, err));
    return () => {
      alive = false;
    };
  }, [painting, maxAnisotropy]);
  return texture;
}

const placeholders = new Map<string, THREE.Texture>();

/** A soft gradient in the painting's own colours with its title, for missing images. */
function placeholder(painting: Painting): THREE.Texture {
  const hit = placeholders.get(painting.id);
  if (hit) return hit;
  const ratio = painting.sizeCm.w / painting.sizeCm.h;
  const w = 512;
  const h = Math.round(w / ratio);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const [a, b, c] = painting.palette;
  const grad = ctx.createLinearGradient(0, 0, w * 0.4, h);
  grad.addColorStop(0, a ?? '#333');
  grad.addColorStop(0.6, b ?? '#555');
  grad.addColorStop(1, a ?? '#333');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  const glow = ctx.createRadialGradient(w * 0.7, h * 0.3, 0, w * 0.7, h * 0.3, w * 0.5);
  glow.addColorStop(0, `${c ?? '#ccc'}88`);
  glow.addColorStop(1, `${c ?? '#ccc'}00`);
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(255,255,255,0.78)';
  ctx.textAlign = 'center';
  ctx.font = `600 ${Math.round(w / 14)}px "Noto Serif TC", "PingFang TC", serif`;
  const lines = wrapText(ctx, painting.title.zh, w * 0.8);
  lines.forEach((line, i) => ctx.fillText(line, w / 2, h / 2 + (i - (lines.length - 1) / 2) * (w / 11)));
  ctx.font = `${Math.round(w / 26)}px sans-serif`;
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.fillText('圖檔下載中', w / 2, h - w / 14);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  placeholders.set(painting.id, tex);
  return tex;
}
