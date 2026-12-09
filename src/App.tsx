import { Canvas } from '@react-three/fiber';
import { Bloom, EffectComposer, N8AO, ToneMapping, Vignette } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import { Suspense, useEffect } from 'react';
import { ambience } from './audio/ambience';
import { getRoom } from './content/rooms';
import { PlayerController } from './player/PlayerController';
import { Museum } from './scene/Museum';
import { Painterly } from './scene/post/Painterly';
import { Prewarm } from './scene/Prewarm';
import { ScreenshotKey } from './scene/ScreenshotKey';
import { THEMES } from './scene/themes';
import { useMuseum } from './state/store';
import { Overlay } from './ui/Overlay';

export function App() {
  const quality = useMuseum((s) => s.quality);
  useAudioFollowsRoom();

  return (
    <>
      <Canvas
        className="scene"
        shadows
        flat
        dpr={quality === 'high' ? [1, 1.5] : [1, 1.15]}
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
        <EffectComposer multisampling={quality === 'high' ? 4 : 0}>
          {/* Contact shadow where live objects (frames, benches, stanchions) meet walls and floors; kept light, as the bake already darkens the architecture. */}
          <>{quality === 'high' && <N8AO aoRadius={0.4} distanceFalloff={0.6} intensity={1} halfRes quality="medium" />}</>
          <Bloom mipmapBlur luminanceThreshold={0.9} luminanceSmoothing={0.2} intensity={0.6} />
          {/* Oil-paint look, only in the hall of forms (off elsewhere). */}
          <Painterly />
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
