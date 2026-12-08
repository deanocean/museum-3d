import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useState } from 'react';
import * as THREE from 'three';
import { useMuseum } from '../../state/store';
import { PLACED_WORLDS, type PlacedWorld } from '../../world/paintingWorlds';
import { buildPaintedWorld, type BuiltWorld, type WorldTextures } from './buildWorld';
import { ReturnAperture } from './ReturnAperture';

/** How much underdrawing shows around the painting when seen through its window. */
export const WINDOW_REVEAL = 0.55;
/** Seconds for the world beyond the painting to draw itself in, once inside. */
const REVEAL_SECONDS = 2.2;

/** Built worlds, by world id, for the windows that look into them. */
export const builtWorlds = new Map<string, BuiltWorld>();
const listeners = new Set<() => void>();
export function useBuiltWorld(id: string): BuiltWorld | undefined {
  const [, bump] = useState(0);
  useEffect(() => {
    const l = () => bump((n) => n + 1);
    listeners.add(l);
    return () => void listeners.delete(l);
  }, []);
  return builtWorlds.get(id);
}

/** Every painted world, each far from the museum; loaded when the museum starts. */
export function PaintingWorlds() {
  return (
    <>
      {PLACED_WORLDS.map((w) => (
        <PaintingWorld key={w.def.id} world={w} />
      ))}
    </>
  );
}

const imageLoader = new THREE.ImageBitmapLoader().setOptions({ imageOrientation: 'flipY', premultiplyAlpha: 'none' });

async function loadTexture(file: string, gl: THREE.WebGLRenderer): Promise<THREE.Texture> {
  const bitmap = await imageLoader.loadAsync(`${import.meta.env.BASE_URL}${file}`);
  const tex = new THREE.Texture(bitmap as unknown as HTMLImageElement);
  tex.flipY = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = gl.capabilities.getMaxAnisotropy();
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.needsUpdate = true;
  gl.initTexture(tex);
  return tex;
}

/** Reads a small copy of an image's alpha, for shaping a figure's relief. */
async function loadAlpha(file: string): Promise<WorldTextures['figureAlpha']> {
  const bitmap = await new THREE.ImageBitmapLoader().setOptions({ premultiplyAlpha: 'none' }).loadAsync(`${import.meta.env.BASE_URL}${file}`);
  const width = 192;
  const height = Math.round((width * bitmap.height) / bitmap.width);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  // Blurred, so the relief swells smoothly from the outline.
  ctx.filter = 'blur(3px)';
  ctx.drawImage(bitmap, 0, 0, width, height);
  const rgba = ctx.getImageData(0, 0, width, height).data;
  const data = new Uint8ClampedArray(width * height);
  for (let i = 0; i < data.length; i++) data[i] = rgba[i * 4 + 3];
  bitmap.close();
  return { data, width, height };
}

function PaintingWorld({ world }: { world: PlacedWorld }) {
  const gl = useThree((s) => s.gl);
  const started = useMuseum((s) => s.started);
  const [built, setBuilt] = useState<BuiltWorld | null>(null);

  useEffect(() => {
    if (!started) return;
    let alive = true;
    let made: BuiltWorld | null = null;
    (async () => {
      const [paint, plate, figure, figureAlpha] = await Promise.all([
        loadTexture(`paintings/${world.def.paintingId}@full.jpg`, gl),
        loadTexture(world.def.layers.plate, gl),
        loadTexture(world.def.layers.figure, gl),
        loadAlpha(world.def.layers.figure),
      ]);
      if (!alive) return;
      made = buildPaintedWorld(world, { paint, plate, figure, figureAlpha });
      made.renderDepth(gl);
      builtWorlds.set(world.def.id, made);
      listeners.forEach((l) => l());
      setBuilt(made);
    })().catch((err) => console.warn(`[worlds] ${world.def.id} failed to load`, err));
    return () => {
      alive = false;
      builtWorlds.delete(world.def.id);
      made?.dispose();
    };
  }, [started, world, gl]);

  // Compile the world's shaders for the screen now, while it is only seen
  // through its window: otherwise the first frame inside stalls, or shows black.
  const scene = useThree((st) => st.scene);
  const camera = useThree((st) => st.camera);
  useEffect(() => {
    if (!built) return;
    const id = requestAnimationFrame(() => {
      const previous = gl.getRenderTarget();
      gl.setRenderTarget(null);
      gl.compile(scene, camera);
      gl.setRenderTarget(previous);
    });
    return () => cancelAnimationFrame(id);
  }, [built, gl, scene, camera]);

  // Inside, the unpainted world draws itself in from the dark; outside it waits half-drawn.
  const inside = useMuseum((s) => s.paintingWorld === world.def.id);
  const reveal = useState({ value: WINDOW_REVEAL })[0];
  useEffect(() => {
    reveal.value = WINDOW_REVEAL;
  }, [inside, reveal]);
  useFrame((_, delta) => {
    if (!built) return;
    built.shared.uTime.value += delta;
    if (inside) reveal.value = Math.min(1, reveal.value + (delta / REVEAL_SECONDS) * (1 - WINDOW_REVEAL));
    built.shared.uReveal.value = inside ? smooth(reveal.value) : WINDOW_REVEAL;
  });

  if (!built) return null;
  return (
    <>
      <primitive object={built.group} />
      <ReturnAperture world={world} />
    </>
  );
}

const smooth = (t: number) => {
  const x = (t - WINDOW_REVEAL) / (1 - WINDOW_REVEAL);
  return WINDOW_REVEAL + (1 - WINDOW_REVEAL) * x * x * (3 - 2 * x);
};
