import { create } from 'zustand';
import { isTouchDevice } from '../player/touchInput';

export type Quality = 'high' | 'medium';
export type LookMode = 'lock' | 'drag' | 'touch';
/**
 * A gallery made ready on demand (ThemeEntry.onDemand): 'away' (not built, or
 * its GPU memory given back), 'preparing', or 'ready' to go on screen without a stall.
 */
export type GalleryStatus = 'away' | 'preparing' | 'ready';

/**
 * UI-facing state. Per-frame data (camera position, velocity) stays in refs
 * inside the player controller so React does not re-render every frame.
 */
interface MuseumState {
  /** The visitor has pressed Start (needed for pointer lock and audio). */
  started: boolean;
  /**
   * The heavy galleries have been built and drawn once behind the loading
   * screen (see scene/Prewarm), so nothing stalls on the walk in.
   */
  prepared: boolean;
  /** How far along that is, 0..1, for the loading screen. */
  prepareProgress: number;
  /** When the last screenshot was saved (ms), for a short notice; 0 for none. */
  shotAt: number;
  /** Whether it reached the clipboard. */
  shotOk: boolean;
  /** Pointer lock is active: walking mode. */
  walking: boolean;
  /** Painting in front of the visitor, close enough to show its label. */
  nearbyPaintingId: string | null;
  /** Painting being viewed up close, with its info card open. */
  focusedPaintingId: string | null;
  currentRoomId: string | null;
  /** What the corner label names: the room, or, past halfway along a gallery's own entrance hall, the gallery ahead. */
  placeRoomId: string | null;
  /** False while the visitor is in a passage between rooms (currentRoomId keeps the last room). */
  insideRoom: boolean;
  /**
   * The isolated room whose world is on screen (others hidden), or null for
   * all rooms. Lags the visitor's position by a short fade, see WorldTransition.
   */
  isolatedShown: string | null;
  /**
   * The gallery whose approach corridor the visitor is walking (null
   * elsewhere): the gallery starts loading then. `atDoorOf` marks where the
   * gallery's world is put on screen behind its still-closed door (for the
   * Delft gang, the whole corridor).
   */
  approachOf: string | null;
  atDoorOf: string | null;
  /** Where each on-demand gallery stands (see scene/OnDemandGallery), by room id; absent means 'away'. */
  galleries: Record<string, GalleryStatus>;
  /**
   * The visitor is out of doors in an isolated gallery (the Delft street),
   * where the rooms it usually keeps in view behind it (seesBack) would show
   * over the rooftops: hide them.
   */
  outdoors: boolean;
  /** The boat is in the thick of the mist between the harbour and the garden: what must change in how the picture is made changes here, unseen. */
  crossing: boolean;
  /** A soft fade to dark covering the moment the visible world changes. */
  veil: boolean;
  /**
   * The colour that fade takes (CSS), or null for the usual dark. A gallery
   * whose threshold is pale mist (the garden, the summit) fades through its
   * own mist, so the visitor never blinks from light into black and back.
   */
  veilTint: string | null;
  /** A line about a gallery that has not loaded (what failed, or is still coming), shown over the view; null when all is well. */
  loadNotice: string | null;
  quality: Quality;
  muted: boolean;
  /**
   * 'lock' = pointer lock (mouse look); 'drag' = fallback where the page may not lock the pointer;
   * 'touch' = phones and tablets: an on-screen stick to walk, a swipe to look.
   */
  lookMode: LookMode;
  /**
   * Just back from a close view in lock mode, waiting for the pointer to lock
   * again. Shown as a quiet hint rather than the pause screen, because the
   * visitor did not ask to pause.
   */
  resuming: boolean;
  start: () => void;
  setWalking: (walking: boolean) => void;
  setNearby: (id: string | null) => void;
  focus: (id: string) => void;
  unfocus: () => void;
  setRoom: (id: string | null) => void;
  setQuality: (q: Quality) => void;
  toggleMuted: () => void;
  setLookMode: (mode: LookMode) => void;
}

export const useMuseum = create<MuseumState>((set) => ({
  started: false,
  prepared: false,
  prepareProgress: 0,
  shotAt: 0,
  shotOk: true,
  walking: false,
  nearbyPaintingId: null,
  focusedPaintingId: null,
  currentRoomId: null,
  placeRoomId: null,
  insideRoom: true,
  isolatedShown: null,
  approachOf: null,
  atDoorOf: null,
  galleries: {},
  outdoors: false,
  crossing: false,
  veil: false,
  veilTint: null,
  loadNotice: null,
  // Phones get the lighter setting first; the visitor can still pick high.
  quality: isTouchDevice ? 'medium' : 'high',
  muted: false,
  lookMode: isTouchDevice ? 'touch' : 'lock',
  resuming: false,
  start: () => set({ started: true }),
  setWalking: (walking) => set(walking ? { walking, resuming: false } : { walking }),
  setNearby: (nearbyPaintingId) => set((s) => (s.nearbyPaintingId === nearbyPaintingId ? s : { nearbyPaintingId })),
  focus: (focusedPaintingId) => set({ focusedPaintingId, walking: false, resuming: false }),
  // In drag and touch mode the visitor can walk again at once. In lock mode the caller asks for the
  // lock again when it can (a key or click); until it lands, a quiet hint stands in for the pause screen.
  unfocus: () => set((s) => ({ focusedPaintingId: null, walking: s.lookMode !== 'lock', resuming: s.lookMode === 'lock' })),
  setRoom: (currentRoomId) => set((s) => (s.currentRoomId === currentRoomId ? s : { currentRoomId })),
  setQuality: (quality) => set({ quality }),
  toggleMuted: () => set((s) => ({ muted: !s.muted })),
  setLookMode: (lookMode) => set({ lookMode }),
}));
