import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { ambience } from '../../../audio/ambience';
import { useMuseum } from '../../../state/store';
import { WORLD } from '../../../world/world';
import { canvasLevel, spotFor, spotGain } from '../../PaintingLights';
import type { VeilLook } from '../../ThresholdVeil';
import { LightDoor } from '../NightTheme';
import type { ThemeProps } from '../types';
import { loadTheater, type Layer, type TheaterAssets, type TheaterMeta } from './assets';
import { Beams, type BeamSpec } from './Beams';
import { CUES, cueAt, NIGHT_WATCH, THEATER_PAINTINGS, type CueId } from './cues';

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
  /** World to the room's own frame (meta.json's coordinates). */
  uRoomInv: { value: new THREE.Matrix4() },
  // The light of the house through the door at the top of the corridor (see doorLight in LIVE_GLSL).
  uDoorC: { value: new THREE.Vector2() },
  /** Each leaf's hinge (xy) and free edge (zw), west and east. */
  uDoorW: { value: new THREE.Vector4() },
  uDoorE: { value: new THREE.Vector4() },
  uDoorN: { value: new THREE.Vector2() },
  uDoorY: { value: new THREE.Vector2() },
  uDoorCol: { value: new THREE.Vector3() },
  /** The border lights' wash on the stage floor, colour x strength. */
  uWash: { value: new THREE.Vector3() },
  // The Night Watch's own glow on the boards and flats before it, as the house goes dark.
  uGlow: { value: new THREE.Vector3() },
  // The house's glow on the door's leaves as they swing open into it.
  uLeaf: { value: new THREE.Vector3() },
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

const LIVE_DECL = `
uniform mat4 uRoomInv;
uniform vec2 uDoorC;
uniform vec4 uDoorW;
uniform vec4 uDoorE;
uniform vec2 uDoorN;
uniform vec2 uDoorY;
uniform vec3 uDoorCol;
uniform vec3 uWash;
uniform vec3 uGlow;
uniform vec3 uLeaf;
varying vec3 vRoom;
`;

/**
 * Light added live on top of the bake, in the room's frame (p, n):
 *
 * doorLight  the house's light through the double door at the top of the corridor. From p, the house
 *            shows through a window between the two leaves: on each side, whichever of the leaf's free
 *            edge and its hinge's jamb closes it first (uDoorW, uDoorE; angles measured from the
 *            middle, uDoorC, where the leaves meet, positive toward the west); p is lit by the house's
 *            glow over that window's angle, between sill and head (uDoorY). With one leaf at a crack
 *            the window is open only from a narrow fan of places: a thin wedge of light across the
 *            corridor; wide open, the doorway's whole pool.
 * wash       the border lights' pool on the stage floor between the wings (boards only).
 * scenery    the painted flats lit from their onstage edges and from below, as the wing lights and
 *            footlights would, not evenly like a print.
 */
