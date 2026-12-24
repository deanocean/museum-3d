import { flushSync, useThree } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { GARDEN } from '../../../content/rooms/garden';
import { HARBOUR } from '../../../content/rooms/harbour';
import { carrier } from '../../../player/carrier';
import { playerRig } from '../../../player/PlayerController';
import { useMuseum } from '../../../state/store';
import { WORLD } from '../../../world/world';
import { ROUTE, ROUTE_LENGTH } from '../garden/channel';
import { DAY, GARDEN_FOG, MIST, setDaylight } from '../garden/daylight';
import { AIR, airMaterial, DAWN, mistMaterial, MIRROR_LAYER } from './air';
import { BOAT, buildBoat } from './boat';

/**
 * The boat between the harbour outside the lobby and the garden of light.
 *
 * It lies broadside at the quay; the visitor steps in over its side, and it
 * drifts off, turns out and slides into the mist (AIR.uThick). In the thick of
 * it, where nothing can be seen past the boat's own ends, the one world is put
 * away and the other set round it, in a single frame: the garden, built and
 * made ready meanwhile (OnDemandGallery). If it is not ready the boat simply
 * glides on. Then the mist thins over the pond (MIST, read by
 * garden/daylight.ts) and the boat comes in to the jetty. Back again the same
 * way, reversed.
 *
 * One boat, belonging to neither world: it and its passenger are the only
 * things there on both sides of the change. While carrying, it drives the
 * player controller through `carrier`, which the controller ticks first thing
 * each frame, so boat and eye always agree.
 */
type Leg = 'harbour' | 'garden';
type Phase = 'moored' | 'boarding' | 'sailing' | 'alighting';

const EYE = 1.65;
const BOARD_TIME = 1.7;
const ALIGHT_TIME = 1.8;
/** Metres out from the quay: where the mist starts to close in, where it is at its thickest, where the worlds change. */
const CLOSING = 3.5;
const CLOSED = 10.5;
const CHANGE = 11.5;
/** The mist at its thickest, per metre: the boat's ends are just there. */
const THICKEST = 1.25;
/**
 * Out of the change, in metres of the garden's channel. First nothing changes at all (STILL): the mist here is the
 * mist there. Then sight grows a little at a time, the reeds at arm's reach coming first, faintly, until the
 * white has opened to the channel's own mist (OPENING); and more slowly still the harbour's blue gives way
 * to the garden's morning, and the garden's painted look comes up (WARMING_UP; post/Impression).
 */
const STILL = 0.7;
const OPENING = 5.5;
const WARMING_UP = 8.0;
/** The visitor is told what they are waiting for after this long in the mist, s. */
const TELL_AFTER = 25;
/** The cocoon's place in the order of drawing: after all else, before the boat. */
const COCOON = 50;
const WAITING = '光之花園還在載入，船先在霧裡慢慢滑';

const F = GARDEN.ferry;
const rooms = {
  harbour: WORLD.rooms.find((r) => r.def.id === 'harbour')!.placement,
  garden: WORLD.rooms.find((r) => r.def.id === 'garden')!.placement,
};
const LANE = new THREE.CatmullRomCurve3(
  HARBOUR.route.map(([x, z]) => new THREE.Vector3(x, 0, z)),
  false,
  'centripetal',
);
const LANE_LENGTH = LANE.getLength();

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const inBox = (p: THREE.Vector3, b: { x0: number; x1: number; z0: number; z1: number }) => p.x >= b.x0 && p.x <= b.x1 && p.z >= b.z0 && p.z <= b.z1;

/** How clear the garden's air is `f` of the way along its route (dir +1 in, −1 out). */
function clearness(f: number, dir: number) {
  // In: out on the pond the garden comes back over the last stretch, the boat slowing into the jetty.
  // Out: the mist closes in as the boat makes for the channel.
  const { lift } = F.mist;
  return dir > 0 ? smooth(lift, 0.97, f) : smooth(lift - 0.25, 0.98, f);
}
/** How thick the channel's mist is there. It thins as the pond's mist lifts, over most of the way in: sight opens evenly, with no moment at which the garden is suddenly there. */
const thickness = (f: number) => 1 - smooth(F.mist.lift - 0.06, F.mist.lift + 0.38, f);

