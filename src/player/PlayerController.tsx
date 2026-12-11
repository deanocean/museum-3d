import { useFrame, useThree } from '@react-three/fiber';
import { useCallback, useEffect, useRef } from 'react';
import * as THREE from 'three';
import { ambience } from '../audio/ambience';
import { THEMES } from '../scene/themes';
import { useMuseum } from '../state/store';
import { SPAWN } from '../world/layout';
import { pointInPolygon, toLocal, toWorld } from '../lib/geometry';
import { roomAt, WORLD, type PlacedPainting } from '../world/world';
import { carrier } from './carrier';
import { resolveCollisions } from './collision';
import { focusView } from './focusPose';

const EYE_HEIGHT = 1.65;
const BODY_RADIUS = 0.32;
const WALK_SPEED = 1.45;
const RUN_SPEED = 2.9;
const LOOK_SENSITIVITY = 0.0022;
const DRAG_SENSITIVITY = 0.0042;
const STRIDE = 0.72;
const MAX_PITCH = 1.25;

/**
 * Moves the visitor from outside the controller (the warm-up behind the
 * loading screen): set while the controller is mounted.
 */
export const playerRig: {
  teleport?: (x: number, z: number, yaw: number, pitch: number) => void;
  pose?: () => [number, number, number, number];
} = {};

/** Height of the ground under a point (world): a room's raised or sunken levels, else the floor. */
function groundAt(p: [number, number], room: ReturnType<typeof roomAt>): number {
  const levels = room?.def.levels;
  if (!room || !levels) return 0;
  const local = toLocal(p, room.placement);
  for (const l of levels) {
    if (!pointInPolygon(local, l.outline)) continue;
    if (!l.ramp) return l.y;
    const { from, to, y1 } = l.ramp;
    const dx = to[0] - from[0];
    const dz = to[1] - from[1];
    const t = THREE.MathUtils.clamp(((local[0] - from[0]) * dx + (local[1] - from[1]) * dz) / (dx * dx + dz * dz), 0, 1);
    return l.y + (y1 - l.y) * t;
  }
  return 0;
}

const paintingById = new Map(WORLD.paintings.map((p) => [p.painting.id, p]));

/**
 * First-person walking and the close-up "focus" view of a painting.
 *
 * Look: pointer lock when the browser allows it, otherwise drag-to-look.
 * Move: WASD / arrow keys, Shift to walk faster.
 * Focus: E or click near a painting; wheel zooms, drag pans, Esc returns.
 */
