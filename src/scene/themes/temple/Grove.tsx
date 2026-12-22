import { useFrame } from '@react-three/fiber';
import { useMemo } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ARM, CROSSING } from '../../../content/rooms/temple';
import { NOISE } from './materials';

/**
 * The orange grove of the Primavera, going on beyond its frame: straight dark
 * trunks against a pale sky, a roof of leaves each drawn with the painting's
 * own thin gold edge, oranges and white blossom in it, and a dark meadow
 * thick with flowers.
 */
const GROUND = -0.16;
const X0 = ARM.floor;

function rng(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

/** One leaf: a pointed blade folded along its rib and curling over, tip along +y. uv.x runs −1…1 across, uv.y 0…1 along. */
function leaf(len: number, wid: number, curl: number, n = 5): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const w = wid * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.8)), 0.8) * 0.5 + 0.0005;
    const y = len * t * (1 - 0.12 * curl * t);
    const z = -curl * len * t * t * 0.45;
    for (const s of [-1, 0, 1]) {
      pos.push(s * w, y, z + (s ? w * 0.35 : 0));
      uv.push(s, t);
    }
  }
  for (let i = 0; i < n; i++) for (const k of [0, 1]) {
    const a = i * 3 + k;
    idx.push(a, a + 1, a + 3, a + 1, a + 4, a + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** A spray of leaves on a twig, about `r` metres across. */
function spray(seed: number, count: number, r: number, detail = 4): THREE.BufferGeometry {
  const rnd = rng(seed);
  const parts: THREE.BufferGeometry[] = [];
  const o = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    const g = leaf(0.15 + rnd() * 0.08, 0.055 + rnd() * 0.025, 0.4 + rnd() * 0.9, detail);
    const y = 1 - 2 * ((i + 0.5) / count);
    const a = i * 2.39996 + rnd() * 0.6;
    const q = Math.sqrt(1 - y * y);
    const d = new THREE.Vector3(Math.cos(a) * q, y, Math.sin(a) * q);
    o.position.copy(d).multiplyScalar(r * (0.35 + 0.65 * rnd()));
    o.up.set(rnd() - 0.5, 1, rnd() - 0.5).normalize();
    // Leaves lie along their twigs, tips outwards and drooping.
    const out = d.clone().add(new THREE.Vector3(rnd() - 0.5, -0.35 + 0.4 * (rnd() - 0.5), rnd() - 0.5)).normalize();
    o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), out);
    o.rotateY(rnd() * Math.PI * 2);
    o.updateMatrix();
    g.applyMatrix4(o.matrix);
    parts.push(g);
  }
  return mergeGeometries(parts)!;
}

const wind = { value: 0 };
/** The air in the grove: what stands deep in it goes a soft blue-green. */
const HAZE = 'vec3 haze( vec3 c, float d ) { return mix( c, vec3( 0.13, 0.19, 0.19 ), 0.85 * ( 1.0 - exp( -max( d - 3.5, 0.0 ) * 0.075 ) ) ); }';

