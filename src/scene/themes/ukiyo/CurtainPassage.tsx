import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { ambience } from '../../../audio/ambience';
import { useMuseum } from '../../../state/store';
import type { Passage } from '../../../world/world';
import { introTexture } from '../../Passage';
import { PRINT_BLEND } from '../../post/Woodblock';
import { clothMaterial, setClothMap } from './clothMaterial';
import { clothDesign, type ClothId } from './clothPatterns';

/**
 * The way into the floating world: a dim gatehouse hall hung with layer
 * after layer of dyed cloth, from the warm colours by the lobby to the
 * indigo of the sea. No lamp lights the cloth from the front: what one sees
 * is the light beyond each layer coming through it — paper lanterns hung
 * between the first layers, then the blue of the sea and sky — so the cloth
 * ahead glows amber, then dusk-violet, then sea-blue, and the last layer,
 * the great waves on white, stands against the open day.
 *
 * Walking through, each strip is pushed ahead and slides aside, then swings
 * back and settles. The sea and a wind bell grow louder layer by layer, and
 * the world turns into a print on the way (the woodblock pass fades in).
 *
 * Local frame: +z runs from the lobby (a) to the sea (b); s is metres from the lobby end.
 */

interface Layer {
  /** Metres from the lobby end. */
  z: number;
  design: ClothId;
  /** Strip centres across the hall and their widths. */
  strips: [number, number][];
  /** Bottom edge above the floor (the shop noren hangs short; the bolts nearly to the floor). */
  bottom: number;
  top: number;
  /** How much light gets through (fine cotton noren vs heavier cloth). */
  thin: number;
}

// Two hangings that alternate, so no gap lines up with the one behind it: each gap shows the next layer's colour.
const FULL: [number, number][] = [[-1.65, 0.92], [-0.55, 0.92], [0.55, 0.92], [1.65, 0.92]];
const HALF: [number, number][] = [[-1.93, 0.48], [-1.1, 0.98], [0, 0.98], [1.1, 0.98], [1.93, 0.48]];

const LAYERS: Layer[] = [
  { z: 0.45, design: 'noren', strips: [[-0.87, 0.84], [0, 0.84], [0.87, 0.84]], bottom: 2.2, top: 3.75, thin: 0.5 },
  { z: 1.4, design: 'asanoha', strips: FULL, bottom: 0.22, top: 5.4, thin: 0.75 },
  { z: 2.35, design: 'shippo', strips: HALF, bottom: 0.22, top: 5.4, thin: 0.75 },
  { z: 3.3, design: 'yagasuri', strips: FULL, bottom: 0.22, top: 5.4, thin: 0.75 },
  { z: 4.25, design: 'sakura', strips: HALF, bottom: 0.22, top: 5.4, thin: 0.8 },
  { z: 5.2, design: 'kumo', strips: FULL, bottom: 0.22, top: 5.4, thin: 0.8 },
  { z: 6.15, design: 'seigaiha', strips: HALF, bottom: 0.22, top: 5.4, thin: 0.8 },
  { z: 7.35, design: 'waves', strips: [[-1.08, 2.2], [1.1, 2.16]], bottom: 0.22, top: 5.5, thin: 0.7 },
];

/**
 * Floor lanterns (andon) standing by the walls between the first layers, [x, height of the glow, s]:
 * their light pools on the floor and leaks under the hems, and glows through the cloth beside them.
 */
const LANTERNS: [number, number, number][] = [
  [-1.92, 0.5, 0.93],
  [1.92, 0.5, 1.88],
  [-1.92, 0.5, 2.83],
  [1.92, 0.5, 3.78],
];
const LANTERN_COLOR = new THREE.Color(1.0, 0.6, 0.26).multiplyScalar(2.2);

/**
 * The light at each depth (linear RGB): the lobby's warm white at the door,
 * lantern amber, dusk at the middle where the warm light gives out, then the
 * sea's blue growing to open day at the far end.
 */
