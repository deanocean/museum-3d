import * as THREE from 'three';
import type { TempleAssets } from './assets';

/** Brightness of the baked daylight: an art-direction knob, no re-bake needed. */
export const DAYLIGHT = 2.05;
/** The bake's contrast eased: below 1 lifts the shaded halls toward the sunlit crossing. */
const LIFT = 0.8;

const NOISE = /* glsl */ `
float hash21( vec2 p ) { p = fract( p * vec2( 123.34, 456.21 ) ); p += dot( p, p + 45.32 ); return fract( p.x * p.y ); }
float vnoise( vec2 p ) {
  vec2 i = floor( p ), f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( hash21( i ), hash21( i + vec2( 1, 0 ) ), f.x ), mix( hash21( i + vec2( 0, 1 ) ), hash21( i + vec2( 1, 1 ) ), f.x ), f.y );
}
float fbm( vec2 p ) { float a = 0.5, s = 0.0; for ( int i = 0; i < 5; i ++ ) { s += a * vnoise( p ); p = mat2( 1.6, 1.2, -1.2, 1.6 ) * p + 7.1; a *= 0.5; } return s; }
`;
export { NOISE };

/**
 * One slab of real stone out of the sheet (scripts/temple_stone.py: 4 × 2 light slabs over 4 × 2 dark), turned and
 * chosen by its cell. `q` is the place on the slab, 0..1; the gradients come from outside, so slabs do not seam.
 */
const SLAB_GLSL = /* glsl */ `
uniform sampler2D uSlabs;
vec3 slab( vec2 cell, vec2 q, float dark, vec2 gx, vec2 gy ) {
  float h = hash21( cell + 3.7 + dark * 11.0 );
  float n = floor( h * 7.99 );
  float t = floor( hash21( cell * 1.7 + 9.1 ) * 3.99 );
  q = clamp( q, 0.0, 1.0 );
  if ( t == 1.0 ) { q = vec2( 1.0 - q.y, q.x ); gx = vec2( -gx.y, gx.x ); gy = vec2( -gy.y, gy.x ); }
  else if ( t == 2.0 ) { q = 1.0 - q; gx = -gx; gy = -gy; }
  else if ( t == 3.0 ) { q = vec2( q.y, 1.0 - q.x ); gx = vec2( gx.y, -gx.x ); gy = vec2( gy.y, -gy.x ); }
  vec2 at = vec2( mod( n, 4.0 ), floor( n / 4.0 ) + dark * 2.0 );
  // (Kept off the sheet's own edges by a few texels.)
  vec2 uv = ( at + 0.02 + 0.96 * q ) / 4.0;
  return textureGrad( uSlabs, uv, gx * 0.24, gy * 0.24 ).rgb * ( 0.965 + 0.07 * hash21( cell + 21.0 ) );
}
`;

/**
 * The pavement: large slabs of pale stone laid cornerwise, held in quiet bands of dark marble that follow the
 * building (a field to each bay of the nave, a ring round the steps, a field to each arm).
 * Drawn from the room's own x and z, so it runs on unbroken under every arch.
 */