export function PlayerController() {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  // Read the canvas size when needed rather than subscribing, so a resize does
  // not tear down and rebind every input listener.
  const getThree = useThree((s) => s.get);
  const getSize = useCallback(() => getThree().size, [getThree]);

  const pos = useRef<[number, number]>([SPAWN.position[0], SPAWN.position[1]]);
  const yaw = useRef(SPAWN.yaw);
  const pitch = useRef(-0.04);
  /** Height of the ground under the visitor, eased so a stair reads as steps taken, not a lift. */
  const ground = useRef(0);
  const vel = useRef(new THREE.Vector2());
  const keys = useRef(new Set<string>());
  const lookMode = useRef<'lock' | 'drag'>('lock');
  const stride = useRef(0);
  const bob = useRef(0);

  // Focus state lives in refs; the store only holds which painting is focused.
  const focus = useRef({ zoom: 1, pan: { x: 0, y: 0 }, blend: 0 });
  const camPos = useRef(new THREE.Vector3());
  const camQuat = useRef(new THREE.Quaternion());

  useEffect(() => {
    camera.rotation.order = 'YXZ';
    camera.position.set(pos.current[0], EYE_HEIGHT, pos.current[1]);
  }, [camera]);

  // Review hook for scripts/screenshots.mjs: only with ?debug in the URL.
  useEffect(() => {
    playerRig.teleport = (x, z, yawRad, pitchRad) => {
      carrier.interrupt?.();
      pos.current = [x, z];
      yaw.current = yawRad;
      pitch.current = pitchRad;
      vel.current.set(0, 0);
    };
    playerRig.pose = () => [pos.current[0], pos.current[1], yaw.current, pitch.current];
    return () => {
      playerRig.teleport = undefined;
      playerRig.pose = undefined;
    };
  }, []);

  useEffect(() => {
    if (!new URLSearchParams(location.search).has('debug')) return;
    const api = {
      teleport(x: number, z: number, yawRad = 0, pitchRad = 0) {
        carrier.interrupt?.();
        pos.current = [x, z];
        yaw.current = yawRad;
        pitch.current = pitchRad;
        vel.current.set(0, 0);
        const s = useMuseum.getState();
        s.start();
        // Scripts skip the loading screen's warm-up (it would move the camera under them).
        useMuseum.setState({ prepared: true });
        s.unfocus();
        s.setWalking(true);
      },
      /** Every bake group in the scene (rooms, with their passages). */
      bakeGroups() {
        const ids = new Set<string>();
        scene.traverse((o) => o.userData.bakeId && ids.add(o.userData.bakeId as string));
        return [...ids];
      },
      /** Packs a bake group for scripts/export-bake.mjs. */
      async exportBake(bakeId: string) {
        const { exportBake } = await import('../scene/bake/exportBake');
        return exportBake(scene, bakeId);
      },
      /** Lays out a Blender kit for scripts/export-kit.mjs (see scene/kit/exportKit). */
      async exportKit(id: string) {
        const { exportKit } = await import('../scene/kit/exportKit');
        return exportKit(scene, id);
      },
      /** Stands at a point given in a room's own plan (yaw 0 faces the room's north wall). */
      teleportLocal(roomId: string, x: number, z: number, yawRad = 0, pitchRad = 0) {
        const room = WORLD.rooms.find((r) => r.def.id === roomId)!;
        const [wx, wz] = toWorld([x, z], room.placement);
        api.teleport(wx, wz, yawRad + room.placement.rotation, pitchRad);
      },
      /**
       * Renders the raw scene (no post) to a float buffer and counts pixels
       * that are NaN, infinite or past half-float range: any of those turns
       * into black blocks once the post filters average over it.
       */
      probeHdr() {
        const w = 480;
        const h = 300;
        const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.FloatType });
        gl.setRenderTarget(rt);
        gl.render(scene, camera);
        gl.setRenderTarget(null);
        const px = new Float32Array(w * h * 4);
        gl.readRenderTargetPixels(rt, 0, 0, w, h, px);
        rt.dispose();
        let nan = 0;
        let inf = 0;
        let huge = 0;
        let max = 0;
        const where: [number, number, number][] = [];
        for (let i = 0; i < w * h; i++) {
          for (let c = 0; c < 3; c++) {
            const v = px[i * 4 + c];
            if (Number.isNaN(v)) nan++;
            else if (!Number.isFinite(v)) inf++;
            else {
              if (v > 60000) huge++;
              if (v > max) max = v;
            }
            if ((!Number.isFinite(v) || v > 60000) && where.length < 20) where.push([i % w, h - 1 - Math.floor(i / w), v]);
          }
        }
        return { nan, inf, huge, max, where };
      },
      /** Shader programs and GPU textures so far: a new one mid-walk is a stall. */
      info() {
        return { programs: gl.info.programs?.length ?? 0, textures: gl.info.memory.textures, geometries: gl.info.memory.geometries };
      },
      /** One whole frame's draw calls and triangles (every pass: reflection, scene, post), counted over the next frame. */
      async frameStats() {
        const frame = () => new Promise((r) => requestAnimationFrame(() => r(null)));
        await frame();
        gl.info.autoReset = false;
        gl.info.reset();
        await frame();
        const { calls, triangles, points, lines } = gl.info.render;
        gl.info.autoReset = true;
        return { calls, triangles, points, lines, textures: gl.info.memory.textures, geometries: gl.info.memory.geometries, programs: gl.info.programs?.length ?? 0 };
      },
      /** What lies under a screen point (normalised −1…1), for scripts: the first visible hits and their ancestry. */
      pick(nx: number, ny: number) {
        const ray = new THREE.Raycaster();
        ray.setFromCamera(new THREE.Vector2(nx, ny), camera);
        return ray
          .intersectObjects(scene.children, true)
          .filter((h) => {
            for (let o: THREE.Object3D | null = h.object; o; o = o.parent) if (!o.visible) return false;
            return true;
          })
          .slice(0, 4)
          .map((h) => {
            const path: string[] = [];
            for (let o: THREE.Object3D | null = h.object; o && path.length < 8; o = o.parent) path.push(`${o.type}${o.name ? ':' + o.name : ''}`);
            const g = (h.object as THREE.Mesh).geometry;
            return { d: h.distance.toFixed(2), geo: g?.type, params: JSON.stringify((g as unknown as { parameters?: unknown })?.parameters ?? {}).slice(0, 120), mat: ((h.object as THREE.Mesh).material as THREE.Material)?.name || ((h.object as THREE.Mesh).material as THREE.MeshStandardMaterial)?.color?.getHexString?.(), path: path.join(' < ') };
          });
      },
      /** The scene graph, for inspection from scripts. */
      scene() {
        return scene;
      },
      /** Where the visitor is, for scripts. */
      where() {
        const { currentRoomId, insideRoom, isolatedShown } = useMuseum.getState();
        return {
          currentRoomId,
          insideRoom,
          isolatedShown,
          x: pos.current[0],
          z: pos.current[1],
          pos: [...pos.current],
          yaw: yaw.current,
          vel: [vel.current.x, vel.current.y],
          /** The eye's height (world), for checking steps and levels. */
          eye: +camera.position.y.toFixed(3),
        };
      },
      state() {
        const st = useMuseum.getState();
        return { walking: st.walking, room: st.currentRoomId, focused: st.focusedPaintingId };
      },
      focus(id: string, zoom = 1) {
        focus.current.zoom = zoom;
        focus.current.pan = { x: 0, y: 0 };
        focus.current.blend = 1;
        useMuseum.getState().focus(id);
      },
    };
    (window as unknown as { __museum: typeof api }).__museum = api;
  }, []);

  // ---- input -------------------------------------------------------------
  useEffect(() => {
    const canvas = gl.domElement;
    const state = useMuseum.getState;

    const tryFocusNearby = () => {
      const id = state().nearbyPaintingId;
      if (!id) return false;
      enterFocus(id);
      return true;
    };

    const enterFocus = (id: string) => {
      focus.current.zoom = 1;
      focus.current.pan = { x: 0, y: 0 };
      if (document.pointerLockElement) document.exitPointerLock();
      state().focus(id);
    };

    // Call only from a click. Chrome refuses for about a second after Esc, so
    // failures count only when spaced out; two such failures mean the page may
    // not lock the pointer at all (a sandboxed frame) and we fall back to
    // drag-to-look. Lock mode is still tried again on later clicks.
    let lastFailure = 0;
    let spacedFailures = 0;
    const onLockFailed = () => {
      const now = performance.now();
      if (now - lastFailure > 1500) spacedFailures += 1;
      lastFailure = now;
      if (spacedFailures >= 2 && lookMode.current === 'lock') {
        lookMode.current = 'drag';
        state().setLookMode('drag');
        state().setWalking(true);
      }
    };
    const requestLock = async () => {
      try {
        // Older browsers return undefined instead of a promise; pointerlockerror covers them.
        // Success is only counted in onLockChange, when the pointer really is locked.
        await canvas.requestPointerLock();
      } catch {
        onLockFailed();
      }
      if (lookMode.current === 'drag') state().setWalking(true);
    };

    const onLockChange = () => {
      const locked = document.pointerLockElement === canvas;
      if (locked) {
        spacedFailures = 0;
        if (lookMode.current === 'drag') {
          lookMode.current = 'lock';
          state().setLookMode('lock');
        }
      }
      if (lookMode.current === 'lock') state().setWalking(locked);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const s = state();
      if (!s.started || e.repeat) return;
      if (s.focusedPaintingId) {
        if (e.code === 'Escape' || e.code === 'KeyE' || e.code === 'KeyQ') {
          s.unfocus();
          // E and Q count as a user gesture, so the lock can come straight back and the walk
          // simply continues. Esc does not count; a click resumes then, with a quiet hint.
          if (e.code !== 'Escape' && lookMode.current === 'lock') void requestLock();
        }
        return;
      }
      // In drag mode the browser does not use Esc, so it pauses here.
      if (e.code === 'Escape' && lookMode.current === 'drag') {
        s.setWalking(false);
        return;
      }
      keys.current.add(e.code);
      if (e.code === 'KeyE' && s.walking) tryFocusNearby();
    };
    const onKeyUp = (e: KeyboardEvent) => keys.current.delete(e.code);
    const onBlur = () => keys.current.clear();

    const onMouseMove = (e: MouseEvent) => {
      if (document.pointerLockElement !== canvas) return;
      yaw.current -= e.movementX * LOOK_SENSITIVITY;
      pitch.current = THREE.MathUtils.clamp(pitch.current - e.movementY * LOOK_SENSITIVITY, -MAX_PITCH, MAX_PITCH);
    };

    // Drag: look around (drag mode) or pan the canvas (focus mode).
    let drag: { x: number; y: number; moved: number } | null = null;
    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      drag = { x: e.clientX, y: e.clientY, moved: 0 };
      canvas.setPointerCapture(e.pointerId);
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!drag) return;
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      drag.x = e.clientX;
      drag.y = e.clientY;
      drag.moved += Math.abs(dx) + Math.abs(dy);
      const s = state();
      if (s.focusedPaintingId) {
        const p = paintingById.get(s.focusedPaintingId)!;
        const size = getSize();
        const view = focusView(p, camera, size, focus.current.zoom);
        const metresPerPx = (2 * view.distance * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) / focus.current.zoom / size.height;
        const pan = focus.current.pan;
        pan.x = THREE.MathUtils.clamp(pan.x - dx * metresPerPx, -p.widthM / 2, p.widthM / 2);
        pan.y = THREE.MathUtils.clamp(pan.y + dy * metresPerPx, -p.heightM / 2, p.heightM / 2);
      } else if (lookMode.current === 'drag' && s.walking) {
        yaw.current += dx * DRAG_SENSITIVITY;
        pitch.current = THREE.MathUtils.clamp(pitch.current + dy * DRAG_SENSITIVITY, -MAX_PITCH, MAX_PITCH);
      }
    };
    const onPointerUp = (e: PointerEvent) => {
      const wasClick = drag && drag.moved < 6;
      drag = null;
      if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
      if (!wasClick) return;
      const s = state();
      if (!s.started || s.focusedPaintingId) return;
      if (lookMode.current === 'lock' && document.pointerLockElement !== canvas) {
        void requestLock();
        return;
      }
      if (lookMode.current === 'drag' && !s.walking) {
        s.setWalking(true);
        return;
      }
      if (tryFocusNearby()) return;
      if (lookMode.current === 'drag') {
        const id = pickPainting(e, canvas, camera, scene);
        if (id) enterFocus(id);
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (!state().focusedPaintingId) return;
      e.preventDefault();
      const f = focus.current;
      f.zoom = THREE.MathUtils.clamp(f.zoom * Math.exp(-e.deltaY * 0.0015), 1, 6);
      if (f.zoom === 1) f.pan = { x: 0, y: 0 };
    };

    // Start button and "resume" clicks in the UI ask for pointer lock through this event.
    const onRequestLook = () => void requestLock();

    document.addEventListener('pointerlockchange', onLockChange);
    document.addEventListener('pointerlockerror', onLockFailed);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    document.addEventListener('mousemove', onMouseMove);
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('museum:request-look', onRequestLook);
    return () => {
      document.removeEventListener('pointerlockchange', onLockChange);
      document.removeEventListener('pointerlockerror', onLockFailed);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('mousemove', onMouseMove);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('wheel', onWheel);
      window.removeEventListener('museum:request-look', onRequestLook);
    };
  }, [gl, camera, scene, getSize]);

  // ---- per frame ---------------------------------------------------------
  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const s = useMuseum.getState();
    const focused = s.focusedPaintingId ? paintingById.get(s.focusedPaintingId) : undefined;

    // Carried (the garden's boat): no walking; the carrier sets place, height and turn.
    carrier.tick?.(dt);
    const carried = carrier.active;
    if (carried) {
      yaw.current += carrier.yawDelta;
      carrier.yawDelta = 0;
      vel.current.set(0, 0);
    }
    // Walking (only when not focused).
    // No walking until the galleries are ready (the loading screen is up).
    if (carried) {
      // (handled below)
    } else if (!focused && s.walking && s.prepared) {
      const k = keys.current;
      const fwd = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
      const strafe = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
      const speed = k.has('ShiftLeft') || k.has('ShiftRight') ? RUN_SPEED : WALK_SPEED;
      const len = Math.hypot(fwd, strafe) || 1;
      const sinY = Math.sin(yaw.current);
      const cosY = Math.cos(yaw.current);
      // Forward is −z rotated by yaw; right is +x rotated by yaw.
      const tx = ((-sinY * fwd + cosY * strafe) / len) * speed * (fwd || strafe ? 1 : 0);
      const tz = ((-cosY * fwd - sinY * strafe) / len) * speed * (fwd || strafe ? 1 : 0);
      const ease = 1 - Math.exp(-dt * 9);
      vel.current.x += (tx - vel.current.x) * ease;
      vel.current.y += (tz - vel.current.y) * ease;
    } else {
      vel.current.multiplyScalar(Math.exp(-dt * 12));
    }

    const before: [number, number] = [pos.current[0], pos.current[1]];
    if (carried) {
      pos.current = [carrier.x, carrier.z];
    } else {
      pos.current[0] += vel.current.x * dt;
      pos.current[1] += vel.current.y * dt;
      resolveCollisions(pos.current, BODY_RADIUS, WORLD.colliders);
    }
    const moved = carried ? 0 : Math.hypot(pos.current[0] - before[0], pos.current[1] - before[1]);

    // Footsteps and a very slight head bob.
    const room = carried ? (WORLD.rooms.find((r) => r.def.id === carrier.roomId) ?? null) : roomAt(pos.current);
    const groundTarget = carried ? carrier.y - EYE_HEIGHT : groundAt(pos.current, room);
    // A jump of more than a storey is a teleport: no easing. Carried, the carrier's height is exact.
    ground.current = carried || Math.abs(groundTarget - ground.current) > 1.5 ? groundTarget : ground.current + (groundTarget - ground.current) * Math.min(1, dt * 10);
    stride.current += moved;
    if (stride.current > STRIDE) {
      stride.current = 0;
      ambience.footstep(room ? THEMES[room.def.theme].footsteps : 'stone', vel.current.length() / RUN_SPEED);
    }
    const speedNorm = Math.min(1, vel.current.length() / WALK_SPEED);
    bob.current += moved * 8.7;
    const bobY = Math.sin(bob.current) * 0.012 * speedNorm;

    if (room) s.setRoom(room.def.id);
    if (s.insideRoom !== !!room) useMuseum.setState({ insideRoom: !!room });

    // Walking camera pose.
    const walkPos = camPos.current.set(pos.current[0], EYE_HEIGHT + ground.current + bobY, pos.current[1]);
    const walkQuat = camQuat.current.setFromEuler(scratch.euler.set(pitch.current, yaw.current, 0, 'YXZ'));

    // Blend toward the focus view, so entering and leaving glide.
    const f = focus.current;
    f.blend += ((focused ? 1 : 0) - f.blend) * (1 - Math.exp(-dt * 4.5));
    if (focused || f.blend > 0.001) {
      const p = focused ?? lastFocused.current;
      if (p) {
        if (focused) lastFocused.current = focused;
        const view = focusView(p, camera, getSize(), f.zoom, f.pan);
        const look = scratch.matrix.lookAt(view.position, view.target, camera.up);
        const focusQuat = scratch.quat.setFromRotationMatrix(look);
        const t = smoothstep(f.blend);
        camera.position.lerpVectors(walkPos, view.position, t);
        camera.quaternion.slerpQuaternions(walkQuat, focusQuat, t);
      }
    } else {
      camera.position.copy(walkPos);
      camera.quaternion.copy(walkQuat);
      lastFocused.current = undefined;
    }

    // Which painting is in front of the visitor (none from a boat).
    if (!focused) s.setNearby(carried ? null : findNearby(pos.current, yaw.current));
  });

  const lastFocused = useRef<PlacedPainting | undefined>(undefined);
  return null;
}

