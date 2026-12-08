import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { textTexture } from '../../lib/proceduralTextures';

/**
 * An inlaid marble rosette in the floor under the oculus, echoing the dome:
 * a soft grey border ring, a band of cream, sixteen long points in two pale marbles
 * (one ray under each coffer column), and a dark disc at the centre where the
 * lectern stands. Laid a hair above the floor.
 */
export function FloorMedallion({ radius, rays = 16 }: { radius: number; rays?: number }) {
  const tex = useMemo(() => medallionTexture(rays), [rays]);
  const mat = useMemo(
    () => Object.assign(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -2 }), { userData: { envScale: 0.9 } }),
    [tex],
  );
  useEffect(() => () => (tex.dispose(), mat.dispose()), [tex, mat]);
  return (
    <mesh rotation-x={-Math.PI / 2} position-y={0.002} material={mat} receiveShadow>
      <circleGeometry args={[radius, 128]} />
    </mesh>
  );
}

/** Marble: a base colour broken by soft clouds and a few thin veins. */
function marbleFill(ctx: CanvasRenderingContext2D, w: number, h: number, base: string, vein: string, seed: number) {
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 60; i++) {
    const x = rnd() * w;
    const y = rnd() * h;
    const r = 40 + rnd() * 160;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(255,255,255,${0.04 + rnd() * 0.05})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  ctx.strokeStyle = vein;
  for (let i = 0; i < 40; i++) {
    ctx.globalAlpha = 0.18 + rnd() * 0.3;
    ctx.lineWidth = 0.6 + rnd() * 1.6;
    ctx.beginPath();
    let x = rnd() * w;
    let y = rnd() * h;
    ctx.moveTo(x, y);
    for (let k = 0; k < 12; k++) {
      x += (rnd() - 0.3) * 90;
      y += (rnd() - 0.5) * 90;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function medallionTexture(rays: number): THREE.CanvasTexture {
  const N = 2048;
  const layer = (base: string, vein: string, seed: number) => {
    const c = document.createElement('canvas');
    c.width = c.height = N;
    marbleFill(c.getContext('2d')!, N, N, base, vein, seed);
    return c;
  };
  const cream = layer('#d4c6aa', '#b0a185', 7);
  const dark = layer('#9a8f80', '#bdb3a4', 11);
  const rust = layer('#bca68e', '#d2c0aa', 13);
  const verde = layer('#a9a796', '#c6c4b3', 17);

  return textTexture(N, N, (ctx) => {
    const c = N / 2;
    const R = N / 2;
    const fillWith = (src: HTMLCanvasElement, path: () => void) => {
      ctx.save();
      ctx.beginPath();
      path();
      ctx.clip();
      ctx.drawImage(src, 0, 0);
      ctx.restore();
    };
    const circle = (r: number) => () => ctx.arc(c, c, r, 0, Math.PI * 2);
    const ring = (r0: number, r1: number) => () => {
      ctx.arc(c, c, r1, 0, Math.PI * 2);
      ctx.arc(c, c, r0, 0, Math.PI * 2, true);
    };
    // Border ring, cream field.
    fillWith(dark, ring(R * 0.93, R));
    fillWith(cream, circle(R * 0.93));
    fillWith(rust, ring(R * 0.88, R * 0.905));
    // Sixteen points, long and short alternating, in verde and rust.
    const point = (a: number, rIn: number, rOut: number, half: number) => () => {
      ctx.moveTo(c + Math.sin(a) * rOut, c - Math.cos(a) * rOut);
      ctx.lineTo(c + Math.sin(a + half) * rIn, c - Math.cos(a + half) * rIn);
      ctx.lineTo(c + Math.sin(a - half) * rIn, c - Math.cos(a - half) * rIn);
      ctx.closePath();
    };
    const step = (Math.PI * 2) / rays;
    for (let i = 0; i < rays; i++) {
      const a = i * step;
      const long = i % 2 === 0;
      fillWith(long ? verde : rust, point(a, R * 0.34, long ? R * 0.84 : R * 0.66, step / 2));
    }
    // Centre: a dark disc ringed in cream, under the lectern.
    fillWith(cream, circle(R * 0.36));
    fillWith(dark, circle(R * 0.32));
    // Thin brass fillets between the stones.
    ctx.strokeStyle = 'rgba(176,140,80,0.55)';
    ctx.lineWidth = 3;
    for (const r of [R * 0.995, R * 0.93, R * 0.36, R * 0.32]) {
      ctx.beginPath();
      ctx.arc(c, c, r, 0, Math.PI * 2);
      ctx.stroke();
    }
  });
}
