import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useMuseum } from '../../../state/store';
import { WORLD } from '../../../world/world';
import { canvasLevel, spotFor, spotGain } from '../../PaintingLights';
import type { VeilLook } from '../../ThresholdVeil';
import { LightDoor } from '../NightTheme';
import type { ThemeProps } from '../types';
import { loadTheater, type Layer, type TheaterAssets } from './assets';
import { Beams, type BeamSpec } from './Beams';
import { CUES, cueAt, THEATER_PAINTINGS, type CueId } from './cues';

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
  house: { color: '#ffd0a0', k: 1.7 },
  stage: { color: '#ffd4a6', k: 1.55 },
  // The dark above is cool: shadows go a little blue-grey against the candles' amber.
  fill: { color: '#4c5c82', k: 0.2 },
};
/** The full levels; the lighting cues scale house and stage from these. */
const BAKE_FULL = { house: BAKE.house.k, stage: BAKE.stage.k };

/** Shared by every baked material: each layer's colour x strength x pi (see bakedMaterial). */
const UNIFORMS = {
  uBakeHouse: { value: new THREE.Vector3() },
  uBakeStage: { value: new THREE.Vector3() },
  uBakeFill: { value: new THREE.Vector3() },
  uGlint: { value: [] as THREE.Vector4[] },
};

/**
 * Glints on the gilt: the bake has no highlights, so the candles' own sparkle on carved gold is
 * added live from a few points (each chandelier, each sconce, the two runs of footlights, each pole
 * of wing lights), weighted by their layer's strength.
 */
const GLINTS: { at: THREE.Vector3; w: number; layer: Layer }[] = [];
const MAX_GLINTS = 32;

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
  // (Called every frame by the lighting cues: the glints are updated in place.)
  const gl = UNIFORMS.uGlint.value;
  for (let i = 0; i < MAX_GLINTS; i++) {
    const g = GLINTS[i];
    gl[i] ??= new THREE.Vector4();
    if (g) gl[i].set(g.at.x, g.at.y, g.at.z, g.w * BAKE[g.layer].k);
    else gl[i].set(0, -1000, 0, 0);
  }
}

/** Where the glints come from, in world space (the room's frame applied). */
function setGlints(meta: TheaterAssets['meta'], toWorld: THREE.Matrix4) {
  GLINTS.length = 0;
  const v = (p: number[]) => new THREE.Vector3(p[0], p[1], p[2]).applyMatrix4(toWorld);
  for (const c of meta.chandeliers) GLINTS.push({ at: v([c[0], c[1] + 0.15, c[2]]), w: 110, layer: 'house' });
  const near = (p: number[]) => meta.chandeliers.some((c) => Math.hypot(p[0] - c[0], p[2] - c[2]) < 1.2);
  for (const f of meta.flames.house) if (!near(f)) GLINTS.push({ at: v(f), w: 5, layer: 'house' });
  // Stage: group the flames into runs a metre or so long (footlights either side, each pole of wing lights).
  const groups: number[][][] = [];
  for (const f of meta.flames.stage) {
    const g = groups.find((gr) => Math.hypot(gr[0][0] - f[0], gr[0][2] - f[2]) < (f[1] < 0.5 ? 3 : 0.5));
    if (g) g.push(f);
    else groups.push([f]);
  }
  for (const g of groups) {
    const c = g.reduce((a, f) => [a[0] + f[0] / g.length, a[1] + f[1] / g.length, a[2] + f[2] / g.length], [0, 0, 0]);
    GLINTS.push({ at: v(c), w: 6 * g.length, layer: 'stage' });
  }
  GLINTS.splice(MAX_GLINTS);
}

/** Live state of the lighting, for ?debug (window.__theater): the cue, and a cue to hold instead. */
const DEBUG: { BAKE: typeof BAKE; apply: () => void; cue: CueId; force: CueId | null } = { BAKE, apply: setBake, cue: 'house', force: null };
if (typeof window !== 'undefined' && new URLSearchParams(location.search).has('debug'))
  (window as unknown as { __theater: unknown }).__theater = DEBUG;