const PROFILE: [number, [number, number, number]][] = [
  [-0.4, [0.82, 0.7, 0.55]],
  [0.9, [0.5, 0.36, 0.22]],
  [2.6, [0.42, 0.27, 0.15]],
  [4.3, [0.4, 0.3, 0.36]],
  [5.5, [0.3, 0.44, 0.62]],
  [6.7, [0.36, 0.55, 0.85]],
  [7.6, [0.7, 0.88, 1.15]],
  [8.6, [1.1, 1.2, 1.3]],
];

function lightAt(s: number, out: THREE.Color) {
  if (s <= PROFILE[0][0]) return out.setRGB(...PROFILE[0][1]);
  for (let i = 1; i < PROFILE.length; i++) {
    const [s1, c1] = PROFILE[i];
    if (s <= s1) {
      const [s0, c0] = PROFILE[i - 1];
      const t = THREE.MathUtils.smoothstep(s, s0, s1);
      return out.setRGB(c0[0] + (c1[0] - c0[0]) * t, c0[1] + (c1[1] - c0[1]) * t, c0[2] + (c1[2] - c0[2]) * t);
    }
  }
  return out.setRGB(...PROFILE[PROFILE.length - 1][1]);
}

// ---------------------------------------------------------------------------
// The hall's own surfaces, lit by the same light: the depth's light from above and the lanterns' warm pools.

const surfaceVertex = /* glsl */ `
  uniform mat4 uToLocal;
  varying vec3 vP;   // passage-local
  varying vec3 vN;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vP = (uToLocal * w).xyz;
    vN = normalize(mat3(uToLocal) * mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

const surfaceFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uKind;       // 0 plain, 1 floor boards, 2 wall boards
  uniform sampler2D uProfile;
  uniform vec3 uLanterns[4];
  uniform vec3 uLanternColor;
  uniform float uHalfL;
  varying vec3 vP;
  varying vec3 vN;

  float hash11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }

  void main() {
    float s = vP.z + uHalfL;
    vec3 light = texture2D(uProfile, vec2(clamp((s + 0.6) / 9.6, 0.0, 1.0), 0.5)).rgb * 2.0 * 2.6;
    vec3 n = normalize(vN);
    // Light from the depth comes mostly from above and from the open ends; the corners stay dark.
    float k = 0.45 + 0.35 * max(n.y, 0.0) + 0.2 * abs(n.z);
    float low = vP.y < 0.01 ? 1.0 : mix(0.55, 1.0, smoothstep(0.0, 2.5, vP.y));
    vec3 col = light * k * low;
    for (int i = 0; i < 4; i++) {
      vec3 d = uLanterns[i] - vP;
      float r2 = dot(d, d);
      float lam = max(dot(n, normalize(d)), 0.0);
      col += uLanternColor * 1.2 * lam / (1.0 + r2 * 2.2);
    }
    vec3 base = uColor;
    if (uKind > 1.5 && vP.y > 1.1) base = vec3(0.32, 0.27, 0.2);
    if (uKind > 1.5 && abs(vP.y - 1.1) < 0.04) base = vec3(0.05, 0.035, 0.025);
    if (uKind > 0.5 && (uKind < 1.5 || vP.y < 1.1)) {
      // Boards: along the hall on the floor, upright on the walls; a dark seam between, each board its own tone.
      float a = (uKind < 1.5 ? vP.x : vP.z) / 0.24;
      float row = floor(a);
      float f = fract(a);
      float w = fwidth(a);
      float seam = 1.0 - smoothstep(0.0, max(w * 1.2, 0.03), min(f, 1.0 - f));
      base *= step(0.5, hash11(row * 3.7)) > 0.5 ? 1.12 : 0.86;
      base = mix(base, vec3(0.006, 0.006, 0.012), seam * 0.9);
    }
    gl_FragColor = vec4(base * col, 1.0);
  }
`;

