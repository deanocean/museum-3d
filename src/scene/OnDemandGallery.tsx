import { useThree } from '@react-three/fiber';
import { startTransition, useEffect, useRef, useState, type ReactNode } from 'react';
import * as THREE from 'three';
import { frames, settled } from '../lib/loads';
import { useMuseum, type GalleryStatus } from '../state/store';
import { THEMES } from './themes';
import { getRoom } from '../content/rooms';
import { cool, warm } from './warm';

/**
 * A gallery that is not built when the page opens but on the way to its door
 * (ThemeEntry.onDemand). Its approach (a corridor, a stair, a boat) sets
 * store.approachOf as the visitor comes near; from then on this
 *
 *  0. (long before, once the opening screen is gone, its files have been fetched: ThemeEntry.prefetch;)
 *  1. builds it, hidden, React working in the gaps between frames;
 *  2. waits for its models and pictures to arrive;
 *  3. compiles, uploads and draws it once unseen, a slice per frame (warm.ts);
 *  4. sets store.galleries[id] to 'ready', for the approach to show it: only
 *     then may a door open, a mist clear.
 *
 * Some time after the visitor has gone, its GPU memory is given back; the next
 * visit starts at step 3.
 */
export function OnDemandGallery({ id, children }: { id: string; children: ReactNode }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const wanted = useMuseum((s) => s.approachOf === id || s.atDoorOf === id || s.isolatedShown === id || (s.currentRoomId === id && s.insideRoom));
  const status = useMuseum((s) => s.galleries[id] ?? 'away');
  // The light bake exports the page's own geometry: everything must be there at once.
  const [built, setBuilt] = useState(BUILD_ALL);
  const root = useRef<THREE.Group>(null);

  const prepared = useMuseum((s) => s.prepared);
  useEffect(() => {
    const { prefetch } = THEMES[getRoom(id).theme];
    if (!prepared || !prefetch) return;
    // The first look round the lobby has the machine to itself.
    const t = setTimeout(() => prefetch().catch((e) => console.warn(`[gallery] ${id}, ahead of time:`, e)), 1500);
    return () => clearTimeout(t);
  }, [prepared, id]);

  useEffect(() => {
    if (wanted && !built) startTransition(() => setBuilt(true));
  }, [wanted, built]);

  const begin = built && wanted && status === 'away';
  useEffect(() => {
    if (!begin) return;
    setStatus(id, 'preparing');
    // Not cancelled by the visitor turning back: half a gallery is no use, and they may turn again.
    prepare(gl, scene, () => root.current).catch((e) => console.warn(`[gallery] ${id}:`, e)).finally(() => {
      // Even after a failure the way in must open.
      setStatus(id, 'ready');
    });
  }, [begin, gl, scene, id]);

  useEffect(() => {
    if (wanted || status !== 'ready' || BUILD_ALL) return;
    const t = setTimeout(() => {
      if (root.current) cool(scene, root.current);
      setStatus(id, 'away');
    }, KEEP_READY);
    return () => clearTimeout(t);
  }, [wanted, status, scene, id]);

  return <group ref={root}>{built && children}</group>;
}

/** How long a gallery stays ready after the visitor has left it, ms. */
const KEEP_READY = 60_000;
const BUILD_ALL = typeof location !== 'undefined' && new URLSearchParams(location.search).has('nobake');

/** Sent when an on-demand gallery's files are all in, before its first (unseen) draw: bakes apply themselves then. */
export const GALLERY_LOADED = 'museum:gallery-loaded';

function setStatus(id: string, status: GalleryStatus) {
  useMuseum.setState((s) => ({ galleries: { ...s.galleries, [id]: status } }));
}

async function prepare(gl: THREE.WebGLRenderer, scene: THREE.Scene, root: () => THREE.Group | null) {
  // However slow the line: shown half there, its plants would pop up one by one. (The limit is for a file that never answers.)
  await settled(400, 180_000);
  window.dispatchEvent(new Event(GALLERY_LOADED));
  // The bake applies in a promise, the environment map every half second (RoomEnvironment): both swap materials.
  await frames(35);
  await settled(200, 10_000);
  const g = root();
  if (!g) return;
  // Lights of the gallery that live outside it, always in the scene so their number never changes.
  const lights: THREE.Light[] = [];
  scene.traverse((o) => {
    if ((o as THREE.Light).isLight && belongsTo(o, g)) lights.push(o as THREE.Light);
  });
  await warm(gl, scene, g, lights, () => root() === g);
}

function belongsTo(o: THREE.Object3D, gallery: THREE.Object3D) {
  const id = gallery.parent?.userData.bakeId as string | undefined;
  for (let p: THREE.Object3D | null = o; p; p = p.parent) if (p === gallery || (id && p.userData.lightsOf === id)) return true;
  return false;
}
