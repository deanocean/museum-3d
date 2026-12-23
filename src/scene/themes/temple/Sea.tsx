import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { ARM, CROSSING } from '../../../content/rooms/temple';
import { NOISE } from './materials';

/**
 * The sea of the Birth of Venus: pale green, flat as a carpet and scattered
 * with small white scallops, rising to the eye's own height at the horizon
 * (so it meets the painted one), with the painting's green capes on the right
 * and its roses on the wind.
 */
const EDGE = -ARM.floor;
const FAR = 66;
const LEVEL = -0.24;
/** Height of the water `d` metres out and `z` along the shore: it climbs to eye level at the horizon all round. */
const seaY = (d: number, z: number) => LEVEL + 1.92 * Math.pow(THREE.MathUtils.clamp(Math.hypot(d, Math.max(0, Math.abs(z - CROSSING.cz) - 5)) / FAR, 0, 1), 1.7);

export const SEA_FAR = 'vec3( 0.60, 0.70, 0.62 )';

export function Sea() {
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 } },
        vertexShader: 'varying vec3 vRoom;\nvarying float vD;\nvoid main() { vRoom = position; vec4 mv = modelViewMatrix * vec4( position, 1.0 ); vD = -mv.z; gl_Position = projectionMatrix * mv; }',
        fragmentShader: /* glsl */ `
varying vec3 vRoom;
varying float vD;
uniform float uTime;
${NOISE}
// One row of scallops: cusps up, bellies down, each stroke swelling and fading on its own.
float scallops( float d, float z, float scale, float seed ) {
  float r = pow( max( d + 0.6, 0.0 ), 0.66 ) * scale - uTime * 0.05;
  float row = floor( r );
  float v = fract( r );
  float rowR = row + uTime * 0.05;
  float dr = pow( max( rowR, 0.4 ) / scale, 1.0 / 0.66 );
  float wide = ( 0.75 + 0.075 * dr ) / scale * 1.5;
  float u = z / wide + hash21( vec2( row, seed ) ) * 7.0 + 0.12 * sin( uTime * 0.2 + row );
  float cell = floor( u );
  u = fract( u ) - 0.5;
  float h = hash21( vec2( cell, row ) + seed );
  float h2 = hash21( vec2( row, cell ) + seed * 1.7 );
  if ( h < 0.62 ) return 0.0;
  // The belly of the stroke, skewed so its lit cusp leans one way.
  float x = u * 2.0;
  float skew = x + 0.25 * ( 1.0 - x * x );
  float y = 0.36 + ( 0.14 + 0.3 * h2 ) * skew * skew + 0.3 * ( fract( h * 17.3 ) - 0.5 );
  float w = 0.035 + 0.05 * smoothstep( 0.3, 1.0, abs( skew ) );
  float aa = fwidth( v ) + 0.002;
  float s = smoothstep( w + aa, max( w - aa, 0.0 ), abs( v - y ) );
  s *= smoothstep( 1.0, 0.7, abs( x ) / mix( 0.55, 1.0, fract( h2 * 9.1 ) ) );
  s *= 0.35 + 0.65 * smoothstep( -0.8, 0.9, x * ( h2 > 0.4 ? 1.0 : -1.0 ) );
  s *= 0.55 + 0.45 * sin( uTime * ( 0.25 + 0.3 * h ) + h * 40.0 );
  return s * clamp( 0.5 / ( 0.5 + aa * 9.0 ), 0.0, 1.0 );
}
void main() {
  float d = ${EDGE.toFixed(2)} - vRoom.x;
  float t = clamp( length( vec2( d, max( abs( vRoom.z + 26.0 ) - 5.0, 0.0 ) ) ) / ${FAR.toFixed(1)}, 0.0, 1.0 );
  vec3 near = vec3( 0.135, 0.275, 0.215 );
  vec3 mid = vec3( 0.30, 0.44, 0.35 );
  vec3 c = mix( near, mid, smoothstep( 0.0, 0.2, t ) );
  c = mix( c, ${SEA_FAR}, smoothstep( 0.12, 0.92, t ) );
  // Long soft bands of light and shade lying across the water.
  float band = fbm( vec2( vRoom.z * 0.05 + uTime * 0.01, pow( max( d, 0.0 ), 0.7 ) * 0.9 - uTime * 0.03 ) );
  c *= 0.78 + 0.46 * band;
  float s = scallops( d, vRoom.z, 1.7, 3.0 ) + 0.55 * scallops( d, vRoom.z + 3.1, 2.6, 11.0 );
  c = mix( c, vec3( 0.86, 0.90, 0.80 ), clamp( s, 0.0, 1.0 ) * mix( 0.45, 0.28, t ) );
  // Water breathing on the steps.
  float lap = 0.16 + 0.08 * sin( uTime * 0.7 + vRoom.z * 0.8 ) + 0.10 * ( vnoise( vec2( vRoom.z * 2.4, uTime * 0.35 ) ) - 0.5 );
  float foam = smoothstep( 0.05, 0.0, abs( d - 0.36 - lap ) ) * 0.55;
  c = mix( c, vec3( 0.92, 0.94, 0.86 ), foam );
  float a = mix( 0.45, 1.0, smoothstep( 0.2, 2.4, d ) );
  gl_FragColor = vec4( c, max( a, foam ) );
  // (the last of it melts into the sky's own horizon)
  gl_FragColor.a *= smoothstep( 1.0, 0.93, t );
}`,
        transparent: true,
        side: THREE.DoubleSide,
      }),
    [],
  );
  useFrame((_, dt) => void (mat.uniforms.uTime.value += dt));
  const geo = useMemo(() => {
    const nx = 60;
    const nz = 72;
    const pos: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= nx; i++) {
      const d = Math.pow(i / nx, 1.6) * FAR;
      const half = d < 1.72 ? 4.6 : FAR + 5;
      for (let j = 0; j <= nz; j++) {
        const s = (j / nz) * 2 - 1;
        const z = CROSSING.cz + Math.sign(s) * Math.pow(Math.abs(s), 1.5) * half;
        pos.push(EDGE - d, seaY(d, z), z);
      }
    }
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const a = i * (nz + 1) + j;
      idx.push(a, a + 1, a + nz + 1, a + 1, a + nz + 2, a + nz + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    return g;
  }, []);
  return (
    <>
      <Capes />
      <mesh geometry={geo} material={mat} renderOrder={1} />
      <Roses />
    </>
  );
}

