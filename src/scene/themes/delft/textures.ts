import * as THREE from 'three';

/**
 * Canvas-drawn surfaces for the Delft house: the black-and-white marble
 * floor, the row of Delft tiles along a kitchen wall, leaded window glass,
 * and the weave of a heavy curtain. Each is drawn once and cached.
 */

const cache = new Map<string, THREE.CanvasTexture>();

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvasTexture(key: string, w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void, srgb = true) {
  let tex = cache.get(key);
  if (tex) return tex;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d')!);
  tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = 8;
  cache.set(key, tex);
  return tex;
}

/** Soft veins across a square: a few wandering strokes, faint. */
function veins(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, color: string, random: () => number, count: number) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, s, s);
  ctx.clip();
  ctx.strokeStyle = color;
  for (let v = 0; v < count; v++) {
    ctx.lineWidth = 0.5 + random() * 1.6;
    ctx.globalAlpha = 0.08 + random() * 0.2;
    ctx.beginPath();
    let px = x + random() * s;
    let py = y + random() * s;
    let a = random() * Math.PI * 2;
    ctx.moveTo(px, py);
    for (let k = 0; k < 14; k++) {
      a += (random() - 0.5) * 0.9;
      px += Math.cos(a) * s * 0.09;
      py += Math.sin(a) * s * 0.09;
      ctx.lineTo(px, py);
    }
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Marble squares set on the diagonal, white and black, as in Dutch halls of
 * the 1660s. One texture holds 4×4 squares; with `uvTile` = SQUARE·4 metres
 * one repeat covers 4 squares.
 */
export const MARBLE_SQUARE = 0.42;
export function marbleChecker(): THREE.CanvasTexture {
  return canvasTexture('marble-checker', 2048, 2048, (ctx) => {
    const random = rng(7);
    const n = 4;
    const s = 2048 / n;
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const dark = (i + j) % 2 === 1;
        // Each slab its own shade: no two stones alike.
        const t = random();
        ctx.fillStyle = dark ? `hsl(30, 6%, ${9 + t * 5}%)` : `hsl(40, ${14 + t * 8}%, ${80 + t * 6}%)`;
        ctx.fillRect(i * s, j * s, s, s);
        const g = ctx.createRadialGradient(i * s + random() * s, j * s + random() * s, 0, i * s + s / 2, j * s + s / 2, s * 0.9);
        g.addColorStop(0, dark ? 'rgba(70,64,58,0.25)' : 'rgba(255,250,240,0.25)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(i * s, j * s, s, s);
        veins(ctx, i * s, j * s, s, dark ? '#8a8580' : '#7c7466', random, dark ? 5 : 9);
      }
    }
    // Joints: a fine dark line, slightly worn.
    ctx.globalAlpha = 0.55;
    ctx.strokeStyle = '#2a2622';
    ctx.lineWidth = 3;
    for (let k = 0; k <= n; k++) {
      ctx.beginPath();
      ctx.moveTo(k * s, 0);
      ctx.lineTo(k * s, 2048);
      ctx.moveTo(0, k * s);
      ctx.lineTo(2048, k * s);
      ctx.stroke();
    }
  });
}