const LEAF_MATERIAL = (dim = 1) =>
  new THREE.ShaderMaterial({
    uniforms: { uTime: wind, uDim: { value: dim } },
    vertexShader: /* glsl */ `
uniform float uTime;
varying vec2 vUv; varying vec3 vN; varying float vDeep; varying float vH; varying vec3 vV;
void main() {
  vUv = uv;
  vec4 p = instanceMatrix * vec4( position, 1.0 );
  float ph = instanceMatrix[3].x * 0.9 + instanceMatrix[3].z * 1.3;
  p.xyz += 0.018 * vec3( sin( uTime * 1.1 + ph ), 0.6 * sin( uTime * 1.7 + ph * 1.4 + position.x * 9.0 ), cos( uTime * 0.9 + ph ) );
  vN = normalize( mat3( instanceMatrix ) * normal );
  vDeep = p.x - ${X0.toFixed(1)};
  vH = hash( vec2( ph, uv.y * 0.0 + floor( position.x * 23.0 ) ) );
  vec4 mv = modelViewMatrix * p;
  vV = p.xyz;
  gl_Position = projectionMatrix * mv;
}`.replace('void main', 'float hash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }\nvoid main'),
    fragmentShader: /* glsl */ `
varying vec2 vUv; varying vec3 vN; varying float vDeep; varying float vH; varying vec3 vV;
uniform float uDim;
${NOISE}
${HAZE}
void main() {
  vec3 n = normalize( vN ) * ( gl_FrontFacing ? 1.0 : -1.0 );
  // Light from the open hall and the sky before the grove, dying away inside it.
  float key = max( dot( n, normalize( vec3( -0.75, 0.6, 0.25 ) ) ), 0.0 );
  float into = exp( -max( vDeep, 0.0 ) * 0.13 );
  vec3 c = mix( vec3( 0.022, 0.036, 0.015 ), vec3( 0.075, 0.098, 0.032 ), vH * 0.6 + 0.2 );
  // Sun through the roof of leaves, in moving patches.
  float sun = smoothstep( 0.52, 0.74, fbm( vV.zy * 0.9 + vV.x * 0.5 ) );
  c *= 0.9 + 2.6 * key * into + 1.6 * sun * into * vec3( 1.15, 1.05, 0.6 );
  float across = abs( vUv.x );
  float w = fwidth( vUv.x );
  // The gold edge and rib the painter gave each leaf.
  float rim = smoothstep( 0.80 - w, 0.94, across ) * smoothstep( 0.5, 0.12, w );
  float rib = smoothstep( 0.10 + w, 0.03, across ) * 0.6 * smoothstep( 0.4, 0.1, w );
  c = mix( c, vec3( 0.42, 0.32, 0.12 ) * ( 0.30 + 0.95 * into * ( 0.35 + key ) ), max( rim, rib ) * 0.85 );
  c = haze( c * uDim, vDeep );
  gl_FragColor = vec4( c, 1.0 );
}`,
    side: THREE.DoubleSide,
  });

/** A small unlit solid (fruit, blossom, trunk) shaded from the hall side. */
const solid = (color: string, dark: string, extra = '') =>
  new THREE.ShaderMaterial({
    uniforms: { uC: { value: new THREE.Color(color) }, uD: { value: new THREE.Color(dark) } },
    vertexShader: /* glsl */ `
varying vec3 vN; varying vec3 vP; varying float vDeep;
void main() {
  vec4 p = vec4( position, 1.0 );
  vN = normal;
  #ifdef USE_INSTANCING
    // (Trunks are stretched: their normals must shrink where the shape grew.)
    mat3 im = mat3( instanceMatrix );
    p = instanceMatrix * p;
    vN = im * ( normal / vec3( dot( im[0], im[0] ), dot( im[1], im[1] ), dot( im[2], im[2] ) ) );
  #endif
  vP = p.xyz; vDeep = p.x - ${X0.toFixed(1)};
  gl_Position = projectionMatrix * modelViewMatrix * p;
}`,
    fragmentShader: /* glsl */ `
uniform vec3 uC; uniform vec3 uD;
varying vec3 vN; varying vec3 vP; varying float vDeep;
${NOISE}
${HAZE}
void main() {
  vec3 n = normalize( vN );
  float key = 0.5 + 0.5 * dot( n, normalize( vec3( -0.75, 0.6, 0.35 ) ) );
  float into = exp( -max( vDeep, 0.0 ) * 0.085 );
  vec3 c = mix( uD, uC, key * key * ( 0.35 + 0.65 * into ) );
  ${extra}
  c = haze( c, vDeep );
  gl_FragColor = vec4( c, 1.0 );
}`,
    side: THREE.DoubleSide,
  });

function instanced(geo: THREE.BufferGeometry, mat: THREE.Material, list: THREE.Matrix4[]) {
  const m = new THREE.InstancedMesh(geo, mat, list.length);
  list.forEach((x, i) => m.setMatrixAt(i, x));
  m.computeBoundingSphere();
  return m;
}

