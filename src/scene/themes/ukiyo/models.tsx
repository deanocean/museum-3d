import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { loadGltf } from "../../../lib/loadGltf";
import { useMuseum } from "../../../state/store";
import { COVERS_INK } from "../../post/Woodblock";
import { SEA } from "./FarWorld";
import { HULLS, HULL_PITCH, swellAt } from "./swell";
import { printMaterial } from "./printMaterial";

/**
 * The floating world's sculpted things, modelled in Blender
 * (scripts/blender/ukiyo.py): the empty boats out on the swell, the great
 * bridge and the plum island. (The waves are the open sea's own rollers: FarWorld.tsx.) One glTF, one mesh per block colour;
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
        float a = smoothstep(1.3, 2.6, vDepth);
        if (a < 0.02) discard;
        gl_FragColor = vec4(uColor, a);
        #include <fog_fragment>
      }`,
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      { uColor: { value: new THREE.Color(color) } },
    ]),
    fog: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    // Transparent (though opaque), so it is drawn after everything that hides it.
    ...COVERS_INK,
  });
}

const BLOCKS: Record<string, () => THREE.Material> = {
  "boat-hull": () =>
    printMaterial({ color: "#d9bf8c", shade: "#a98f63", grain: 0.5, grainAxis: "z", grainScale: 9, side: THREE.DoubleSide }),
  "boat-inside": () =>
    printMaterial({ color: "#9a7c55", shade: "#7a6143", grain: 0.5, grainAxis: "z", grainScale: 9, line: 0.1, side: THREE.DoubleSide }),
  "boat-trim": () => printMaterial({ color: "#e6cf9f", shade: "#b39a6d", line: 0.35 }),
  // The great bridge: pale boards, rails of fresh-cut wood, grey timbers under them, as in the print.
  "bridge-deck": () =>
    printMaterial({ color: "#e3c488", shade: "#b5976a", grain: 0.08, planks: { axis: "x", width: 0.3, length: 3 } }),
  "bridge-rail": () => printMaterial({ color: "#dba27c", shade: "#b87d5f" }),
  "bridge-cap": () => printMaterial({ color: "#5a4a44", shade: "#463a38" }),
  "bridge-timber": () =>
    printMaterial({ color: "#8b8175", shade: "#655d58", grain: 0.7, grainAxis: "y", grainScale: 16 }),
  "umbrella-paper": () => printMaterial({ color: "#cfa75e", shade: "#9c7a42", side: THREE.DoubleSide }),
  "umbrella-ribs": () => printMaterial({ color: "#1f2126", shade: "#17181c" }),
  raft: () => printMaterial({ color: "#c08a5e", shade: "#8f6547" }),
  // The plum island at dusk.
  // Hiroshige's ground: a cool green, as in the print.
  "island-grass": () => printMaterial({ color: "#62a083", shade: "#4c8269" }),
  "island-path": () => printMaterial({ color: "#dcc79d", shade: "#b8a581" }),
  "island-stone": () => printMaterial({ color: "#8d897b", shade: "#66645c" }),
  // The old plum's bark: his flat charcoal grey.
  "plum-bark": () =>
    printMaterial({ color: "#6a6661", wipe: "#23211f" }),
  "island-turf": () => flat("#2f6b54"),
  "plum-prop": () => printMaterial({ color: "#8f7048", shade: "#6a5236" }),
  fence: () => printMaterial({ color: "#b8a368", shade: "#8a7a4e" }),
  "teahouse-wood": () => printMaterial({ color: "#5e4433", shade: "#433026" }),
  "teahouse-roof": () => printMaterial({ color: "#a58d5e", shade: "#7d6a47", side: THREE.DoubleSide }),
  "teahouse-reed": () =>
    printMaterial({
      color: "#c9b384",
      shade: "#9e8c67",
      grain: 0.8,
      grainAxis: "y",
      grainScale: 22,
    }),
  "teahouse-felt": () => printMaterial({ color: "#b8352c", shade: "#8c2922" }),
  "teahouse-lantern": () =>
    printMaterial({ color: "#d3502f", shade: "#a33d25" }),
};

/**
 * The empty boats west of the wave pier (room-local plan, heading about +y, bow first), riding the
 * open sea's rollers: set on the water's height under them, bow and side tilted with its slope.
 */
const BOATS: readonly { at: [number, number]; heading: number }[] = [
  { at: [-25.5, -27.0], heading: 1.15 },
  { at: [-19.5, -34.5], heading: 0.75 },
];

