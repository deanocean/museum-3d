import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { GARDEN } from '../../../content/rooms/garden';
import type { Vec2 } from '../../../content/types';
import { carrier } from '../../../player/carrier';
import { playerRig } from '../../../player/PlayerController';
import { useMuseum } from '../../../state/store';
import { BOAT, buildBoat, buildMooring } from './boat';
import { DAY, MIST } from './daylight';

/**
 * The way into the garden: the boat at the landing (GARDEN.ferry). Walk into
 * it and it carries you, seated, down the route while the mist lifts
 * (MIST.clear, read by daylight.ts), and sets you ashore on the lawn; from
 * there it takes you back into the mist and to the door. You can look round
 * freely the whole way; the view turns with the boat.
 *
 * While carrying, it drives the player controller through `carrier`, which
 * the controller ticks first thing each frame, so boat and eye always agree.
 */
const F = GARDEN.ferry;
const ROUTE = new THREE.CatmullRomCurve3(
  F.route.map(([x, z]) => new THREE.Vector3(x, 0, z)),
  false,
  'centripetal',
);
const LENGTH = ROUTE.getLength();

/** Points along the route every `step` metres (room-local x, z), for clearing lilies out of the boat's way. */
export function routeSamples(step = 0.4): Vec2[] {
  const n = Math.ceil(LENGTH / step);
  return Array.from({ length: n + 1 }, (_, i) => {
    const p = ROUTE.getPointAt(i / n);
    return [p.x, p.z] as Vec2;
  });
}

/** Set by the garden once its model is in: until then the boat lingers in the mist rather than show an empty pond. */
export const FERRY = { ready: false };

type Phase = 'moored' | 'boarding' | 'sailing' | 'alighting';
type Side = 'landing' | 'lawn';

const BOARD_TIME = 1.5;
const ALIGHT_TIME = 1.7;
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const inBox = (p: THREE.Vector3, b: { x0: number; x1: number; z0: number; z1: number }) => p.x >= b.x0 && p.x <= b.x1 && p.z >= b.z0 && p.z <= b.z1;
/** On the landing at the door (room-local), where the mist stays thick. */
const onLanding = (p: THREE.Vector3) => p.z > GARDEN.landing.z0 - 0.05 && Math.abs(p.x) < GARDEN.landing.x1 + 0.3;

/** How clear the air is `f` of the way along a crossing (dir +1 in, −1 out). */
function clearness(f: number, dir: number) {
  // In: some five seconds of mist, then the garden comes back over the next eight or so.
  // Out: the mist closes in sooner, and the door is there in it.
  return dir > 0 ? smooth(0.27, 0.9, f) : 1 - smooth(0.05, 0.62, f);
}