function profileTexture() {
  const n = 64;
  const data = new Uint8Array(n * 4);
  const c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    lightAt(-0.6 + (9.6 * i) / (n - 1), c);
    // Stored at half: the far end goes above 1.
    data.set([Math.min(255, c.r * 127), Math.min(255, c.g * 127), Math.min(255, c.b * 127), 255], i * 4);
  }
  const t = new THREE.DataTexture(data, n, 1);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

function surfaceMaterial(color: string, kind: 0 | 1 | 2, shared: Record<string, THREE.IUniform>) {
  return new THREE.ShaderMaterial({
    vertexShader: surfaceVertex,
    fragmentShader: surfaceFragment,
    uniforms: { ...shared, uColor: { value: new THREE.Color(color) }, uKind: { value: kind } },
  });
}

// ---------------------------------------------------------------------------

/** A floor lantern (andon): a paper box in a dark wooden frame on four short legs, glowing warm, its lattice showing. */
function Lantern({ at }: { at: [number, number, number] }) {
  const [x, , z] = at;
  const paper = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 256;
    const ctx = c.getContext('2d')!;
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, '#f2b867');
    g.addColorStop(0.55, '#ffe6b0');
    g.addColorStop(1, '#f6c47a');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 256);
    // The lattice behind the paper: a cross bar or two and the frame's edge, as shadows.
    ctx.fillStyle = 'rgba(90,40,10,0.55)';
    ctx.fillRect(0, 0, 128, 6);
    ctx.fillRect(0, 250, 128, 6);
    ctx.fillRect(0, 0, 5, 256);
    ctx.fillRect(123, 0, 5, 256);
    ctx.fillStyle = 'rgba(90,40,10,0.3)';
    ctx.fillRect(0, 84, 128, 3);
    ctx.fillRect(0, 170, 128, 3);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, []);
  const mats = useMemo(
    () => ({
      paper: new THREE.MeshBasicMaterial({ map: paper, color: new THREE.Color(1.7, 1.45, 1.2) }),
      frame: new THREE.MeshBasicMaterial({ color: '#160f0b' }),
    }),
    [paper],
  );
  useEffect(() => () => (paper.dispose(), mats.paper.dispose(), mats.frame.dispose()), [paper, mats]);
  const W = 0.3;
  const H = 0.62;
  const foot = 0.16;
  return (
    <group position={[x, 0, z]}>
      <mesh position-y={foot + H / 2} material={mats.paper}>
        <boxGeometry args={[W, H, W]} />
      </mesh>
      {/* Corner posts from the floor to the top rail, and the rails. */}
      {[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, k]) => (
        <mesh key={`${i}${k}`} position={[(i * (W + 0.02)) / 2, (foot + H + 0.03) / 2, (k * (W + 0.02)) / 2]} material={mats.frame}>
          <boxGeometry args={[0.03, foot + H + 0.03, 0.03]} />
        </mesh>
      ))}
      {[foot, foot + H].map((y) => (
        <mesh key={y} position-y={y} material={mats.frame}>
          <boxGeometry args={[W + 0.05, 0.03, W + 0.05]} />
        </mesh>
      ))}
    </group>
  );
}

// ---------------------------------------------------------------------------

interface StripState {
  push: number;
  pushV: number;
  /** The hem, on a looser spring of its own: it trails the push and swings past as it falls back. */
  hem: number;
  hemV: number;
  spread: number;
  spreadV: number;
  /** +1 when the visitor comes from the lobby (pushing toward the sea), −1 the other way. */
  dir: number;
  touching: boolean;
}

const smooth = THREE.MathUtils.smoothstep;

