import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { getPainting } from '../../content/paintings';
import type { PaintingPlacement } from '../../content/types';
import { textTexture } from '../../lib/proceduralTextures';
import { pointOnWall, toLocal, type Wall } from '../../lib/geometry';
import { useMuseum } from '../../state/store';
import { PORTALS } from '../../world/portals';
import { usePaintingTexture } from '../paintingTexture';
import { usePortalMaterial } from '../worlds/PortalWindow';
import type { Portal } from '../../world/portals';
import type { ThemeProps } from './types';

/**
 * Gallery VI, the hall of forms: the inside of a camera obscura. Nothing is
 * built but a polished black-and-white marble floor that runs out into the
 * dark; the works hang in the air as windows of light, each throwing a beam
 * of its hour of the day down across the floor, where it lands as a pool
 * coloured by the painting. High overhead, faintly, the day's sky drifts
 * upside down, as the world outside does on the ceiling of a camera obscura.
 */

/** The hour each work shows, and how its light falls (sun elevation and swing, degrees). */
const HOURS: Record<string, { label: string; elevation: number; swing: number; color: string }> = {
  'view-of-delft': { label: '清晨七點', elevation: 17, swing: -26, color: '#c9d8ff' },
  'little-street': { label: '上午十點', elevation: 31, swing: -14, color: '#fff1dc' },
  milkmaid: { label: '正午', elevation: 44, swing: 0, color: '#fff8ea' },
  'delft-courtyard': { label: '午後三點', elevation: 31, swing: 14, color: '#ffe2b8' },
  'windmill-wijk': { label: '黃昏六點', elevation: 16, swing: 26, color: '#ffb070' },
};

/** Radius of the marble floor; beyond it is only dark. */
const FLOOR_RADIUS = 26;
/** Fraction of the mirrored windows under the floor that shows through its polish. */
const FLOOR_OPACITY = 0.8;

interface WindowSpot {
  spot: PaintingPlacement;
  wall: Wall;
  /** Centre of the window, room-local. */
  centre: THREE.Vector3;
  width: number;
  height: number;
  /** Unit vectors, room-local: along the window to the right, out of it, and the light's travel. */
  right: THREE.Vector3;
  normal: THREE.Vector3;
  light: THREE.Vector3;
  color: THREE.Color;
  hour: string;
}

export function FigurativeTheme({ room }: ThemeProps) {
  const { def, placement } = room;
  const windows = useMemo<WindowSpot[]>(
    () =>
      def.paintings.map((spot) => {
        const wall = room.walls[spot.wall];
        const painting = getPainting(spot.paintingId);
        const scale = spot.scale ?? 1;
        const [x, z] = pointOnWall(wall, spot.offset, 0.02);
        const right = new THREE.Vector3(wall.dir[0], 0, wall.dir[1]);
        const normal = new THREE.Vector3(wall.inward[0], 0, wall.inward[1]);
        const hour = HOURS[spot.paintingId] ?? { label: '', elevation: 30, swing: 0, color: '#ffffff' };
        const el = THREE.MathUtils.degToRad(hour.elevation);
        const sw = THREE.MathUtils.degToRad(hour.swing);
        const light = normal
          .clone()
          .multiplyScalar(Math.cos(el) * Math.cos(sw))
          .addScaledVector(right, Math.cos(el) * Math.sin(sw))
          .add(new THREE.Vector3(0, -Math.sin(el), 0))
          .normalize();
        return {
          spot,
          wall,
          centre: new THREE.Vector3(x, spot.centerHeight ?? 1.6, z),
          width: (painting.sizeCm.w / 100) * scale,
          height: (painting.sizeCm.h / 100) * scale,
          right,
          normal,
          light,
          color: new THREE.Color(hour.color),
          hour: hour.label,
        };
      }),
    [def, room.walls],
  );

  // Painter's spots, room-local (only for works one can walk into).
  const painterSpots = useMemo(
    () => PORTALS.filter((p) => p.window.roomId === def.id).map((p) => ({ id: p.world.def.id, at: toLocal(p.painterSpot, placement), yaw: p.facingYaw - placement.rotation })),
    [def.id, placement],
  );

  return (
    <group position={[placement.position[0], 0, placement.position[1]]} rotation-y={placement.rotation}>
      <MarbleFloor />
      <InvertedSky />
      {windows.map((w) => (
        <group key={w.spot.paintingId}>
          <HangingWindow w={w} />
          <LightBeam w={w} />
          <FloorPlaque w={w} />
        </group>
      ))}
      <Dust windows={windows} />
      {painterSpots.map((p) => (
        <PainterMark key={p.id} at={p.at} yaw={p.yaw} />
      ))}
      {def.doorways.map((door, i) => (
        <GateOfLight key={i} wall={room.walls[door.wall]} offset={door.offset} width={door.width} height={door.height} />
      ))}
    </group>
  );
}

