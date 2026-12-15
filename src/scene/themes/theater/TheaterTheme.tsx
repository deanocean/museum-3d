import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { VeilLook } from '../../ThresholdVeil';
import { LightDoor } from '../NightTheme';
import type { ThemeProps } from '../types';
import { loadTheater, type Layer, type TheaterAssets } from './assets';

/**
 * Gallery V, the theatre of light: a Baroque wooden theatre standing in the
 * dark (after the Teatro Farnese). The building is modelled and lit in
 * Blender (scripts/blender/theater.py); see src/content/rooms/theater.ts for
 * the plan and the numbers.
 *
 * Its light comes in three baked layers (house candles, footlights, the faint
 * fill from the dark above), one per channel of the lightmap and of the
 * vertex colours, each scaled here on its own (BAKE): the house lights can go
 * down, the stage light can change, with no re-bake.
 */

export const THEATER_VEIL: VeilLook = { base: '#0b0806', mist: '#1c140d', stars: false };

/**
 * Colour and strength of each baked layer. Each layer is stored over its own range, so k = 1
 * lights the brightest of the big surfaces it reaches (the walls by the sconces, the boards
 * by the footlights) at full strength: the layers are art-directed, not physically matched.
 */
export const BAKE: Record<Layer, { color: string; k: number }> = {
  house: { color: '#ffb066', k: 1.2 },
  stage: { color: '#ffbf78', k: 1.0 },
  fill: { color: '#7d6c5c', k: 0.05 },
};

/** Shared by every baked material: each layer's colour x strength x pi (see bakedMaterial). */
const UNIFORMS = {
  uBakeHouse: { value: new THREE.Vector3() },
  uBakeStage: { value: new THREE.Vector3() },
  uBakeFill: { value: new THREE.Vector3() },
};

function setBake() {
  const c = new THREE.Color();
  for (const [layer, u] of [
    ['house', UNIFORMS.uBakeHouse],
    ['stage', UNIFORMS.uBakeStage],
    ['fill', UNIFORMS.uBakeFill],
  ] as const) {
    c.set(BAKE[layer].color);
    const s = BAKE[layer].k * Math.PI;
    u.value.set(c.r * s, c.g * s, c.b * s);
  }
}

if (typeof window !== 'undefined' && new URLSearchParams(location.search).has('debug'))
  (window as unknown as { __theater: unknown }).__theater = { BAKE, apply: setBake };

const BAKE_MIX = 'mat3( uBakeHouse, uBakeStage, uBakeFill )';

/**
 * A standard material lit by the bake: lm reads the atlas (one layer per channel) in place of
 * three's lightmap; vc reads the same from its vertex colours (sRGB-encoded, decoded here).
 * Live lights (the painting lights) add on top as usual.
 */
function bakedMaterial(kind: 'lm' | 'vc', params: THREE.MeshStandardMaterialParameters, lightMap: THREE.Texture, envScale = 0): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ ...params, ...(kind === 'lm' ? { lightMap, lightMapIntensity: 1 } : {}) });
  m.userData.envScale = envScale;
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, UNIFORMS);
    const decl = 'uniform vec3 uBakeHouse;\nuniform vec3 uBakeStage;\nuniform vec3 uBakeFill;\n';
    if (kind === 'lm') {
      shader.fragmentShader = decl + shader.fragmentShader.replace(
        '#include <lights_fragment_maps>',
        THREE.ShaderChunk.lights_fragment_maps.replace('vec3 lightMapIrradiance = lightMapTexel.rgb * lightMapIntensity;', `vec3 lightMapIrradiance = ${BAKE_MIX} * lightMapTexel.rgb;`),
      );
    } else {
      shader.vertexShader = 'attribute vec4 bakeLight;\nvarying vec3 vBakeLight;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n  vBakeLight = mix( bakeLight.rgb / 12.92, pow( ( bakeLight.rgb + 0.055 ) / 1.055, vec3( 2.4 ) ), step( 0.04045, bakeLight.rgb ) );',
      );
      shader.fragmentShader = decl + 'varying vec3 vBakeLight;\n' + shader.fragmentShader.replace(
        '#include <lights_fragment_maps>',
        `#include <lights_fragment_maps>\n  irradiance += ${BAKE_MIX} * vBakeLight;`,
      );
    }
  };
  m.customProgramCacheKey = () => `theater-${kind}`;
  return m;
}

