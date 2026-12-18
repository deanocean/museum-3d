import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { fresh } from '../../../lib/fresh';

/**
 * The plum grove beyond the island's edges, as Hiroshige prints it behind the old tree: grey twigs
 * and small white flowers with red buds, standing in a pale evening mist. The pictures are his,
 * cut from the print (scripts/ukiyo-art/trace_plum.py): two stretches of the grove, each stood
 * as cards (and mirrored) in rows along the west, north and east edges, the rows behind lower and
 * paler. They leave no depth (the ink pass would outline every twig again). Their mist is the plum station's horizon colour, so the grove's foot runs into the sky
 * and into Fuji's misted foot behind it: the garden at the foot of the mountain. The cards write
 * depth where painted, so the key block outlines them; each turns to face the eye.
 */

const PICTURES = [
  { file: 'textures/ukiyo/grove-a.png', aspect: 418 / 507 },
  { file: 'textures/ukiyo/grove-b.png', aspect: 475 / 482 },
];
const CARD_H = 3.6;

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function groveMaterial(map: THREE.Texture, far: number): THREE.ShaderMaterial {
  const m = new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      #include <fog_pars_vertex>
      void main() {
        vUv = uv;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform float uFar;
      uniform vec3 uHaze;
      varying vec2 vUv;
      #include <fog_pars_fragment>
      void main() {
        vec4 t = texture2D(uMap, vUv);
        if (t.a < 0.5) discard;
        // Rows further back sink into the evening mist.
        gl_FragColor = vec4(mix(t.rgb, uHaze, uFar), 1.0);
        #include <fog_fragment>
      }`,
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      { uMap: { value: null }, uFar: { value: far }, uHaze: { value: new THREE.Color('#f3ead4') } },
    ]),
    fog: true,
    side: THREE.DoubleSide,
    // No depth: the ink pass would ring every twig twice over (the print has drawn them already).
    // Drawn after the solid things, back to front.
    transparent: true,
    depthWrite: false,
  });
  m.uniforms.uMap.value = map;
  return m;
}

// Rows: (x0, z0, x1, z1, how far back 0..1), all inside the island's stone edge so the grass hides
// the sunk rows' feet. The west side, which faces the wave pier, has only the low rows, so from
// the pier one still sees the island's own trees above them. Keep clear of the teahouse.
const ROWS: [number, number, number, number, number][] = [
  [-13.2, -45.2, 8.4, -45.2, 0.0],
  [-13.5, -45.5, 8.6, -45.5, 0.25],
  [-13.8, -45.8, 8.8, -45.8, 0.45],
  [-13.4, -44.6, -13.4, -36.4, 0.25],
  [-13.8, -45.2, -13.8, -35.8, 0.45],
  [8.2, -44.4, 8.2, -36.4, 0.0],
  [8.5, -45.0, 8.5, -35.8, 0.25],
  [8.8, -45.6, 8.8, -35.2, 0.45],
];
const CENTRE = new THREE.Vector2(-2, -40);

export function PlumHaze() {
  const { textures, materials, geometries, cards } = useMemo(() => {
    const loader = new THREE.TextureLoader();
    const textures = PICTURES.map((p) => {
      const t = loader.load(fresh(p.file));
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 8;
      return t;
    });
    const geometries = PICTURES.map((p) => new THREE.PlaneGeometry(CARD_H * p.aspect, CARD_H).translate(0, CARD_H / 2 - 0.05, 0));
    const materials = new Map<string, THREE.ShaderMaterial>();
    const mat = (v: number, far: number) => {
      const key = `${v}:${far}`;
      let m = materials.get(key);
      if (!m) {
        m = groveMaterial(textures[v], far);
        materials.set(key, m);
      }
      return m;
    };
    const r = rng(4242);
    const cards: { pos: [number, number, number]; yaw: number; scale: [number, number, number]; v: number; mat: THREE.ShaderMaterial }[] = [];
    ROWS.forEach(([x0, z0, x1, z1, far], ri) => {
      const L = Math.hypot(x1 - x0, z1 - z0);
      const step = CARD_H * 0.62;
      for (let s = (ri % 3) * step * 0.33; s <= L; s += step * (0.8 + 0.3 * r())) {
        const x = x0 + ((x1 - x0) * s) / L;
        const z = z0 + ((z1 - z0) * s) / L;
        // Clear of the teahouse in the north-east corner: no card cuts across its roof.
        if (z < -44.8 && x > 2.5 && x < 8.5) continue;
        if (x > 8 && far < 0.1 && z < -40.5) continue;
        const yaw = Math.atan2(CENTRE.x - x, CENTRE.y - z);
        const k = (0.85 + 0.3 * r()) * (1 + far * 0.35);
        const v = Math.floor(r() * PICTURES.length);
        // Mirrored at random, so the two pictures do not repeat in step.
        const flip = r() < 0.5 ? -1 : 1;
        // The rows behind stand lower (their feet sunk), their crowns filling in over the near row's.
        cards.push({ pos: [x, -far * 2.2, z], yaw, scale: [k * flip, k, k], v, mat: mat(v, far) });
      }
    });
    return { textures, materials, geometries, cards };
  }, []);
  useEffect(
    () => () => {
      geometries.forEach((g) => g.dispose());
      textures.forEach((t) => t.dispose());
      materials.forEach((m) => m.dispose());
    },
    [geometries, textures, materials],
  );
  // Each card turns about its trunk to face the eye, so from the pier or the lagoon outside the
  // grove it never shows as a thin pink sheet edge-on.
  const group = useRef<THREE.Group>(null);
  const eye = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera }) => {
    const g = group.current;
    if (!g) return;
    g.worldToLocal(camera.getWorldPosition(eye));
    for (const m of g.children) m.rotation.y = Math.atan2(eye.x - m.position.x, eye.z - m.position.z);
  });
  return (
    <group ref={group}>
      {cards.map((c, i) => (
        <mesh key={i} geometry={geometries[c.v]} material={c.mat} position={c.pos} rotation={[0, c.yaw, 0]} scale={c.scale} />
      ))}
    </group>
  );
}