/** Where the boat is `s` metres along a leg: room-local place, the way it is heading (a unit vector outward along the leg), and its keel's turn. */
function along(leg: Leg, s: number, at: THREE.Vector3, heading: THREE.Vector3): number {
  if (leg === 'garden') {
    const u = THREE.MathUtils.clamp(s / ROUTE_LENGTH, 0, 1);
    ROUTE.getPointAt(u, at);
    ROUTE.getTangentAt(u, heading);
    return Math.atan2(-heading.z, heading.x);
  }
  if (s > LANE_LENGTH) {
    // Straight on out, as far as it takes.
    LANE.getPointAt(1, at);
    at.z -= s - LANE_LENGTH;
    heading.set(0, 0, -1);
    return Math.PI / 2;
  }
  LANE.getPointAt(Math.max(0, s) / LANE_LENGTH, at);
  LANE.getTangentAt(Math.max(0, s) / LANE_LENGTH, heading);
  heading.lerp(_ahead, smooth(LANE_LENGTH - 1.5, LANE_LENGTH, s)).normalize();
  // It lies broadside, drifts off a little, then swings round: never so far that its stern would touch the quay.
  const free = (HARBOUR.quay.z0 - 0.3 - at.z) / (BOAT.length / 2) - 0.12;
  return Math.min(Math.atan2(-heading.z, heading.x), Math.asin(THREE.MathUtils.clamp(free, 0, 1)));
}
const _ahead = new THREE.Vector3(0, 0, -1);