const textures = new Map<string, THREE.Texture>();
function tiling(id: string, map: 'diff' | 'nor_gl' | 'rough', repeat: number): THREE.Texture {
  const key = `${id}/${map}/${repeat}`;
  let t = textures.get(key);
  if (!t) {
    t = new THREE.TextureLoader().load(`textures/${id}/${map}.jpg`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = map === 'diff' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.repeat.set(repeat, repeat);
    t.anisotropy = 8;
    textures.set(key, t);
  }
  return t;
}

/** The page's look of each material the model names. */
function materials(lightMap: THREE.Texture, scenery: THREE.Texture) {
  const wood = (kind: 'lm' | 'vc') =>
    bakedMaterial(
      kind,
      kind === 'lm'
        ? { map: tiling('dark_wood', 'diff', 0.7), normalMap: tiling('dark_wood', 'nor_gl', 0.7), normalScale: new THREE.Vector2(0.5, 0.5), color: '#9a7a62', roughness: 0.5 }
        : { color: '#4a2e1c', roughness: 0.5 },
      lightMap,
      0.15,
    );
  const lacquer = (kind: 'lm' | 'vc') =>
    bakedMaterial(kind, kind === 'lm' ? { map: tiling('dark_wood', 'diff', 0.5), color: '#2c2420', roughness: 0.32 } : { color: '#120d0b', roughness: 0.32 }, lightMap, 0.25);
  const out: Record<string, THREE.MeshStandardMaterial> = {
    'lm:wood': wood('lm'),
    'vc:wood': wood('vc'),
    'lm:lacquer': lacquer('lm'),
    'vc:lacquer': lacquer('vc'),
    'lm:boards': bakedMaterial('lm', { map: tiling('weathered_planks', 'diff', 0.45), normalMap: tiling('weathered_planks', 'nor_gl', 0.45), color: '#6e655e', roughness: 0.7 }, lightMap, 0.1),
    'vc:gilt': bakedMaterial('vc', { color: '#c79a4e', metalness: 0.55, roughness: 0.34 }, lightMap, 1.0),
    'lm:velvet': bakedMaterial('lm', { color: '#0b0908', roughness: 1 }, lightMap, 0),
    'lm:canvas': bakedMaterial('lm', { color: '#8c7f6c', roughness: 0.95 }, lightMap, 0),
    'lm:scenery': bakedMaterial('lm', { map: scenery, roughness: 0.9 }, lightMap, 0),
    'vc:wax': bakedMaterial('vc', { color: '#efe3c8', roughness: 0.6, emissive: '#ffcf8a', emissiveIntensity: 0.06 }, lightMap, 0),
    'vc:iron': bakedMaterial('vc', { color: '#151312', metalness: 0.5, roughness: 0.6 }, lightMap, 0.3),
  };
  return out;
}

/** The Blender theatre: every mesh with its material, the baked light applied. */
function Built({ assets }: { assets: TheaterAssets }) {
  const { scene, lightMap, scenery, meta } = assets;
  const group = useMemo(() => {
    setBake();
    const mats = materials(lightMap, scenery);
    const g = new THREE.Group();
    scene.updateMatrixWorld(true);
    scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      // (three's loader drops the ':' from node names: 'vc:gilt' arrives as 'vcgilt'.)
      const { mode, mat } = mesh.userData as { mode: 'lm' | 'vc'; mat: string };
      const m = mesh.clone();
      m.matrix.copy(mesh.matrixWorld);
      m.matrixAutoUpdate = false;
      const geo = m.geometry.clone();
      if (mode === 'vc') {
        geo.setAttribute('bakeLight', geo.getAttribute('color'));
        geo.deleteAttribute('color');
      }
      m.geometry = geo;
      m.material = mats[`${mode}:${mat}`] ?? mats['vc:wood'];
      m.receiveShadow = false;
      m.castShadow = false;
      g.add(m);
    });
    return g;
  }, [scene, lightMap, scenery, meta]);
  useEffect(() => {
    (window as unknown as { __theaterReady?: boolean }).__theaterReady = true;
  }, [group]);
  return <primitive object={group} />;
}