const LIVE_GLSL = `
  {
    vec3 nR = normalize( mat3( uRoomInv ) * ( vec4( normal, 0.0 ) * viewMatrix ).xyz );
    vec3 p = vRoom;
    if ( uDoorCol.r > 0.0 && dot( p.xz - uDoorC, uDoorN ) > 0.0 ) {
      vec2 vC = uDoorC - p.xz;
      #define ANG( q ) atan( vC.y * ( q ).x - vC.x * ( q ).y, dot( vC, q ) )
      float aWe = ANG( uDoorW.zw - p.xz );
      float aWh = ANG( uDoorW.xy - p.xz );
      float aEe = ANG( uDoorE.zw - p.xz );
      float aEh = ANG( uDoorE.xy - p.xz );
      float left = min( aWe, aWh );
      float right = max( aEe, aEh );
      float w = left - right;
      if ( w > 0.0 ) {
        float r = max( length( vC ), 0.05 );
        float v = atan( uDoorY.y - p.y, r ) - atan( uDoorY.x - p.y, r );
        float mid = 0.5 * ( left + right );
        vec2 d2 = vec2( vC.x * cos( mid ) + vC.y * sin( mid ), -vC.x * sin( mid ) + vC.y * cos( mid ) ) / max( length( vC ), 1e-4 );
        vec3 L = normalize( vec3( d2.x * r, 0.5 * ( uDoorY.x + uDoorY.y ) - p.y, d2.y * r ) );
        // (a crack's thin wedge is lifted a little: a sliver of light in the dark reads brighter than it is)
        irradiance += uDoorCol * ( pow( w, 0.75 ) * max( v, 0.0 ) * max( dot( nR, L ), 0.0 ) );
      }
    }
    if ( uGlow.r > 0.0 ) {
      // (a soft source the size of the canvas: its middle, set a little out from the back wall)
      vec3 q = vec3( 3.0, 2.3, -46.2 ) - p;
      float d2 = dot( q, q );
      vec3 L = q * inversesqrt( d2 );
      irradiance += uGlow * ( max( dot( nR, L ), 0.0 ) * max( -L.z, 0.0 ) / ( 1.0 + 0.1 * d2 ) );
    }
#ifdef LEAF
    irradiance += uLeaf * ( 0.55 + 0.45 * abs( nR.z ) );
#endif
#ifdef WASH
    {
      float across = exp( -pow( ( p.x - 3.0 ) / 3.4, 2.0 ) );
      float along = smoothstep( -27.0, -29.5, p.z ) * ( 1.0 - 0.6 * smoothstep( -36.0, -45.0, p.z ) );
      irradiance += uWash * ( across * along * step( p.y, 0.3 ) * max( nR.y, 0.0 ) );
    }
#endif
#ifdef SCENERY
    {
      float d = abs( p.x - 3.0 );
      float edge = mix( 1.35, 0.45, smoothstep( 5.0, 8.0, d ) );
      float low = mix( 1.15, 0.5, smoothstep( 0.5, 6.0, p.y ) );
      irradiance *= edge * low;
    }
#endif
  }
`;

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
function bakedMaterial(kind: 'lm' | 'vc', params: THREE.MeshStandardMaterialParameters, lightMap: THREE.Texture, envScale = 0, sheen = 0, live?: 'WASH' | 'SCENERY' | 'LEAF'): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ ...params, ...(kind === 'lm' ? { lightMap, lightMapIntensity: 1 } : {}) });
  if (live) m.defines = { ...m.defines, [live]: '' };
  if (sheen) m.defines = { ...m.defines, BAKE_SHEEN: sheen.toFixed(3) };
  m.userData.envScale = envScale;
  if (sheen) m.defines = { ...m.defines, GLINTS: MAX_GLINTS };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, UNIFORMS);
    const decl = `uniform vec3 uBakeHouse;\nuniform vec3 uBakeStage;\nuniform vec3 uBakeFill;\nuniform vec4 uGlint[ ${MAX_GLINTS} ];\n${LIVE_DECL}`;
    shader.vertexShader = 'uniform mat4 uRoomInv;\nvarying vec3 vRoom;\n' + shader.vertexShader.replace(
      '#include <project_vertex>',
      '#include <project_vertex>\n  vRoom = ( uRoomInv * modelMatrix * vec4( transformed, 1.0 ) ).xyz;',
    );
    if (kind === 'lm') {
      shader.fragmentShader = decl + shader.fragmentShader.replace(
        '#include <lights_fragment_maps>',
        THREE.ShaderChunk.lights_fragment_maps.replace('vec3 lightMapIrradiance = lightMapTexel.rgb * lightMapIntensity;', `vec3 lightMapIrradiance = ${BAKE_MIX} * lightMapTexel.rgb;`) + LIVE_GLSL,
      );
    } else {
      shader.vertexShader = 'attribute vec4 bakeLight;\nvarying vec3 vBakeLight;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n  vBakeLight = mix( bakeLight.rgb / 12.92, pow( ( bakeLight.rgb + 0.055 ) / 1.055, vec3( 2.4 ) ), step( 0.04045, bakeLight.rgb ) );',
      );
      // Gilt: the baked light also comes back as a soft, gold-tinted sheen (reflected candlelight).
      shader.fragmentShader = decl + 'varying vec3 vBakeLight;\n' + shader.fragmentShader.replace(
        '#include <lights_fragment_maps>',
        `#include <lights_fragment_maps>\n  irradiance += ${BAKE_MIX} * vBakeLight;\n${LIVE_GLSL}\n#ifdef BAKE_SHEEN\n  radiance += ${BAKE_MIX} * vBakeLight * BAKE_SHEEN;\n#endif\n${GLINT_GLSL}`,
      );
    }
  };
  m.customProgramCacheKey = () => `theater-${kind}-${sheen}-${live ?? ''}`;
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
    // The door's leaves: baked standing shut, they pick up the house's glow as they swing into it.
    'vc:wood:leaf': bakedMaterial('vc', { color: '#46321f', roughness: 0.48 }, lightMap, 0.15, 0, 'LEAF'),
    'lm:lacquer': lacquer('lm'),
    'vc:lacquer': lacquer('vc'),
    'lm:boards': bakedMaterial('lm', { map: tiling('weathered_planks', 'diff', 0.45), normalMap: tiling('weathered_planks', 'nor_gl', 0.45), color: '#7a716a', roughness: 0.68 }, lightMap, 0.1, 0, 'WASH'),
    'vc:gilt': bakedMaterial('vc', { color: '#8a6a3c', metalness: 0.9, roughness: 0.38 }, lightMap, 1.0, 0.35),
    'lm:velvet': bakedMaterial('lm', { color: '#0b0908', roughness: 1 }, lightMap, 0),
    'vc:drape': bakedMaterial('vc', { color: '#4a1410', roughness: 0.85 }, lightMap, 0),
    'lm:canvas': bakedMaterial('lm', { color: '#3a3129', roughness: 0.95 }, lightMap, 0),
    'lm:scenery': bakedMaterial('lm', { map: scenery, roughness: 0.9 }, lightMap, 0, 0, 'SCENERY'),
    'vc:wax': bakedMaterial('vc', { color: '#efe3c8', roughness: 0.6, emissive: '#ffcf8a', emissiveIntensity: 0.06 }, lightMap, 0),
    'vc:iron': bakedMaterial('vc', { color: '#151312', metalness: 0.5, roughness: 0.6 }, lightMap, 0.3),
  };
  return out;
}

