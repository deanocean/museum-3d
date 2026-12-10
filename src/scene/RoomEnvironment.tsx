import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import * as THREE from 'three';
import { applyBake, hasBake, restoreBaked } from './bake/bakedLighting';

/** A three-band sky used as soft, room-scoped fill light. */
export interface EnvironmentSpec {
  zenith: string;
  horizon: string;
  ground: string;
  intensity: number;
}

/** With a lightmap carrying the diffuse fill, the environment map is kept mostly for reflections. */
const BAKED_ENV_SCALE = 0.35;

const cache = new Map<string, THREE.Texture>();

function environmentTexture(gl: THREE.WebGLRenderer, spec: EnvironmentSpec): THREE.Texture {
  const key = `${spec.zenith}|${spec.horizon}|${spec.ground}`;
  let tex = cache.get(key);
  if (tex) return tex;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, spec.zenith);
  grad.addColorStop(0.47, spec.horizon);
  grad.addColorStop(0.53, spec.horizon);
  grad.addColorStop(1, spec.ground);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 128);
  const equirect = new THREE.CanvasTexture(canvas);
  equirect.mapping = THREE.EquirectangularReflectionMapping;
  equirect.colorSpace = THREE.SRGBColorSpace;
  const pmrem = new THREE.PMREMGenerator(gl);
  tex = pmrem.fromEquirectangular(equirect).texture;
  pmrem.dispose();
  equirect.dispose();
  cache.set(key, tex);
  return tex;
}

/**
 * Gives every standard material inside it this room's own environment map.
 * Unlike ambient or hemisphere lights, which three.js applies to the whole
 * scene, an envMap only lights the materials that carry it, so each room keeps
 * its own fill light and nothing leaks through the doorways.
 */
export function RoomEnvironment({ spec, bakeId, bakeGain = 1, children }: { spec: EnvironmentSpec; bakeId: string; bakeGain?: number; children: ReactNode }) {
  // Baked meshes keep their baked geometry and material when their components render anew.
  useFrame(restoreBaked);
  const gl = useThree((s) => s.gl);
  const texture = useMemo(() => environmentTexture(gl, spec), [gl, spec]);
  const group = useRef<THREE.Group>(null);
  const frame = useRef(0);

  const apply = () => {
    group.current?.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
        const mat = m as THREE.MeshStandardMaterial;
        if (mat.isMeshStandardMaterial && mat.envMap !== texture) {
          mat.envMap = texture;
          mat.envMapIntensity = spec.intensity * (mat.userData.envScale ?? 1);
          mat.needsUpdate = true;
        }
      }
    });
  };
  useEffect(apply);
  // Baked bounce light, where scripts/blender/bake_room.py has made it for this group.
  useEffect(() => {
    if (!hasBake(bakeId) || !group.current) return;
    const root = group.current;
    // Wait a moment so lazily built meshes (frames, fixtures) exist before matching.
    const t = setTimeout(() => {
      applyBake(bakeId, root, BAKED_ENV_SCALE, bakeGain).then((n) => console.info(`[bake] ${bakeId}: ${n} meshes`), (e) => console.warn(`[bake] ${bakeId}:`, e));
    }, 300);
    return () => clearTimeout(t);
  }, [bakeId, bakeGain]);
  // Materials can appear later (quality switch, late textures): re-check twice a second.
  useFrame(() => {
    if (++frame.current % 30 === 0) apply();
  });

  return (
    <group ref={group} userData={{ bakeId }}>
      {children}
    </group>
  );
}