// ---- marble ---------------------------------------------------------------

/** A diagonal chequer of white and black marble, 0.62 m squares, with soft veins (GLSL). */
const MARBLE = /* glsl */ `
  float mhash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
  float mnoise(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(mhash(i), mhash(i + vec2(1, 0)), u.x), mix(mhash(i + vec2(0, 1)), mhash(i + vec2(1, 1)), u.x), u.y);
  }
  float mfbm(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * mnoise(p); p *= 2.03; a *= 0.5; } return s; }
  // Returns the albedo of the floor at a room-local x/z point.
  vec3 marble(vec2 xz) {
    vec2 d = mat2(0.70710678, -0.70710678, 0.70710678, 0.70710678) * xz / 0.62;
    vec2 cell = floor(d);
    float black = mod(cell.x + cell.y, 2.0);
    vec2 f = fract(d);
    float grout = smoothstep(0.0, 0.012, min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)));
    float seed = mhash(cell);
    vec2 q = xz * 2.2 + seed * 17.0;
    float vein = abs(sin((q.x * 0.8 + q.y * 0.45) * 2.0 + mfbm(q * 1.3) * 6.0));
    vein = 1.0 - smoothstep(0.0, 0.08, vein);
    float cloud = mfbm(q * 0.7);
    vec3 white = vec3(0.6, 0.575, 0.53) * (0.92 + 0.1 * cloud) - vein * vec3(0.16, 0.16, 0.15);
    vec3 dark = vec3(0.018, 0.017, 0.016) * (0.8 + 0.5 * cloud) + vein * vec3(0.05, 0.05, 0.048);
    return mix(white, dark, black) * mix(0.55, 1.0, grout);
  }
`;

function MarbleFloor() {
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        uniforms: { uOpacity: { value: FLOOR_OPACITY } },
        vertexShader: /* glsl */ `
          varying vec2 vXZ;
          varying vec3 vWorld;
          void main() {
            vXZ = position.xy * vec2(1.0, -1.0);
            vec4 w = modelMatrix * vec4(position, 1.0);
            vWorld = w.xyz;
            gl_Position = projectionMatrix * viewMatrix * w;
          }
        `,
        fragmentShader: /* glsl */ `
          ${MARBLE}
          uniform float uOpacity;
          varying vec2 vXZ;
          varying vec3 vWorld;
          void main() {
            // Only the faintest ambient: the floor is lit by the windows' pools (drawn over it).
            float r = length(vXZ);
            float fade = 1.0 - smoothstep(9.0, ${FLOOR_RADIUS.toFixed(1)}, r);
            vec3 col = marble(vXZ) * 0.05 * fade;
            gl_FragColor = vec4(col, mix(1.0, uOpacity, fade));
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }
        `,
      }),
    [],
  );
  useEffect(() => () => material.dispose(), [material]);
  return (
    <mesh rotation-x={-Math.PI / 2} material={material} renderOrder={0} userData={{ bake: 'skip' }}>
      <circleGeometry args={[FLOOR_RADIUS, 96]} />
    </mesh>
  );
}

// ---- windows --------------------------------------------------------------

