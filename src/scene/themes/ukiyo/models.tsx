import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { loadGltf } from '../../../lib/loadGltf';
import { useMuseum } from '../../../state/store';
import { PRINT_LIGHT, printMaterial } from './printMaterial';

/**
 * The floating world's sculpted things, modelled in Blender
 * (scripts/blender/ukiyo.py): the Great Wave with its claws and spray, the
 * boats in its trough, the plum island. One glTF, one mesh per block colour;
 * each mesh's name says which block prints it.
 */

/**
 * A block printed flat, with no ink line round it: one colour on both faces, leaving no depth,
 * so the key block (post/Woodblock) cuts no ring round each fleck of spray or plum flower.
 */
function flat(color: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      #include <fog_pars_vertex>
      varying float vDepth;
      void main() {
        vec4 p = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          p = instanceMatrix * p;
        #endif
        vec4 mvPosition = modelViewMatrix * p;
        vDepth = -mvPosition.z;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      varying float vDepth;
      #include <fog_pars_fragment>
      void main() {
        // Gone within a step of the eye, so no petal or fleck lands on the lens as a big white blot.
        float a = smoothstep(0.7, 1.8, vDepth);
        if (a < 0.02) discard;
        gl_FragColor = vec4(uColor, a);
        #include <fog_fragment>
      }`,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uColor: { value: new THREE.Color(color) } }]),
    fog: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    // Transparent (though opaque), so it is drawn after everything that hides it.
    transparent: true,
  });
}

const BLOCKS: Record<string, () => THREE.Material> = {
  wave: () => waveMaterial(),
  // The claws are printed as Hokusai cut them: flat white shapes, outlined, with no light on them.
  'wave-foam': () => printMaterial({ color: '#f3eedf', shade: '#e9e6dc' }),
  spray: () => flat('#f6f2e6'),
  boat: () => printMaterial({ color: '#d9c595', shade: '#9b8a69', grain: 0.5, grainAxis: 'z', grainScale: 6 }),
  rowers: () => printMaterial({ color: '#2e3f66', shade: '#1f2b47' }),
  'rower-heads': () => printMaterial({ color: '#d8c7a4', shade: '#a99a7c' }),
  // The plum island at dusk.
  'island-grass': () => printMaterial({ color: '#a7bb70', shade: '#83975a' }),
  'island-path': () => printMaterial({ color: '#dcc79d', shade: '#b8a581' }),
  'island-stone': () => printMaterial({ color: '#8d897b', shade: '#66645c' }),
  'plum-bark': () => printMaterial({ color: '#3d3532', shade: '#26201e' }),
  'plum-blossom': () => flat('#f8f2ea'),
  'plum-blossom-red': () => flat('#d65a6c'),
  'plum-prop': () => printMaterial({ color: '#8f7048', shade: '#6a5236' }),
  fence: () => printMaterial({ color: '#b8a368', shade: '#8a7a4e' }),
  'people-indigo': () => printMaterial({ color: '#34456e', shade: '#243150' }),
  'people-rust': () => printMaterial({ color: '#8c4a30', shade: '#683724' }),
  'people-grey': () => printMaterial({ color: '#8a877c', shade: '#67655d' }),
  'people-plum': () => printMaterial({ color: '#7d3b52', shade: '#5c2b3c' }),
  'people-skin': () => printMaterial({ color: '#d6bf9c', shade: '#ad9877' }),
  'people-parasol': () => printMaterial({ color: '#c4553a', shade: '#93402c', side: THREE.DoubleSide }),
  'people-hair': () => printMaterial({ color: '#211c1c' }),
  'people-hat': () => printMaterial({ color: '#c9b27a', shade: '#9c8a5e', side: THREE.DoubleSide }),
  'people-obi': () => printMaterial({ color: '#d9b84a', shade: '#a88e3a' }),
  'teahouse-wood': () => printMaterial({ color: '#5e4433', shade: '#433026' }),
  'teahouse-roof': () => printMaterial({ color: '#8a7550', shade: '#64553a', grain: 0.7, grainAxis: 'y', grainScale: 30, side: THREE.DoubleSide }),
  'teahouse-reed': () => printMaterial({ color: '#c9b384', shade: '#9e8c67', grain: 0.8, grainAxis: 'y', grainScale: 22 }),
  'teahouse-felt': () => printMaterial({ color: '#b8352c', shade: '#8c2922' }),
  'teahouse-lantern': () => printMaterial({ color: '#d3502f', shade: '#a33d25' }),
};

let loading: Promise<THREE.Group> | null = null;

function loadModels(): Promise<THREE.Group> {
  if (loading) return loading;
  loading = loadGltf('models/ukiyo/ukiyo.gltf.json').then((g) => {
    g.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const make = BLOCKS[mesh.name] ?? BLOCKS[mesh.name.replace(/\.\d+$/, '')];
      if (make) mesh.material = make();
      if (mesh.name.startsWith('spray')) mesh.renderOrder = 10;
      else console.warn('[ukiyo] no block for', mesh.name);
    });
    g.scene.userData.bake = 'skip';
    return g.scene;
  });
  loading.catch((e: unknown) => useMuseum.setState({ loadNotice: `浮世之海載入失敗：ukiyo.gltf.json（${String(e).slice(0, 120)}）` }));
  return loading;
}

export function UkiyoModels() {
  const [scene, setScene] = useState<THREE.Group | null>(null);
  useEffect(() => {
    let alive = true;
    loadModels().then((s) => alive && setScene(s), () => {});
    return () => {
      alive = false;
    };
  }, []);
  return scene ? <primitive object={scene} /> : null;
}

// ---------------------------------------------------------------------------
// The wave's blocks: Prussian blue in two depths, the paler blue of the lines that run with
// the water up the wave and over, and the paper left white for the foam that caps the lip
// and reaches back over the crest in fingers.

const waveVertex = /* glsl */ `
  varying vec3 vW;
  varying vec3 vN;
  varying vec2 vUv;
  varying vec3 vCol;
  #include <fog_pars_vertex>
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vW = w.xyz;
    vN = normalize(mat3(modelMatrix) * normal);
    vUv = uv;
    #if defined(USE_COLOR_ALPHA)
      vCol = color.rgb;
    #elif defined(USE_COLOR)
      vCol = color;
    #else
      vCol = vec3(0.5, 0.0, 0.0);
    #endif
    vec4 mvPosition = viewMatrix * w;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const waveFragment = /* glsl */ `
  uniform vec3 uLight;
  uniform vec3 uDeep;
  uniform vec3 uBlue;
  uniform vec3 uHollow;
  uniform vec3 uLine;
  uniform vec3 uBand;
  uniform vec3 uFoam;
  uniform vec3 uFoamShade;
  varying vec3 vW;
  varying vec3 vN;
  varying vec2 vUv;
  varying vec3 vCol;
  #include <fog_pars_fragment>

  float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash12(i), hash12(i + vec2(1, 0)), u.x), mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), u.x), u.y);
  }

  void main() {
    vec3 n = normalize(vN);
    if (!gl_FrontFacing) n = -n;
    float lit = smoothstep(0.02, 0.1, dot(n, uLight));
    float d = (vCol.r - 0.5) * 40.0;   // metres round the profile from the lip's edge: < 0 over the top, > 0 under it
    float k = vCol.g;                  // how far this part of the wave has curled
    float size = vCol.b;               // this part's size against the great wave's
    float arc = vUv.x;                 // metres round the profile from the back foot
    float along = vUv.y;               // metres along the crest

    // The body: deep Prussian blue low and on the back, a brighter blue up the face, paler in the hollow.
    float up = smoothstep(0.5, 9.0, vW.y);
    vec3 body = mix(uDeep, uBlue, up * 0.5);
    body = mix(body, uHollow, smoothstep(2.0, 6.0, d) * k * 0.8);

    // Bands of a lighter blue that run with the water up the wave and over, each with a fine
    // pale line along it, broken into lengths: two blocks of blue and the paper's line.
    float t = along * 2.2 + vnoise(vec2(arc * 0.12, along * 0.3)) * 2.5;
    float cell = floor(t);
    float f = fract(t);
    float w = fwidth(t);
    float len = step(0.38, vnoise(vec2(arc * 0.22 + cell * 5.3, cell * 1.7)));
    float stripeW = 0.3 + 0.25 * hash12(vec2(cell, 3.0));
    float band = (1.0 - smoothstep(stripeW, stripeW + max(w, 0.02), f)) * smoothstep(0.0, max(w, 0.02), f);
    float line = 1.0 - smoothstep(0.025, 0.025 + max(w * 1.2, 0.02), abs(f - stripeW * 0.5));
    float fade = smoothstep(0.6, 2.5, vW.y + 0.6) * (1.0 - smoothstep(0.35, 0.8, w));
    body = mix(body, uBand, band * len * fade);
    body = mix(body, uLine, line * len * fade * 0.8);

    // Foam: the lip's edge white, the white reaching back over the crest in fingers (more where
    // the wave has curled), and a lace of white holes beyond.
    float curl = smoothstep(0.55, 1.0, k) * smoothstep(0.05, 0.4, size);
    float sz = max(size, 0.45);   // small waves keep a cap of white as big as the print gives them
    // A narrow white band along the edge, and from it pointed fingers reaching back over the lip.
    // Fingers of uneven width and reach, leaning with the water as it goes over.
    float tooth = along * 1.0 / sz + vnoise(vec2(along * 0.7, 1.0)) * 3.0 + vnoise(vec2(along * 2.3, 4.0)) * 0.8 - 0.05 * d * d / (sz * sz);
    float fw = 0.35 + 0.5 * hash12(vec2(floor(tooth), 2.0));   // this finger's width, of its cell
    float tri = 1.0 - min(abs(fract(tooth) - 0.5) / (fw * 0.5), 1.0); // 0 off the finger, 1 at its tip
    // Fingers come in clusters, with bare stretches of blue between.
    float cluster = smoothstep(0.45, 0.7, vnoise(vec2(along * 0.3 / sz, 5.0)));
    float reach = (0.15 + 1.2 * hash12(vec2(floor(tooth), 9.0)) * cluster) * curl;
    float bandW = (0.2 + 0.45 * curl) * sz * (0.55 + 0.9 * vnoise(vec2(along * 0.35 / sz, 7.0)));
    float edge = -bandW - reach * 1.6 * sz * pow(tri, 0.7) * step(0.5, hash12(vec2(floor(tooth), 4.0)) + cluster * 0.6);
    float foam = smoothstep(edge - 0.05, edge + 0.05, d) * (1.0 - smoothstep(0.5, 0.8, d / sz));

    vec3 shade = mix(body * 0.62, vec3(0.07, 0.11, 0.24), 0.25);
    vec3 col = mix(shade, body, lit);
    col = mix(col, mix(uFoamShade, uFoam, lit), foam);

    gl_FragColor = vec4(col, 1.0);
    // Only a little of the distance haze: the print keeps its Prussian blue far off.
    #ifdef USE_FOG
      #ifdef FOG_EXP2
        float fogFactor = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
      #else
        float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
      #endif
      gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fogFactor * 0.3);
    #endif
  }
`;

let wave: THREE.ShaderMaterial | null = null;

function waveMaterial(): THREE.ShaderMaterial {
  if (wave) return wave;
  wave = new THREE.ShaderMaterial({
    vertexShader: waveVertex,
    fragmentShader: waveFragment,
    vertexColors: true,
    fog: true,
    side: THREE.DoubleSide,
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uDeep: { value: new THREE.Color('#163566') },
        uBlue: { value: new THREE.Color('#2a5694') },
        uHollow: { value: new THREE.Color('#3f6fa8') },
        uLine: { value: new THREE.Color('#132c57') },
        uBand: { value: new THREE.Color('#3a68a3') },
        uFoam: { value: new THREE.Color('#f3eedf') },
        uFoamShade: { value: new THREE.Color('#c4ccd3') },
      },
    ]),
  });
  wave.uniforms.uLight = PRINT_LIGHT;
  return wave;
}

