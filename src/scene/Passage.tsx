import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { plaster, textTexture, wrapText } from '../lib/proceduralTextures';
import { metricPlane } from '../lib/uvPlane';
import type { Passage as PassageData } from '../world/world';
import { THEMES } from './themes';
import { ThresholdVeil } from './ThresholdVeil';

const SERIF = '"Noto Serif TC", "Songti TC", "PMingLiU", serif';
const SANS = '"Noto Sans TC", "PingFang TC", sans-serif';

/**
 * A short corridor between two doorways, dressed in the colours of the gallery
 * it leads into: a threshold where the eye adjusts, with the gallery's title
 * and introduction on the wall.
 */
export function Passage({ passage }: { passage: PassageData }) {
  const { a, b, width, height, length, rotationY, leadsTo } = passage;
  const look = THEMES[leadsTo.def.theme].passage;
  const mats = useMemo(() => {
    const t = plaster(look.wall, 5, 0.08);
    return {
      wall: new THREE.MeshStandardMaterial({
        map: t.map,
        roughnessMap: t.roughness,
        roughness: 1,
      }),
      floor: new THREE.MeshStandardMaterial({
        color: look.floor,
        roughness: 0.45,
      }),
    };
  }, [look]);
  const side = useMemo(() => metricPlane(length, height, 2.5), [length, height]);
  const cap = useMemo(() => metricPlane(width, length, 2.5), [width, length]);
  const intro = useMemo(() => introTexture(leadsTo.def.name.zh, leadsTo.def.subtitle.zh, leadsTo.def.intro), [leadsTo]);
  useEffect(
    () => () => {
      mats.wall.dispose();
      mats.floor.dispose();
      side.dispose();
      cap.dispose();
      intro.dispose();
    },
    [mats, side, cap, intro],
  );
  const mid: [number, number, number] = [(a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2];
  // An isolated gallery is not seen from outside: a veil hangs across the far
  // end of its passage, and the gallery fades in once the visitor steps through.
  const veiled = !!THEMES[leadsTo.def.theme].isolated;
  const g = leadsTo.placement.position;
  const towardB = Math.hypot(b[0] - g[0], b[1] - g[1]) < Math.hypot(a[0] - g[0], a[1] - g[1]);
  const panelW = Math.min(length - 0.6, 2.2);

  return (
    <group position={mid} rotation-y={rotationY}>
      {/* Local frame: +z runs from a to b. */}
      <mesh geometry={cap} material={mats.floor} rotation-x={-Math.PI / 2} receiveShadow />
      <mesh geometry={cap} material={mats.wall} position-y={height} rotation-x={Math.PI / 2} />
      <mesh geometry={side} material={mats.wall} position={[width / 2, height / 2, 0]} rotation-y={-Math.PI / 2} receiveShadow />
      <mesh geometry={side} material={mats.wall} position={[-width / 2, height / 2, 0]} rotation-y={Math.PI / 2} receiveShadow />
      {veiled && (
        // Set back a little from the gallery's edge, so a visitor stepping out is never so close to the
        // first slice that the camera's near plane cuts through it.
        <group position-z={(towardB ? 1 : -1) * (length / 2 - 0.22)} rotation-y={towardB ? Math.PI : 0}>
          <ThresholdVeil width={width} height={height} depth={length - 0.6} />
        </group>
      )}
      {/* Gallery title and introduction in white lettering on the side wall. */}
      <mesh position={[width / 2 - 0.002, 1.6, 0]} rotation-y={-Math.PI / 2}>
        <planeGeometry args={[panelW, panelW * 0.62]} />
        <meshBasicMaterial map={intro} transparent toneMapped={false} />
      </mesh>
      {veiled ? (
        // A thin line of light along the floor, leading in and fading into the dark ahead.
        <GuideLine length={length} towardB={towardB} color={look.light} />
      ) : (
        /* A warm slot in the ceiling. No real light: the passage is lit by its own environment map, which keeps
           the light count fixed and stops warm light spilling into the galleries. */
        <mesh position={[0, height - 0.005, 0]} rotation-x={Math.PI / 2}>
          <planeGeometry args={[0.16, Math.max(0.2, length - 0.4)]} />
          <meshBasicMaterial color={look.light} transparent opacity={0.35} />
        </mesh>
      )}
    </group>
  );
}

function introTexture(title: string, subtitle: string, body?: string): THREE.CanvasTexture {
  return textTexture(1100, 682, (ctx, W) => {
    ctx.fillStyle = 'rgba(240,234,222,0.92)';
    ctx.font = `600 64px ${SERIF}`;
    ctx.fillText(title, 40, 110);
    ctx.fillStyle = 'rgba(214,190,140,0.95)';
    ctx.font = `40px ${SERIF}`;
    ctx.fillText(subtitle, 40, 170);
    if (body) {
      ctx.fillStyle = 'rgba(240,234,222,0.82)';
      ctx.font = `32px ${SANS}`;
      wrapText(ctx, body, W - 80).forEach((line, i) => ctx.fillText(line, 40, 260 + i * 54));
    }
  });
}

const guideVertex = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const guideFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uTime;
  varying vec2 vUv;
  void main() {
    float ax = (vUv.x - 0.5) * 2.0;
    // A flat band with softened edges, like the old ceiling slot.
    float across = smoothstep(1.0, 0.75, abs(ax));
    // vUv.y = 0 at the near end, 1 where it vanishes into the dark.
    // Soft start just inside the passage, then darker and darker toward the gallery.
    float fade = smoothstep(0.0, 0.12, vUv.y) * pow(clamp(1.0 - vUv.y, 0.0, 1.0), 2.6);
    // A slow pulse drifting inward, drawing the eye ahead.
    float pulse = 0.75 + 0.25 * sin(vUv.y * 9.0 - uTime * 1.2);
    gl_FragColor = vec4(uColor * across * fade * pulse, 1.0);
  }
`;

/** The floor guide in a veiled passage (see Passage). */
function GuideLine({ length, towardB, color }: { length: number; towardB: boolean; color: string }) {
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: guideVertex,
        fragmentShader: guideFragment,
        uniforms: { uColor: { value: new THREE.Color(color).multiplyScalar(0.55) }, uTime: { value: 0 } },
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    [color],
  );
  useEffect(() => () => material.dispose(), [material]);
  useFrame((_, delta) => {
    material.uniforms.uTime.value += delta;
  });
  // Plane's v runs +y; laid flat, +y becomes −z. Turn it so v runs toward the gallery.
  return (
    <mesh position-y={0.003} rotation-x={-Math.PI / 2} rotation-z={towardB ? Math.PI : 0} material={material} renderOrder={20}>
      <planeGeometry args={[0.16, Math.max(0.4, length - 1.2)]} />
    </mesh>
  );
}