/** A soft teardrop of flame, drawn once. */
function flameTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 88, 2, 32, 80, 44);
  g.addColorStop(0, 'rgba(255,250,235,1)');
  g.addColorStop(0.25, 'rgba(255,214,140,0.95)');
  g.addColorStop(0.6, 'rgba(255,140,50,0.35)');
  g.addColorStop(1, 'rgba(255,100,20,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(32, 4);
  ctx.bezierCurveTo(46, 40, 58, 70, 52, 96);
  ctx.bezierCurveTo(46, 122, 18, 122, 12, 96);
  ctx.bezierCurveTo(6, 70, 18, 40, 32, 4);
  ctx.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function haloTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,200,130,0.5)');
  g.addColorStop(0.35, 'rgba(255,160,80,0.12)');
  g.addColorStop(1, 'rgba(255,140,60,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Every candle's flame: a small bright teardrop and a faint halo, flickering a little. */
function Flames({ points }: { points: [number, number, number][] }) {
  const { flames, phases } = useMemo(() => {
    const flame = new THREE.SpriteMaterial({ map: flameTexture(), color: new THREE.Color(2.4, 2.0, 1.5), blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const halo = new THREE.SpriteMaterial({ map: haloTexture(), color: new THREE.Color(1, 0.8, 0.6), blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const g = new THREE.Group();
    const phases: { f: THREE.Sprite; h: THREE.Sprite; p: number }[] = [];
    points.forEach(([x, y, z], i) => {
      const f = new THREE.Sprite(flame);
      f.position.set(x, y, z);
      f.scale.set(0.03, 0.06, 1);
      const h = new THREE.Sprite(halo);
      h.position.set(x, y - 0.005, z);
      h.scale.set(0.32, 0.32, 1);
      g.add(f, h);
      phases.push({ f, h, p: i * 1.37 });
    });
    return { flames: g, phases };
  }, [points]);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    for (const { f, h, p } of phases) {
      const k = 1 + 0.08 * Math.sin(t * 9.1 + p) + 0.05 * Math.sin(t * 15.3 + p * 2.1);
      f.scale.set(0.03 * (2 - k), 0.06 * k, 1);
      h.scale.setScalar(0.32 * (0.96 + 0.04 * k));
    }
  });
  return <primitive object={flames} />;
}

export function TheaterTheme({ room }: ThemeProps) {
  const { placement, def } = room;
  const [assets, setAssets] = useState<TheaterAssets | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    loadTheater().then((a) => alive.current && setAssets(a), (e) => console.error('[theater]', e));
    return () => {
      alive.current = false;
    };
  }, []);
  const flames = useMemo(() => (assets ? [...assets.meta.flames.house, ...assets.meta.flames.stage] : []), [assets]);
  return (
    <group position={[placement.position[0], 0, placement.position[1]]} rotation-y={placement.rotation}>
      {assets && <Built assets={assets} />}
      {assets && <Flames points={flames} />}
      {def.doorways.map((door, i) => (
        <LightDoor key={i} roomId={def.id} wall={room.walls[door.wall]} offset={door.offset} width={door.width} height={door.height} look={THEATER_VEIL} lineColor="#ffd9a0" />
      ))}
    </group>
  );
}