/** The leaves of the door at the top of the corridor, each on its hinge, as Built hands them to the door's logic. */
export interface DoorLeaves {
  pivots: Record<string, THREE.Group>;
  meta: NonNullable<TheaterMeta['door']>;
}

/** The Blender theatre: every mesh with its material, the baked light applied; the door's leaf on its hinge. */
function Built({ assets, onDoor }: { assets: TheaterAssets; onDoor: (d: DoorLeaves | null) => void }) {
  const { scene, lightMap, scenery, meta } = assets;
  const mats = useMemo(() => materials(lightMap, scenery), [lightMap, scenery]);
  const placed = useRef(false);
  // Once the theatre stands in the world, the glints' points and the room's frame follow it there.
  useFrame(() => {
    if (placed.current || !group.parent) return;
    group.updateWorldMatrix(true, false);
    setGlints(meta, group.matrixWorld);
    UNIFORMS.uRoomInv.value.copy(group.matrixWorld).invert();
    setBake();
    placed.current = true;
  });
  const { group, door } = useMemo(() => {
    const g = new THREE.Group();
    const pivots: Record<string, THREE.Group> = {};
    for (const leaf of meta.door?.leaves ?? []) {
      const pivot = new THREE.Group();
      pivot.position.set(leaf.hinge[0], 0, leaf.hinge[2]);
      g.add(pivot);
      pivots[leaf.part] = pivot;
    }
    scene.updateMatrixWorld(true);
    scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      // (three's loader drops the ':' from node names: 'vc:gilt' arrives as 'vcgilt'.)
      const { mode, mat, part } = mesh.userData as { mode: 'lm' | 'vc'; mat: string; part?: string };
      const m = mesh.clone();
      m.matrix.copy(mesh.matrixWorld);
      m.matrixAutoUpdate = false;
      const geo = m.geometry.clone();
      if (mode === 'vc') {
        geo.setAttribute('bakeLight', geo.getAttribute('color'));
        geo.deleteAttribute('color');
      }
      m.geometry = geo;
      m.material = (part && mats[`${mode}:${mat}:leaf`]) || (mats[`${mode}:${mat}`] ?? mats['vc:wood']);
      m.receiveShadow = false;
      m.castShadow = false;
      const pivot = part ? pivots[part] : undefined;
      if (pivot) {
        // Hung from its hinge: the pivot turns it.
        m.matrix.premultiply(new THREE.Matrix4().makeTranslation(-pivot.position.x, 0, -pivot.position.z));
        pivot.add(m);
      } else g.add(m);
    });
    return { group: g, door: meta.door?.leaves.length ? { pivots, meta: meta.door } : null };
  }, [scene, lightMap, scenery, meta, mats]);
  useEffect(() => {
    onDoor(door);
    (window as unknown as { __theaterReady?: boolean }).__theaterReady = true;
    return () => onDoor(null);
  }, [group, door, onDoor]);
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
function Flames({ points, level, each, size = 1, halo = 1 }: { points: [number, number, number][]; level: () => number; /** Each flame's own level, 0 (out) … 1, by index. */ each?: Float32Array; size?: number; halo?: number }) {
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
    phases.forEach(({ f, h, p }, i) => {
      const k = 1 + 0.08 * Math.sin(t * 9.1 + p) + 0.05 * Math.sin(t * 15.3 + p * 2.1);
      // Going out, a flame sinks to a bead of ember before it is gone; its halo goes first.
      const e = each ? each[i] : 1;
      f.visible = e > 0.01;
      h.visible = e > 0.3;
      f.scale.set(0.03 * size * (2 - k) * Math.min(1, 0.45 + e), 0.06 * size * k * e, 1);
      h.scale.setScalar(0.32 * halo * (0.96 + 0.04 * k) * Math.max(0, (e - 0.3) / 0.7));
    });
  });
  return <primitive object={flames} />;
}