/** A work as a window of light: the picture, a hairline of light round it, a halo, and its reflection. */
function HangingWindow({ w }: { w: WindowSpot }) {
  const painting = useMemo(() => getPainting(w.spot.paintingId), [w.spot.paintingId]);
  const focused = useMuseum((s) => s.focusedPaintingId === painting.id);
  const texture = usePaintingTexture(painting, focused);
  const portal = useMemo(() => PORTALS.find((p) => p.window.painting.id === painting.id), [painting.id]);
  const mats = useMemo(
    () => ({
      picture: new THREE.MeshBasicMaterial({ fog: false }),
      rim: new THREE.MeshBasicMaterial({ color: w.color.clone().multiplyScalar(1.6), toneMapped: false, fog: false }),
      lacquer: new THREE.MeshBasicMaterial({ color: '#0a0908', fog: false }),
      // Under the floor the reflection sinks into the dark within a metre or so.
      sink: new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { uHeight: { value: w.height }, uBottom: { value: w.centre.y - w.height / 2 } },
        vertexShader: 'varying float vDown; uniform float uHeight; uniform float uBottom; void main(){ vDown = uBottom + uv.y * uHeight; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: 'varying float vDown; void main(){ gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0 - exp(-max(vDown, 0.0) * 1.4)); }',
      }),
      halo: new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: { uColor: { value: w.color }, uAspect: { value: w.width / w.height } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: /* glsl */ `
          varying vec2 vUv;
          uniform vec3 uColor;
          void main() {
            // Soft light spilling round the edges of the window into the dark.
            vec2 d = max(abs(vUv - 0.5) * 2.0 - vec2(0.53, 0.59), 0.0) / vec2(0.47, 0.41);
            float a = exp(-length(d) * 4.5) * (1.0 - smoothstep(0.7, 1.0, length(d))) * 0.07;
            gl_FragColor = vec4(uColor * a, 1.0);
          }
        `,
      }),
    }),
    [w],
  );
  useEffect(() => {
    mats.picture.map = texture;
    mats.picture.needsUpdate = true;
  }, [mats, texture]);
  useEffect(() => () => Object.values(mats).forEach((m) => m.dispose()), [mats]);

  const t = 0.01;
  // A deep reveal of black lacquer: the picture sits back in the wall of dark, like a window.
  const REVEAL = 0.18;
  const LIP = 0.06;
  const reveal = (
    <>
      {[
        [0, w.height / 2 + LIP / 2, w.width + LIP * 2, LIP],
        [0, -w.height / 2 - LIP / 2, w.width + LIP * 2, LIP],
        [-w.width / 2 - LIP / 2, 0, LIP, w.height],
        [w.width / 2 + LIP / 2, 0, LIP, w.height],
      ].map(([x, y, sx, sy], i) => (
        <mesh key={i} material={mats.lacquer} position={[x, y, REVEAL / 2]}>
          <boxGeometry args={[sx, sy, REVEAL]} />
        </mesh>
      ))}
    </>
  );
  const frame = (
    <>
      {[
        [0, w.height / 2, w.width + t, t],
        [0, -w.height / 2, w.width + t, t],
        [-w.width / 2, 0, t, w.height + t],
        [w.width / 2, 0, t, w.height + t],
      ].map(([x, y, sx, sy], i) => (
        <mesh key={i} material={mats.rim} position={[x, y, 0.003]}>
          <planeGeometry args={[sx, sy]} />
        </mesh>
      ))}
    </>
  );
  const pictureMaterial = portal ? <PortalPicture portal={portal} w={w} fallback={texture} /> : null;
  const picture = (mirror: boolean) =>
    pictureMaterial ? (
      <PortalPicture portal={portal!} w={w} fallback={texture} mirror={mirror} />
    ) : (
      <mesh material={mats.picture} userData={mirror ? undefined : { paintingId: painting.id }}>
        <planeGeometry args={[w.width, w.height]} />
      </mesh>
    );
  return (
    <>
      <group position={w.centre} rotation-y={w.wall.facingAngle}>
        <mesh material={mats.halo} position-z={-0.02}>
          <planeGeometry args={[w.width * 1.9, w.height * 1.7]} />
        </mesh>
        {picture(false)}
        {frame}
        {reveal}
      </group>
      {/* Its reflection in the polished floor: the same window, upside down under it, fading with depth. */}
      <group position={[w.centre.x, -w.centre.y, w.centre.z]} rotation-y={w.wall.facingAngle} scale-y={-1}>
        {picture(true)}
        {reveal}
        <mesh material={mats.sink} position-z={0.004}>
          <planeGeometry args={[w.width, w.height]} />
        </mesh>
      </group>
    </>
  );
}

/**
 * A window onto a painted world. The window and its reflection share one live
 * view, drawn by whichever of the two mounts it (see usePortalMaterial).
 */