const FLOOR_GLSL = /* glsl */ `
{
  vec2 p = vRoom.xz;
  vec2 dx = dFdx( p ), dy = dFdy( p );
  float px = length( fwidth( p ) ) * 0.7 + 1e-4;
  vec3 col;
  float joint = 1.0;
  float dark = 0.0;
  // Distance inside the field's border, whichever field this is (metres; negative on the border itself).
  float inside = 1e3;
  bool round_ = false;
  float ax = abs( p.x );
  if ( p.y > -21.4 && p.y < -3.0 ) {
    float b = p.y > -9.0 ? -6.0 : p.y > -15.0 ? -12.0 : -18.1;
    inside = min( 3.72 - ax, ( b < -18.0 ? 2.45 : 2.42 ) - abs( p.y - b ) );
  } else if ( p.y >= -3.0 ) inside = min( 1.18 - ax, min( -0.25 - p.y, p.y + 2.72 ) );
  else if ( p.y < -30.6 ) inside = min( 3.4 - ax, min( -31.35 - p.y, p.y + 36.95 ) );
  else if ( ax > 4.6 ) inside = min( min( ax - 5.35, 7.9 - ax ), 3.75 - abs( p.y + 26.0 ) );
  else {
    round_ = true;
    inside = 3.95 - length( p - vec2( 0.0, -26.0 ) );
  }
  // The dark band, and a hairline of it further in.
  float band = 0.24;
  float on = smoothstep( -px, px, inside + band ) * smoothstep( px, -px, inside );
  float hair = smoothstep( -px, px, inside - 0.16 ) * smoothstep( px, -px, inside - 0.2 );
  vec2 f; vec2 cell; vec2 gx; vec2 gy; float S;
  if ( inside > 0.0 && round_ ) {
    // Round the steps: wedges of stone in two courses.
    vec2 r = p - vec2( 0.0, -26.0 );
    float R = length( r );
    float ring = R > 3.1 ? 1.0 : 0.0;
    float N = 24.0;
    float a = atan( r.y, r.x ) / 6.2831853 * N + 0.5 * ring;
    cell = vec2( mod( floor( a ), N ) + 40.0, ring + 90.0 );
    float arc = 6.2831853 * R / N;
    f = vec2( fract( a ), clamp( ( R - ( ring > 0.5 ? 3.1 : 2.2 ) ) / 0.9, 0.0, 1.0 ) );
    gx = dx / 1.0; gy = dy / 1.0;
    vec2 e = min( f, 1.0 - f ) * vec2( arc, 0.9 );
    joint = smoothstep( 0.0035 - px, 0.0035 + px, min( e.x, R > 3.94 || R < 2.3 ? 1.0 : e.y ) );
  } else if ( inside > 0.0 ) {
    S = 0.98;
    vec2 q = vec2( p.x + p.y, p.y - p.x ) * 0.70710678 / S;
    cell = floor( q );
    f = q - cell;
    gx = vec2( dx.x + dx.y, dx.y - dx.x ) * 0.70710678 / S;
    gy = vec2( dy.x + dy.y, dy.y - dy.x ) * 0.70710678 / S;
    vec2 e = min( f, 1.0 - f ) * S;
    joint = smoothstep( 0.0035 - px, 0.0035 + px, min( e.x, e.y ) );
  } else {
    // Outside the fields: slabs square to the walls.
    S = 1.15;
    vec2 q = p / S + vec2( 0.5, 0.0 );
    cell = floor( q ) + 200.0;
    f = q - floor( q );
    gx = dx / S; gy = dy / S;
    vec2 e = min( f, 1.0 - f ) * S;
    joint = smoothstep( 0.0035 - px, 0.0035 + px, min( e.x, e.y ) );
  }
  col = slab( cell, f, 0.0, gx, gy );
  col *= mix( 0.62, 1.0, joint );
  dark = max( on, hair * 0.85 );
  if ( dark > 0.001 ) {
    vec2 q = p / 1.6;
    vec2 k = fract( q * 0.5 ) * 2.0;
    k = 1.0 - abs( k - 1.0 );
    vec3 d = slab( vec2( 5.0, 2.0 ), k, 1.0, dx / 1.6, dy / 1.6 );
    col = mix( col, d, dark );
  }
  diffuseColor.rgb = col;
}
`;

/** Limestone from the scan, laid on by direction (walls run square to the room), broad tone kept, colour eased toward pale stone. */
const STONE_GLSL = (scale: number, strength: number, joints: boolean) => /* glsl */ `
{
  vec3 w = abs( normalize( vRoomN + 1e-5 ) );
  w = pow( w, vec3( 6.0 ) );
  w /= max( w.x + w.y + w.z, 1e-4 );
  vec3 q = vRoom * ${(1 / scale).toFixed(4)};
  vec3 s = vec3( 0.0 );
  s += texture2D( uStone, q.zy ).rgb * w.x;
  s += texture2D( uStone, q.xz ).rgb * w.y;
  s += texture2D( uStone, q.xy ).rgb * w.z;
  float l = dot( s, vec3( 0.333 ) );
  // (Over the scan's own mean, linear.)
  vec3 rel = mix( vec3( l ), s, 0.3 ) / ${joints ? 'vec3( 0.385, 0.365, 0.335 )' : 'vec3( 0.448 )'};
  diffuseColor.rgb *= mix( vec3( 1.0 ), rel, ${strength.toFixed(2)} );
}
`;