/** A candle's flicker: a slow sway and a quicker shiver, about ±12 %. */
export function flicker(t: number, phase = 0): number {
  return 1 + 0.06 * Math.sin(t * 7.3 + phase) + 0.035 * Math.sin(t * 13.1 + phase * 1.7) + 0.025 * Math.sin(t * 23.9 + phase * 0.6);
}

/** The painting candles' lights flicker; their ids and a phase each. */
const CANDLE_PHASE: Record<string, number> = { 'judith-maidservant': 0.4, 'penitent-magdalen': 2.3 };

// ---- the house going dark at the Night Watch ----------------------------------------------------

/**
 * When the visitor reaches the Night Watch the house's candles go out one by one, from the back of
 * the house toward the stage, a chandelier's candles one after another, until only the painting is
 * in the light (and one sconce by the door the visitor came in by, to find the way out). Walking
 * away, they come back on in the reverse order, quicker.
 */
interface CandleOut {
  /** Seconds after the visitor reaches the Night Watch at which each house flame starts to go out. */
  at: Float32Array;
  /** Each flame's weight in the baked house light. */
  w: Float32Array;
  /** Each flame's level now, 0 (out) … 1; read by the flames. */
  lit: Float32Array;
  /** Units (a sconce, or a chandelier's candles) in the order they go out: first flame, pan, distance. */
  units: { first: number; pan: number; far: number; out: boolean }[];
  /** The same for the stage's lights (footlights, wing lights), which go out after the house's. */
  stage: { at: Float32Array; w: Float32Array; lit: Float32Array };
  /** When the last goes out. */
  end: number;
}