const portalMaterials = new Map<string, THREE.ShaderMaterial>();
function PortalPicture({ portal, w, fallback, mirror }: { portal: Portal; w: WindowSpot; fallback: THREE.Texture; mirror?: boolean }) {
  return mirror ? <MirroredPortal portal={portal} w={w} /> : <LivePortal portal={portal} w={w} fallback={fallback} />;
}
function LivePortal({ portal, w, fallback }: { portal: Portal; w: WindowSpot; fallback: THREE.Texture }) {
  const material = usePortalMaterial(portal, w.width, w.height, fallback);
  portalMaterials.set(portal.world.def.id, material);
  return (
    <mesh material={material} userData={{ paintingId: portal.window.painting.id }}>
      <planeGeometry args={[w.width, w.height]} />
    </mesh>
  );
}
function MirroredPortal({ portal, w }: { portal: Portal; w: WindowSpot }) {
  const material = portalMaterials.get(portal.world.def.id);
  return material ? (
    <mesh material={material}>
      <planeGeometry args={[w.width, w.height]} />
    </mesh>
  ) : null;
}

// ---- light ----------------------------------------------------------------

/** Where the light through one window lands: the window's corners carried along the light to the floor. */
function beamCorners(w: WindowSpot) {
  const corners = [
    [-0.5, -0.5],
    [0.5, -0.5],
    [0.5, 0.5],
    [-0.5, 0.5],
  ].map(([a, b]) =>
    w.centre
      .clone()
      .addScaledVector(w.right, a * w.width)
      .add(new THREE.Vector3(0, b * w.height, 0))
      .addScaledVector(w.normal, 0.04),
  );
  const floor = corners.map((c) => c.clone().addScaledVector(w.light, c.y / -w.light.y).setY(0.004));
  return { corners, floor };
}

/** The shaft of light through the window and its pool on the floor, coloured by the painting. */
function LightBeam({ w }: { w: WindowSpot }) {
  const painting = useMemo(() => getPainting(w.spot.paintingId), [w.spot.paintingId]);
  const texture = usePaintingTexture(painting, false);
  const { shaft, pool, materials } = useMemo(() => {
    const { corners, floor } = beamCorners(w);
    // The shaft: four faces swept from the window's edges to the pool's.
    const shaft = new THREE.BufferGeometry();
    const pos: number[] = [];
    const uv: number[] = [];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      const quad = [corners[i], corners[j], floor[j], floor[i]];
      const quv = [
        [i / 4, 0],
        [(i + 1) / 4, 0],
        [(i + 1) / 4, 1],
        [i / 4, 1],
      ];
      for (const k of [0, 1, 2, 0, 2, 3]) {
        pos.push(quad[k].x, quad[k].y, quad[k].z);
        uv.push(quv[k][0], quv[k][1]);
      }
    }
    shaft.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    shaft.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    // The pool: the floor quad, uv matching the picture (u across, v up the window).
    const pool = new THREE.BufferGeometry();
    const p = [floor[0], floor[1], floor[2], floor[3]];
    pool.setAttribute('position', new THREE.Float32BufferAttribute([p[0], p[1], p[2], p[0], p[2], p[3]].flatMap((v) => [v.x, v.y, v.z]), 3));
    pool.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1], 2));
    const shaftMaterial = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      fog: false,
      uniforms: { uColor: { value: w.color }, uTime: { value: 0 } },
      vertexShader: 'varying vec2 vUv; varying vec3 vWorld; void main(){ vUv = uv; vec4 wp = modelMatrix * vec4(position,1.0); vWorld = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }',
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vWorld;
        uniform vec3 uColor;
        uniform float uTime;
        float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        float n(vec2 p) { vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
        void main() {
          // Strongest at the window, thinning toward the floor; soft at its edges; slow drifting haze.
          float along = pow(clamp(1.0 - vUv.y, 0.0, 1.0), 1.3) * 0.85 + 0.15;
          float side = fract(vUv.x * 4.0);
          float edge = smoothstep(0.0, 0.18, side) * (1.0 - smoothstep(0.82, 1.0, side));
          float haze = 0.75 + 0.25 * n(vWorld.xz * 1.6 + vec2(uTime * 0.05, -uTime * 0.03) + vWorld.y);
          gl_FragColor = vec4(uColor * 0.06 * along * (0.45 + 0.55 * edge) * haze, 1.0);
        }
      `,
    });
    const poolMaterial = new THREE.ShaderMaterial({
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      uniforms: { uColor: { value: w.color }, uMap: { value: null as THREE.Texture | null } },
      vertexShader: 'varying vec2 vUv; varying vec2 vXZ; void main(){ vUv = uv; vXZ = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: /* glsl */ `
        ${MARBLE}
        varying vec2 vUv;
        varying vec2 vXZ;
        uniform vec3 uColor;
        uniform sampler2D uMap;
        void main() {
          // The light that came through the picture, blurred, lighting the marble.
          vec3 tint = texture2D(uMap, vUv, 5.5).rgb;
          vec3 light = uColor * mix(vec3(1.0), tint * 1.6 + 0.15, 0.55);
          vec2 e = min(vUv, 1.0 - vUv);
          float soft = smoothstep(0.0, 0.08, e.x) * smoothstep(0.0, 0.05, e.y);
          float falloff = mix(1.0, 0.55, vUv.y);
          gl_FragColor = vec4(marble(vXZ) * light * 0.95 * soft * falloff, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    return { shaft, pool, materials: { shaft: shaftMaterial, pool: poolMaterial } };
  }, [w]);
  useEffect(() => {
    materials.pool.uniforms.uMap.value = texture;
  }, [materials, texture]);
  useEffect(
    () => () => {
      shaft.dispose();
      pool.dispose();
      materials.shaft.dispose();
      materials.pool.dispose();
    },
    [shaft, pool, materials],
  );
  useFrame((_, delta) => {
    materials.shaft.uniforms.uTime.value += delta;
  });
  return (
    <>
      <mesh geometry={pool} material={materials.pool} renderOrder={1} />
      <mesh geometry={shaft} material={materials.shaft} renderOrder={2} />
    </>
  );
}