const smoothstep = (t: number) => t * t * (3 - 2 * t);
const scratch = { euler: new THREE.Euler(), matrix: new THREE.Matrix4(), quat: new THREE.Quaternion() };

function findNearby(pos: [number, number], yaw: number): string | null {
  const fx = -Math.sin(yaw);
  const fz = -Math.cos(yaw);
  let best: { id: string; d: number } | null = null;
  for (const p of WORLD.paintings) {
    const vx = pos[0] - p.position[0];
    const vz = pos[1] - p.position[2];
    const along = vx * p.normal[0] + vz * p.normal[1];
    if (along < 0.3 || along > 3.4) continue;
    const rx = Math.cos(p.rotationY);
    const rz = -Math.sin(p.rotationY);
    const lateral = Math.abs(vx * rx + vz * rz);
    if (lateral > p.widthM / 2 + 0.9) continue;
    const facing = -(fx * p.normal[0] + fz * p.normal[1]);
    if (facing < 0.55) continue;
    const d = along + lateral * 0.5;
    if (!best || d < best.d) best = { id: p.painting.id, d };
  }
  return best?.id ?? null;
}

const raycaster = new THREE.Raycaster();

function pickPainting(e: PointerEvent, canvas: HTMLCanvasElement, camera: THREE.Camera, scene: THREE.Scene): string | null {
  const rect = canvas.getBoundingClientRect();
  const ndc = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  raycaster.far = 6;
  for (const hit of raycaster.intersectObjects(scene.children, true)) {
    const id = hit.object.userData.paintingId as string | undefined;
    if (id) return id;
    // Stop at the first solid surface that is not a painting.
    if ((hit.object as THREE.Mesh).isMesh && hit.distance > 0.1) return null;
  }
  return null;
}
