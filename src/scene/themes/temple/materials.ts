import * as THREE from 'three';
import type { TempleAssets } from './assets';

/** Brightness of the baked daylight: an art-direction knob, no re-bake needed. */
export const DAYLIGHT = 2.4;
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
 * The pavement of the painted hall: large squares between pale bands, by turns
 * a rose porphyry with a cream disc and grey-green with a cream lozenge.
 * Drawn from the room's own x and z, so it runs on unbroken under every arch.
 */
const FLOOR_GLSL = /* glsl */ `
{
  vec2 q = vRoom.xz;
  q.y += 26.0;
  const float P = 2.3;
  vec2 c = floor( q / P + 0.5 );
  vec2 f = q - c * P;
  vec2 af = abs( f );
  float e = max( af.x, af.y );
  float px = fwidth( e ) + 1e-4;
  vec3 cream = vec3( 0.66, 0.59, 0.48 );
  vec3 rose = vec3( 0.235, 0.135, 0.105 );
  vec3 green = vec3( 0.30, 0.285, 0.245 );
  vec3 dark = vec3( 0.13, 0.095, 0.085 );
  float odd = mod( c.x + c.y, 2.0 );
  vec3 field = mix( rose, green, odd );
  float inner = mix( length( f ), ( af.x + af.y ) * 0.78, odd );
  float ip = fwidth( inner ) + 1e-4;
  vec3 col = mix( cream * 0.96, field, smoothstep( 0.60 - ip, 0.60 + ip, inner ) );
  col = mix( mix( green, rose, odd ) * 1.1, col, smoothstep( 0.30 - ip, 0.30 + ip, inner ) );
  col = mix( col, dark, smoothstep( 0.90 - px, 0.90 + px, e ) );
  col = mix( col, cream, smoothstep( 0.935 - px, 0.935 + px, e ) );
  // Each slab a little its own tone, and veins across them.
  float slab = hash21( c + step( 0.92, e ) * 17.0 );
  float v = fbm( q * 1.7 + slab * 40.0 );
  float vein = smoothstep( 0.035, 0.0, abs( v - 0.5 ) );
  col *= 0.88 + 0.2 * slab + 0.35 * ( v - 0.5 );
  col = mix( col, col * 1.35 + 0.03, vein * 0.4 );
  diffuseColor.rgb = col;
}
`;

const ROOM_VERTEX = (s: string) =>
  'varying vec3 vRoom;\n' + s.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vRoom = position;');

/**
 * A standard material lit by the bake: lightmapped surfaces use three's own lightmap; mouldings
 * and statues read the same light from their vertex colours (sRGB-encoded, decoded here).
 */
function baked(kind: 'lm' | 'vc', a: TempleAssets, params: THREE.MeshPhysicalMaterialParameters, o: { env?: number; sheen?: number; floor?: boolean; aged?: number; /** Coloured marble: clouds and veins of this second colour. */ vein?: string } = {}): THREE.MeshStandardMaterial {
  const k = a.range * Math.PI * DAYLIGHT;
  const m = new THREE.MeshStandardMaterial({ ...params, ...(kind === 'lm' ? { lightMap: a.lightMap, lightMapIntensity: k } : {}) });
  m.userData.envScale = o.env ?? 0;
  const aged = o.aged ?? 0;
  const vein = o.vein ? new THREE.Color(o.vein) : null;
  m.onBeforeCompile = (sh) => {
    let v = ROOM_VERTEX(sh.vertexShader);
    let f = 'varying vec3 vRoom;\n' + NOISE + sh.fragmentShader;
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
    if (vein)
      f = f.replace(
        '#include <map_fragment>',
        `#include <map_fragment>
  {
    vec2 w = vec2( vRoom.x + vRoom.z, vRoom.y ) * 1.5;
    vec2 b = vec2( fbm( w + 3.1 ), fbm( w * 1.1 + 9.7 ) );
    float n = fbm( w + b * 2.6 );
    float line = smoothstep( 0.045, 0.0, abs( n - 0.52 ) ) + 0.6 * smoothstep( 0.03, 0.0, abs( fbm( w * 2.3 + b * 3.0 ) - 0.47 ) );
    diffuseColor.rgb *= 0.6 + 0.9 * n;
    diffuseColor.rgb = mix( diffuseColor.rgb, vec3( ${vein.r.toFixed(3)}, ${vein.g.toFixed(3)}, ${vein.b.toFixed(3)} ), clamp( line, 0.0, 1.0 ) * 0.4 );
  }`,
      );
    if (kind === 'lm')
      f = f.replace('#include <lights_fragment_maps>', THREE.ShaderChunk.lights_fragment_maps.replace('lightMapTexel.rgb * lightMapIntensity', 'lift( lightMapTexel.rgb ) * lightMapIntensity'));
    f = `vec3 lift( vec3 c ) { c = max( c, 0.0 ); float m = max( max( c.r, c.g ), max( c.b, 1e-4 ) ); return c * pow( m, ${(LIFT - 1).toFixed(3)} ) / ( 1.0 + 0.8 * m ); }\n` + f;
    if (kind === 'vc') {
      v = 'attribute vec4 bakeLight;\nvarying vec3 vBakeLight;\n' + v.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n  vBakeLight = mix( bakeLight.rgb / 12.92, pow( ( bakeLight.rgb + 0.055 ) / 1.055, vec3( 2.4 ) ), step( 0.04045, bakeLight.rgb ) );',
      );
      f = 'varying vec3 vBakeLight;\n' + f.replace(
        '#include <lights_fragment_maps>',
        `#include <lights_fragment_maps>
  irradiance += lift( vBakeLight ) * ${k.toFixed(4)};
  ${o.sheen ? `radiance += lift( vBakeLight ) * ${(k * o.sheen).toFixed(4)};` : ''}`,
      );
    }
    sh.vertexShader = v;
    sh.fragmentShader = f;
  };
  m.customProgramCacheKey = () => `temple-${kind}-${o.sheen ?? 0}-${!!o.floor}-${aged}-${o.vein ?? ''}-${k.toFixed(3)}`;
  return m;
}