export function CurtainPassage({ passage }: { passage: Passage }) {
  const { a, b, width: w, height: h, length: L, rotationY, leadsTo, doorWidths } = passage;
  const id = leadsTo.def.id;

  // The strips, flattened, with their materials.
  const strips = useMemo(() => {
    const c = new THREE.Color();
    return LAYERS.flatMap((layer, li) => {
      const design = clothDesign(layer.design);
      const span: [number, number, number, number] = [
        Math.min(...layer.strips.map(([x, sw]) => x - sw / 2)),
        Math.max(...layer.strips.map(([x, sw]) => x + sw / 2)),
        layer.top,
        layer.bottom,
      ];
      return layer.strips.map(([x, width], si) => {
        const m = clothMaterial({ design, span, stripX: x, width, top: layer.top, bottom: layer.bottom, layerZ: layer.z, thin: layer.thin, phase: li * 1.7 + si * 2.3 });
        setClothMap(m, design);
        m.uniforms.uLightSea.value.copy(lightAt(layer.z + 0.45, c));
        m.uniforms.uLightLobby.value.copy(lightAt(layer.z - 0.45, c));
        // The last layer's sea face stands in the open day: lit as fully as the print world around it.
        m.uniforms.uThroughSea.value.copy(m.uniforms.uLightSea.value);
        if (li === LAYERS.length - 1) {
          m.uniforms.uLightSea.value.setRGB(1.0, 0.97, 0.9);
          m.uniforms.uThroughSea.value.setRGB(0.55, 0.78, 1.15);
        }
        // The breeze off the sea: the last layers move most.
        m.uniforms.uWind.value = 0.012 + 0.05 * Math.pow(li / (LAYERS.length - 1), 1.6);
        if (li === 0) m.uniforms.uContact.value = layer.bottom + 0.3;
        m.uniforms.uGlowColor.value.copy(LANTERN_COLOR);
        // Lanterns on either side of this layer, within one gap.
        for (const [lx, ly, ls] of LANTERNS) {
          if (ls > layer.z && ls - layer.z < 1.0) m.uniforms.uGlowSea.value.set(lx, ly, 0.55, 2.4);
          if (ls < layer.z && layer.z - ls < 1.0) m.uniforms.uGlowLobby.value.set(lx, ly, 0.55, 2.4);
        }
        const geometry = new THREE.PlaneGeometry(width, layer.top - layer.bottom, Math.max(4, Math.round(width * 11)), 36);
        geometry.translate(0, -(layer.top - layer.bottom) / 2, 0);
        return { layer, li, x, width, material: m, geometry };
      });
    });
  }, []);
  useEffect(() => () => strips.forEach((s) => (s.material.dispose(), s.geometry.dispose())), [strips]);

  // Floor, walls, ceiling: lit by the same light as the cloth.
  const group = useRef<THREE.Group>(null);
  const surfaces = useMemo(() => {
    const shared = {
      uToLocal: { value: new THREE.Matrix4() },
      uProfile: { value: profileTexture() },
      uLanterns: { value: LANTERNS.map(([x, y, s]) => new THREE.Vector3(x, y, s - L / 2)) },
      uLanternColor: { value: LANTERN_COLOR },
      uHalfL: { value: L / 2 },
    };
    return {
      shared,
      floor: surfaceMaterial('#4a3524', 1, shared),
      wall: surfaceMaterial('#2c221b', 2, shared),
      plaster: surfaceMaterial('#6d6253', 0, shared),
      beam: surfaceMaterial('#1f1712', 0, shared),
    };
  }, [L]);
  useEffect(
    () => () => {
      surfaces.shared.uProfile.value.dispose();
      [surfaces.floor, surfaces.wall, surfaces.plaster, surfaces.beam].forEach((m) => m.dispose());
    },
    [surfaces],
  );

  const intro = useMemo(() => introTexture(leadsTo.def.name.zh, leadsTo.def.subtitle.zh, leadsTo.def.intro), [leadsTo]);
  useEffect(() => () => intro.dispose(), [intro]);

  const meshes = useRef<(THREE.Mesh | null)[]>([]);
  const state = useRef<StripState[]>(strips.map(() => ({ push: 0, pushV: 0, hem: 0, hemV: 0, spread: 0, spreadV: 0, dir: 1, touching: false })));
  const origin = useMemo(() => new THREE.Vector2(a[0], a[1]), [a]);
  const along = useMemo(() => new THREE.Vector2(b[0] - a[0], b[1] - a[1]).normalize(), [a, b]);
  const last = useRef<{ approach: string | null; door: string | null }>({ approach: null, door: null });
  const shore = useRef(-1);
  const lastBrush = useRef(0);

  useEffect(
    () => () => {
      PRINT_BLEND.value = null;
      ambience.setShore(0);
    },
    [],
  );

  useFrame((frame, delta) => {
    const p = frame.camera.position;
    const time = frame.clock.elapsedTime;
    const dx = p.x - origin.x;
    const dz = p.z - origin.y;
    const s = dx * along.x + dz * along.y;
    // Across: positive to the right walking toward the sea.
    const across = dx * along.y - dz * along.x;
    const inside = Math.abs(across) < w / 2 + 0.2 && s > -0.1 && s < L + 0.1;
    // The sea world is already there behind the cloth from the middle of the hall on; the lobby stays until then.
    const approach = inside || (s > -5 && s <= 0 && Math.abs(across) < w / 2 + 2) ? id : null;
    const atDoor = inside && s > L * 0.45 ? id : null;
    if (approach !== last.current.approach || atDoor !== last.current.door) {
      last.current = { approach, door: atDoor };
      useMuseum.setState({ approachOf: approach, atDoorOf: atDoor });
    }

    // Becoming a print on the way, and the sea growing louder.
    const st = useMuseum.getState();
    const t = THREE.MathUtils.clamp(s / L, 0, 1);
    PRINT_BLEND.value = inside ? smooth(t, 0.4, 0.97) : null;
    const sea = inside
      ? 0.06 + 0.94 * Math.pow(t, 1.5)
      : st.currentRoomId === id && st.insideRoom
        ? 1
        : approach && s <= 0
          ? 0.06 * (1 + s / 5)
          : 0;
    if (Math.abs(sea - shore.current) > 0.005) {
      shore.current = sea;
      ambience.setShore(sea);
    }

    if (group.current) {
      group.current.updateMatrixWorld();
      surfaces.shared.uToLocal.value.copy(group.current.matrixWorld).invert();
    }

    // The cloth: a stiff spring while a body leans into it, a loose one as it swings back and settles.
    const dt = Math.min(delta, 1 / 30) / 2;
    strips.forEach((strip, k) => {
      const m = strip.material;
      m.uniforms.uTime.value = time;
      const g = state.current[k];
      const { layer } = strip;
      const rel0 = s - layer.z;
      if (!inside || Math.abs(rel0) > 1.2) g.dir = rel0 < 0 ? 1 : -1;
      const rel = rel0 * g.dir;
      const half = strip.width / 2;
      const off = across - strip.x;
      const overlap = inside ? 1 - smooth(Math.abs(off), half - 0.1, half + 0.32) : 0;
      // Pushed ahead to stay a hand's breadth in front, then let go of as one passes; slid aside, away from the body.
      let pushT = rel < -0.5 ? 0 : rel < 0.3 ? rel + 0.5 : Math.max(0, 0.8 - (rel - 0.3) * 1.3);
      pushT *= overlap * g.dir * (strip.li === 0 ? 0.35 : 1);
      // Parted like a noren by a hand ahead of the body: it starts to open before one reaches it, so the next layer shows through.
      const part = smooth(rel, -0.85, -0.25) * (1 - smooth(rel, 0.35, 1.0));
      const spreadT = -Math.sign(off || 1) * overlap * 0.55 * part * (strip.li === 0 ? 0.5 : 1);
      const pushing = Math.abs(pushT) > Math.abs(g.push) - 0.02 && Math.abs(pushT) > 0.01;
      const [k1, c1] = pushing ? [80, 15] : [14, 2.6];
      for (let i = 0; i < 2; i++) {
        g.pushV += (k1 * (pushT - g.push) - c1 * g.pushV) * dt;
        g.push += g.pushV * dt;
        g.spreadV += (k1 * (spreadT - g.spread) - c1 * g.spreadV) * dt;
        g.spread += g.spreadV * dt;
        g.hemV += (22 * (g.push - g.hem) - 2.2 * g.hemV) * dt;
        g.hem += g.hemV * dt;
      }
      m.uniforms.uPush.value = g.push;
      m.uniforms.uHem.value = g.hem;
      if (overlap > 0.05) m.uniforms.uContactX.value = THREE.MathUtils.clamp(off, -half, half);
      m.uniforms.uSpread.value = g.spread;
      const touching = Math.abs(pushT) > 0.12;
      if (touching && !g.touching && time - lastBrush.current > 0.12) {
        lastBrush.current = time;
        ambience.clothBrush(overlap, layer.z / L);
      }
      g.touching = touching;
      // Pushed cloth can swing past the strips beside it; keep it drawn after them.
      const mesh = meshes.current[k];
      if (mesh) mesh.renderOrder = Math.abs(g.push) > 0.05 ? 1 : 0;
    });
  });

  const mid: [number, number, number] = [(a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2];
  const lobbyDoor = { w: doorWidths[0], h: 3.8 };
  return (
    <group ref={group} position={mid} rotation-y={rotationY}>
      <mesh rotation-x={-Math.PI / 2} material={surfaces.floor}>
        <planeGeometry args={[w, L]} />
      </mesh>
      {[1, -1].map((sd) => (
        <mesh key={sd} position={[(sd * w) / 2, h / 2, 0]} rotation-y={(-sd * Math.PI) / 2} material={surfaces.wall}>
          <planeGeometry args={[L, h]} />
        </mesh>
      ))}
      <mesh position={[0, h, 0]} rotation-x={Math.PI / 2} material={surfaces.plaster}>
        <planeGeometry args={[w, L]} />
      </mesh>
      {/* The lobby end: a dark wall round the lobby's smaller doorway. */}
      <group position-z={-L / 2 + 0.01}>
        {[1, -1].map((sd) => (
          <mesh key={sd} position={[(sd * (w + lobbyDoor.w)) / 4, h / 2, 0]} material={surfaces.wall}>
            <planeGeometry args={[(w - lobbyDoor.w) / 2, h]} />
          </mesh>
        ))}
        <mesh position={[0, (h + lobbyDoor.h) / 2, 0]} material={surfaces.wall}>
          <planeGeometry args={[lobbyDoor.w, h - lobbyDoor.h]} />
        </mesh>
      </group>
      {/* The gallery's name and introduction, on the wall beside the first noren. */}
      <mesh position={[w / 2 - 0.01, 1.7, -L / 2 + 0.95]} rotation-y={-Math.PI / 2}>
        <planeGeometry args={[0.85, 0.53]} />
        <meshBasicMaterial map={intro} transparent toneMapped={false} />
      </mesh>

      {LAYERS.map((layer, li) => (
        <group key={li} position-z={-L / 2 + layer.z}>
          {/* The rod the layer hangs from, and the posts it rests on at the walls. */}
          <mesh position-y={layer.top + 0.04} material={surfaces.beam}>
            <boxGeometry args={[w, 0.08, 0.08]} />
          </mesh>
          {[1, -1].map((sd) => (
            <mesh key={sd} position={[(sd * (w - 0.12)) / 2, h / 2, 0]} material={surfaces.beam}>
              <boxGeometry args={[0.12, h, 0.14]} />
            </mesh>
          ))}
        </group>
      ))}
      {strips.map((strip, k) => (
        <mesh
          key={k}
          ref={(m) => void (meshes.current[k] = m)}
          geometry={strip.geometry}
          material={strip.material}
          // Panels that overlap hang one a little behind the other.
          position={[strip.x, strip.layer.top, -L / 2 + strip.layer.z + (strip.x > 0 && strip.li === LAYERS.length - 1 ? 0.04 : 0)]}
          frustumCulled={false}
        />
      ))}
      {LANTERNS.map(([x, y, sl], i) => (
        <Lantern key={i} at={[x, y, -L / 2 + sl]} />
      ))}
    </group>
  );
}