export function Ferry({ rotation }: { rotation: number }) {
  const boat = useMemo(() => {
    const b = buildBoat();
    b.rotation.order = 'YXZ';
    return b;
  }, []);
  const mooring = useMemo(buildMooring, []);

  useEffect(() => {
    const st = {
      phase: 'moored' as Phase,
      side: 'landing' as Side,
      dir: 1,
      s: 0,
      v: 0,
      t: 0,
      time: 0,
      paused: false,
      letGo: false,
      /** Review scripts only: runs the boat faster than life (headless frames are slow). */
      timeScale: 1,
      yaw: 0,
      fromEye: new THREE.Vector3(),
      toEye: new THREE.Vector3(),
      toYaw: 0,
    };
    const local = new THREE.Vector3();
    const eye = new THREE.Vector3();
    const tangent = new THREE.Vector3();

    /** Puts the boat at arc length s along the route, rocking a little on the water. */
    const place = (s: number) => {
      const u = THREE.MathUtils.clamp(s / LENGTH, 0, 1);
      ROUTE.getPointAt(u, boat.position);
      ROUTE.getTangentAt(u, tangent);
      const yaw = Math.atan2(-tangent.z, tangent.x);
      const w = st.time;
      boat.position.y = GARDEN.waterY + 0.012 * Math.sin(w * 1.1) + 0.006 * Math.sin(w * 2.3 + 1);
      boat.rotation.set(0.014 * Math.sin(w * 0.9) + 0.006 * Math.sin(w * 2.1), yaw, 0.008 * Math.sin(w * 0.7 + 1.3));
      boat.updateMatrixWorld(true);
      return yaw;
    };
    /** Camera heading (world) that looks along the boat's way, for heading `yaw` (boat frame) and direction dir. */
    const facing = (yaw: number, dir: number) => yaw - (dir * Math.PI) / 2 + rotation;
    const seatEye = (target: THREE.Vector3) => boat.localToWorld(target.copy(BOAT.eye));
    const toWorld = ([x, z]: Vec2, y: number, target: THREE.Vector3) => {
      const parent = boat.parent!;
      return parent.localToWorld(target.set(x, y, z));
    };
    const visitorYaw = () => playerRig.pose?.()[2] ?? 0;

    const tick = (frameDt: number) => {
      const parent = boat.parent;
      if (!parent) return;
      const dt = frameDt * st.timeScale;
      st.time += dt;
      const s = useMuseum.getState();
      const inGarden = s.insideRoom && s.currentRoomId === 'garden';
      const pose = playerRig.pose?.();
      if (pose) parent.worldToLocal(local.set(pose[0], 0, pose[1]));
      let clear = st.side === 'landing' ? 0 : 1;

      if (st.phase === 'moored' && st.letGo) {
        // Set ashore last frame, exactly where the step ends: the visitor walks on from here.
        st.letGo = false;
        carrier.active = false;
      }
      if (st.phase === 'moored') {
        // Where the visitor is decides where the boat waits (and only a jump, such as a review script's, can change it).
        if (inGarden && pose && !carrier.active) st.side = onLanding(local) ? 'landing' : 'lawn';
        st.s = st.side === 'landing' ? 0 : LENGTH;
        st.yaw = place(st.s);
        clear = st.side === 'landing' ? 0 : 1;
        if (inGarden && pose && s.walking && s.prepared && !s.focusedPaintingId && inBox(local, F.board[st.side])) {
          st.phase = 'boarding';
          st.t = 0;
          st.dir = st.side === 'landing' ? 1 : -1;
          st.fromEye.set(pose[0], 1.65, pose[1]);
          carrier.active = true;
          carrier.roomId = 'garden';
        }
      }

      if (st.phase === 'boarding') {
        st.t += dt;
        st.yaw = place(st.s);
        const k = smooth(0, 1, st.t / BOARD_TIME);
        seatEye(eye);
        // Across first, then down onto the thwart.
        const kx = smooth(0, 0.8, st.t / BOARD_TIME);
        carrier.x = THREE.MathUtils.lerp(st.fromEye.x, eye.x, kx);
        carrier.z = THREE.MathUtils.lerp(st.fromEye.z, eye.z, kx);
        carrier.y = THREE.MathUtils.lerp(st.fromEye.y, eye.y, k);
        carrier.yawDelta += wrap(facing(st.yaw, st.dir) - visitorYaw()) * (1 - Math.exp(-dt * 3.2));
        if (st.t >= BOARD_TIME) {
          st.phase = 'sailing';
          st.v = 0;
        }
      }

      if (st.phase === 'sailing') {
        const remaining = st.dir > 0 ? LENGTH - st.s : st.s;
        const f = 1 - remaining / LENGTH;
        let target = Math.min(F.speed, 0.12 + remaining * 0.55);
        // The garden not yet built: linger in the mist (it only clears once there is something to see).
        if (st.dir > 0 && !FERRY.ready && f > 0.2) target = Math.min(target, 0.1);
        if (!st.paused) {
          st.v += (target - st.v) * Math.min(1, dt * 1.2);
          st.s = THREE.MathUtils.clamp(st.s + st.dir * st.v * dt, 0, LENGTH);
        }
        const yaw = place(st.s);
        carrier.yawDelta += wrap(yaw - st.yaw);
        st.yaw = yaw;
        seatEye(eye);
        carrier.x = eye.x;
        carrier.y = eye.y;
        carrier.z = eye.z;
        clear = clearness(f, st.dir);
        if (remaining < 0.004 && !st.paused) {
          st.phase = 'alighting';
          st.t = 0;
          st.side = st.dir > 0 ? 'lawn' : 'landing';
          const to = st.side === 'lawn' ? F.ashore : F.landing;
          toWorld(to.at, 1.65, st.toEye);
          st.toYaw = to.yaw + rotation;
          st.fromEye.copy(eye);
        }
      }

      if (st.phase === 'alighting') {
        st.t += dt;
        st.yaw = place(st.s);
        clear = st.side === 'landing' ? 0 : 1;
        // Up off the thwart first, then across onto the bank.
        const ky = smooth(0, 0.7, st.t / ALIGHT_TIME);
        const kx = smooth(0.15, 1, st.t / ALIGHT_TIME);
        carrier.x = THREE.MathUtils.lerp(st.fromEye.x, st.toEye.x, kx);
        carrier.z = THREE.MathUtils.lerp(st.fromEye.z, st.toEye.z, kx);
        carrier.y = THREE.MathUtils.lerp(st.fromEye.y, st.toEye.y, ky);
        carrier.yawDelta += wrap(st.toYaw - visitorYaw()) * (1 - Math.exp(-dt * 2.6));
        if (st.t >= ALIGHT_TIME) {
          carrier.x = st.toEye.x;
          carrier.z = st.toEye.z;
          carrier.y = st.toEye.y;
          st.phase = 'moored';
          st.letGo = true;
        }
      }

      MIST.clear = clear;
      // The landing (and its arch and lantern) is drawn only while the mist hides the lawn from it, or the visitor is on it.
      MIST.landing = st.side === 'landing' ? st.phase !== 'sailing' || clear < 0.04 : st.phase === 'sailing' && clear < 0.04;
      mooring.visible = MIST.landing;
    };

    carrier.tick = tick;
    carrier.interrupt = () => {
      if (st.phase !== 'moored' || st.letGo) {
        st.phase = 'moored';
        st.letGo = false;
        carrier.active = false;
      }
      st.paused = false;
    };

    // Review hook: ?debug only. ride(f, dir) holds the boat f of the way along (dir 1 in, −1 out), the visitor in it.
    if (new URLSearchParams(location.search).has('debug')) {
      (window as unknown as { __ferry: unknown }).__ferry = {
        ride(f: number, dir = 1, look = 0) {
          st.dir = dir;
          st.side = dir > 0 ? 'landing' : 'lawn';
          st.s = dir > 0 ? f * LENGTH : (1 - f) * LENGTH;
          st.phase = 'sailing';
          st.paused = true;
          st.yaw = place(st.s);
          carrier.active = true;
          carrier.roomId = 'garden';
          carrier.yawDelta = wrap(facing(st.yaw, dir) + look - visitorYaw());
        },
        release() {
          st.paused = false;
        },
        timeScale(k: number) {
          st.timeScale = k;
        },
        state() {
          return { phase: st.phase, side: st.side, s: st.s, length: LENGTH, clear: MIST.clear, ready: FERRY.ready };
        },
      };
    }
    return () => {
      carrier.tick = null;
      carrier.interrupt = null;
      carrier.active = false;
    };
  }, [boat, mooring, rotation]);

  return (
    <>
      <MistBank />
      <primitive object={boat} />
      {/* The mooring post off the landing's east end, its lantern a warm point in the mist. */}
      <primitive object={mooring} position={[GARDEN.landing.x1 + 0.12, 0, -0.35]} />
    </>
  );
}