const BAKE_MIX = 'mat3( uBakeHouse, uBakeStage, uBakeFill )';

/** A tight highlight from each glint point, tinted by the gold, falling off with distance. */
const GLINT_GLSL = `
#ifdef GLINTS
  {
    vec3 gv = normalize( vViewPosition );
    vec3 glint = vec3( 0.0 );
    for ( int i = 0; i < GLINTS; i ++ ) {
      vec4 g = uGlint[ i ];
      vec3 ld = ( viewMatrix * vec4( g.xyz, 1.0 ) ).xyz + vViewPosition;
      float d2 = dot( ld, ld );
      vec3 l = ld * inversesqrt( d2 );
      float nl = max( dot( normal, l ), 0.0 );
      float sp = pow( max( dot( normal, normalize( l + gv ) ), 0.0 ), 48.0 );
      glint += vec3( g.w * sp * nl / ( 1.0 + d2 ) );
    }
    reflectedLight.directSpecular += glint * diffuseColor.rgb * vec3( 1.0, 0.86, 0.66 );
  }
#endif
`;

/**
 * A standard material lit by the bake: lm reads the atlas (one layer per channel) in place of
 * three's lightmap; vc reads the same from its vertex colours (sRGB-encoded, decoded here).
 * Live lights (the painting lights) add on top as usual.
 */
function bakedMaterial(kind: 'lm' | 'vc', params: THREE.MeshStandardMaterialParameters, lightMap: THREE.Texture, envScale = 0, sheen = 0): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ ...params, ...(kind === 'lm' ? { lightMap, lightMapIntensity: 1 } : {}) });
  if (sheen) m.defines = { ...m.defines, BAKE_SHEEN: sheen.toFixed(3) };
  m.userData.envScale = envScale;
  if (sheen) m.defines = { ...m.defines, GLINTS: MAX_GLINTS };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, UNIFORMS);
    const decl = `uniform vec3 uBakeHouse;\nuniform vec3 uBakeStage;\nuniform vec3 uBakeFill;\nuniform vec4 uGlint[ ${MAX_GLINTS} ];\n`;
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
      // Gilt: the baked light also comes back as a soft, gold-tinted sheen (reflected candlelight).
      shader.fragmentShader = decl + 'varying vec3 vBakeLight;\n' + shader.fragmentShader.replace(
        '#include <lights_fragment_maps>',
        `#include <lights_fragment_maps>\n  irradiance += ${BAKE_MIX} * vBakeLight;\n#ifdef BAKE_SHEEN\n  radiance += ${BAKE_MIX} * vBakeLight * BAKE_SHEEN;\n#endif\n${GLINT_GLSL}`,
      );
    }
  };
  m.customProgramCacheKey = () => `theater-${kind}-${sheen}`;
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
        ? { map: tiling('european_walnut_veneer_04', 'diff', 0.7), normalMap: tiling('european_walnut_veneer_04', 'nor_gl', 0.7), normalScale: new THREE.Vector2(0.4, 0.4), color: '#6b635c', roughness: 0.48 }
        : { color: '#46321f', roughness: 0.48 },
      lightMap,
      0.15,
    );
  const lacquer = (kind: 'lm' | 'vc') =>
    bakedMaterial(kind, kind === 'lm' ? { map: tiling('european_walnut_veneer_04', 'diff', 0.5), color: '#2a2522', roughness: 0.55 } : { color: '#120d0b', roughness: 0.5 }, lightMap, 0.25);
  const out: Record<string, THREE.MeshStandardMaterial> = {
    'lm:wood': wood('lm'),
    'vc:wood': wood('vc'),
    'lm:lacquer': lacquer('lm'),
    'vc:lacquer': lacquer('vc'),
    'lm:boards': bakedMaterial('lm', { map: tiling('weathered_planks', 'diff', 0.45), normalMap: tiling('weathered_planks', 'nor_gl', 0.45), color: '#7a716a', roughness: 0.68 }, lightMap, 0.1),
    'vc:gilt': bakedMaterial('vc', { color: '#8a6a3c', metalness: 0.9, roughness: 0.38 }, lightMap, 1.0, 0.35),
    'lm:velvet': bakedMaterial('lm', { color: '#0b0908', roughness: 1 }, lightMap, 0),
    'vc:drape': bakedMaterial('vc', { color: '#4a1410', roughness: 0.85 }, lightMap, 0),
    'lm:canvas': bakedMaterial('lm', { color: '#3a3129', roughness: 0.95 }, lightMap, 0),
    'lm:scenery': bakedMaterial('lm', { map: scenery, roughness: 0.9 }, lightMap, 0),
    'vc:wax': bakedMaterial('vc', { color: '#efe3c8', roughness: 0.6, emissive: '#ffcf8a', emissiveIntensity: 0.06 }, lightMap, 0),
    'vc:iron': bakedMaterial('vc', { color: '#151312', metalness: 0.5, roughness: 0.6 }, lightMap, 0.3),
  };
  return out;
}