export function Ferry() {
  const boat = useMemo(() => {
    const b = buildBoat();
    b.rotation.order = 'YXZ';
    b.traverse((o) => {
      o.layers.enable(MIRROR_LAYER);
      o.userData.bake = 'skip';
      // Drawn last, over the white that covers everything else at the change (the cocoon).
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.renderOrder = COCOON + 1;
      for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) m.transparent = true;
    });
    return b;
  }, []);
  const ropes = useMemo(buildMoorings, []);
  /**
   * The mist all round the boat, laid over everything but the boat: whole, it hides the garden being put in place (even a
   * reed beside the boat, whose own fog has one flat colour where this mist has many, would show against it), then it thins.
   */
  const cocoon = useMemo(() => {
    const m = mistMaterial('uWhite', THREE.BackSide);
    m.uniforms.uWhite = { value: 0 };
    m.fragmentShader = `uniform float uWhite;\n${m.fragmentShader}`;
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(2.7, 32, 16), m);
    m.depthTest = false;
    mesh.renderOrder = COCOON;
    mesh.frustumCulled = false;
    mesh.visible = false;
    mesh.userData.bake = 'skip';
    return mesh;
  }, []);
  const scene = useThree((s) => s.scene);

  useEffect(() => {
    const st = {
      phase: 'moored' as Phase,
      leg: 'harbour' as Leg,
      /** +1 toward the garden, −1 toward the lobby. */
      dir: 1,
      s: 0,
      v: 0,
      t: 0,
      time: 0,
      waited: 0,
      paused: false,
      letGo: false,
      /** Review scripts only: runs the boat faster than life (headless frames are slow). */
      timeScale: 1,
      facing: 0,
      fromEye: new THREE.Vector3(),
      toEye: new THREE.Vector3(),
      toYaw: 0,
    };
    const local = new THREE.Vector3();
    const eye = new THREE.Vector3();
    const heading = new THREE.Vector3();

    /** Room-local to world (y as given, world). */
    const toWorld = (leg: Leg, x: number, z: number, y: number, target: THREE.Vector3) => {
      const { position, rotation } = rooms[leg];
      const c = Math.cos(rotation);
      const s = Math.sin(rotation);
      return target.set(position[0] + x * c + z * s, y, position[1] - x * s + z * c);
    };
    const toLocal = (leg: Leg, x: number, z: number, target: THREE.Vector3) => {
      const { position, rotation } = rooms[leg];
      const c = Math.cos(rotation);
      const s = Math.sin(rotation);
      const dx = x - position[0];
      const dz = z - position[1];
      return target.set(dx * c - dz * s, 0, dx * s + dz * c);
    };

    /** Puts the boat where st says, rocking a little on the water; returns the heading (camera yaw, world) of its way. */
    const place = () => {
      const rotation = rooms[st.leg].rotation;
      const keel = along(st.leg, st.s, local, heading);
      const w = st.time;
      const water = st.leg === 'harbour' ? HARBOUR.waterY : GARDEN.floor + GARDEN.waterY;
      toWorld(st.leg, local.x, local.z, water + 0.012 * Math.sin(w * 1.1) + 0.006 * Math.sin(w * 2.3 + 1), boat.position);
      boat.rotation.set(0.014 * Math.sin(w * 0.9) + 0.006 * Math.sin(w * 2.1), keel + rotation, 0.008 * Math.sin(w * 0.7 + 1.3));
      boat.updateMatrixWorld(true);
      return Math.atan2(-heading.x * st.dir, -heading.z * st.dir) + rotation;
    };
    const seatEye = (target: THREE.Vector3) => boat.localToWorld(target.copy(BOAT.eye));
    const visitorYaw = () => playerRig.pose?.()[2] ?? 0;
    /** Sits the visitor on the thwart, turning with the boat's way. */
    const seat = () => {
      const facing = place();
      carrier.yawDelta += wrap(facing - st.facing);
      st.facing = facing;
      seatEye(eye);
      carrier.x = eye.x;
      carrier.y = eye.y;
      carrier.z = eye.z;
    };

    /** The mist and light where the boat is: the harbour's dawn, or the garden's morning as it is now. */
    const air = () => {
      if (st.leg === 'harbour') {
        MIST.white = MIST.dawn = 0;
        AIR.uProfile.value = 1;
        AIR.uExp2.value = 0;
        AIR.uThick.value = THICKEST * smooth(CLOSING, CLOSED, st.s);
        dawn(1);
        // The last things to show through (the lamp's glow, an edge of the quay) go too before the change, and come back after it.
        const veil = st.phase === 'sailing' ? smooth(CLOSED - 3, CLOSED, st.s) : 0;
        cocoon.visible = veil > 0.004;
        (cocoon.material as THREE.ShaderMaterial).uniforms.uWhite.value = veil;
        cocoon.position.copy(eye);
        return;
      }
      const f = st.s / ROUTE_LENGTH;
      const riding = st.phase === 'sailing';
      const white = riding ? 1 - smooth(F.enter + STILL, F.enter + OPENING, st.s) : 0;
      MIST.white = white;
      MIST.dawn = riding ? 1 - smooth(F.enter + STILL, F.enter + WARMING_UP, st.s) : 0;
      // The garden's own haze from here on; in the white of the change, still the harbour's.
      AIR.uProfile.value = 0;
      AIR.uThick.value = (THICKEST + 0.06) * white;
      const clear = riding ? clearness(f, st.dir) : 1;
      const p = toLocal('garden', boat.position.x, boat.position.z, local);
      setDaylight(p.x, clear, riding ? thickness(f) : 0);
      AIR.uExp2.value = GARDEN_FOG.density * (1 - white);
      dawn(MIST.dawn);
      if (riding) {
        // What little of the garden is within reach goes into the same mist as the boat's, at once (the fog otherwise eases after).
        _c.copy(DAY.haze).lerp(AIR.uMist.value, smooth(0, 0.5, white));
        GARDEN_FOG.color = `#${_c.getHexString()}`;
        const fog = scene.fog as THREE.FogExp2 | null;
        fog?.color.copy(_c);
        if (fog) fog.density = GARDEN_FOG.density;
      }
      cocoon.visible = white > 0.004;
      (cocoon.material as THREE.ShaderMaterial).uniforms.uWhite.value = white;
      cocoon.position.copy(eye);
    };

    /** The one world put away and the other set round the boat, within this frame. */
    const change = (to: Leg) => {
      st.leg = to;
      st.s = to === 'garden' ? F.enter : CHANGE;
      st.facing = place();
      carrier.roomId = to;
      flushSync(() => {
        if (to === 'garden') {
          // (`atDoorOf`: no fade to dark, see WorldTransition.)
          useMuseum.setState({ currentRoomId: 'garden', insideRoom: true, atDoorOf: 'garden' });
          useMuseum.setState({ atDoorOf: null });
        } else useMuseum.setState({ currentRoomId: 'harbour', insideRoom: true, atDoorOf: null });
      });
      seatEye(eye);
      air();
      const fog = scene.fog as THREE.FogExp2 | null;
      if (fog && to === 'harbour') fog.density = 0;
    };

    /** The gallery starts to be built when its door is near, and is kept while the visitor is at the harbour. */
    const approach = (x: number, z: number) => {
      const s = useMuseum.getState();
      const { position } = rooms.harbour;
      const near = s.isolatedShown === null && (s.currentRoomId === 'harbour' || Math.hypot(x - position[0], z - position[1]) < 6);
      if (near ? s.approachOf === null : s.approachOf === 'garden') useMuseum.setState({ approachOf: near ? 'garden' : null });
    };

    const tick = (frameDt: number) => {
      const dt = frameDt * st.timeScale;
      st.time += dt;
      const s = useMuseum.getState();
      const pose = playerRig.pose?.();
      if (pose) approach(pose[0], pose[1]);

      if (st.phase === 'moored' && st.letGo) {
        // Set ashore last frame, exactly where the step ends: the visitor walks on from here.
        st.letGo = false;
        carrier.active = false;
      }
      if (st.phase === 'moored') {
        // It waits where the visitor is (only a jump, such as a review script's, can change that).
        if (!carrier.active) st.leg = s.isolatedShown === 'garden' ? 'garden' : 'harbour';
        st.s = st.leg === 'harbour' ? 0 : ROUTE_LENGTH;
        st.dir = st.leg === 'harbour' ? 1 : -1;
        st.facing = place();
        const here = s.insideRoom && s.currentRoomId === st.leg;
        if (here && pose && s.walking && s.prepared && !s.focusedPaintingId && inBox(toLocal(st.leg, pose[0], pose[1], local), st.leg === 'harbour' ? HARBOUR.board : F.board)) {
          st.phase = 'boarding';
          st.t = 0;
          st.waited = 0;
          st.fromEye.set(pose[0], EYE + (st.leg === 'harbour' ? HARBOUR.quayY : GARDEN.floor), pose[1]);
          carrier.active = true;
          carrier.roomId = st.leg;
        }
      }

      if (st.phase === 'boarding') {
        st.t += dt;
        st.facing = place();
        seatEye(eye);
        // Across over the side first, then down onto the thwart.
        const k = st.t / BOARD_TIME;
        const kx = smooth(0, 0.8, k);
        carrier.x = THREE.MathUtils.lerp(st.fromEye.x, eye.x, kx);
        carrier.z = THREE.MathUtils.lerp(st.fromEye.z, eye.z, kx);
        carrier.y = THREE.MathUtils.lerp(st.fromEye.y, eye.y, smooth(0.25, 1, k));
        carrier.yawDelta += wrap(st.facing - visitorYaw()) * (1 - Math.exp(-dt * 2.2));
        if (k >= 1) {
          st.phase = 'sailing';
          st.v = 0;
        }
      }

      if (st.phase === 'sailing') {
        const remaining = st.leg === 'harbour' ? (st.dir > 0 ? Infinity : st.s) : st.dir > 0 ? ROUTE_LENGTH - st.s : Infinity;
        const target = Math.min(F.speed, 0.1 + remaining * 0.5);
        if (!st.paused) {
          st.v += (target - st.v) * Math.min(1, dt * (st.v < 0.6 ? 0.8 : 1.2));
          st.s += st.dir * st.v * dt;
          if (st.leg === 'garden') st.s = Math.min(st.s, ROUTE_LENGTH);
          else st.s = Math.max(st.s, 0);
        }
        if (st.leg === 'harbour' && st.dir > 0 && st.s >= CHANGE && !st.paused) {
          if (s.galleries.garden === 'ready') {
            if (s.loadNotice === WAITING) useMuseum.setState({ loadNotice: null });
            change('garden');
          } else if ((st.waited += frameDt) > TELL_AFTER && !s.loadNotice) useMuseum.setState({ loadNotice: WAITING });
        } else if (st.leg === 'garden' && st.dir < 0 && st.s <= F.enter && !st.paused) change('harbour');
        seat();
        if (remaining < 0.004 && !st.paused) {
          st.phase = 'alighting';
          st.t = 0;
          if (st.leg === 'garden') {
            toWorld('garden', F.ashore.at[0], F.ashore.at[1], EYE + GARDEN.floor, st.toEye);
            st.toYaw = F.ashore.yaw + rooms.garden.rotation;
          } else {
            toWorld('harbour', HARBOUR.ashore[0], HARBOUR.ashore[1], EYE + HARBOUR.quayY, st.toEye);
            // Facing the door, back into the lobby.
            st.toYaw = Math.PI + rooms.harbour.rotation;
          }
          st.fromEye.copy(eye);
        }
      }

      if (st.phase === 'alighting') {
        st.t += dt;
        place();
        // Up off the thwart first, then across onto the boards.
        const k = st.t / ALIGHT_TIME;
        const kx = smooth(0.15, 1, k);
        carrier.x = THREE.MathUtils.lerp(st.fromEye.x, st.toEye.x, kx);
        carrier.z = THREE.MathUtils.lerp(st.fromEye.z, st.toEye.z, kx);
        carrier.y = THREE.MathUtils.lerp(st.fromEye.y, st.toEye.y, smooth(0, 0.7, k));
        carrier.yawDelta += wrap(st.toYaw - visitorYaw()) * (1 - Math.exp(-dt * 2.6));
        if (k >= 1) {
          carrier.x = st.toEye.x;
          carrier.z = st.toEye.z;
          carrier.y = st.toEye.y;
          st.phase = 'moored';
          st.letGo = true;
        }
      }

      const shown = useMuseum.getState().isolatedShown;
      boat.visible = shown === null || shown === 'garden';
      const crossing = st.phase === 'sailing' && (st.leg === 'garden' ? st.s < F.enter + STILL : st.s >= CLOSED);
      if (crossing !== s.crossing) useMuseum.setState({ crossing });
      air();
      // Cast off as the visitor steps in: the lines slip into the water.
      ropes.visible = shown === null && st.phase !== 'sailing';
      const slack = st.phase === 'boarding' ? smooth(0.1, 1, st.t / BOARD_TIME) : st.phase === 'alighting' ? 1 - smooth(0, 1, st.t / ALIGHT_TIME) : 0;
      ropes.position.y = -0.75 * slack;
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

    // Review hook: ?debug only. ride(leg, s, dir) holds the boat s metres along a leg, the visitor in it (teleport into that room first).
    if (new URLSearchParams(location.search).has('debug')) {
      (window as unknown as { __ferry: unknown }).__ferry = {
        ride(leg: Leg, s: number, dir = 1, look = 0) {
          st.leg = leg;
          st.dir = dir;
          st.s = s;
          st.phase = 'sailing';
          st.paused = true;
          st.facing = place();
          carrier.active = true;
          carrier.roomId = leg;
          carrier.yawDelta = wrap(st.facing + look - visitorYaw());
        },
        release() {
          st.paused = false;
        },
        timeScale(k: number) {
          st.timeScale = k;
        },
        state() {
          return { phase: st.phase, leg: st.leg, dir: st.dir, s: +st.s.toFixed(2), v: +st.v.toFixed(2), clear: MIST.clear, white: MIST.white, thick: AIR.uThick.value };
        },
      };
    }
    return () => {
      carrier.tick = null;
      carrier.interrupt = null;
      carrier.active = false;
    };
  }, [boat, ropes, cocoon, scene]);

  return (
    <>
      <primitive object={boat} />
      <primitive object={cocoon} />
      <group position={[rooms.harbour.position[0], 0, rooms.harbour.position[1]]} rotation-y={rooms.harbour.rotation}>
        <primitive object={ropes} />
      </group>
    </>
  );
}