const ROOM_VERTEX = (s: string) =>
  'varying vec3 vRoom;\nvarying vec3 vRoomN;\n' + s.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vRoom = position;\n  vRoomN = normal;');

/**
 * A standard material lit by the bake: lightmapped surfaces use three's own lightmap; mouldings
 * and statues read the same light from their vertex colours (sRGB-encoded, decoded here).
 */
function baked(kind: 'lm' | 'vc', a: TempleAssets, params: THREE.MeshPhysicalMaterialParameters, o: { env?: number; sheen?: number; floor?: boolean; aged?: number; /** The limestone scan laid on: metres per repeat (joints, as courses of blocks) and how strongly. */ stone?: { scale: number; strength: number; joints: boolean }; /** Its own light map on its own UVs (a statue). */ light?: THREE.Texture } = {}): THREE.MeshStandardMaterial {
  const k = a.range * Math.PI * DAYLIGHT;
  const m = new THREE.MeshStandardMaterial({ ...params, ...(kind === 'lm' ? { lightMap: a.lightMap, lightMapIntensity: k } : {}) });
  m.userData.envScale = o.env ?? 0;
  const aged = o.aged ?? 0;
  m.onBeforeCompile = (sh) => {
    let v = ROOM_VERTEX(sh.vertexShader);
    let f = 'varying vec3 vRoom;\nvarying vec3 vRoomN;\n' + NOISE + sh.fragmentShader;
    if (o.floor) f = f.replace('#include <map_fragment>', FLOOR_GLSL);
    if (aged)
      // Broad, faint stains and a slow drift of tone, so no wall is one flat colour.
      f = f.replace(
        '#include <map_fragment>',
        `#include <map_fragment>
  {
    vec2 w = vRoom.xz * 0.55 + vRoom.y * vec2( 0.31, 0.57 );
    float t = fbm( w ) - 0.5;
    float fine = fbm( vec2( vRoom.x + vRoom.z, vRoom.y ) * 3.7 ) - 0.5;
    diffuseColor.rgb *= 1.0 + ${aged.toFixed(3)} * ( t * vec3( 0.9, 1.0, 1.25 ) + 0.5 * fine );
  }`,
      );
    if (o.stone) {
      sh.uniforms.uStone = { value: o.stone.joints ? scan() : sheet('stone', THREE.MirroredRepeatWrapping) };
      f = 'uniform sampler2D uStone;\n' + f.replace('#include <map_fragment>', '#include <map_fragment>\n' + STONE_GLSL(o.stone.scale, o.stone.strength, o.stone.joints));
    }
    if (o.floor) {
      sh.uniforms.uSlabs = { value: sheet('slabs') };
      Object.assign(sh.uniforms, FLOOR_MIRROR);
      f = f.replace('void main() {', SLAB_GLSL + MIRROR_GLSL + 'void main() {').replace('#include <opaque_fragment>', MIRROR_ADD + '#include <opaque_fragment>');
      v = 'uniform mat4 uMirrorMatrix;\nvarying vec4 vMirror;\n' + v.replace('#include <project_vertex>', '#include <project_vertex>\n  vMirror = uMirrorMatrix * vec4( position, 1.0 );');
    }
    if (kind === 'lm')
      f = f.replace('#include <lights_fragment_maps>', THREE.ShaderChunk.lights_fragment_maps.replace('lightMapTexel.rgb * lightMapIntensity', 'lift( lightMapTexel.rgb ) * lightMapIntensity'));
    f = `vec3 lift( vec3 c ) { c = max( c, 0.0 ); c = mix( vec3( dot( c, vec3( 0.3, 0.6, 0.1 ) ) ), c, 0.6 ); float m = max( max( c.r, c.g ), max( c.b, 1e-4 ) ); return c * pow( m, ${(LIFT - 1).toFixed(3)} ) / ( 1.0 + 0.8 * m ); }\n` + f;
    if (kind === 'vc') {
      v = 'attribute vec4 bakeLight;\nvarying vec3 vBakeLight;\n' + v.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n  vBakeLight = mix( bakeLight.rgb / 12.92, pow( ( bakeLight.rgb + 0.055 ) / 1.055, vec3( 2.4 ) ), step( 0.04045, bakeLight.rgb ) );',
      );
      f = 'varying vec3 vBakeLight;\n' + f.replace(
        '#include <lights_fragment_maps>',
        `#include <lights_fragment_maps>
  vec3 bakedLight = lift( ${o.light ? 'texture2D( uLight, vLightUv ).rgb' : 'vBakeLight'} ) * ${k.toFixed(4)};
  irradiance += bakedLight;
  ${o.sheen ? `radiance += bakedLight * ${o.sheen.toFixed(3)};` : ''}`,
      );
    }
    if (o.light) {
      sh.uniforms.uLight = { value: o.light };
      v = 'varying vec2 vLightUv;\n' + v.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vLightUv = uv;');
      f = 'uniform sampler2D uLight;\nvarying vec2 vLightUv;\n' + f;
    }
    sh.vertexShader = v;
    sh.fragmentShader = f;
  };
  m.customProgramCacheKey = () => `temple-${kind}-${o.sheen ?? 0}-${!!o.floor}-${aged}-${o.stone ? `${o.stone.scale}/${o.stone.strength}/${o.stone.joints}` : ''}-${!!o.light}-${k.toFixed(3)}`;
  return m;
}

