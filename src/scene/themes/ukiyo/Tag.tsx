import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { textTexture } from '../../../lib/proceduralTextures';

const SANS = '"Noto Sans TC", "PingFang TC", sans-serif';

/**
 * Skeleton stage only: a floating name card over a placeholder, always
 * facing the camera, so a review screenshot says what each block stands for.
 * `height` is the card's height in metres (bigger for far things).
 */
export function Tag({ text, note, position, height = 0.42, range = 26 }: { text: string; note?: string; position: [number, number, number]; height?: number; /** Hidden beyond this many metres, so far cards do not pile up. */ range?: number }) {
  const sprite = useRef<THREE.Sprite>(null);
  const at = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera }) => {
    const s = sprite.current;
    if (!s) return;
    s.getWorldPosition(at);
    s.visible = at.distanceTo(camera.position) < range;
  });
  const { tex, aspect } = useMemo(() => {
    const lines = [text, ...(note ? note.split('\n') : [])];
    // Measure first so the card fits its longest line.
    const probe = document.createElement('canvas').getContext('2d')!;
    probe.font = `600 44px ${SANS}`;
    let w = probe.measureText(text).width;
    probe.font = `32px ${SANS}`;
    for (const l of lines.slice(1)) w = Math.max(w, probe.measureText(l).width);
    const W = Math.ceil(w + 48);
    const H = 70 + (lines.length - 1) * 44;
    const t = textTexture(W, H, (ctx) => {
      ctx.fillStyle = 'rgba(20,18,16,0.78)';
      ctx.beginPath();
      ctx.roundRect(0, 0, W, H, 14);
      ctx.fill();
      ctx.fillStyle = '#fff6e0';
      ctx.font = `600 44px ${SANS}`;
      ctx.fillText(text, 24, 52);
      ctx.fillStyle = 'rgba(255,240,210,0.82)';
      ctx.font = `32px ${SANS}`;
      lines.slice(1).forEach((l, i) => ctx.fillText(l, 24, 98 + i * 44));
    });
    return { tex: t, aspect: W / H };
  }, [text, note]);
  useEffect(() => () => tex.dispose(), [tex]);
  const h = height * (1 + (note ? note.split('\n').length * 0.63 : 0));
  return (
    <sprite ref={sprite} position={position} scale={[h * aspect, h, 1]} renderOrder={20} userData={{ bake: 'skip' }}>
      <spriteMaterial map={tex} depthWrite={false} transparent toneMapped={false} fog={false} />
    </sprite>
  );
}
