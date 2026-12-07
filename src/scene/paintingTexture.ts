import { useThree } from '@react-three/fiber';
import { useEffect, useState } from 'react';
import * as THREE from 'three';
import manifest from '../content/generated/image-manifest.json';
import type { Painting } from '../content/types';
import { wrapText } from '../lib/proceduralTextures';

interface ManifestEntry {
  /** Long edge 2048 px, hung in the rooms. */
  file: string;
  /** Long edge 4096 px, loaded only while the work is in close view. */
  fullFile?: string;
  width: number;
  height: number;
  sourceUrl: string;
  licence: string;
}

const MANIFEST = manifest as Record<string, ManifestEntry | undefined>;

export function imageEntry(id: string): ManifestEntry | undefined {
  return MANIFEST[id];
}

// Decode off the main thread so walking does not stutter when an image arrives.
const loader = new THREE.ImageBitmapLoader().setOptions({ imageOrientation: 'flipY' });

async function loadTexture(file: string, gl: THREE.WebGLRenderer): Promise<THREE.Texture> {
  const bitmap = await loader.loadAsync(`${import.meta.env.BASE_URL}${file}`);
  const tex = new THREE.Texture(bitmap as unknown as HTMLImageElement);
  tex.flipY = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = gl.capabilities.getMaxAnisotropy();
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.needsUpdate = true;
  // Upload now, not on the first frame it is seen.
  gl.initTexture(tex);
  return tex;
}

const roomTextures = new Map<string, Promise<THREE.Texture>>();

/**
 * The painting's texture: a quiet placeholder at once, then the room-size
 * image; while `detailed` is true the full-size image replaces it and is
 * released again afterwards, so only one large image is in memory at a time.
 * Images come from scripts/fetch-paintings.mjs.
 */
export function usePaintingTexture(painting: Painting, detailed: boolean): THREE.Texture {
  const gl = useThree((s) => s.gl);
  const [base, setBase] = useState(() => placeholder(painting));
  const [full, setFull] = useState<THREE.Texture | null>(null);
  const entry = imageEntry(painting.id);

  useEffect(() => {
    if (!entry) return;
    let alive = true;
    let promise = roomTextures.get(entry.file);
    if (!promise) {
      promise = loadTexture(entry.file, gl);
      roomTextures.set(entry.file, promise);
    }
    promise.then((tex) => alive && setBase(tex)).catch((err) => console.warn(`Could not load ${entry.file}`, err));
    return () => {
      alive = false;
    };
  }, [entry, gl]);

  useEffect(() => {
    if (!detailed || !entry?.fullFile) return;
    let alive = true;
    let loaded: THREE.Texture | null = null;
    loadTexture(entry.fullFile, gl)
      .then((tex) => {
        loaded = tex;
        if (alive) setFull(tex);
        else tex.dispose();
      })
      .catch((err) => console.warn(`Could not load ${entry.fullFile}`, err));
    return () => {
      alive = false;
      setFull(null);
      if (loaded) {
        (loaded.image as ImageBitmap | undefined)?.close?.();
        loaded.dispose();
      }
    };
  }, [detailed, entry, gl]);

  return full ?? base;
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