/** The key pattern on the crossing's arches, cut in low relief in the stone itself: tone on tone, one repeat per band's width. */
function meander(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d')!;
  g.scale(2, 2);
  g.fillStyle = '#b3a78f';
  g.fillRect(0, 0, 256, 256);
  // u runs along the arch, v across it. Drawn three times: shaded edge, lit edge, face.
  const key = (dx: number, dy: number, style: string) => {
    g.save();
    g.translate(dx, dy);
    g.strokeStyle = g.fillStyle = style;
    g.lineWidth = 17;
    g.lineJoin = 'miter';
    g.beginPath();
    [[-10, 208], [44, 208], [44, 52], [212, 52], [212, 164], [128, 164], [128, 108], [170, 108]].forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.stroke();
    g.beginPath();
    g.moveTo(212, 156);
    g.lineTo(212, 208);
    g.lineTo(266, 208);
    g.stroke();
    g.restore();
  };
  key(2.5, 2.5, '#8f8069');
  key(-2, -2, '#f0e8d8');
  key(0, 0, '#d9cfbb');
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  // (u comes in metres along the arch, v as a share of the band.)
  t.repeat.set(1 / 0.33, 1);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

const sheets = new Map<string, THREE.Texture>();
/** One of the sheets scripts/temple_stone.py makes. */
function sheet(name: string, wrap: THREE.Wrapping = THREE.ClampToEdgeWrapping, metres = 1): THREE.Texture {
  let t = sheets.get(name);
  if (t) return t;
  t = new THREE.TextureLoader().load(`models/temple/${name}.jpg`);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = wrap;
  t.repeat.set(1 / metres, 1 / metres);
  t.anisotropy = 8;
  // (The model's v runs downwards from 0.)
  t.flipY = false;
  sheets.set(name, t);
  return t;
}
/** The limestone the walls are faced with (Poly Haven marble_01, CC0). */
function scan(): THREE.Texture {
  let t = sheets.get('scan');
  if (t) return t;
  t = new THREE.TextureLoader().load('textures/marble_01/diff.jpg');
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  sheets.set('scan', t);
  return t;
}

/** The polished floor's reflection (TempleTheme's FloorMirror draws it): off until it is there. */
export const FLOOR_MIRROR = {
  uMirror: { value: null as THREE.Texture | null },
  uMirrorMatrix: { value: new THREE.Matrix4() },
  uMirrorOn: { value: 0 },
};
const MIRROR_GLSL = /* glsl */ `
uniform sampler2D uMirror;
uniform float uMirrorOn;
varying vec4 vMirror;
`;
const MIRROR_ADD = /* glsl */ `
if ( uMirrorOn > 0.0 && vMirror.w > 0.0 ) {
  // Honed, not glass: the reflection spreads a little, more up and down than across.
  vec2 m = vMirror.xy / vMirror.w;
  vec3 r = vec3( 0.0 );
  for ( int i = 0; i < 9; i ++ ) {
    float k = ( float( i ) - 4.0 ) / 4.0;
    r += texture2D( uMirror, clamp( m + vec2( 0.0035 * sin( k * 9.0 ), 0.016 * k ), 0.001, 0.999 ) ).rgb * ( 1.0 - 0.6 * k * k );
  }
  r /= 6.75;
  float c = clamp( dot( normalize( vViewPosition ), normal ), 0.0, 1.0 );
  float fr = 0.045 + 0.55 * pow( 1.0 - c, 4.0 );
  outgoingLight += min( r, vec3( 1.5 ) ) * fr * uMirrorOn;
}
`;

/** The page's look of each material the model names, keyed <mode>:<mat>. */
export function templeMaterials(a: TempleAssets): Record<string, THREE.Material> {
  const walls = { color: '#d8d1c3', roughness: 0.74 };
  const statue = (n: string) => {
    const tex = (file: string) => {
      const t = new THREE.TextureLoader().load(`models/temple/${file}.jpg`);
      t.flipY = false;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 4;
      return t;
    };
    const light = tex(`${n}_light`);
    light.colorSpace = THREE.SRGBColorSpace;
    // (The fine relief is in the light itself; the normal map serves the marble's soft gloss.)
    return baked('vc', a, { color: '#e6e0d4', roughness: 0.5, normalMap: tex(`${n}_n`), normalScale: new THREE.Vector2(1, -1) }, { env: 0.12, sheen: 0.06, light });
  };
  const fresco = sheet('fresco', THREE.RepeatWrapping);
  const verde = sheet('verde', THREE.MirroredRepeatWrapping, 4.8);
  // (Each panel is one uncut piece from the middle of the slab: matched halves draw faces in the veins.)
  verde.offset.set(0.5, 0.5);
  const rosso = sheet('rosso', THREE.MirroredRepeatWrapping, 2.6);
  rosso.offset.set(0.5, 0.5);
  const ashlar = { scale: 2.4, strength: 0.55, joints: true };
  const smooth = { scale: 1.3, strength: 0.28, joints: false };
  const out: Record<string, THREE.Material> = {
    'lm:stone': baked('lm', a, walls, { env: 0.06, stone: ashlar }),
    'vc:stone': baked('vc', a, walls, { env: 0.06, stone: smooth }),
    'vc:niche': baked('vc', a, { color: '#a9a294', roughness: 0.8 }, { aged: 0.2, stone: smooth }),
    // The vaults' plain fields: a grey-blue lime wash.
    'lm:sky': baked('lm', a, { color: '#a3adb0', roughness: 0.9 }, { aged: 0.22 }),
    'lm:azure': baked('lm', a, { color: '#6f8494', roughness: 0.75 }, { aged: 0.25 }),
    'lm:fresco': baked('lm', a, { map: fresco, roughness: 0.9 }),
    'lm:meander': baked('lm', a, { map: meander(), roughness: 0.8 }),
    'lm:marble': baked('lm', a, { color: '#d9d2c4', roughness: 0.36 }, { env: 0.25, stone: smooth }),
    'lm:rosso': baked('lm', a, { map: rosso, roughness: 0.25 }, { env: 0.4 }),
    'lm:verde': baked('lm', a, { map: verde, roughness: 0.22 }, { env: 0.45 }),
    'lm:floor': baked('lm', a, { roughness: 0.3 }, { env: 0.18, floor: true }),
    'lm:medal': baked('lm', a, { map: sheet('medal', THREE.RepeatWrapping), roughness: 0.25 }, { env: 0.3 }),
    'vc:marble': baked('vc', a, { color: '#ddd7ca', roughness: 0.55 }, { env: 0.1, sheen: 0.05, stone: smooth }),
    'vc:frieze': baked('vc', a, { color: '#c9c1b1', roughness: 0.65 }, { stone: smooth }),
    'vc:gilt': baked('vc', a, { color: '#b08c4f', metalness: 0.8, roughness: 0.46 }, { env: 0.8, sheen: 0.55 }),
    'vc:cloth': baked('vc', a, { color: '#34503d', roughness: 0.9, side: THREE.DoubleSide }, { env: 0.06 }),
    'vc:shell': baked('vc', a, { color: '#e6dac4', roughness: 0.45, side: THREE.DoubleSide }, { env: 0.2, sheen: 0.12 }),
  };
  for (const n of ['DancingGirl', 'Maria']) out[`vc:statue${n}`] = statue(n);
  return out;
}
