import { create } from 'zustand';

export type Quality = 'high' | 'medium';

/**
 * UI-facing state. Per-frame data (camera position, velocity) stays in refs
 * inside the player controller so React does not re-render every frame.
 */
interface MuseumState {
  /** The visitor has pressed Start (needed for pointer lock and audio). */
  started: boolean;
  /** Pointer lock is active: walking mode. */
  walking: boolean;
  /** Painting in front of the visitor, close enough to show its label. */
  nearbyPaintingId: string | null;
  /** Painting being viewed up close, with its info card open. */
  focusedPaintingId: string | null;
  currentRoomId: string | null;
  quality: Quality;
  muted: boolean;
  /** 'lock' = pointer lock (mouse look); 'drag' = fallback where the page may not lock the pointer. */
  lookMode: 'lock' | 'drag';
  start: () => void;
  setWalking: (walking: boolean) => void;
  setNearby: (id: string | null) => void;
  focus: (id: string) => void;
  unfocus: () => void;
  setRoom: (id: string | null) => void;
  setQuality: (q: Quality) => void;
  toggleMuted: () => void;
  setLookMode: (mode: 'lock' | 'drag') => void;
}

export const useMuseum = create<MuseumState>((set) => ({
  started: false,
  walking: false,
  nearbyPaintingId: null,
  focusedPaintingId: null,
  currentRoomId: null,
  quality: 'high',
  muted: false,
  lookMode: 'lock',
  start: () => set({ started: true }),
  setWalking: (walking) => set({ walking }),
  setNearby: (nearbyPaintingId) => set((s) => (s.nearbyPaintingId === nearbyPaintingId ? s : { nearbyPaintingId })),
  focus: (focusedPaintingId) => set({ focusedPaintingId, walking: false }),
  // In drag mode the visitor can walk again at once; in lock mode a click resumes.
  unfocus: () => set((s) => ({ focusedPaintingId: null, walking: s.lookMode === 'drag' })),
  setRoom: (currentRoomId) => set((s) => (s.currentRoomId === currentRoomId ? s : { currentRoomId })),
  setQuality: (quality) => set({ quality }),
  toggleMuted: () => set((s) => ({ muted: !s.muted })),
  setLookMode: (lookMode) => set({ lookMode }),
}));
