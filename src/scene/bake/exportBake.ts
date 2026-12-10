import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { WORLD } from '../../world/world';
import { spotFor } from '../PaintingLights';
import { bakeKey, bakeRole } from './bakeKey';

/**
 * Debug-only: packs one bake group (a room plus the passage leading into it)
 * into a glTF scene for scripts/blender/bake_room.py, and lists its lights.
 *
 * Geometry goes out in world space with its texture UVs. Each mesh carries in
 * its extras its role, its bake key, its mean albedo (linear RGB) and, for
 * emitters, its emitted radiance, so Blender can light the scene as the page does.
 */
export interface BakeLight {
  type: 'spot' | 'point' | 'area';
  /** Area lamps: size, and the way they face. */
  width?: number;
  height?: number;
  normal?: number[];
  /** An area that only guides Cycles to the sky outside a window (a light portal), giving no light of its own. */
  portal?: boolean;
  position: number[];
  target?: number[];
  angle?: number;
  penumbra?: number;
  /** Linear RGB. */
  color: number[];
  /** three.js physically based units: candela. */
  intensity: number;
}

/**
 * Per-group bake settings, set on the group's root as userData.bakeSettings.
 * mode 'bounce' (default): the bake holds glow and the bounce of the live lights, which stay live.
 * mode 'full': the bake holds all diffuse light (sky through the openings, sun, bounce);
 * live lights then add only their specular highlights on baked meshes (see bakedLighting).
 */
export interface BakeSettings {
  mode?: 'bounce' | 'full';
  res?: number;
  samples?: number;
  /** Sky seen through every opening, linear RGB radiance. */
  sky?: number[];
  /** Sun: direction toward the sun (three.js world space), linear RGB irradiance (W/m², as Blender's sun strength), soft angle in degrees. */
  sun?: { dir: number[]; color: number[]; strength: number; angle: number };
}

export async function exportBake(scene: THREE.Scene, bakeId: string): Promise<{ glb: string; lights: BakeLight[]; counts: Record<string, number>; settings: BakeSettings | null }> {
  scene.updateMatrixWorld(true);
  const groups: THREE.Object3D[] = [];
  scene.traverse((o) => o.userData.bakeId === bakeId && groups.push(o));
  if (!groups.length) throw new Error(`No bake group "${bakeId}"`);

  const out = new THREE.Scene();
  const counts: Record<string, number> = { receiver: 0, occluder: 0, emitter: 0 };
  const lights: BakeLight[] = [];
  const seen = new Set<string>();

  for (const g of groups) {
    // A nested group with a bake of its own is left to that bake.
    const walk = (obj: THREE.Object3D) => {
      if (obj !== g && obj.userData.bakeId && obj.userData.bakeId !== bakeId) return;
      visit(obj);
      obj.children.forEach(walk);
    };
    const visit = (obj: THREE.Object3D) => {
      // A lamp for the bake only (BakePortal): a rectangle facing along its local +Z; intensity is its radiance.
      const area = obj.userData.bakeArea as { width: number; height: number; color: string; strength: number; portal?: boolean } | undefined;
      if (area) {
        const q = obj.getWorldQuaternion(new THREE.Quaternion());
        lights.push({
          type: 'area',
          position: obj.getWorldPosition(new THREE.Vector3()).toArray(),
          normal: new THREE.Vector3(0, 0, 1).applyQuaternion(q).toArray(),
          width: area.width,
          height: area.height,
          color: new THREE.Color(area.color).toArray(),
          intensity: area.strength,
          ...(area.portal ? { portal: true } : {}),
        });
        return;
      }
      const light = obj as THREE.SpotLight;
      if (light.isSpotLight || (obj as THREE.PointLight).isPointLight) {
        if (light.intensity > 0 && light.visible) lights.push(liveLight(light));
        return;
      }
      const role = bakeRole(obj);
      if (role === 'skip') return;
      const mesh = obj as THREE.Mesh;
      const key = bakeKey(mesh);
      if (seen.has(key)) return;
      seen.add(key);
      // Keep triangles joined (shared vertices), so a flat wall unwraps as one lightmap island, not two triangles with a seam.
      const geometry = new THREE.BufferGeometry();
      const src = mesh.geometry.index ? mesh.geometry : mergeVertices(mesh.geometry);
      geometry.setAttribute('position', src.getAttribute('position').clone());
      if (src.getAttribute('normal')) geometry.setAttribute('normal', src.getAttribute('normal').clone());
      if (src.getAttribute('uv')) geometry.setAttribute('uv', src.getAttribute('uv').clone());
      if (src.index) geometry.setIndex(src.index.clone());
      geometry.applyMatrix4(mesh.matrixWorld);
      const material = new THREE.MeshStandardMaterial({ name: role });
      const copy = new THREE.Mesh(geometry, material);
      copy.name = `${role}:${key}`;
      copy.userData = { role, key, albedo: albedoOf(mesh.material as THREE.Material).toArray(), ...(role === 'emitter' ? { emit: emitOf(mesh).toArray() } : {}) };
      out.add(copy);
      counts[role]++;
    };
    walk(g);
  }

  // Painting lights live in a shared pool; take the ones belonging to this group's paintings.
  for (const p of WORLD.paintings.filter((p) => p.roomId === bakeId)) {
    const s = spotFor(p);
    lights.push({ type: 'spot', position: s.position.toArray(), target: s.target.toArray(), angle: s.angle, penumbra: 0.65, color: s.color.toArray(), intensity: s.intensity });
  }

  const glb = (await new GLTFExporter().parseAsync(out, { binary: true })) as ArrayBuffer;
  out.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
  let bin = '';
  const bytes = new Uint8Array(glb);
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  const settings = (groups.find((g) => g.userData.bakeSettings)?.userData.bakeSettings as BakeSettings | undefined) ?? null;
  return { glb: btoa(bin), lights, counts, settings };
}