/** The flowers of the meadow, drawn once on a sheet: carnation, rose, anemone, daisy, cornflower, buttercup, violet, jasmine. */
function flowerSheet(): THREE.Texture {
  const T = 128;
  const c = document.createElement('canvas');
  c.width = T * 8;
  c.height = T;
  const g = c.getContext('2d')!;
  const rnd = rng(99);
  const flower = (i: number, petals: number, inner: string, outer: string, heart: string, frill: number, rows: number, narrow = 0.5) => {
    g.save();
    g.translate(T * (i + 0.5), T / 2);
    for (let r = 0; r < rows; r++) {
      const R = 56 * (1 - r / (rows + 0.6));
      for (let k = 0; k < petals; k++) {
        g.save();
        g.rotate(((k + r * 0.5) / petals) * Math.PI * 2 + (rnd() - 0.5) * 0.15);
        const gr = g.createLinearGradient(0, 0, 0, -R);
        gr.addColorStop(0, inner);
        gr.addColorStop(1, outer);
        g.fillStyle = gr;
        g.beginPath();
        const w = R * narrow;
        g.moveTo(0, 0);
        g.quadraticCurveTo(-w, -R * 0.5, -w * 0.6, -R * 0.92);
        for (let q = 0; q <= 5; q++) g.lineTo(-w * 0.6 + (w * 1.2 * q) / 5, -R * (0.94 + (q % 2 ? 0.06 : -frill)));
        g.quadraticCurveTo(w, -R * 0.5, 0, 0);
        g.fill();
        g.strokeStyle = 'rgba(60,20,20,0.18)';
        g.lineWidth = 1.5;
        g.stroke();
        g.restore();
      }
    }
    g.fillStyle = heart;
    g.beginPath();
    g.arc(0, 0, 8, 0, 7);
    g.fill();
    g.restore();
  };
  flower(0, 9, '#c4504c', '#f0a79a', '#8c2c2c', 0.1, 3, 0.42);
  flower(1, 8, '#d9b9a6', '#f7ead8', '#caa066', 0.06, 3, 0.48);
  flower(2, 6, '#6e1412', '#d63a28', '#1d0d10', 0.02, 1, 0.62);
  flower(3, 13, '#f4efdc', '#fffbea', '#e0a527', 0, 1, 0.2);
  flower(4, 10, '#28356e', '#7689cf', '#1c1d44', 0.16, 2, 0.24);
  flower(5, 5, '#c98a1a', '#f6cf4e', '#9a5f10', 0, 1, 0.66);
  flower(6, 5, '#4d2d63', '#a27cc0', '#f0d060', 0, 1, 0.58);
  flower(7, 5, '#efe6cf', '#ffffff', '#d9b04a', 0, 1, 0.34);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function Grove() {
  const group = useMemo(() => {
    const g = new THREE.Group();
    const rnd = rng(20260117);
    const o = new THREE.Object3D();
    const M = () => {
      o.updateMatrix();
      return o.matrix.clone();
    };
    const cz = CROSSING.cz;
    // Trunks in loose ranks; behind the painting's middle they part, as they do behind its Venus.
    const trees: { x: number; z: number; r: number; h: number }[] = [];
    for (let row = 0; row < 7; row++) {
      const x = 11.6 + row * 2.0;
      const half = 6.5 + row * 1.9;
      const step = 1.5 + row * 0.1;
      for (let z = -half + (row % 2) * step * 0.5; z <= half; z += step) {
        const zz = z + (rnd() - 0.5) * 0.7;
        if (row > 0 && Math.abs(zz) < 0.9 - row * 0.08) continue;
        trees.push({ x: x + (rnd() - 0.5) * 0.9, z: cz + zz, r: 0.085 + rnd() * 0.05, h: 5.4 + rnd() * 1.2 });
      }
    }
    // A trunk: gently bent, flared at the foot, forking under the leaves.
    const trunkGeo = (() => {
      const parts: THREE.BufferGeometry[] = [];
      const add = (pts: [number, number, number][], r0: number, r1: number) => {
        const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
        const t = new THREE.TubeGeometry(curve, 14, 1, 9, false);
        const p = t.getAttribute('position');
        const c = new THREE.Vector3();
        for (let i = 0; i <= 14; i++) {
          curve.getPointAt(i / 14, c);
          const k = i / 14;
          const r = r0 + (r1 - r0) * k + (r0 > 0.9 ? 0.7 * Math.exp(-k * 16) : 0);
          for (let j = 0; j <= 9; j++) {
            const q = i * 10 + j;
            p.setXYZ(q, c.x + (p.getX(q) - c.x) * r, c.y + (p.getY(q) - c.y) * r * 0.02, c.z + (p.getZ(q) - c.z) * r);
          }
        }
        t.computeVertexNormals();
        parts.push(t);
      };
      add([[0, 0, 0], [0.35, 0.3, -0.25], [-0.2, 0.65, 0.2], [0.3, 1, 0]], 1, 0.62);
      add([[0.05, 0.66, 0.1], [3, 0.8, 2], [5.5, 0.93, 3.6]], 0.5, 0.2);
      add([[0, 0.6, 0.1], [-2.6, 0.76, -2.2], [-5.2, 0.9, -3]], 0.5, 0.2);
      add([[0.1, 0.74, 0.1], [-1, 0.86, 3], [-1.8, 0.97, 5.5]], 0.42, 0.18);
      return mergeGeometries(parts)!;
    })();
    const bark = solid('#85715a', '#1d1712', 'c *= 0.55 + 0.9 * fbm( vec2( ( vP.x + vP.z ) * 34.0, vP.y * 2.2 ) );');
    g.add(
      instanced(
        trunkGeo,
        bark,
        trees.map((t) => {
          o.position.set(t.x, GROUND - 0.05, t.z);
          o.rotation.set((rnd() - 0.5) * 0.05, rnd() * 6.28, (rnd() - 0.5) * 0.05);
          o.scale.set(t.r, t.h, t.r);
          return M();
        }),
      ),
    );
    // The leaves: shaded sprays within, sunlit ones over them; more of them toward the visitor, where they are seen.
    const hearts: THREE.Matrix4[] = [];
    const shade: THREE.Matrix4[] = [];
    const sprays: THREE.Matrix4[][] = [[], [], []];
    const fruit: THREE.Matrix4[] = [];
    const bloom: THREE.Matrix4[] = [];
    const crown = (x: number, y: number, z: number, rx: number, ry: number, n: number) => {
      // At its heart, big soft sprays in shade: what shows between the outer leaves is more leaves.
      for (let i = 0; i < 22; i++) {
        const el = Math.asin(1 - (2 * (i + 0.5)) / 22);
        const a = i * 2.39996;
        const k = 0.62 + rnd() * 0.12;
        o.position.set(x + Math.cos(el) * Math.cos(a) * rx * k, y + Math.sin(el) * ry * k, z + Math.cos(el) * Math.sin(a) * rx * k);
        o.rotation.set(rnd() * 6, rnd() * 6, rnd() * 6);
        o.scale.setScalar(1.5 + rnd() * 0.5);
        shade.push(M());
      }
      for (let i = 0; i < n; i++) {
        // Over the lower and hall-facing half of the crown.
        const a = Math.PI + (rnd() - 0.5) * Math.PI * 1.5;
        const el = i % 3 === 0 ? 0.5 + rnd() * 1.07 : -1.2 + rnd() * 1.9;
        const d = new THREE.Vector3(Math.cos(el) * Math.cos(a), Math.sin(el), Math.cos(el) * Math.sin(a));
        const k = 0.88 + rnd() * 0.2;
        const px = x + d.x * rx * k;
        const py = y + d.y * ry * k;
        const pz = z + d.z * rx * k;
        o.position.set(px, py, pz);
        o.rotation.set(rnd() * 6, rnd() * 6, rnd() * 6);
        o.scale.setScalar(0.85 + rnd() * 0.45);
        sprays[i % 3].push(M());
        const q = 1.12;
        const at = [x + d.x * rx * q, y + d.y * ry * q, z + d.z * rx * q] as const;
        const pick = rnd();
        if (pick < 0.2) {
          o.position.set(at[0], at[1] - 0.05, at[2]);
          o.scale.setScalar(0.052 + rnd() * 0.012);
          fruit.push(M());
        } else if (pick < 0.62) {
          for (let b = 0; b < 3; b++) {
            o.position.set(at[0] - rnd() * 0.12, at[1] + (rnd() - 0.5) * 0.2, at[2] + (rnd() - 0.5) * 0.22);
            o.rotation.set(rnd() * 0.8, -Math.PI / 2 + (rnd() - 0.5) * 1.2, rnd() * 6);
            o.scale.setScalar(0.03 + rnd() * 0.012);
            bloom.push(M());
          }
        }
      }
    };
    for (const t of trees) {
      const row = (t.x - 11.6) / 2;
      const n = Math.round(34 * Math.exp(-row * 0.42)) + 8;
      crown(t.x + (rnd() - 0.5) * 0.4, GROUND + t.h * 0.8 + rnd() * 0.5, t.z, 1.15 + rnd() * 0.25, 0.95 + rnd() * 0.25, n);
      if (row < 1.5) crown(t.x + rnd() * 0.5, GROUND + t.h + 1.5, t.z + 0.6, 1.5, 1.4, 34);
    }
    // Thicket along the meadow's far edge, so it never ends in a line.
    for (let i = 0; i < 46; i++) {
      o.position.set(23.5 + rnd() * 2, GROUND + 0.55 + rnd() * 0.5, cz + (i / 45 - 0.5) * 44);
      o.rotation.set(0, rnd() * 6, 0);
      o.scale.set(1, 0.6 + rnd() * 0.75, 0.9);
      hearts.push(M());
    }
    g.add(instanced(new THREE.IcosahedronGeometry(1, 2), solid('#2c3a1c', '#10180c', 'c *= 0.4 + 1.2 * vnoise( vP.yz * 9.0 + vP.x * 5.0 );'), hearts));
    const leafMat = LEAF_MATERIAL();
    g.add(instanced(spray(77, 18, 0.32, 2), LEAF_MATERIAL(0.55), shade));
    sprays.forEach((list, i) => g.add(instanced(spray(5 + i * 31, 20, 0.34), leafMat, list)));
    g.add(instanced(new THREE.IcosahedronGeometry(1, 2), solid('#ffb13c', '#8a3c0c', 'c *= 0.92 + 0.2 * vnoise( vP.yz * 70.0 );'), fruit));
    const star = (() => {
      const parts = Array.from({ length: 5 }, (_, i) => {
        const l = leaf(1, 0.5, -0.3);
        l.rotateZ((i / 5) * Math.PI * 2);
        return l;
      });
      return mergeGeometries(parts)!;
    })();
    g.add(instanced(star, solid('#fff6de', '#8f8a6a'), bloom));

    // The meadow.
    const meadow = new THREE.PlaneGeometry(26, 44, 26, 44);
    meadow.rotateX(-Math.PI / 2);
    meadow.translate(X0 + 13, GROUND, cz);
    const rise = (x: number, z: number) => Math.max(0, x - 11) * 0.028 + 0.05 * Math.sin(x * 1.3) * Math.sin(z * 0.9) * Math.min(1, Math.max(0, x - 9));
    const mp = meadow.getAttribute('position');
    for (let i = 0; i < mp.count; i++) mp.setY(i, GROUND + rise(mp.getX(i), mp.getZ(i)));
    meadow.computeVertexNormals();
    g.add(new THREE.Mesh(meadow, solid('#39471f', '#161d0c', 'c *= 0.45 + 1.3 * fbm( vP.xz * 3.1 ) * ( 0.6 + 0.8 * vnoise( vP.xz * 26.0 ) ); c += vec3( 0.075, 0.085, 0.022 ) * smoothstep( 0.52, 0.72, fbm( vP.xz * 0.8 + 4.0 ) ) * ( 0.5 + vnoise( vP.xz * 30.0 ) );')));
    const spots = (n: number, pow: number) =>
      Array.from({ length: n }, () => {
        // Kept clear of the plinth the painting stands on.
        for (;;) {
          const x = X0 + 0.12 + Math.pow(rnd(), pow) * 13;
          const z = cz + (rnd() * 2 - 1) * (4.4 + (x - X0) * 0.9);
          if (Math.abs(x - ARM.end - 0.1) < 0.36 && Math.abs(z - cz) < 2.15) continue;
          return [x, GROUND + rise(x, z), z] as const;
        }
      });
    const tuft = mergeGeometries(
      Array.from({ length: 9 }, (_, i) => {
        const b = leaf(0.2 + rnd() * 0.16, 0.016, 0.5 + rnd() * 0.9);
        b.rotateX(-0.15 - rnd() * 0.35);
        b.rotateY((i / 9) * 6.28 + rnd());
        return b;
      }),
    )!;
    const broad = mergeGeometries(
      Array.from({ length: 8 }, (_, i) => {
        const b = leaf(0.13 + rnd() * 0.07, 0.05, 0.9);
        b.rotateX(-0.75 - rnd() * 0.3);
        b.rotateY((i / 8) * 6.28 + rnd() * 0.4);
        return b;
      }),
    )!;
    const place = (n: number, pow: number, s0: number, s1: number) =>
      spots(n, pow).map((p) => {
        o.position.set(...p);
        o.rotation.set(0, rnd() * 6.28, 0);
        o.scale.setScalar(s0 + rnd() * (s1 - s0));
        return M();
      });
    g.add(instanced(tuft, leafMat, place(1900, 1.7, 0.6, 1.25)));
    g.add(instanced(broad, leafMat, place(700, 1.7, 0.7, 1.4)));
    // Flowers: heads turned to the hall and the sky, on thin stems, a few of one kind together.
    const heads: THREE.Matrix4[] = [];
    const stems: THREE.Matrix4[] = [];
    const kinds: number[] = [];
    const MIX = [0, 0, 1, 1, 2, 3, 3, 4, 5, 6, 7, 0];
    for (const [x, y, z] of spots(330, 1.8)) {
      const kind = MIX[Math.floor(rnd() * MIX.length)];
      const many = kind === 3 || kind === 5 || kind === 7 ? 4 : 1 + Math.floor(rnd() * 2);
      for (let k = 0; k < many; k++) {
        const h = 0.1 + rnd() * 0.24;
        const fx = Math.max(X0 + 0.08, x + (rnd() - 0.5) * 0.25);
        const fz = z + (rnd() - 0.5) * 0.3;
        o.position.set(fx, y + h, fz);
        o.rotation.set(0, -Math.PI / 2 + (rnd() - 0.5) * 0.9, 0);
        o.rotateX(-0.75 - rnd() * 0.45);
        o.rotateZ(rnd() * 6);
        o.scale.setScalar((kind === 3 || kind === 5 || kind === 7 ? 0.045 : 0.075) * (0.85 + rnd() * 0.5));
        heads.push(M());
        kinds.push(kind);
        o.position.set(fx, y, fz);
        o.rotation.set(0, 0, 0);
        o.scale.set(1, h, 1);
        stems.push(M());
      }
    }
    const hg = new THREE.PlaneGeometry(1, 1);
    hg.setAttribute('kind', new THREE.InstancedBufferAttribute(Float32Array.from(kinds), 1));
    const hm = new THREE.ShaderMaterial({
      uniforms: { map: { value: flowerSheet() } },
      vertexShader: `attribute float kind; varying vec2 vUv; varying float vDeep;\nvoid main() { vUv = vec2( ( uv.x + kind ) / 8.0, uv.y ); vec4 p = instanceMatrix * vec4( position, 1.0 ); vDeep = p.x - ${X0.toFixed(1)}; gl_Position = projectionMatrix * modelViewMatrix * p; }`,
      fragmentShader: 'uniform sampler2D map; varying vec2 vUv; varying float vDeep;\nvoid main() { vec4 c = texture2D( map, vUv ); if ( c.a < 0.45 ) discard; gl_FragColor = vec4( c.rgb * mix( 0.32, 0.85, exp( -max( vDeep, 0.0 ) * 0.12 ) ), 1.0 ); }',
      side: THREE.DoubleSide,
    });
    g.add(instanced(hg, hm, heads));
    const sg = new THREE.CylinderGeometry(0.0022, 0.003, 1, 4, 1, true);
    sg.translate(0, 0.5, 0);
    g.add(instanced(sg, solid('#4d5a28', '#12180a'), stems));
    return g;
  }, []);
  useFrame((_, dt) => void (wind.value += dt));
  return <primitive object={group} />;
}