/**
 * A bank of mist lying on the water between the landing and the lawn, so that
 * from the door the garden is not there yet, only the boat and the lane of
 * reeds leading off east. Drawn only while the landing is (MIST.landing).
 * Soft billows, thick low down and thinning upward, in the mist's own colour;
 * a sheet the visitor comes close to melts away rather than show its edge.
 */
const BANK_VERTEX = /* glsl */ `
varying vec2 vUv;
varying float vDist;
varying vec3 vView;
varying vec3 vNormal;
void main() {
  vUv = uv;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vDist = -mv.z;
  vView = -mv.xyz;
  vNormal = normalMatrix * normal;
  gl_Position = projectionMatrix * mv;
}`;
const BANK_FRAGMENT = /* glsl */ `
uniform vec3 uColor;
uniform float uTime;
uniform float uSeed;
uniform float uAlpha;
varying vec2 vUv;
varying float vDist;
varying vec3 vView;
varying vec3 vNormal;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
void main() {
  // Seen edge-on a sheet would show as a pale streak: it fades as it turns away (per pixel: a wide sheet turns a lot across the view).
  float facing = abs(dot(normalize(vNormal), normalize(vView)));
  vec2 p = vUv * vec2(9.0, 2.6) + vec2(uSeed, 0.0);
  float n = noise(p + vec2(uTime * 0.04, 0.0)) * 0.6 + noise(p * 2.3 - vec2(uTime * 0.03, uSeed)) * 0.4;
  float body = smoothstep(1.02, 0.3, vUv.y + (n - 0.5) * 0.5);
  float sides = smoothstep(0.0, 0.12, vUv.x) * smoothstep(1.0, 0.88, vUv.x);
  float a = uAlpha * body * sides * (0.65 + 0.5 * n) * smoothstep(0.6, 2.2, vDist) * smoothstep(0.12, 0.45, facing);
  gl_FragColor = vec4(uColor * (1.02 + 0.06 * n), clamp(a, 0.0, 1.0));
  #include <colorspace_fragment>
}`;

function MistBank() {
  const sheets = useMemo(
    () =>
      [-3.0, -3.35, -3.7, -4.05].map((z, i) => {
        const m = new THREE.ShaderMaterial({
          vertexShader: BANK_VERTEX,
          fragmentShader: BANK_FRAGMENT,
          uniforms: {
            uColor: { value: new THREE.Color() },
            uTime: { value: 0 },
            uSeed: { value: i * 3.7 },
            uAlpha: { value: 0.68 },
          },
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
          fog: false,
        });
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(17, 4.2), m);
        // From well west of the landing to past the lawn's eastern tip, standing on the water.
        mesh.position.set(-2.0 + i * 0.2, GARDEN.waterY + 2.1, z);
        mesh.renderOrder = 5 + i;
        mesh.userData.bake = 'skip';
        return mesh;
      }),
    [],
  );
  useEffect(() => () => sheets.forEach((m) => (m.material as THREE.Material).dispose()), [sheets]);
  const group = useMemo(() => {
    const g = new THREE.Group();
    sheets.forEach((m) => g.add(m));
    return g;
  }, [sheets]);
  useFrame((_, dt) => {
    group.visible = MIST.landing && MIST.clear < 0.2;
    if (!group.visible) return;
    for (const m of sheets) {
      const u = (m.material as THREE.ShaderMaterial).uniforms;
      u.uTime.value += dt;
      // The mist's colour as it is now, a shade lighter: a bank of it is denser, so brighter in the morning light.
      u.uColor.value.copy(DAY.haze).multiplyScalar(1.04);
      u.uAlpha.value = 0.68 * (1 - MIST.clear / 0.2);
    }
  });
  return <primitive object={group} />;
}