/** Roughness for the marble: polished slabs, rougher joints and worn patches. */
export function marbleRoughness(): THREE.CanvasTexture {
  return canvasTexture(
    'marble-rough',
    512,
    512,
    (ctx) => {
      const random = rng(9);
      ctx.fillStyle = 'rgb(70,70,70)';
      ctx.fillRect(0, 0, 512, 512);
      for (let k = 0; k < 60; k++) {
        const g = ctx.createRadialGradient(random() * 512, random() * 512, 0, random() * 512, random() * 512, 40 + random() * 90);
        g.addColorStop(0, 'rgba(140,140,140,0.25)');
        g.addColorStop(1, 'rgba(140,140,140,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 512, 512);
      }
      ctx.strokeStyle = 'rgb(220,220,220)';
      ctx.lineWidth = 2;
      for (let k = 0; k <= 4; k++) {
        ctx.beginPath();
        ctx.moveTo(k * 128, 0);
        ctx.lineTo(k * 128, 512);
        ctx.moveTo(0, k * 128);
        ctx.lineTo(512, k * 128);
        ctx.stroke();
      }
    },
    false,
  );
}

/**
 * Delft tiles, white tin glaze with a blue figure in each (a cupid, a ship,
 * a tulip, reduced to a few brush strokes) and the small corner ornaments.
 * One texture is a row of 8 tiles.
 */
export const DELFT_TILE = 0.13;
export function delftTiles(): THREE.CanvasTexture {
  return canvasTexture('delft-tiles', 1024, 128, (ctx) => {
    const random = rng(3);
    const s = 128;
    for (let i = 0; i < 8; i++) {
      const x = i * s;
      ctx.fillStyle = `hsl(45, 30%, ${88 + random() * 5}%)`;
      ctx.fillRect(x, 0, s, s);
      ctx.strokeStyle = '#2b4a8a';
      ctx.fillStyle = '#2b4a8a';
      ctx.lineCap = 'round';
      // Corner ornaments ("ox-heads"), a quarter flower in each corner.
      for (const [cx, cy] of [
        [x, 0],
        [x + s, 0],
        [x, s],
        [x + s, s],
      ]) {
        ctx.globalAlpha = 0.7;
        ctx.beginPath();
        ctx.arc(cx, cy, 11, 0, Math.PI * 2);
        ctx.fill();
      }
      // The figure: a few loose strokes inside a circle.
      ctx.globalAlpha = 0.75;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x + s / 2, s / 2, 40, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = 3.5;
      const kind = i % 4;
      ctx.beginPath();
      if (kind === 0) {
        // A small figure (cupid): head, body, wings.
        ctx.arc(x + 64, 44, 7, 0, Math.PI * 2);
        ctx.moveTo(x + 64, 52);
        ctx.lineTo(x + 62, 78);
        ctx.moveTo(x + 62, 78);
        ctx.lineTo(x + 54, 92);
        ctx.moveTo(x + 62, 78);
        ctx.lineTo(x + 70, 92);
        ctx.moveTo(x + 64, 58);
        ctx.quadraticCurveTo(x + 44, 46, x + 46, 64);
        ctx.moveTo(x + 64, 58);
        ctx.quadraticCurveTo(x + 84, 46, x + 82, 64);
      } else if (kind === 1) {
        // A ship.
        ctx.moveTo(x + 40, 76);
        ctx.quadraticCurveTo(x + 64, 92, x + 88, 76);
        ctx.moveTo(x + 64, 78);
        ctx.lineTo(x + 64, 36);
        ctx.moveTo(x + 64, 40);
        ctx.lineTo(x + 82, 66);
        ctx.lineTo(x + 64, 66);
      } else if (kind === 2) {
        // A tulip.
        ctx.moveTo(x + 64, 92);
        ctx.lineTo(x + 64, 56);
        ctx.moveTo(x + 64, 56);
        ctx.quadraticCurveTo(x + 50, 50, x + 54, 36);
        ctx.quadraticCurveTo(x + 64, 46, x + 74, 36);
        ctx.quadraticCurveTo(x + 78, 50, x + 64, 56);
        ctx.moveTo(x + 64, 80);
        ctx.quadraticCurveTo(x + 50, 76, x + 46, 64);
      } else {
        // A child with a hoop.
        ctx.arc(x + 56, 46, 6, 0, Math.PI * 2);
        ctx.moveTo(x + 56, 52);
        ctx.lineTo(x + 56, 76);
        ctx.lineTo(x + 50, 92);
        ctx.moveTo(x + 56, 76);
        ctx.lineTo(x + 62, 92);
        ctx.moveTo(x + 56, 60);
        ctx.lineTo(x + 70, 66);
        ctx.moveTo(x + 88, 74);
        ctx.arc(x + 78, 74, 10, 0, Math.PI * 2);
      }
      ctx.stroke();
      ctx.globalAlpha = 1;
      // Grout.
      ctx.fillStyle = '#cfc6b2';
      ctx.fillRect(x, 0, 2, s);
    }
  });
}

/**
 * Leaded glass: small diamond panes in lead cames. Colour = glass tint, alpha
 * = 0 where the lead is (the material uses it as an alpha test for shadows
 * and as a dark mask for the lit glass). `broken` knocks one pane out, as in
 * the Milkmaid's window.
 */
export function leadedGlass(broken = false): THREE.CanvasTexture {
  return canvasTexture(`leaded-${broken}`, 512, 512, (ctx) => {
    const random = rng(broken ? 5 : 4);
    ctx.clearRect(0, 0, 512, 512);
    const n = 6;
    const s = 512 / n;
    // Glass: greenish and seedy, a little uneven.
    ctx.fillStyle = 'hsl(80, 16%, 86%)';
    ctx.fillRect(0, 0, 512, 512);
    for (let k = 0; k < 40; k++) {
      const g = ctx.createRadialGradient(random() * 512, random() * 512, 0, random() * 512, random() * 512, 30 + random() * 60);
      g.addColorStop(0, `hsla(${60 + random() * 50}, 20%, ${70 + random() * 25}%, 0.35)`);
      g.addColorStop(1, 'hsla(80, 20%, 85%, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 512, 512);
    }
    // Lead cames on two diagonals (diamond panes 2:3), cleared to transparent.
    // Each line shifts 4 spacings across the height, so the pattern tiles.
    ctx.globalCompositeOperation = 'destination-out';
    ctx.lineWidth = 7;
    for (let k = -n; k <= 2 * n; k++) {
      ctx.beginPath();
      ctx.moveTo(k * s, 0);
      ctx.lineTo(k * s + 4 * s, 512);
      ctx.moveTo(k * s, 0);
      ctx.lineTo(k * s - 4 * s, 512);
      ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
    if (broken) {
      // One pane gone: opaque white so the material shows open sky there.
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(150, 330);
      ctx.lineTo(190, 300);
      ctx.lineTo(205, 360);
      ctx.lineTo(176, 384);
      ctx.closePath();
      ctx.fill();
    }
  });
}

/** Heavy wool curtain: vertical weave with soft light and dark bands. */
export function curtainWeave(): THREE.CanvasTexture {
  return canvasTexture(
    'curtain-weave',
    256,
    256,
    (ctx) => {
      const random = rng(12);
      ctx.fillStyle = 'rgb(128,128,128)';
      ctx.fillRect(0, 0, 256, 256);
      for (let y = 0; y < 256; y += 2) {
        ctx.fillStyle = `rgba(0,0,0,${0.05 + random() * 0.08})`;
        ctx.fillRect(0, y, 256, 1);
      }
      for (let x = 0; x < 256; x += 2) {
        ctx.fillStyle = `rgba(255,255,255,${0.03 + random() * 0.05})`;
        ctx.fillRect(x, 0, 1, 256);
      }
    },
    false,
  );
}