const _c = new THREE.Color();
const _sun = new THREE.Color();
const _turn = new THREE.Vector3(0, 1, 0);
const _dir = new THREE.Vector3();
/** The light on the boat and its mist's colours: `k` 1 the harbour's dawn, 0 the garden's morning (garden/daylight.ts). */
function dawn(k: number) {
  const mix = (u: { value: THREE.Color }, own: THREE.Color, garden: THREE.Color) => u.value.copy(garden).lerp(own, k);
  if (k >= 1) {
    AIR.uMist.value.copy(DAWN.mist);
    AIR.uHigh.value.copy(DAWN.high);
    AIR.uGlow.value.copy(DAWN.glow);
    AIR.uSunDir.value.copy(DAWN.sunDir);
    AIR.uSun.value.copy(DAWN.sun);
    AIR.uSky.value.copy(DAWN.sky);
    AIR.uGround.value.copy(DAWN.ground);
    return;
  }
  mix(AIR.uMist, DAWN.mist, DAY.haze);
  mix(AIR.uHigh, DAWN.high, DAY.haze);
  mix(AIR.uGlow, DAWN.glow, _sun.copy(DAY.sunColor).multiplyScalar(0.25));
  mix(AIR.uSun, DAWN.sun, _sun.copy(DAY.sunColor).multiplyScalar(DAY.sunStrength * 0.8));
  mix(AIR.uSky, DAWN.sky, _sun.copy(DAY.skyFill).multiplyScalar(DAY.fill / Math.PI + 0.15));
  mix(AIR.uGround, DAWN.ground, _sun.copy(DAY.groundFill).multiplyScalar(DAY.fill / Math.PI + 0.1));
  _dir.copy(DAY.sunDir).applyAxisAngle(_turn, rooms.garden.rotation);
  AIR.uSunDir.value.copy(_dir).lerp(DAWN.sunDir, k).normalize();
}

