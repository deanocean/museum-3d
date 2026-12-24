import { Canvas } from '@react-three/fiber';
import { Bloom, EffectComposer, N8AO, ToneMapping, Vignette } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import { Suspense, useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import type { BloomEffect, VignetteEffect } from 'postprocessing';
import type * as THREE from 'three';
import { ambience } from './audio/ambience';
import { getRoom } from './content/rooms';
import { PlayerController } from './player/PlayerController';
import { Museum } from './scene/Museum';
import { TheaterGrade } from './scene/post/Grade';
import { Impression } from './scene/post/Impression';
import { Painterly } from './scene/post/Painterly';
import { postGrade, Woodblock } from './scene/post/Woodblock';
import { PortraitFov } from './scene/PortraitFov';
import { Prewarm } from './scene/Prewarm';
import { ScreenshotKey } from './scene/ScreenshotKey';
import { THEMES } from './scene/themes';
import { useMuseum } from './state/store';
import { Overlay } from './ui/Overlay';

export function App() {
  const quality = useMuseum((s) => s.quality);
  // The painted garden and the printed sea need no ambient occlusion or extra pixels.
  const painted = useMuseum((s) => s.currentRoomId === 'garden' || s.crossing || s.currentRoomId === 'ukiyo');
  const bloom = useRef<BloomEffect>(null);
  const vignette = useRef<VignetteEffect>(null);
  const high = quality === 'high' && !painted;
  // Multisampling stays on in the garden too (Dean, 12/11: the willow strands' edges are softer with it).
  const msaa = quality === 'high';
  useAudioFollowsRoom();
  useEffect(() => {
    if (bloom.current) guardBloom(bloom.current);
  }, [high, msaa]);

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
          <PortraitFov />
          <GradeByRoom bloom={bloom} vignette={vignette} />
        </Suspense>
        <EffectComposer multisampling={msaa ? 4 : 0}>
          {/* Contact shadow where live objects (frames, benches, stanchions) meet walls and floors; kept light, as the bake already darkens the architecture. */}
          <>{high && <N8AO aoRadius={0.4} distanceFalloff={0.6} intensity={1} halfRes quality="medium" />}</>
          <Bloom ref={bloom} mipmapBlur luminanceThreshold={0.9} luminanceSmoothing={0.2} intensity={0.6} />
          {/* Oil-paint look, only in the hall of forms (off elsewhere). */}
          <Painterly />
          {/* Impressionist air and brushwork, only in the garden of light. */}
          <Impression />
          {/* Cool shadows against the candlelight, only in the theatre of light. */}
          <TheaterGrade />
          <Vignette ref={vignette} offset={0.28} darkness={0.55} />
          <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
          {/* The floating world as a woodblock print: undoes the film curve, so it must come after it. */}
          <Woodblock />
        </EffectComposer>
      </Canvas>
      <Overlay />
    </>
  );
}

/**
 * One broken pixel (NaN or infinite: a zero-length normal, a varying run past its range at a surface's edge)
 * would be spread by the bloom's blurs into a black flash over the whole screen. Its first pass lets none through.
 */
function guardBloom(bloom: BloomEffect) {
  const m = bloom.luminancePass.fullscreenMaterial as THREE.ShaderMaterial;
  if (m.userData.guarded) return;
  const from = 'vec4 texel=texture2D(inputBuffer,vUv);';
  if (!m.fragmentShader.includes(from)) return console.warn('[bloom] the guard no longer fits this version of postprocessing');
  m.fragmentShader = m.fragmentShader.replace(
    from,
    `${from}
texel.r = texel.r > 0.0 && texel.r < 1000.0 ? texel.r : 0.0;
texel.g = texel.g > 0.0 && texel.g < 1000.0 ? texel.g : 0.0;
texel.b = texel.b > 0.0 && texel.b < 1000.0 ? texel.b : 0.0;`,
  );
  m.userData.guarded = true;
  m.needsUpdate = true;
}

/** Bloom and vignette fade out where a room asks (a print has neither); uniforms only, so nothing recompiles. */
function GradeByRoom({ bloom, vignette }: { bloom: React.RefObject<BloomEffect | null>; vignette: React.RefObject<VignetteEffect | null> }) {
  const k = useRef(1);
  useFrame((_, dt) => {
    k.current += (postGrade(useMuseum.getState().currentRoomId) - k.current) * Math.min(1, dt * 3);
    if (bloom.current) bloom.current.intensity = 0.6 * k.current;
    if (vignette.current) vignette.current.darkness = 0.55 * k.current;
  });
  return null;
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