/** The Blender theatre: every mesh with its material, the baked light applied. */
function Built({ assets }: { assets: TheaterAssets }) {
  const { scene, lightMap, scenery, meta } = assets;
  const mats = useMemo(() => materials(lightMap, scenery), [lightMap, scenery]);
  const placed = useRef(false);
  // Once the theatre stands in the world, the glints' points follow it there.
  useFrame(() => {
    if (placed.current || !group.parent) return;
    group.updateWorldMatrix(true, false);
    setGlints(meta, group.matrixWorld);
    setBake();
    placed.current = true;
  });
  const group = useMemo(() => {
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
  }, [scene, lightMap, scenery, meta, mats]);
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

let FLAME_TEX: THREE.Texture | null = null;
let HALO_TEX: THREE.Texture | null = null;

/**
 * Every candle's flame: a small bright teardrop and a faint halo, flickering a little. level (read
 * each frame) shutters the whole group for the lighting cues; flicker, when given, makes each flame's
 * brightness follow its light's own flicker.
 */
function Flames({ points, level, size = 1, halo = 1 }: { points: [number, number, number][]; level: () => number; size?: number; halo?: number }) {
  const { flames, phases, flameMat, haloMat } = useMemo(() => {
    FLAME_TEX ??= flameTexture();
    HALO_TEX ??= haloTexture();
    const flameMat = new THREE.SpriteMaterial({ map: FLAME_TEX, color: new THREE.Color(2.4, 2.0, 1.5), blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const haloMat = new THREE.SpriteMaterial({ map: HALO_TEX, color: new THREE.Color(1, 0.8, 0.6), blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const g = new THREE.Group();
    const phases: { f: THREE.Sprite; h: THREE.Sprite; p: number }[] = [];
    points.forEach(([x, y, z], i) => {
      const f = new THREE.Sprite(flameMat);
      f.position.set(x, y, z);
      f.scale.set(0.03 * size, 0.06 * size, 1);
      const h = new THREE.Sprite(haloMat);
      h.position.set(x, y - 0.005, z);
      h.scale.set(0.32 * halo, 0.32 * halo, 1);
      g.add(f, h);
      phases.push({ f, h, p: i * 1.37 });
    });
    return { flames: g, phases, flameMat, haloMat };
  }, [points, size, halo]);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const l = level();
    flames.visible = l > 0.01;
    // A shuttered candle: the flame shrinks to an ember before it goes, the halo fades first.
    flameMat.color.setRGB(2.4, 2.0, 1.5).multiplyScalar(Math.min(1, 0.25 + l));
    flameMat.opacity = Math.min(1, l * 3);
    haloMat.opacity = Math.min(1, l);
    for (const { f, h, p } of phases) {
      const k = 1 + 0.08 * Math.sin(t * 9.1 + p) + 0.05 * Math.sin(t * 15.3 + p * 2.1);
      f.scale.set(0.03 * size * (2 - k), 0.06 * size * k, 1);
      h.scale.setScalar(0.32 * halo * (0.96 + 0.04 * k));
    }
  });
  return <primitive object={flames} />;
}

/** A candle's flicker: a slow sway and a quicker shiver, about ±12 %. */
export function flicker(t: number, phase = 0): number {
  return 1 + 0.06 * Math.sin(t * 7.3 + phase) + 0.035 * Math.sin(t * 13.1 + phase * 1.7) + 0.025 * Math.sin(t * 23.9 + phase * 0.6);
}

/** The painting candles' lights flicker; their ids and a phase each. */
const CANDLE_PHASE: Record<string, number> = { 'judith-maidservant': 0.4, 'penitent-magdalen': 2.3 };

/** Current level of each part of the light, eased toward the cue's. */
const LEVEL = { house: 1, stage: 1, works: Object.fromEntries(THEATER_PAINTINGS.map((id) => [id, CUES.house.works[id] ?? 0])) as Record<string, number> };

/**
 * Picks the cue from where the visitor stands and eases every light toward it: the baked house and
 * stage light, the flames, each painting's own light (with the candles' flicker).
 */
function useCues(group: React.RefObject<THREE.Group | null>) {
  const inv = useMemo(() => new THREE.Matrix4(), []);
  const local = useMemo(() => new THREE.Vector3(), []);
  const look = useMemo(() => new THREE.Vector3(), []);
  const pending = useRef<{ cue: CueId; since: number }>({ cue: 'house', since: 0 });
  useFrame(({ camera, clock }, delta) => {
    const g = group.current;
    if (!g) return;
    let cue: CueId = 'house';
    if (useMuseum.getState().currentRoomId === 'theater') {
      inv.copy(g.matrixWorld).invert();
      local.copy(camera.position).applyMatrix4(inv);
      camera.getWorldDirection(look).transformDirection(inv);
      cue = DEBUG.force ?? cueAt(local.x, local.z, look.x, DEBUG.cue);
    }
    // A new cue is taken only once it has held for a moment: lingering on the line between two bays,
    // or glancing across the stage, does not start the lights swapping back and forth.
    if (cue !== DEBUG.cue && !DEBUG.force) {
      if (pending.current.cue !== cue) pending.current = { cue, since: clock.elapsedTime };
      if (clock.elapsedTime - pending.current.since < 0.45) cue = DEBUG.cue;
    }
    DEBUG.cue = cue;
    const c = CUES[cue];
    // Going down is quicker than coming up, as a cue would be run: the old scene darkens, the new one grows.
    const ease = (cur: number, to: number) => cur + (to - cur) * (1 - Math.exp(-delta * (to < cur ? 2.6 : 1.5)));
    LEVEL.house = ease(LEVEL.house, c.house);
    LEVEL.stage = ease(LEVEL.stage, c.stage);
    BAKE.house.k = BAKE_FULL.house * LEVEL.house;
    BAKE.stage.k = BAKE_FULL.stage * LEVEL.stage;
    setBake();
    const t = clock.elapsedTime;
    for (const id of THEATER_PAINTINGS) {
      LEVEL.works[id] = ease(LEVEL.works[id], c.works[id] ?? 0);
      const f = id in CANDLE_PHASE ? flicker(t, CANDLE_PHASE[id]) : 1;
      spotGain.set(id, LEVEL.works[id] * f);
      // (the candlelit canvases breathe with their candle, less)
      canvasLevel.set(id, LEVEL.works[id] * (1 + (f - 1) * 0.4));
    }
  });
}

/** Room-local copy of a world point. */
function toLocal(v: THREE.Vector3, placement: { position: readonly [number, number]; rotation: number }): THREE.Vector3 {
  return v.clone().sub(new THREE.Vector3(placement.position[0], 0, placement.position[1])).applyAxisAngle(new THREE.Vector3(0, 1, 0), -placement.rotation);
}

/** Which paintings' lights show as shafts in the smoke, and how strongly. */
// (Not the Meninas: daylight through a window is broad and soft; its shaft hung in the air like a searchlight.)
const BEAMS: Record<string, number> = { 'calling-st-matthew': 0.08, 'night-watch': 0.04 };

export function TheaterTheme({ room }: ThemeProps) {
  const { placement, def } = room;
  const [assets, setAssets] = useState<TheaterAssets | null>(null);
  const alive = useRef(true);
  const group = useRef<THREE.Group>(null);
  useEffect(() => {
    alive.current = true;
    loadTheater().then((a) => alive.current && setAssets(a), (e) => console.error('[theater]', e));
    return () => {
      alive.current = false;
    };
  }, []);
  useCues(group);
  const pt = (f: number[]) => [f[0], f[1], f[2]] as [number, number, number];
  const house = useMemo(() => (assets ? assets.meta.flames.house.map(pt) : []), [assets]);
  const stage = useMemo(() => (assets ? assets.meta.flames.stage.map(pt) : []), [assets]);
  const candles = useMemo(() => (assets ? Object.entries(assets.meta.paintingCandles ?? {}).map(([id, f]) => ({ id, at: [pt(f)] })) : []), [assets]);
  // The candles' lights are set by hand in the theme entry (spot.custom): check they still sit on the
  // flames the model put there.
  useEffect(() => {
    if (!assets?.meta.paintingCandles) return;
    for (const p of WORLD.paintings) {
      const f = assets.meta.paintingCandles[p.painting.id];
      if (!f) continue;
      const at = toLocal(spotFor(p).position, placement);
      if (at.distanceTo(new THREE.Vector3(f[0], f[1], f[2])) > 0.02) console.warn(`[theater] ${p.painting.id}: candle light at ${at.toArray().map((v) => v.toFixed(3))}, flame at ${f}`);
    }
  }, [assets, placement]);
  const beams = useMemo<BeamSpec[]>(
    () =>
      WORLD.paintings
        .filter((p) => p.roomId === def.id && p.painting.id in BEAMS)
        .map((p) => {
          const s = spotFor(p);
          const from = toLocal(s.position, placement);
          const to = toLocal(s.target, placement);
          const id = p.painting.id;
          return { from, to, radius: Math.tan(s.angle) * s.position.distanceTo(s.target) * 0.75, color: s.color, strength: BEAMS[id], level: () => LEVEL.works[id] ?? 0 };
        }),
    [def.id, placement],
  );
  return (
    <group ref={group} position={[placement.position[0], 0, placement.position[1]]} rotation-y={placement.rotation}>
      {assets && <Built assets={assets} />}
      {assets && <Flames points={house} level={() => LEVEL.house} />}
      {/* The wing and foot lights are shuttered outright for a bay's scene: a flame left burning there, its light gone, looked false. */}
      {assets && <Flames points={stage} level={() => Math.max(0, (LEVEL.stage - 0.16) / 0.84)} />}
      {candles.map((c) => (
        <Flames key={c.id} points={c.at} size={1.25} halo={0.45} level={() => Math.min(1, LEVEL.works[c.id] * 1.5)} />
      ))}
      <Beams beams={beams} />
      {def.doorways.map((door, i) => (
        <LightDoor key={i} roomId={def.id} wall={room.walls[door.wall]} offset={door.offset} width={door.width} height={door.height} look={THEATER_VEIL} lineColor="#ffd9a0" />
      ))}
    </group>
  );
}