/** Motes of dust turning slowly in the shafts of light. */
function Dust({ windows }: { windows: WindowSpot[] }) {
  const dpr = useThree((s) => s.viewport.dpr);
  const { geometry, material } = useMemo(() => {
    const PER = 160;
    const pos: number[] = [];
    const seed: number[] = [];
    const col: number[] = [];
    let s = 7;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (const w of windows) {
      for (let i = 0; i < PER; i++) {
        const a = rnd() - 0.5;
        const b = rnd() - 0.5;
        const start = w.centre.clone().addScaledVector(w.right, a * w.width).add(new THREE.Vector3(0, b * w.height, 0));
        const reach = start.y / -w.light.y;
        const p = start.addScaledVector(w.light, Math.pow(rnd(), 1.4) * reach);
        pos.push(p.x, p.y, p.z);
        seed.push(rnd() * 100);
        col.push(w.color.r, w.color.g, w.color.b);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geometry.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 1));
    geometry.setAttribute('aColor', new THREE.Float32BufferAttribute(col, 3));
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
      uniforms: { uTime: { value: 0 }, uDpr: { value: dpr } },
      vertexShader: /* glsl */ `
        attribute float aSeed;
        attribute vec3 aColor;
        uniform float uTime;
        uniform float uDpr;
        varying vec3 vColor;
        varying float vTwinkle;
        void main() {
          vec3 p = position + vec3(sin(uTime * 0.11 + aSeed), sin(uTime * 0.07 + aSeed * 1.7) * 0.6, cos(uTime * 0.09 + aSeed * 0.7)) * 0.12;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = 2.4 * uDpr * (3.0 / max(1.0, -mv.z));
          vColor = aColor;
          vTwinkle = 0.4 + 0.6 * pow(max(0.0, 0.5 + 0.5 * sin(uTime * (0.6 + fract(aSeed) * 1.2) + aSeed * 3.0)), 3.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vColor;
        varying float vTwinkle;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          float a = 1.0 - smoothstep(0.0, 1.0, d);
          gl_FragColor = vec4(vColor * a * vTwinkle * 0.5, 1.0);
        }
      `,
    });
    return { geometry, material };
  }, [windows, dpr]);
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );
  useFrame((_, delta) => {
    material.uniforms.uTime.value += delta;
  });
  return <points geometry={geometry} material={material} renderOrder={3} />;
}

/** High overhead, faint: the day's sky upside down, drifting as clouds do, as on a camera obscura's ceiling. */
function InvertedSky() {
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        fog: false,
        uniforms: { uTime: { value: 0 } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: /* glsl */ `
          ${MARBLE}
          varying vec2 vUv;
          uniform float uTime;
          void main() {
            vec2 p = (vUv - 0.5) * 5.0;
            float clouds = mfbm(p * 1.3 + vec2(uTime * 0.012, uTime * 0.004));
            clouds = smoothstep(0.45, 0.85, clouds);
            vec3 sky = mix(vec3(0.05, 0.08, 0.14), vec3(0.2, 0.2, 0.21), clouds);
            float fade = 1.0 - smoothstep(0.15, 0.5, length(vUv - 0.5));
            gl_FragColor = vec4(sky * fade * 0.25, fade);
            #include <colorspace_fragment>
          }
        `,
      }),
    [],
  );
  useEffect(() => () => material.dispose(), [material]);
  useFrame((_, delta) => {
    material.uniforms.uTime.value += delta;
  });
  return (
    <mesh position-y={11} rotation-x={Math.PI / 2} material={material}>
      <planeGeometry args={[46, 46]} />
    </mesh>
  );
}