/** The Night Watch's glow at full (uGlow). */
const GLOW = 5;
const SNUFF = { start: 1.6, sconce: 0.42, candle: 0.11, fade: 0.45, relight: 2.6, stage: 0.34 };

function candleOut(meta: TheaterMeta): CandleOut {
  const flames = meta.flames.house;
  const n = flames.length;
  const at = new Float32Array(n).fill(Infinity);
  const w = Float32Array.from(flames, (f) => f[3] ?? 1);
  const owner = flames.map((f) => meta.chandeliers.findIndex((c) => Math.hypot(f[0] - c[0], f[2] - c[2]) < 1.2));
  const groups: number[][] = [];
  meta.chandeliers.forEach((_, c) => groups.push(owner.flatMap((o, i) => (o === c ? [i] : []))));
  owner.forEach((o, i) => o < 0 && groups.push([i]));
  const centre = (g: number[]) => g.reduce((a, i) => [a[0] + flames[i][0] / g.length, a[1] + flames[i][2] / g.length], [0, 0]);
  // From the stage's front, the farthest first; the sconce nearest the corridor's door stays lit.
  const STAGE_FRONT = [3, -27];
  const dist = (g: number[]) => Math.hypot(centre(g)[0] - STAGE_FRONT[0], centre(g)[1] - STAGE_FRONT[1]);
  const door = meta.door ? [meta.door.shut[0], meta.door.shut[2]] : [0, -6];
  const sconces = groups.filter((g) => g.length === 1);
  const keep = sconces.reduce((b, g) => (Math.hypot(centre(g)[0] - door[0], centre(g)[1] - door[1]) < Math.hypot(centre(b)[0] - door[0], centre(b)[1] - door[1]) ? g : b), sconces[0]);
  const order = groups.filter((g) => g !== keep).sort((a, b) => dist(b) - dist(a));
  let t = SNUFF.start;
  const units: CandleOut['units'] = [];
  for (const g of order) {
    // A chandelier's candles round it in turn.
    g.forEach((i, k) => (at[i] = t + k * SNUFF.candle));
    const c = centre(g);
    units.push({ first: g[0], pan: Math.max(-1, Math.min(1, (c[0] - 3) / 9)), far: dist(g), out: false });
    t += (g.length - 1) * SNUFF.candle + (g.length > 1 ? 0.6 : SNUFF.sconce);
  }
  // Then the stage's, from the footlights back along the wings toward the visitor: the last ones
  // out are those either side of them, and the painting is left alone.
  const sf = meta.flames.stage;
  const sAt = new Float32Array(sf.length).fill(Infinity);
  const sOrder = sf.map((_, i) => i).sort((a, b) => sf[b][2] - sf[a][2] || sf[a][1] - sf[b][1]);
  t += 0.4;
  for (const i of sOrder) {
    sAt[i] = t;
    if (sf[i][1] > 1) units.push({ first: -1 - i, pan: Math.max(-1, Math.min(1, (sf[i][0] - 3) / 6)), far: 4, out: false });
    t += SNUFF.stage;
  }
  const stage = { at: sAt, w: Float32Array.from(sf, (f) => f[3] ?? 1), lit: new Float32Array(sf.length).fill(1) };
  return { at, w, lit: new Float32Array(n).fill(1), units, stage, end: t + SNUFF.fade };
}

// ---- the door at the top of the corridor ----------------------------------------------------------

/**
 * The double door: shut while the visitor climbs the corridor, the east leaf a crack open and the
 * house's light through it in the dark; close to it, both leaves swing wide (a slow push on old
 * hinges, the west a moment after the east) back against the reveals, and the stage appears straight
 * ahead. Leaving, once the visitor is well down the corridor, they swing shut behind them.
 */
