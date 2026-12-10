import { Canvas } from '@react-three/fiber';
import { Bloom, EffectComposer, N8AO, ToneMapping, Vignette } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import { Suspense, useEffect } from 'react';
import { ambience } from './audio/ambience';
import { getRoom } from './content/rooms';
import { PlayerController } from './player/PlayerController';
import { Museum } from './scene/Museum';
import { Impression } from './scene/post/Impression';
import { Painterly } from './scene/post/Painterly';
import { Prewarm } from './scene/Prewarm';
import { ScreenshotKey } from './scene/ScreenshotKey';
import { THEMES } from './scene/themes';
import { useMuseum } from './state/store';
import { Overlay } from './ui/Overlay';

const FORCE_MSAA = typeof location !== 'undefined' && new URLSearchParams(location.search).has('msaa');

export function App() {
  const quality = useMuseum((s) => s.quality);
  // Painted rooms blur their own edges: no need for multisampling, ambient occlusion or extra pixels there.
  const painted = useMuseum((s) => s.currentRoomId === 'garden');
  const high = quality === 'high' && !painted;
  // ?msaa keeps multisampling on in the painted garden too (to compare its edges with and without).
  const msaa = high || (painted && FORCE_MSAA);
  useAudioFollowsRoom();

  return (
    <>
      <Canvas
        className="scene"
        shadows
        flat
        dpr={high ? [1, 1.5] : painted ? [1, 1] : [1, 1.15]}
        camera={{ fov: 62, near: 0.05, far: 80 }}
        gl={{ antialias: false, powerPreference: 'high-performance', stencil: false }}
      >
        <color attach="background" args={['#05070d']} />
        <Suspense fallback={null}>
          <Museum />
          <PlayerController />
          <Prewarm />
          <ScreenshotKey />
        </Suspense>
        <EffectComposer multisampling={msaa ? 4 : 0}>
          {/* Contact shadow where live objects (frames, benches, stanchions) meet walls and floors; kept light, as the bake already darkens the architecture. */}
          <>{high && <N8AO aoRadius={0.4} distanceFalloff={0.6} intensity={1} halfRes quality="medium" />}</>
          <Bloom mipmapBlur luminanceThreshold={0.9} luminanceSmoothing={0.2} intensity={0.6} />
          {/* Oil-paint look, only in the hall of forms (off elsewhere). */}
          <Painterly />
          {/* Impressionist air and brushwork, only in the garden of light. */}
          <Impression />
          <Vignette offset={0.28} darkness={0.55} />
          <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
        </EffectComposer>
      </Canvas>
      <Overlay />
    </>
  );
}

function useAudioFollowsRoom() {
  const roomId = useMuseum((s) => s.currentRoomId);
  const muted = useMuseum((s) => s.muted);
  const started = useMuseum((s) => s.started);
  useEffect(() => {
    if (started && roomId) ambience.enter(THEMES[getRoom(roomId).theme].ambience);
  }, [roomId, started]);
  useEffect(() => ambience.setMuted(muted), [muted]);
}