function rideSwell(o: THREE.Object3D, b: { at: [number, number]; heading: number }) {
  const [x, z] = b.at;
  // Water under the bow and stern, port and starboard (bow at -z local, turned by heading about +y).
  const fx = -Math.sin(b.heading);
  const fz = -Math.cos(b.heading);
  const L = 3.2;
  const W = 0.8;
  const bow = swellAt(x + fx * L, z + fz * L);
  const stern = swellAt(x - fx * L, z - fz * L);
  const mid = swellAt(x, z);
  // A boat this long rides over the steepness: it takes only part of the slope.
  const pitch = Math.atan2(bow - stern, 2 * L) * 0.6;
  const roll = Math.atan2(swellAt(x - fz * W, z + fx * W) - swellAt(x + fz * W, z - fx * W), 2 * W) * 0.5;
  o.position.set(x, SEA - 0.16 + 0.15 * Math.max(bow, stern, mid) + (0.85 * (bow + stern + mid)) / 3, z);
  o.rotation.set(pitch, b.heading, roll, "YXZ");
}

let loading: Promise<THREE.Group> | null = null;

function loadModels(): Promise<THREE.Group> {
  if (loading) return loading;
  loading = loadGltf("models/ukiyo/ukiyo.gltf.json").then((g) => {
    g.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const make = BLOCKS[mesh.name] ?? BLOCKS[mesh.name.replace(/\.\d+$/, "")];
      if (make) mesh.material = make();
      else console.warn("[ukiyo] no block for", mesh.name);
    });
    g.scene.userData.bake = "skip";
    return g.scene;
  });
  loading.catch((e: unknown) =>
    useMuseum.setState({
      loadNotice: `浮世之海載入失敗：ukiyo.gltf.json（${String(e).slice(0, 120)}）`,
    }),
  );
  return loading;
}

export function UkiyoModels() {
  const [scene, setScene] = useState<THREE.Group | null>(null);
  useEffect(() => {
    let alive = true;
    loadModels().then(
      (s) => alive && setScene(s),
      () => {},
    );
    return () => {
      alive = false;
    };
  }, []);
  // The boat is modelled once, at the origin; each on the water is a copy of its three blocks.
  const boats = useMemo(() => {
    if (!scene) return [];
    const parts = ["boat-hull", "boat-inside", "boat-trim"].flatMap((n) => scene.getObjectByName(n) ?? []);
    return BOATS.map((b) => {
      const o = new THREE.Group();
      parts.forEach((p) => o.add(Object.assign(p.clone(), { visible: true })));
      return { o, b };
    });
  }, [scene]);
  useEffect(() => {
    ["boat-hull", "boat-inside", "boat-trim"].forEach((n) => {
      const o = scene?.getObjectByName(n);
      if (o) o.visible = false;
    });
  }, [scene]);
  useFrame(() =>
    boats.forEach(({ o, b }, i) => {
      rideSwell(o, b);
      HULLS.value[i].set(b.at[0], b.at[1], b.heading, o.position.y + 0.2);
      HULL_PITCH.value[i] = Math.sin(o.rotation.x);
    }),
  );
  return scene ? (
    <>
      <primitive object={scene} />
      {boats.map(({ o }, i) => (
        <primitive key={i} object={o} />
      ))}
    </>
  ) : null;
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
    return flat("#f8f2ea");
  }, []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const state = useMemo(
    () =>
      Array.from({ length: PETALS }, (_, i) => {
        const r = (k: number) =>
          fract(Math.sin((i + 1) * 12.9898 + k * 78.233) * 43758.5453);
        return {
          p: new THREE.Vector3(
            lerpN(ISLAND.x0, ISLAND.x1, r(1)),
            0.2 + 4 * r(2),
            lerpN(ISLAND.z0, ISLAND.z1, r(3)),
          ),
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
        s.p.set(
          lerpN(ISLAND.x0, ISLAND.x1 - 3, Math.random()),
          3 + 1.5 * Math.random(),
          lerpN(ISLAND.z0, ISLAND.z1, Math.random()),
        );
      }
      e.set(t.current * s.spin + s.phase, t.current * s.spin * 0.7, s.phase);
      q.setFromEuler(e);
      m4.compose(s.p, q, one);
      im.setMatrixAt(i, m4);
    });
    im.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh
      ref={mesh}
      args={[geometry, material, PETALS]}
      frustumCulled={false}
    />
  );
}

function fract(x: number) {
  return x - Math.floor(x);
}
function lerpN(a: number, b: number, t: number) {
  return a + (b - a) * t;
}