const DOOR = { crack: { 'door-e': 13, 'door-w': 0 } as Record<string, number>, lag: { 'door-e': 0, 'door-w': 0.18 } as Record<string, number>, wide: 88, open: 2.4, shut: 3.4, near: 2.6, far: 3.8, light: '#ffc98c', strength: 13, leaf: 0.9 };
/** p: 0 shut … 1 open; dir: where it is going. */
const DOOR_STATE = { p: 0, dir: 0 as -1 | 0 | 1 };

function rot2(x: number, z: number, a: number): [number, number] {
  return [x * Math.cos(a) + z * Math.sin(a), -x * Math.sin(a) + z * Math.cos(a)];
}
/** The door's fixed geometry, from meta.json: the meeting point, the doorway's normal, each leaf's hinge, edge and way of opening. */
function doorFrame(m: NonNullable<TheaterMeta['door']>) {
  const C = [m.shut[0], m.shut[2]];
  const w = m.leaves.find((l) => l.part === 'door-w') ?? m.leaves[0];
  const Pw = [w.hinge[0], w.hinge[2]];
  // The doorway's normal, toward the corridor (whose foot is at the room's origin).
  let N = [-(Pw[1] - C[1]), Pw[0] - C[0]];
  const l = Math.hypot(N[0], N[1]);
  N = [N[0] / l, N[1] / l];
  if ((0 - C[0]) * N[0] + (0 - C[1]) * N[1] < 0) N = [-N[0], -N[1]];
  const leaves = m.leaves.map((leaf) => {
    const P = [leaf.hinge[0], leaf.hinge[2]];
    const E = [leaf.edge[0] - P[0], leaf.edge[2] - P[1]];
    // Which way it turns to open: the way that takes its free edge into the house.
    const [tx, tz] = rot2(E[0], E[1], 0.1);
    const sign = (P[0] + tx - C[0]) * N[0] + (P[1] + tz - C[1]) * N[1] < (P[0] + E[0] - C[0]) * N[0] + (P[1] + E[1] - C[1]) * N[1] ? 1 : -1;
    return { part: leaf.part, P, E, angle: leaf.angle, sign };
  });
  // (the visitor's distance is measured to the middle of the doorway)
  return { C, N, mid: C, leaves, y0: m.shut[1], y1: m.shut[1] + m.height };
}

// ---- the cues ------------------------------------------------------------------------------------

/** Current level of each part of the light, eased toward the cue's. */
const LEVEL = { house: 1, stage: 1, works: Object.fromEntries(THEATER_PAINTINGS.map((id) => [id, CUES.house.works[id] ?? 0])) as Record<string, number> };
/** Seconds the house has been going dark (counts back down as it relights). */
const DARK = { t: 0 };

/**
 * Every frame: picks the cue from where the visitor stands and eases every light toward it (the
 * baked house and stage light, the flames, each painting's own light with the candles' flicker);
 * puts the house candles out at the Night Watch; swings the door; and tells the sound where things are.
 */
