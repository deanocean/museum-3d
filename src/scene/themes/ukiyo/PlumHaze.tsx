import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';

/**
 * The plum grove beyond the island's edges, as Hiroshige prints it behind the old tree: rows of
 * trees seen as a haze of blossom, each a pale mass dotted white and pink, with ink twigs
 * through it and dark trunks below. Painted on cards (a canvas per variant) and stood in three
 * rows along the west, north and east edges, the rows behind paler, so the grove closes round
 * the island and hides the sea. The cards write depth where painted, so the key block draws
 * their outline as it does the modelled trees'. Each card turns to face the eye.
 */

const W_PX = 640;
const H_PX = 480;
const CARD_W = 5.2;
const CARD_H = (CARD_W * H_PX) / W_PX;

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** One card's painting: trunks, a mass of blossom haze, twigs and flowers in it. */
function paintCard(seed: number): THREE.CanvasTexture {
  const r = rng(seed * 7919 + 17);
  const c = document.createElement('canvas');
  c.width = W_PX;
  c.height = H_PX;
  const g = c.getContext('2d')!;
  const ink = '#2f2826';

  // Where the masses sit: two or three trees to a card.
  const trees = 2 + Math.floor(r() * 2);
  const crowns: { x: number; y: number; rx: number; ry: number }[] = [];
  for (let i = 0; i < trees; i++) {
    const x = W_PX * ((i + 0.5) / trees) + (r() - 0.5) * 60;
    crowns.push({ x, y: H_PX * (0.3 + r() * 0.12), rx: W_PX / trees / 2 + 40 + r() * 30, ry: H_PX * (0.2 + r() * 0.06) });
  }

  // Trunks: short, leaning, angular, forking into the crown.
  const limbs: [number, number, number, number, number][] = [];
  g.strokeStyle = ink;
  g.lineCap = 'round';
  for (const cr of crowns) {
    let x = cr.x + (r() - 0.5) * 50;
    let y = H_PX;
    const fy = cr.y + cr.ry * (0.6 + r() * 0.3);
    let w = 14 + r() * 6;
    const steps = 4;
    for (let k = 0; k < steps; k++) {
      const nx = x + (r() - 0.5) * 40;
      const ny = y - (H_PX - fy) / steps;
      limbs.push([x, y, nx, ny, w]);
      x = nx;
      y = ny;
      w *= 0.9;
    }
    for (let b = 0; b < 3 + Math.floor(r() * 2); b++) {
      let bx = x;
      let by = y;
      let bw = w * 0.6;
      let ang = -Math.PI / 2 + (r() - 0.5) * 2.2;
      for (let k = 0; k < 3; k++) {
        const L = 30 + r() * 40;
        const nx = bx + Math.cos(ang) * L;
        const ny = by + Math.sin(ang) * L;
        limbs.push([bx, by, nx, ny, bw]);
        bx = nx;
        by = ny;
        bw *= 0.65;
        ang += (r() - 0.5) * 1.2;
      }
    }
  }
  const strokeLimbs = (scale: number) => {
    for (const [x0, y0, x1, y1, w] of limbs) {
      g.lineWidth = Math.max(1.2, w * scale);
      g.beginPath();
      g.moveTo(x0, y0);
      g.lineTo(x1, y1);
      g.stroke();
    }
  };

  // The haze: a union of rounded lobes about each crown, one pale colour.
  const lobes: [number, number, number][] = [];
  for (const cr of crowns) {
    for (let k = 0; k < 26; k++) {
      const a = r() * Math.PI * 2;
      const d = Math.sqrt(r());
      // Kept inside the card, so no lobe is cut off in a straight edge.
      const rad = 22 + r() * 30;
      const x = Math.min(W_PX - rad - 3, Math.max(rad + 3, cr.x + Math.cos(a) * cr.rx * d * 0.85));
      const y = Math.max(rad + 3, cr.y + Math.sin(a) * cr.ry * d * 0.8);
      lobes.push([x, y, rad]);
    }
  }
  const massPath = new Path2D();
  for (const [x, y, rad] of lobes) {
    massPath.moveTo(x + rad, y);
    massPath.arc(x, y, rad, 0, Math.PI * 2);
  }
  strokeLimbs(1);
  g.fillStyle = '#f2e2df';
  g.fill(massPath);

  // Inside the haze: a paler bloom toward the top, ink twigs, then the flowers.
  g.save();
  g.clip(massPath);
  const grad = g.createLinearGradient(0, 0, 0, H_PX * 0.7);
  grad.addColorStop(0, 'rgba(255,250,244,0.9)');
  grad.addColorStop(1, 'rgba(255,250,244,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, W_PX, H_PX);
  g.globalAlpha = 0.7;
  strokeLimbs(0.35);
  g.globalAlpha = 1;
  g.strokeStyle = ink;
  for (let k = 0; k < 60; k++) {
    // Twigs: short, straight, mostly rising.
    const [x, y] = lobes[Math.floor(r() * lobes.length)];
    const a = -Math.PI / 2 + (r() - 0.5) * 1.6;
    const L = 18 + r() * 30;
    g.lineWidth = 1.3;
    g.beginPath();
    g.moveTo(x, y + 10);
    g.lineTo(x + Math.cos(a) * L, y + 10 + Math.sin(a) * L);
    g.stroke();
  }
  for (let k = 0; k < 900; k++) {
    const [x, y, rad] = lobes[Math.floor(r() * lobes.length)];
    const a = r() * Math.PI * 2;
    const d = Math.sqrt(r()) * rad;
    const px = x + Math.cos(a) * d;
    const py = y + Math.sin(a) * d;
    const pink = r() < 0.18;
    g.fillStyle = pink ? '#e4a3ae' : r() < 0.5 ? '#fffaf2' : '#f8ece6';
    const fr = 1.8 + r() * 2.2;
    for (let p = 0; p < 5; p++) {
      const pa = (p / 5) * Math.PI * 2;
      g.beginPath();
      g.arc(px + Math.cos(pa) * fr * 0.6, py + Math.sin(pa) * fr * 0.6, fr * 0.55, 0, Math.PI * 2);
      g.fill();
    }
  }
  g.restore();

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const VARIANTS = 4;

function hazeMaterial(map: THREE.Texture, far: number): THREE.ShaderMaterial {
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
        // Rows further back sink into the evening haze.
        gl_FragColor = vec4(mix(t.rgb, uHaze, uFar), 1.0);
        #include <fog_fragment>
      }`,
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      { uMap: { value: null }, uFar: { value: far }, uHaze: { value: new THREE.Color('#e8c7c4') } },
    ]),
    fog: true,
    side: THREE.DoubleSide,
  });
  m.uniforms.uMap.value = map;
  return m;
}

// Rows: (x0, z0, x1, z1, how far back 0..1). Keep clear of the teahouse (x 3.2..8.2 on the north side).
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
  const { textures, materials, cards } = useMemo(() => {
    const textures = Array.from({ length: VARIANTS }, (_, i) => paintCard(i + 1));
    const materials = new Map<string, THREE.ShaderMaterial>();
    const mat = (v: number, far: number) => {
      const key = `${v}:${far}`;
      let m = materials.get(key);
      if (!m) {
        m = hazeMaterial(textures[v], far);
        materials.set(key, m);
      }
      return m;
    };
    const r = rng(4242);
    const cards: { pos: [number, number, number]; yaw: number; scale: number; mat: THREE.ShaderMaterial }[] = [];
    ROWS.forEach(([x0, z0, x1, z1, far], ri) => {
      const L = Math.hypot(x1 - x0, z1 - z0);
      const step = CARD_W * 0.48;
      for (let s = (ri % 3) * step * 0.33; s <= L; s += step * (0.85 + 0.3 * r())) {
        const x = x0 + ((x1 - x0) * s) / L;
        const z = z0 + ((z1 - z0) * s) / L;
        if (z < -44.8 && x > 3.0 && x < 8.0 && far < 0.4) continue;
        // Face the island's middle, so from inside each card is seen nearly square on.
        const yaw = Math.atan2(CENTRE.x - x, CENTRE.y - z);
        const scale = (0.75 + 0.25 * r()) * (1 + far * 0.25);
        // The rows behind stand lower (their trunks sunk), so their crowns fill in under the near row's.
        cards.push({ pos: [x, -far * 4.2, z], yaw, scale, mat: mat(Math.floor(r() * VARIANTS), far) });
      }
    });
    return { textures, materials, cards };
  }, []);
  const geometry = useMemo(() => new THREE.PlaneGeometry(CARD_W, CARD_H).translate(0, CARD_H / 2 - 0.05, 0), []);
  useEffect(
    () => () => {
      geometry.dispose();
      textures.forEach((t) => t.dispose());
      materials.forEach((m) => m.dispose());
    },
    [geometry, textures, materials],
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
        <mesh key={i} geometry={geometry} material={c.mat} position={c.pos} rotation={[0, c.yaw, 0]} scale={c.scale} />
      ))}
    </group>
  );
}