/** The two lines that hold the boat to its posts, each a sagging rope with a couple of turns round the post (harbour's own frame). */
function buildMoorings(): THREE.Group {
  const g = new THREE.Group();
  const hemp = airMaterial({ color: '#b49a70' });
  const [bx, bz] = HARBOUR.boat;
  HARBOUR.posts.forEach(([px, pz], i) => {
    const side = i === 0 ? -1 : 1;
    const a = new THREE.Vector3(px, HARBOUR.quayY + 0.36, pz);
    const b = new THREE.Vector3(bx + side * (BOAT.length / 2 - 0.06), HARBOUR.waterY + 0.44, bz);
    const points: THREE.Vector3[] = [];
    for (let k = 0; k <= 40; k++) {
      const t = k / 40;
      const turn = t * Math.PI * 5;
      points.push(new THREE.Vector3(px + Math.cos(turn) * 0.075, HARBOUR.quayY + 0.42 - t * 0.06, pz + Math.sin(turn) * 0.075));
    }
    for (let k = 1; k <= 12; k++) {
      const t = k / 12;
      points.push(a.clone().lerp(b, t).add(new THREE.Vector3(0, -0.14 * 4 * t * (1 - t), 0)));
    }
    const rope = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 120, 0.012, 6), hemp);
    rope.layers.enable(MIRROR_LAYER);
    rope.userData.bake = 'skip';
    g.add(rope);
  });
  return g;
}