function useTheater(group: React.RefObject<THREE.Group | null>, door: DoorLeaves | null, out: CandleOut | null) {
  const inv = useMemo(() => new THREE.Matrix4(), []);
  const local = useMemo(() => new THREE.Vector3(), []);
  const look = useMemo(() => new THREE.Vector3(), []);
  const pending = useRef<{ cue: CueId; since: number }>({ cue: 'house', since: 0 });
  const frame = useMemo(() => (door ? doorFrame(door.meta) : null), [door]);
  const washColor = useMemo(() => new THREE.Color('#ffcf98'), []);
  const glowColor = useMemo(() => new THREE.Color('#e0a565'), []);
  const doorColor = useMemo(() => new THREE.Color(DOOR.light), []);
  useEffect(() => {
    if (!frame) return;
    UNIFORMS.uDoorC.value.set(frame.C[0], frame.C[1]);
    UNIFORMS.uDoorN.value.set(frame.N[0], frame.N[1]);
    UNIFORMS.uDoorY.value.set(frame.y0, frame.y1);
  }, [frame]);
  useFrame(({ camera, clock }, delta) => {
    const g = group.current;
    if (!g) return;
    let cue: CueId = 'house';
    const inside = useMuseum.getState().currentRoomId === 'theater';
    if (inside) {
      inv.copy(g.matrixWorld).invert();
      local.copy(camera.position).applyMatrix4(inv);
      camera.getWorldDirection(look).transformDirection(inv);
      cue = DEBUG.force ?? cueAt(local.x, local.z, look.x, DEBUG.cue);
      ambience.loadTheater();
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

    // The house going dark at the Night Watch, candle by candle; lighting up again behind the visitor.
    let litShare = 1;
    let stageShare = 1;
    if (out) {
      const step = Math.min(delta, 0.5);
      DARK.t = cue === 'nightWatch' ? Math.min(out.end, DARK.t + step) : Math.max(0, DARK.t - step * SNUFF.relight);
      let sum = 0;
      let lit = 0;
      for (let i = 0; i < out.at.length; i++) {
        const k = THREE.MathUtils.clamp((DARK.t - out.at[i]) / SNUFF.fade, 0, 1);
        out.lit[i] = 1 - k * k * (3 - 2 * k);
        sum += out.w[i];
        lit += out.w[i] * out.lit[i];
      }
      litShare = lit / sum;
      sum = 0;
      lit = 0;
      const st = out.stage;
      for (let i = 0; i < st.at.length; i++) {
        const k = THREE.MathUtils.clamp((DARK.t - st.at[i]) / SNUFF.fade, 0, 1);
        st.lit[i] = 1 - k * k * (3 - 2 * k);
        sum += st.w[i];
        lit += st.w[i] * st.lit[i];
      }
      stageShare = lit / sum;
      // Each one out is heard, faintly, somewhere behind (the wing lights, close by).
      for (const u of out.units) {
        const isOut = DARK.t > (u.first < 0 ? st.at[-1 - u.first] : out.at[u.first]);
        if (isOut && !u.out && cue === 'nightWatch') ambience.candleOut(u.pan, u.far);
        u.out = isOut;
      }
    }
    const dark = 1 - 0.6 * litShare - 0.4 * stageShare;
    BAKE.house.k = BAKE_FULL.house * LEVEL.house * (0.03 + 0.97 * litShare);
    BAKE.stage.k = BAKE_FULL.stage * LEVEL.stage * (0.06 + 0.94 * stageShare);
    UNIFORMS.uWash.value.set(washColor.r, washColor.g, washColor.b).multiplyScalar(0.85 * LEVEL.stage * (0.06 + 0.94 * stageShare));
    setBake();
    const nwLevel = LEVEL.works[NIGHT_WATCH] ?? 0;
    UNIFORMS.uGlow.value.set(glowColor.r, glowColor.g, glowColor.b).multiplyScalar(GLOW * nwLevel * (0.15 + 0.85 * dark));
    const t = clock.elapsedTime;
    for (const id of THEATER_PAINTINGS) {
      LEVEL.works[id] = ease(LEVEL.works[id], c.works[id] ?? 0);
      const f = id in CANDLE_PHASE ? flicker(t, CANDLE_PHASE[id]) : 1;
      // As the house goes dark, the Night Watch comes up: at the end it is all there is.
      const swell = id === NIGHT_WATCH && cue === 'nightWatch' ? 0.75 + 1.35 * dark : 1;
      spotGain.set(id, LEVEL.works[id] * f * swell);
      // (the candlelit canvases breathe with their candle, less)
      canvasLevel.set(id, LEVEL.works[id] * (1 + (f - 1) * 0.4) * swell);
    }

    // The door.
    let doorOpen = 1;
    if (frame && door) {
      if (!inside) {
        DOOR_STATE.p = 0;
        DOOR_STATE.dir = 0;
      } else {
        const side = (local.x - frame.mid[0]) * frame.N[0] + (local.z - frame.mid[1]) * frame.N[1];
        const d = Math.hypot(local.x - frame.mid[0], local.z - frame.mid[1]);
        const want = side < 0 || d < DOOR.near ? 1 : d > DOOR.far ? -1 : 0;
        if (want === 1 && DOOR_STATE.p < 1 && DOOR_STATE.dir !== 1) {
          DOOR_STATE.dir = 1;
          ambience.theaterDoor(true);
        } else if (want === -1 && DOOR_STATE.p > 0 && DOOR_STATE.dir !== -1) {
          DOOR_STATE.dir = -1;
          ambience.theaterDoor(false);
        }
        // (real time, not capped: a slow frame must not leave the door half open)
        DOOR_STATE.p = THREE.MathUtils.clamp(DOOR_STATE.p + (DOOR_STATE.dir * Math.min(delta, 0.5)) / (DOOR_STATE.dir > 0 ? DOOR.open : DOOR.shut), 0, 1);
        // Behind the door, the house is heard through it; in the house, open.
        doorOpen = side < 0 ? 1 : DOOR_STATE.p;
      }
      for (const leaf of frame.leaves) {
        // A heavy leaf: slow to start, slowing again as it comes to rest; the west a moment behind the east.
        const lag = DOOR.lag[leaf.part] ?? 0;
        const q = THREE.MathUtils.clamp((DOOR_STATE.p * (1 + lag) - lag), 0, 1);
        const e = q * q * (3 - 2 * q);
        const crack = DOOR.crack[leaf.part] ?? 0;
        const phi = crack + (DOOR.wide - crack) * e;
        // (each modelled standing `angle` degrees open)
        const r = THREE.MathUtils.degToRad(leaf.sign * (phi - leaf.angle));
        door.pivots[leaf.part].rotation.y = r;
        const [ex, ez] = rot2(leaf.E[0], leaf.E[1], r);
        (leaf.part === 'door-w' ? UNIFORMS.uDoorW : UNIFORMS.uDoorE).value.set(leaf.P[0], leaf.P[1], leaf.P[0] + ex, leaf.P[1] + ez);
      }
      const k = (inside ? 1 : 0) * DOOR.strength * LEVEL.house * (0.05 + 0.95 * litShare);
      UNIFORMS.uDoorCol.value.set(doorColor.r * k, doorColor.g * k, doorColor.b * k);
      const lift = DOOR.leaf * LEVEL.house * (0.1 + 0.9 * litShare) * (0.25 + 0.75 * DOOR_STATE.p);
      UNIFORMS.uLeaf.value.set(doorColor.r * lift, doorColor.g * lift, doorColor.b * lift);
    }
    if (inside) ambience.setTheater(doorOpen, Math.max(0, 1 - 1.4 * dark));
  });
}

/** Room-local copy of a world point. */
function toLocal(v: THREE.Vector3, placement: { position: readonly [number, number]; rotation: number }): THREE.Vector3 {
  return v.clone().sub(new THREE.Vector3(placement.position[0], 0, placement.position[1])).applyAxisAngle(new THREE.Vector3(0, 1, 0), -placement.rotation);
}

/** Which paintings' lights show as shafts in the smoke, and how strongly. */
// (Not the Meninas: daylight through a window is broad and soft; its shaft hung in the air like a searchlight.)
const BEAMS: Record<string, number> = { 'calling-st-matthew': 0.08 };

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
  const [door, setDoor] = useState<DoorLeaves | null>(null);
  const out = useMemo(() => (assets ? candleOut(assets.meta) : null), [assets]);
  useTheater(group, door, out);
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
      {assets && <Built assets={assets} onDoor={setDoor} />}
      {assets && <Flames points={house} level={() => LEVEL.house} each={out?.lit} />}
      {/* The wing and foot lights are shuttered outright for a bay's scene: a flame left burning there, its light gone, looked false. */}
      {assets && <Flames points={stage} level={() => 0.3 + 0.7 * THREE.MathUtils.clamp((LEVEL.stage - 0.12) / 0.88, 0, 1)} each={out?.stage.lit} />}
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