// ---- words and marks on the floor -----------------------------------------

const SERIF = '"Noto Serif TC", "Songti TC", "PMingLiU", serif';

/** A brass-lettered line set into the floor before each window: the hour, the title, the painter. */
function FloorPlaque({ w }: { w: WindowSpot }) {
  const painting = useMemo(() => getPainting(w.spot.paintingId), [w.spot.paintingId]);
  const tex = useMemo(
    () =>
      textTexture(1536, 256, (ctx, W, H) => {
        ctx.clearRect(0, 0, W, H);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#d9b77a';
        ctx.font = `500 64px ${SERIF}`;
        ctx.fillText(`${w.hour}　·　${painting.title.zh}`, W / 2, H * 0.36);
        ctx.font = `400 42px ${SERIF}`;
        ctx.fillStyle = '#a88f63';
        ctx.fillText(`${painting.artist.zh}，${painting.year}`, W / 2, H * 0.74);
      }),
    [w.hour, painting],
  );
  const material = useMemo(() => new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }), [tex]);
  useEffect(
    () => () => {
      tex.dispose();
      material.dispose();
    },
    [tex, material],
  );
  const at = w.centre.clone().addScaledVector(w.normal, 1.15);
  return (
    <group position={[at.x, 0.006, at.z]} rotation-y={w.wall.facingAngle}>
      <mesh rotation-x={-Math.PI / 2} material={material} renderOrder={4}>
        <planeGeometry args={[1.5, 0.25]} />
      </mesh>
    </group>
  );
}

/** A small brass ring in the floor where the painter stood: from here the window is the painting. */
function PainterMark({ at, yaw }: { at: [number, number] | readonly [number, number]; yaw: number }) {
  const tex = useMemo(
    () =>
      textTexture(512, 128, (ctx, W, H) => {
        ctx.clearRect(0, 0, W, H);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#c9a66b';
        ctx.font = `500 54px ${SERIF}`;
        ctx.fillText('畫家站的地方', W / 2, H / 2);
      }),
    [],
  );
  const mats = useMemo(
    () => ({
      ring: new THREE.MeshBasicMaterial({ color: new THREE.Color('#d6b27a').multiplyScalar(0.9), polygonOffset: true, polygonOffsetFactor: -4 }),
      text: new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }),
    }),
    [tex],
  );
  useEffect(
    () => () => {
      tex.dispose();
      Object.values(mats).forEach((m) => m.dispose());
    },
    [tex, mats],
  );
  return (
    <group position={[at[0], 0.006, at[1]]} rotation-y={yaw}>
      <mesh rotation-x={-Math.PI / 2} material={mats.ring} renderOrder={4}>
        <ringGeometry args={[0.2, 0.215, 64]} />
      </mesh>
      {/* Read standing on the ring, facing the window. */}
      <mesh rotation-x={-Math.PI / 2} position-z={-0.42} material={mats.text} renderOrder={4}>
        <planeGeometry args={[0.6, 0.15]} />
      </mesh>
    </group>
  );
}

/** The way back to the lobby: no wall, only the outline of a doorway drawn in thin light. */
function GateOfLight({ wall, offset, width, height }: { wall: Wall; offset: number; width: number; height: number }) {
  const material = useMemo(() => new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffe7c2').multiplyScalar(1.4), toneMapped: false, fog: false }), []);
  useEffect(() => () => material.dispose(), [material]);
  const [x, z] = pointOnWall(wall, offset, 0.01);
  const t = 0.016;
  return (
    <group position={[x, 0, z]} rotation-y={wall.facingAngle} userData={{ bake: 'skip' }}>
      <mesh position={[-width / 2, height / 2, 0]} material={material}>
        <boxGeometry args={[t, height, t]} />
      </mesh>
      <mesh position={[width / 2, height / 2, 0]} material={material}>
        <boxGeometry args={[t, height, t]} />
      </mesh>
      <mesh position={[0, height, 0]} material={material}>
        <boxGeometry args={[width + t, t, t]} />
      </mesh>
    </group>
  );
}