function liveLight(l: THREE.SpotLight | THREE.PointLight): BakeLight {
  const position = l.getWorldPosition(new THREE.Vector3()).toArray();
  const color = l.color.toArray();
  if ((l as THREE.SpotLight).isSpotLight) {
    const s = l as THREE.SpotLight;
    return { type: 'spot', position, target: s.target.getWorldPosition(new THREE.Vector3()).toArray(), angle: s.angle, penumbra: s.penumbra, color, intensity: s.intensity };
  }
  return { type: 'point', position, color, intensity: l.intensity };
}

/** Mean colour of a material's surface: its colour times the mean of its colour map, linear RGB. */
function albedoOf(material: THREE.Material): THREE.Color {
  const m = material as THREE.MeshStandardMaterial;
  const c = m.color ? m.color.clone() : new THREE.Color(0.5, 0.5, 0.5);
  const mean = m.map ? meanOfTexture(m.map) : null;
  if (mean) c.multiply(mean);
  return c;
}

function emitOf(mesh: THREE.Mesh): THREE.Color {
  const tag = mesh.userData.bakeEmit as { color: string; strength: number } | undefined;
  if (tag) return new THREE.Color(tag.color).multiplyScalar(tag.strength);
  const m = mesh.material as THREE.MeshBasicMaterial;
  const c = m.color.clone().multiplyScalar(m.opacity ?? 1);
  const mean = m.map ? meanOfTexture(m.map) : null;
  if (mean) c.multiply(mean);
  return c;
}

const meanCache = new WeakMap<THREE.Texture, THREE.Color | null>();
function meanOfTexture(tex: THREE.Texture): THREE.Color | null {
  if (meanCache.has(tex)) return meanCache.get(tex)!;
  let result: THREE.Color | null = null;
  const img = tex.image as CanvasImageSource & { width: number; height: number };
  if (img && img.width) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 16;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(img, 0, 0, 16, 16);
    const d = ctx.getImageData(0, 0, 16, 16).data;
    let r = 0, g = 0, b = 0;
    for (let i = 0; i < d.length; i += 4) {
      r += d[i];
      g += d[i + 1];
      b += d[i + 2];
    }
    const n = d.length / 4;
    result = new THREE.Color().setRGB(r / n / 255, g / n / 255, b / n / 255, THREE.SRGBColorSpace);
  }
  meanCache.set(tex, result);
  return result;
}