/** The painting's headlands: tongues of dark green land with sunlit rims, one behind another, reaching in from the right. */
function Capes() {
  const { geo, mat } = useMemo(() => {
    // [distance out, where its tip lies (metres right of the axis), length, breadth, height]
    const list = [
      [17, 9.5, 16, 3.2, 0.42],
      [25, 11, 24, 4, 0.6],
      [34, 12, 32, 5, 0.8],
      [45, 9, 44, 6, 0.95],
      [57, -6, 70, 5, 1.0],
    ];
    const pos: number[] = [];
    const shade: number[] = [];
    const idx: number[] = [];
    const nu = 48;
    const nv = 12;
    list.forEach(([d, tip, len, br, h], k) => {
      const base = pos.length / 3;
      for (let i = 0; i <= nu; i++) {
        const u = i / nu;
        const w = br * Math.pow(Math.sin(Math.min(1, u * 1.15) * Math.PI * 0.5), 0.7) * (1 + 0.18 * Math.sin(u * 17 + k * 3));
        for (let j = 0; j <= nv; j++) {
          const v = (j / nv) * 2 - 1;
          const dd = d + v * w * 0.5 + 0.7 * Math.sin(u * 5 + k);
          const top = h * Math.pow(Math.max(0, 1 - v * v), 0.6) * Math.min(1, u * 5) * (1 + 0.25 * Math.sin(u * 11 + k * 2));
          const z = CROSSING.cz - tip - u * len;
          pos.push(EDGE - dd, seaY(dd, z) - 0.05 + top, z);
          shade.push(top / h, k / (list.length - 1), v);
        }
      }
      for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
        const a = base + i * (nv + 1) + j;
        idx.push(a, a + 1, a + nv + 1, a + 1, a + nv + 2, a + nv + 1);
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('shade', new THREE.Float32BufferAttribute(shade, 3));
    g.setIndex(idx);
    const m = new THREE.ShaderMaterial({
      vertexShader: 'attribute vec3 shade; varying vec3 vS; varying vec3 vRoom;\nvoid main() { vS = shade; vRoom = position; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
      fragmentShader: /* glsl */ `
varying vec3 vS; varying vec3 vRoom;
${NOISE}
void main() {
  vec3 dark = vec3( 0.050, 0.066, 0.022 );
  vec3 gold = vec3( 0.30, 0.25, 0.085 );
  float n = fbm( vRoom.xz * 0.7 );
  vec3 c = mix( dark, gold, smoothstep( 0.55, 1.0, vS.x + 0.35 * ( n - 0.5 ) ) );
  c = mix( c, ${SEA_FAR}, 0.12 + vS.y * 0.7 );
  gl_FragColor = vec4( c, 1.0 );
}`,
      side: THREE.DoubleSide,
    });
    return { geo: g, mat: m };
  }, []);
  return <mesh geometry={geo} material={mat} />;
}

/** Roses cut from the painting (scripts/temple_roses.py), turning as they blow in off the sea. */
function Roses() {
  const N = 26;
  const mesh = useRef<THREE.InstancedMesh>(null);
  const { geo, mat, data } = useMemo(() => {
    const t = new THREE.TextureLoader().load('models/temple/roses.png');
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    const g = new THREE.PlaneGeometry(1, 1);
    const tile = new Float32Array(N);
    let s = 41;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const data = Array.from({ length: N }, (_, i) => {
      tile[i] = i % 5;
      return { p: rnd(), y: 0.35 + rnd() * 3.6, z: rnd() * 2 - 1, spin: rnd() * 2 - 1, ph: rnd() * 6.28, size: 0.13 + rnd() * 0.05, v: 0.016 + rnd() * 0.01 };
    });
    g.setAttribute('tile', new THREE.InstancedBufferAttribute(tile, 1));
    const m = new THREE.ShaderMaterial({
      uniforms: { map: { value: t } },
      vertexShader: 'attribute float tile; varying vec2 vUv;\nvoid main() { vUv = vec2( ( uv.x + tile ) / 5.0, uv.y ); gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4( position, 1.0 ); }',
      fragmentShader: 'uniform sampler2D map; varying vec2 vUv;\nvoid main() { vec4 c = texture2D( map, vUv ); if ( c.a < 0.4 ) discard; gl_FragColor = vec4( c.rgb * 0.95, 1.0 ); }',
      side: THREE.DoubleSide,
    });
    return { geo: g, mat: m, data };
  }, []);
  const o = useMemo(() => new THREE.Object3D(), []);
  const time = useRef(12);
  useFrame((_, dt) => {
    const m = mesh.current;
    if (!m) return;
    time.current += dt;
    const t = time.current;
    data.forEach((r, i) => {
      // From out over the water in under the arch, sinking and lifting, and away before the dome.
      const k = (r.p + t * r.v) % 1;
      const x = -19 + k * 15.5;
      const fade = Math.min(1, k * 8, (1 - k) * 8);
      // They pass either side of the canvas, never across its middle.
      const side = Math.sign(r.z) * (1.75 + Math.abs(r.z) * 2.1);
      o.position.set(x, r.y + 0.3 * Math.sin(t * 0.35 + r.ph) - k * 0.4, CROSSING.cz + side + 0.35 * Math.sin(t * 0.27 + r.ph * 2));
      o.rotation.set(0.35 * Math.sin(t * 0.5 + r.ph), Math.PI / 2 + 0.7 * Math.sin(t * 0.3 + r.ph), r.ph + t * r.spin * 0.35);
      o.scale.setScalar(r.size * 1.5 * fade);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
  });
  return <instancedMesh ref={mesh} args={[geo, mat, N]} frustumCulled={false} />;
}