/** The key pattern painted on the arches' soffits: gilt ochre on cream between two thin lines, one repeat per 0.37 m. */
function meander(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#7d4a33';
  g.fillRect(0, 0, 256, 256);
  g.strokeStyle = '#e7cf9a';
  g.lineWidth = 15;
  g.lineJoin = 'miter';
  g.beginPath();
  // u runs along the arch, v across it.
  const pts = [[-10, 208], [44, 208], [44, 52], [212, 52], [212, 164], [128, 164], [128, 108], [170, 108]];
  pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.stroke();
  g.beginPath();
  g.moveTo(212, 164);
  g.lineTo(212, 208);
  g.lineTo(266, 208);
  g.stroke();
  g.fillStyle = '#e7cf9a';
  g.fillRect(0, 6, 256, 9);
  g.fillRect(0, 241, 256, 9);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / 0.37, 1 / 0.37);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** The round slab at the top of the steps: a sun of inlaid marbles. */
function medal(): THREE.Texture {
  const S = 1024;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const R = S / 2;
  g.translate(R, R);
  const disc = (r: number, fill: string) => {
    g.fillStyle = fill;
    g.beginPath();
    g.arc(0, 0, r * R, 0, Math.PI * 2);
    g.fill();
  };
  disc(1, '#d9cdb4');
  disc(0.86, '#8a6858');
  disc(0.83, '#cfc1a4');
  for (let i = 0; i < 16; i++) {
    g.save();
    g.rotate((i / 16) * Math.PI * 2);
    g.fillStyle = i % 2 ? '#9a7a68' : '#a39c86';
    g.beginPath();
    g.moveTo(0, -0.8 * R);
    g.lineTo(0.1 * R, -0.44 * R);
    g.lineTo(0, -0.3 * R);
    g.lineTo(-0.1 * R, -0.44 * R);
    g.fill();
    g.restore();
  }
  disc(0.34, '#8a6858');
  disc(0.31, '#d9cdb4');
  disc(0.24, '#a39c86');
  disc(0.1, '#b9985e');
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  // (The model's v runs downwards from 0.)
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.flipY = false;
  return t;
}

/** The page's look of each material the model names, keyed <mode>:<mat>. */
export function templeMaterials(a: TempleAssets): Record<string, THREE.Material> {
  const stone = { color: '#d2c9b2', roughness: 0.72 };
  const statue = (n: string) => {
    const normal = new THREE.TextureLoader().load(`models/temple/${n}_n.jpg`);
    normal.flipY = false;
    normal.wrapS = normal.wrapT = THREE.RepeatWrapping;
    normal.anisotropy = 4;
    return baked('vc', a, { color: '#efe6d3', roughness: 0.55, normalMap: normal, normalScale: new THREE.Vector2(1, -1) }, { env: 0.25, sheen: 0.12 });
  };
  const out: Record<string, THREE.Material> = {
    'lm:stone': baked('lm', a, stone, { env: 0.08, aged: 0.14 }),
    'vc:stone': baked('vc', a, stone, { env: 0.08, aged: 0.14 }),
    'vc:niche': baked('vc', a, { color: '#cdb793', roughness: 0.8 }, { aged: 0.25 }),
    'lm:coffer': baked('lm', a, { color: '#7d7a68', roughness: 0.85 }, { aged: 0.3 }),
    'vc:chapel': baked('vc', a, { color: '#b5a27c', roughness: 0.75 }, { env: 0.06, aged: 0.2 }),
    'lm:azure': baked('lm', a, { color: '#22386a', roughness: 0.7 }, { env: 0.1, aged: 0.35 }),
    'lm:meander': baked('lm', a, { map: meander(), roughness: 0.8 }),
    'lm:marble': baked('lm', a, { color: '#dacdb2', roughness: 0.38 }, { env: 0.3, aged: 0.25 }),
    'lm:porphyry': baked('lm', a, { color: '#7d4a3e', roughness: 0.28 }, { env: 0.45, vein: '#c9a08a' }),
    'lm:verde': baked('lm', a, { color: '#6c7668', roughness: 0.28 }, { env: 0.45, vein: '#bfc2a8' }),
    'lm:floor': baked('lm', a, { roughness: 0.22 }, { env: 0.5, floor: true }),
    'lm:medal': baked('lm', a, { map: medal(), roughness: 0.25 }, { env: 0.5 }),
    'vc:marble': baked('vc', a, { color: '#ddd3bb', roughness: 0.55 }, { env: 0.12, sheen: 0.08, aged: 0.2 }),
    'vc:frieze': baked('vc', a, { color: '#8a5446', roughness: 0.6 }, { aged: 0.3 }),
    'vc:gilt': baked('vc', a, { color: '#c99a48', metalness: 0.85, roughness: 0.36 }, { env: 0.9, sheen: 0.7 }),
    'vc:cloth': baked('vc', a, { color: '#2f6b3d', roughness: 0.85, side: THREE.DoubleSide }, { env: 0.1 }),
    'vc:shell': baked('vc', a, { color: '#f0dfc0', roughness: 0.45, side: THREE.DoubleSide }, { env: 0.25, sheen: 0.15 }),
  };
  for (const n of ['DancingGirl', 'Maria', 'BustManWreath', 'Ugolino']) out[`vc:statue${n}`] = statue(n);
  return out;
}