// ---------------------------------------------------------------------------
// Petals falling on the plum island, a few at a time, drifting on the evening air.

const PETALS = 140;
const ISLAND = { x0: -13.5, x1: 8.5, z0: -45.5, z1: -34.5 };

export function FallingPetals() {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const geometry = useMemo(() => {
    // A plum petal: a small rounded fan.
    const s = new THREE.Shape();
    s.moveTo(0, 0);
    s.absarc(0, 0.035, 0.035, -0.3, Math.PI + 0.3, false);
    s.lineTo(0, 0);
    return new THREE.ShapeGeometry(s, 5);
  }, []);
  const material = useMemo(() => {
    const m = BLOCKS['plum-blossom']();
    return m;
  }, []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const state = useMemo(
    () =>
      Array.from({ length: PETALS }, (_, i) => {
        const r = (k: number) => fract(Math.sin((i + 1) * 12.9898 + k * 78.233) * 43758.5453);
        return {
          p: new THREE.Vector3(lerpN(ISLAND.x0, ISLAND.x1, r(1)), 0.2 + 4 * r(2), lerpN(ISLAND.z0, ISLAND.z1, r(3))),
          speed: 0.18 + 0.16 * r(4),
          phase: r(5) * 6.28,
          spin: (r(6) - 0.5) * 4,
        };
      }),
    [],
  );
  const m4 = useMemo(() => new THREE.Matrix4(), []);
  const q = useMemo(() => new THREE.Quaternion(), []);
  const e = useMemo(() => new THREE.Euler(), []);
  const one = useMemo(() => new THREE.Vector3(1, 1, 1), []);
  const t = useRef(0);
  useFrame((_, dt) => {
    const im = mesh.current;
    if (!im) return;
    const d = Math.min(dt, 0.1);
    t.current += d;
    state.forEach((s, i) => {
      s.p.y -= s.speed * d;
      s.p.x += (0.12 + 0.1 * Math.sin(t.current * 0.7 + s.phase)) * d;
      s.p.z += 0.05 * Math.cos(t.current * 0.9 + s.phase) * d;
      if (s.p.y < 0.02 || s.p.x > ISLAND.x1) {
        s.p.set(lerpN(ISLAND.x0, ISLAND.x1 - 3, Math.random()), 3 + 1.5 * Math.random(), lerpN(ISLAND.z0, ISLAND.z1, Math.random()));
      }
      e.set(t.current * s.spin + s.phase, t.current * s.spin * 0.7, s.phase);
      q.setFromEuler(e);
      m4.compose(s.p, q, one);
      im.setMatrixAt(i, m4);
    });
    im.instanceMatrix.needsUpdate = true;
  });
  return <instancedMesh ref={mesh} args={[geometry, material, PETALS]} frustumCulled={false} />;
}

function fract(x: number) {
  return x - Math.floor(x);
}
function lerpN(a: number, b: number, t: number) {
  return a + (b - a) * t;
}
