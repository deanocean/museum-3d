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
      ctx.strokeStyle = '#1f3f8f';
      ctx.fillStyle = '#1f3f8f';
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
      ctx.globalAlpha = 0.9;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x + s / 2, s / 2, 40, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = 6;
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

/** Lead cames only: dark diagonal lines on transparent, drawn over the glass (same lattice as leadedGlass). */
export function leadCames(broken = false): THREE.CanvasTexture {
  return canvasTexture(`cames-${broken}`, 512, 512, (ctx) => {
    ctx.clearRect(0, 0, 512, 512);
    const n = 6;
    const s = 512 / n;
    ctx.strokeStyle = '#1c1a17';
    ctx.lineWidth = 5;
    for (let k = -n; k <= 2 * n; k++) {
      ctx.beginPath();
      ctx.moveTo(k * s, 0);
      ctx.lineTo(k * s + 4 * s, 512);
      ctx.moveTo(k * s, 0);
      ctx.lineTo(k * s - 4 * s, 512);
      ctx.stroke();
    }
    if (broken) {
      // The broken pane: a jagged dark crack edge around a missing piece.
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(150, 330);
      ctx.lineTo(190, 300);
      ctx.lineTo(205, 360);
      ctx.lineTo(176, 384);
      ctx.closePath();
      ctx.stroke();
    }
  });
}

/** Glass tint with the broken pane cleared (alpha 0 there, so the view outside shows sharp). */
export function glassTint(broken = false): THREE.CanvasTexture {
  return canvasTexture(`glass-${broken}`, 512, 512, (ctx) => {
    const random = rng(broken ? 15 : 14);
    ctx.fillStyle = 'rgba(236,238,222,1)';
    ctx.fillRect(0, 0, 512, 512);
    for (let k = 0; k < 50; k++) {
      const g = ctx.createRadialGradient(random() * 512, random() * 512, 0, random() * 512, random() * 512, 20 + random() * 70);
      g.addColorStop(0, `rgba(${200 + random() * 50},${210 + random() * 40},${170 + random() * 50},0.5)`);
      g.addColorStop(1, 'rgba(230,232,215,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 512, 512);
    }
    if (broken) {
      ctx.globalCompositeOperation = 'destination-out';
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

/**
 * What lies outside, painted: the house across the street (or the courtyard
 * wall) in sunlit brick with a stepped gable, white-framed windows with red
 * shutters, a strip of sky, and cobbles at the foot. `kind` varies the
 * composition so each opening looks onto its own piece of Delft.
 */
export function outsideView(kind: 'street' | 'courtyard' | 'door'): THREE.CanvasTexture {
  return canvasTexture(`outside-${kind}`, 1024, 1024, (ctx) => {
    const random = rng(kind === 'street' ? 31 : kind === 'door' ? 33 : 32);
    const W = 1024;
    const H = 1024;
    // Sky: soft blue to warm white, with a few broad clouds.
    const sky = ctx.createLinearGradient(0, 0, 0, H * 0.5);
    sky.addColorStop(0, '#9fb6cc');
    sky.addColorStop(1, '#e9e6d8');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);
    for (let k = 0; k < 8; k++) {
      const g = ctx.createRadialGradient(random() * W, random() * H * 0.3, 0, random() * W, random() * H * 0.3, 120 + random() * 160);
      g.addColorStop(0, 'rgba(255,252,244,0.55)');
      g.addColorStop(1, 'rgba(255,252,244,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H * 0.55);
    }
    const ground = kind === 'door' ? H * 0.8 : H * 0.92;
    // Houses: one or two facades with stepped gables.
    const houses = kind === 'door' ? [[-40, 420, 0.2], [380, 360, 0.12], [740, 340, 0.26]] : kind === 'street' ? [[-60, 620, 0.22], [560, 520, 0.14]] : [[-80, 1200, 0.3]];
    for (const [x0, w, top] of houses) {
      const y0 = H * top;
      const hue = 8 + random() * 10;
      ctx.fillStyle = `hsl(${hue}, ${38 + random() * 10}%, ${36 + random() * 8}%)`;
      // Stepped gable.
      ctx.beginPath();
      const steps = 4;
      ctx.moveTo(x0, ground);
      ctx.lineTo(x0, y0 + 160);
      for (let st = 0; st < steps; st++) {
        const xs = x0 + (w / 2) * (st / steps);
        const ys = y0 + 160 - (160 * (st + 1)) / steps;
        ctx.lineTo(xs, ys + 160 / steps);
        ctx.lineTo(xs, ys);
        ctx.lineTo(xs + (w / 2) / steps, ys);
      }
      for (let st = steps - 1; st >= 0; st--) {
        const xs = x0 + w - (w / 2) * (st / steps);
        const ys = y0 + 160 - (160 * (st + 1)) / steps;
        ctx.lineTo(xs - (w / 2) / steps, ys);
        ctx.lineTo(xs, ys);
        ctx.lineTo(xs, ys + 160 / steps);
      }
      ctx.lineTo(x0 + w, ground);
      ctx.closePath();
      ctx.fill();
      // Brick courses.
      ctx.save();
      ctx.clip();
      for (let y = y0; y < ground; y += 9) {
        ctx.fillStyle = `rgba(230,215,190,${0.08 + random() * 0.06})`;
        ctx.fillRect(x0, y, w, 1.5);
        for (let x = x0 + ((y / 9) % 2) * 11; x < x0 + w; x += 22) {
          ctx.fillStyle = `rgba(${random() < 0.5 ? '60,20,10' : '200,120,90'},${random() * 0.18})`;
          ctx.fillRect(x, y + 1.5, 20, 7.5);
        }
      }
      // Whitewashed base.
      ctx.fillStyle = 'rgba(232,228,214,0.92)';
      ctx.fillRect(x0, ground - 90, w, 90);
      // Windows: white frames, leaded panes, red shutters below.
      const cols = Math.max(1, Math.round(w / 210));
      for (let c = 0; c < cols; c++) {
        for (let r = 0; r < 2; r++) {
          const wx = x0 + (w / cols) * (c + 0.5) - 55;
          const wy = y0 + 220 + r * 250;
          if (wy + 170 > ground - 100) continue;
          ctx.fillStyle = '#f1ece0';
          ctx.fillRect(wx - 8, wy - 8, 126, 186);
          ctx.fillStyle = '#3d4a52';
          ctx.fillRect(wx, wy, 110, 170);
          ctx.fillStyle = 'rgba(220,230,235,0.35)';
          ctx.fillRect(wx + 4, wy + 4, 48, 75);
          ctx.fillStyle = '#f1ece0';
          ctx.fillRect(wx + 52, wy, 6, 170);
          ctx.fillRect(wx, wy + 80, 110, 6);
          ctx.fillStyle = '#8a2a1e';
          ctx.fillRect(wx - 42, wy + 86, 34, 84);
          ctx.fillRect(wx + 118, wy + 86, 34, 84);
        }
      }
      ctx.restore();
    }
    // A vine climbing a wall in the courtyard view, a tree in the street.
    if (kind !== 'door') {
      for (let k = 0; k < 220; k++) {
        const x = (kind === 'courtyard' ? 700 : 900) + (random() - 0.5) * 260;
        const y = ground - random() * 520;
        ctx.fillStyle = `hsla(${90 + random() * 30}, 35%, ${22 + random() * 18}%, 0.8)`;
        ctx.beginPath();
        ctx.arc(x, y, 6 + random() * 12, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Cobbles.
    ctx.fillStyle = '#8a8070';
    ctx.fillRect(0, ground, W, H - ground);
    for (let y = ground; y < H; y += 10) {
      for (let x = (y / 10) % 2 ? 0 : 8; x < W; x += 16) {
        ctx.fillStyle = `rgba(${random() < 0.5 ? '40,35,30' : '220,210,190'},${0.15 + random() * 0.15})`;
        ctx.fillRect(x, y, 13, 8);
      }
    }
    // Atmosphere: a warm haze toward the bottom (sunlit air).
    const haze = ctx.createLinearGradient(0, 0, 0, H);
    haze.addColorStop(0, 'rgba(255,248,230,0)');
    haze.addColorStop(1, 'rgba(255,240,215,0.25)');
    ctx.fillStyle = haze;
    ctx.fillRect(0, 0, W, H);
  });
}

/** A Delft plate: white glaze, blue rim band and a loose floral centre. */
export function delftPlate(): THREE.CanvasTexture {
  return canvasTexture('delft-plate', 256, 256, (ctx) => {
    ctx.fillStyle = '#efeadb';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#25458f';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(128, 128, 110, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 3;
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(128 + Math.cos(a) * 90, 128 + Math.sin(a) * 90, 9, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.lineWidth = 5;
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(128, 128);
      ctx.quadraticCurveTo(128 + Math.cos(a + 0.5) * 50, 128 + Math.sin(a + 0.5) * 50, 128 + Math.cos(a) * 55, 128 + Math.sin(a) * 55);
      ctx.stroke();
    }
  });
}

/** A wall map in the manner of the one in Vermeer's Art of Painting: sepia land, pale sea, a title cartouche, a border of town views. */
export function wallMap(): THREE.CanvasTexture {
  return canvasTexture('wall-map', 1024, 768, (ctx) => {
    const random = rng(41);
    ctx.fillStyle = '#d9c9a2';
    ctx.fillRect(0, 0, 1024, 768);
    // Sea and land.
    ctx.fillStyle = '#c6c3a6';
    ctx.fillRect(90, 90, 844, 588);
    ctx.fillStyle = '#c4a56e';
    ctx.beginPath();
    ctx.moveTo(420, 90);
    for (let y = 90; y <= 678; y += 18) ctx.lineTo(420 + Math.sin(y * 0.03) * 60 + random() * 30 + (y - 90) * 0.2, y);
    ctx.lineTo(934, 678);
    ctx.lineTo(934, 90);
    ctx.closePath();
    ctx.fill();
    // Provinces: ink borders and a faint wash along them, as on a coloured Visscher map.
    for (let k = 0; k < 9; k++) {
      ctx.strokeStyle = `rgba(${[150, 110, 120][k % 3]},${[80, 100, 70][k % 3]},40,0.35)`;
      ctx.lineWidth = 6;
      ctx.beginPath();
      let x = 470 + random() * 440;
      let y = 100 + random() * 560;
      ctx.moveTo(x, y);
      for (let s2 = 0; s2 < 10; s2++) {
        x += (random() - 0.5) * 70;
        y += (random() - 0.5) * 70;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.strokeStyle = 'rgba(60,45,25,0.55)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
    // Hatching on the sea.
    ctx.strokeStyle = 'rgba(70,60,40,0.12)';
    ctx.lineWidth = 1;
    for (let y = 100; y < 670; y += 6) {
      ctx.beginPath();
      ctx.moveTo(95, y);
      ctx.lineTo(400, y);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(70,60,40,0.6)';
    ctx.lineWidth = 2;
    for (let k = 0; k < 6; k++) {
      ctx.beginPath();
      let x = 500 + random() * 400;
      let y = 100 + random() * 560;
      ctx.moveTo(x, y);
      for (let s = 0; s < 12; s++) {
        x += (random() - 0.6) * 40;
        y += (random() - 0.5) * 40;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    // Ships and a compass rose on the sea.
    ctx.fillStyle = 'rgba(60,50,40,0.7)';
    for (let k = 0; k < 4; k++) {
      const x = 140 + random() * 230;
      const y = 200 + random() * 400;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 16, y - 26);
      ctx.lineTo(x + 30, y);
      ctx.closePath();
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(60,50,40,0.5)';
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(250, 520);
      ctx.lineTo(250 + Math.cos(a) * 260, 520 + Math.sin(a) * 260);
      ctx.stroke();
    }
    // Title cartouche.
    ctx.fillStyle = '#efe4c6';
    ctx.fillRect(130, 110, 250, 70);
    ctx.strokeStyle = '#5a4a30';
    ctx.lineWidth = 3;
    ctx.strokeRect(130, 110, 250, 70);
    ctx.fillStyle = '#5a4a30';
    ctx.font = 'italic 26px serif';
    ctx.fillText('NOVA XVII PROVINCIARUM', 140, 152);
    // Border of little town views.
    for (let k = 0; k < 10; k++) {
      for (const y of [20, 698]) {
        ctx.fillStyle = `hsl(35, 25%, ${55 + random() * 15}%)`;
        ctx.fillRect(20 + k * 99, y, 90, 50);
        ctx.fillStyle = 'rgba(80,60,40,0.5)';
        ctx.fillRect(30 + k * 99, y + 25, 70, 18);
      }
    }
    // Age: creases and a varnish tone.
    ctx.strokeStyle = 'rgba(90,70,40,0.25)';
    ctx.lineWidth = 2;
    for (const x of [341, 682]) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 768);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(0, 384);
    ctx.lineTo(1024, 384);
    ctx.stroke();
    // Old varnish over all.
    ctx.fillStyle = 'rgba(120,85,35,0.22)';
    ctx.fillRect(0, 0, 1024, 768);
  });
}

/** Brick paving laid in herringbone, warm red with pale joints: the floor of a Delft side passage. */
export const BRICK_TILE = 1.5;
export function brickHerringbone(): THREE.CanvasTexture {
  return canvasTexture('brick-herringbone', 1024, 1024, (ctx) => {
    const random = rng(51);
    ctx.fillStyle = '#b7a58a';
    ctx.fillRect(0, 0, 1024, 1024);
    // Bricks 2:1, unit u; herringbone rows on 45°, drawn in a rotated frame and tiled.
    const u = 64;
    ctx.save();
    for (let row = -20; row < 40; row++) {
      for (let col = -20; col < 40; col++) {
        const x = col * u * 2 + row * u;
        const y = row * u - col * 0;
        for (const vertical of [false, true]) {
          const bx = vertical ? x + u * 2 : x;
          const by = vertical ? y - u : y;
          const w = vertical ? u : 2 * u;
          const h = vertical ? 2 * u : u;
          const l = 28 + random() * 14;
          ctx.fillStyle = `hsl(${8 + random() * 10}, ${42 + random() * 15}%, ${l}%)`;
          ctx.fillRect(((bx % 1024) + 1024) % 1024 + 3, ((by % 1024) + 1024) % 1024 + 3, w - 6, h - 6);
          // Wear: lighter, smoother middle.
          ctx.fillStyle = `rgba(255,230,200,${random() * 0.08})`;
          ctx.fillRect(((bx % 1024) + 1024) % 1024 + 10, ((by % 1024) + 1024) % 1024 + 10, w - 20, h - 20);
        }
      }
    }
    ctx.restore();
  });
}

/** Brick size on the courtyard textures: one tile is this many metres square (8 courses of 6.25 cm, bricks 20 cm long). */
export const WALL_BRICK_TILE = 0.8;

/**
 * Brick walling in stretcher bond, for de Hooch's courtyard: `kind` picks the
 * palette, small yellow IJssel bricks or the deep red of the quoins and the
 * crumbling garden wall; `lime` washes the lower courses white and lets the
 * brick show through where it has flaked.
 */
export function brickWall(kind: 'yellow' | 'red' | 'vermeer', lime = 0): THREE.CanvasTexture {
  return canvasTexture(`brick-wall-${kind}-${lime}`, 1024, 1024, (ctx) => {
    const random = rng(kind === 'yellow' ? 71 : 73);
    ctx.fillStyle = kind === 'yellow' ? '#b9a27c' : kind === 'vermeer' ? '#c4b8a6' : '#b7a58e';
    ctx.fillRect(0, 0, 1024, 1024);
    const course = 1024 / 13;
    const len = course * 3.2;
    for (let r = 0; r < 13; r++) {
      const shift = (r % 2) * len * 0.5;
      for (let x = -len; x < 1024 + len; x += len) {
        const bx = x + shift;
        const by = r * course;
        let h: number, sat: number, l: number;
        if (kind === 'yellow') {
          const red = random() < 0.03;
          h = red ? 14 + random() * 8 : 36 + random() * 8;
          sat = red ? 40 + random() * 15 : 38 + random() * 18;
          l = red ? 42 + random() * 10 : 58 + random() * 12;
        } else if (kind === 'vermeer') {
          // Vermeer's brick: a dull brown-red, some bricks paler or burnt darker.
          h = 8 + random() * 12;
          sat = 26 + random() * 16;
          l = 36 + random() * 14 - (random() < 0.08 ? 10 : 0);
        } else {
          h = 6 + random() * 10;
          sat = 45 + random() * 18;
          l = 34 + random() * 12;
        }
        ctx.fillStyle = `hsl(${h}, ${sat}%, ${l}%)`;
        ctx.fillRect(bx + 3, by + 3, len - 6, course - 6);
        // Soft modelling: a lighter top edge, a darker foot.
        ctx.fillStyle = `rgba(255,240,215,${0.05 + random() * 0.06})`;
        ctx.fillRect(bx + 4, by + 4, len - 8, course * 0.3);
        ctx.fillStyle = `rgba(40,20,10,${0.05 + random() * 0.08})`;
        ctx.fillRect(bx + 4, by + course * 0.65, len - 8, course * 0.3);
      }
    }
    // Uneven firing and weather: broad soft patches, so the tiling does not show.
    for (let i = 0; i < 18; i++) {
      const x = random() * 1024;
      const y = random() * 1024;
      const rr = 80 + random() * 200;
      const g = ctx.createRadialGradient(x, y, 0, x, y, rr);
      const c = random() < 0.5 ? '80,55,35' : '255,240,210';
      g.addColorStop(0, `rgba(${c},${0.05 + random() * 0.06})`);
      g.addColorStop(1, `rgba(${c},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 1024, 1024);
    }
    if (lime > 0) {
      // Limewash, flaked in irregular patches.
      for (let i = 0; i < 2600; i++) {
        const x = random() * 1024;
        const y = random() * 1024;
        const rr = 6 + random() * 30;
        ctx.fillStyle = `rgba(236,230,214,${lime * (0.25 + random() * 0.25)})`;
        ctx.beginPath();
        ctx.ellipse(x, y, rr * 1.6, rr, random() * 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  });
}

/** Yellow brick paving laid flat in running bond across the courtyard, worn smooth and dusty. */
export function yellowPavers(): THREE.CanvasTexture {
  return canvasTexture('yellow-pavers', 1024, 1024, (ctx) => {
    const random = rng(79);
    ctx.fillStyle = '#6f5c42';
    ctx.fillRect(0, 0, 1024, 1024);
    const course = 1024 / 10;
    const len = course * 2;
    for (let r = 0; r < 10; r++) {
      const shift = (r % 2) * len * 0.5 + random() * 8;
      for (let x = -len; x < 1024 + len; x += len) {
        const bx = x + shift;
        const by = r * course;
        ctx.fillStyle = `hsl(${30 + random() * 16}, ${32 + random() * 22}%, ${48 + random() * 22}%)`;
        ctx.beginPath();
        ctx.roundRect(bx + 6, by + 6, len - 12, course - 12, 8);
        ctx.fill();
        ctx.fillStyle = `rgba(255,245,220,${random() * 0.12})`;
        ctx.fillRect(bx + 12, by + 10, len - 24, course - 22);
      }
    }
    // Dust and grit.
    for (let i = 0; i < 9000; i++) {
      ctx.fillStyle = `rgba(${random() < 0.5 ? '60,45,30' : '240,225,190'},${random() * 0.12})`;
      ctx.fillRect(random() * 1024, random() * 1024, 2, 2);
    }
  });
}

/** Old vertical boards, grey-brown and weathered, for the shed and its door. One tile is about 1.2 m. */
export function weatheredPlanks(): THREE.CanvasTexture {
  return canvasTexture('weathered-planks', 512, 1024, (ctx) => {
    const random = rng(83);
    const boards = 6;
    const bw = 512 / boards;
    for (let b = 0; b < boards; b++) {
      const l = 30 + random() * 12;
      ctx.fillStyle = `hsl(${28 + random() * 8}, ${14 + random() * 10}%, ${l}%)`;
      ctx.fillRect(b * bw, 0, bw, 1024);
      // Grain.
      for (let i = 0; i < 70; i++) {
        const x = b * bw + random() * bw;
        ctx.strokeStyle = `rgba(${random() < 0.5 ? '20,14,8' : '200,185,160'},${0.05 + random() * 0.1})`;
        ctx.lineWidth = 1 + random() * 2;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.bezierCurveTo(x + random() * 6 - 3, 340, x + random() * 6 - 3, 680, x + random() * 4 - 2, 1024);
        ctx.stroke();
      }
      // Joint.
      ctx.fillStyle = 'rgba(10,6,3,0.7)';
      ctx.fillRect(b * bw, 0, 3, 1024);
    }
  });
}

/** A spray of vine leaves with alpha, for the pergola: drawn as soft painted dabs, light above, dark below. */
export function vineLeaves(): THREE.CanvasTexture {
  return canvasTexture('vine-leaves', 512, 512, (ctx) => {
    const random = rng(89);
    ctx.clearRect(0, 0, 512, 512);
    // Twigs.
    ctx.strokeStyle = 'rgba(70,55,40,0.9)';
    for (let i = 0; i < 14; i++) {
      ctx.lineWidth = 1 + random() * 2;
      ctx.beginPath();
      const x = random() * 512;
      ctx.moveTo(x, 0);
      ctx.quadraticCurveTo(x + random() * 120 - 60, 200, x + random() * 200 - 100, 380 + random() * 120);
      ctx.stroke();
    }
    for (let i = 0; i < 420; i++) {
      // Clustered toward the middle, thinning out to loose leaves, so a card never shows its square edge.
      const a = random() * Math.PI * 2;
      const d = Math.pow(random(), 0.8) * 230;
      const x = 256 + Math.cos(a) * d;
      const y = 240 + Math.sin(a) * d * 0.85;
      if (d > 150 && random() < 0.6) continue;
      const r = 7 + random() * 12;
      const light = random();
      ctx.fillStyle = `hsla(${70 + light * 25}, ${30 + light * 25}%, ${30 + light * 40}%, ${0.75 + random() * 0.25})`;
      ctx.beginPath();
      ctx.ellipse(x, y, r, r * (0.6 + random() * 0.3), random() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

/**
 * Ivy as Vermeer paints it: a dark, blue-green mass with a broken edge,
 * modelled by a few lighter dabs where the light catches it from the upper
 * left, not a scatter of separate leaves (which read as noise from afar).
 */
export function ivyMass(): THREE.CanvasTexture {
  return canvasTexture('ivy-mass', 512, 512, (ctx) => {
    const random = rng(131);
    ctx.clearRect(0, 0, 512, 512);
    // The mass: overlapping lobes, solid in the middle.
    const lobes: [number, number, number][] = [];
    for (let i = 0; i < 14; i++) {
      const a = random() * Math.PI * 2;
      const d = Math.pow(random(), 0.7) * 120;
      lobes.push([256 + Math.cos(a) * d, 256 + Math.sin(a) * d * 0.9, 70 + random() * 60]);
    }
    const leaf = (x: number, y: number, r: number, fill: string) => {
      ctx.fillStyle = fill;
      ctx.beginPath();
      // A rounded, slightly pointed ivy leaf.
      const rot = random() * Math.PI * 2;
      for (let k = 0; k <= 10; k++) {
        const t = (k / 10) * Math.PI * 2;
        const rr = r * (0.82 + 0.18 * Math.cos(3 * t) + 0.1 * Math.cos(t));
        const px = x + Math.cos(t + rot) * rr;
        const py = y + Math.sin(t + rot) * rr * 0.85;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.fill();
    };
    const inMass = (x: number, y: number) => lobes.some(([cx, cy, r]) => (x - cx) ** 2 + (y - cy) ** 2 < r * r);
    const depth = (x: number, y: number) => Math.max(0, ...lobes.map(([cx, cy, r]) => 1 - Math.hypot(x - cx, y - cy) / r));
    // Base: deep shadowed leaves filling the mass, its edge broken by leaves.
    for (let i = 0; i < 2600; i++) {
      const x = random() * 512;
      const y = random() * 512;
      if (!inMass(x, y)) continue;
      const d = depth(x, y);
      const l = 14 + random() * 6;
      ctx.globalAlpha = 1;
      leaf(x, y, 9 + random() * 7, `hsl(${150 + random() * 14}, ${20 + random() * 8}%, ${l * (0.8 + 0.2 * (1 - d))}%)`);
    }
    // Mid-tone leaves, more toward the upper left, where the light comes from.
    for (let i = 0; i < 900; i++) {
      const x = random() * 512;
      const y = random() * 512;
      if (!inMass(x, y)) continue;
      const lit = (512 - x) / 512 * 0.5 + (512 - y) / 512 * 0.5;
      if (random() > lit * 0.9) continue;
      leaf(x, y, 8 + random() * 6, `hsl(${140 + random() * 16}, ${22 + random() * 10}%, ${24 + random() * 8}%)`);
    }
    // A few light dabs on the lit side.
    for (let i = 0; i < 260; i++) {
      const x = random() * 512;
      const y = random() * 512;
      if (!inMass(x, y) || depth(x, y) > 0.75) continue;
      const lit = (512 - x) / 512 * 0.6 + (512 - y) / 512 * 0.4;
      if (random() > lit * lit * 0.8) continue;
      leaf(x, y, 5 + random() * 4, `hsl(${95 + random() * 25}, ${22 + random() * 12}%, ${40 + random() * 12}%)`);
    }
    ctx.globalAlpha = 1;
  });
}

/** A Dutch summer sky for a dome: deep blue overhead fading to a pale haze, with soft cumulus near the horizon. */
export function dutchSky(): THREE.CanvasTexture {
  return canvasTexture('dutch-sky', 2048, 512, (ctx) => {
    const random = rng(97);
    // v = 0 at the zenith (top), 1 at the horizon.
    const g = ctx.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0, '#4c6c9f');
    g.addColorStop(0.5, '#7393c0');
    g.addColorStop(0.8, '#a9bbd0');
    g.addColorStop(1, '#d6d6cc');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 2048, 512);
    for (let c = 0; c < 26; c++) {
      const cx = random() * 2048;
      const cy = 230 + random() * 230;
      const size = 40 + random() * 90;
      for (let i = 0; i < 26; i++) {
        const x = cx + (random() - 0.5) * size * 2.4;
        const y = cy + (random() - 0.6) * size * 0.7;
        const r = size * (0.25 + random() * 0.4);
        const grad = ctx.createRadialGradient(x, y - r * 0.3, 0, x, y, r);
        grad.addColorStop(0, 'rgba(252,248,238,0.55)');
        grad.addColorStop(0.6, 'rgba(232,230,224,0.3)');
        grad.addColorStop(1, 'rgba(200,205,210,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  });
}

/** One band of red brick for a jamb or quoin block: four courses, joints and all, filling the 0…1 UV square. */
export function brickBand(): THREE.CanvasTexture {
  return canvasTexture('brick-band', 256, 256, (ctx) => {
    const random = rng(101);
    ctx.fillStyle = '#c9b8a2';
    ctx.fillRect(0, 0, 256, 256);
    const course = 64;
    for (let r = 0; r < 4; r++) {
      const len = 150;
      for (let x = -len + (r % 2) * 75; x < 256; x += len) {
        ctx.fillStyle = `hsl(${6 + random() * 9}, ${48 + random() * 16}%, ${36 + random() * 10}%)`;
        ctx.fillRect(x + 4, r * course + 4, len - 8, course - 8);
        ctx.fillStyle = `rgba(255,220,190,${0.05 + random() * 0.08})`;
        ctx.fillRect(x + 6, r * course + 6, len - 12, 14);
      }
    }
  });
}

/** Worked white stone: faint chisel marks and weathering, filling the 0…1 UV square. */
export function whiteStone(): THREE.CanvasTexture {
  return canvasTexture('white-stone', 256, 256, (ctx) => {
    const random = rng(103);
    ctx.fillStyle = '#e8e1d0';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 1400; i++) {
      ctx.fillStyle = `rgba(${random() < 0.6 ? '120,105,85' : '255,250,240'},${random() * 0.08})`;
      ctx.fillRect(random() * 256, random() * 256, 1 + random() * 5, 1 + random() * 2);
    }
    // Soot and wear at the edges.
    const g = ctx.createRadialGradient(128, 128, 60, 128, 128, 190);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(90,80,60,0.25)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
  });
}

/** The crown of a tree seen against the sky: a dark olive mass of leaf dabs, soft at the edges, with alpha. */
export function treeCrown(): THREE.CanvasTexture {
  return canvasTexture('tree-crown', 512, 512, (ctx) => {
    const random = rng(107);
    ctx.clearRect(0, 0, 512, 512);
    for (let i = 0; i < 2200; i++) {
      const a = random() * Math.PI * 2;
      const d = Math.pow(random(), 0.6) * 230;
      const x = 256 + Math.cos(a) * d;
      const y = 270 + Math.sin(a) * d * 0.8;
      const light = Math.max(0, 1 - (y - 60) / 420) * random();
      ctx.fillStyle = `hsla(${60 + light * 30}, ${22 + light * 25}%, ${14 + light * 30}%, ${0.6 + random() * 0.4})`;
      ctx.beginPath();
      ctx.ellipse(x, y, 5 + random() * 9, 3 + random() * 6, random() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

/**
 * The small rounded cobbles of a Delft street, sandy and dusty, as Vermeer
 * laid them in with dabs of ochre and grey: rows of stones a hand across,
 * bedded in sand. One tile is about 1.2 m.
 */
export function cobbles(): THREE.CanvasTexture {
  return canvasTexture('cobbles', 1024, 1024, (ctx) => {
    const random = rng(131);
    ctx.fillStyle = '#9c8a6c';
    ctx.fillRect(0, 0, 1024, 1024);
    const rows = 11;
    const rh = 1024 / rows;
    for (let r = 0; r < rows; r++) {
      let x = -random() * 60;
      while (x < 1024 + 60) {
        const w = 62 + random() * 40;
        const cx = x + w / 2;
        const cy = r * rh + rh / 2 + (random() - 0.5) * 10;
        const l = 50 + random() * 20;
        const g = ctx.createRadialGradient(cx - w * 0.12, cy - rh * 0.18, 2, cx, cy, w * 0.6);
        g.addColorStop(0, `hsl(${34 + random() * 10}, ${20 + random() * 14}%, ${l + 14}%)`);
        g.addColorStop(0.7, `hsl(${30 + random() * 10}, ${18 + random() * 12}%, ${l}%)`);
        g.addColorStop(1, `hsl(30, 18%, ${l - 18}%)`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(cx, cy, w / 2 - 3, rh / 2 - 5, (random() - 0.5) * 0.2, 0, Math.PI * 2);
        ctx.fill();
        x += w;
      }
    }
    // Sand in the joints and dust over everything.
    for (let i = 0; i < 12000; i++) {
      ctx.fillStyle = `rgba(${random() < 0.5 ? '90,75,55' : '235,220,185'},${random() * 0.13})`;
      ctx.fillRect(random() * 1024, random() * 1024, 2, 2);
    }
  });
}

/**
 * The sky of Vermeer's *Little Street*: clear blue above, heaped white
 * cumulus lower down, warm-lit on their left and grey-blue in their bellies,
 * thinning to a pale haze at the horizon (the bottom edge).
 */
export function vermeerSky(): THREE.CanvasTexture {
  return canvasTexture('vermeer-sky', 2048, 1024, (ctx) => {
    const random = rng(137);
    const g = ctx.createLinearGradient(0, 0, 0, 1024);
    g.addColorStop(0, '#6d8bb3');
    g.addColorStop(0.5, '#93aac6');
    g.addColorStop(0.85, '#c9d0d2');
    g.addColorStop(1, '#dddbd2');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 2048, 1024);
    // Broad heaps of grey-white cloud over most of the sky, a few blue gaps between: lit warm from the left,
    // their undersides a cool grey.
    const blob = (x: number, y: number, r: number, rgb: string, a: number) => {
      const grad = ctx.createRadialGradient(x, y, r * 0.1, x, y, r);
      grad.addColorStop(0, `rgba(${rgb},${a})`);
      grad.addColorStop(0.6, `rgba(${rgb},${a * 0.6})`);
      grad.addColorStop(1, `rgba(${rgb},0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    };
    for (let c = 0; c < 22; c++) {
      const cx = random() * 2048;
      const cy = 150 + random() * 750;
      const size = 140 + random() * 200;
      for (let i = 0; i < 22; i++) blob(cx + (random() - 0.5) * size * 2.8, cy + size * 0.2 + random() * size * 0.35, size * (0.35 + random() * 0.35), '150,156,166', 0.35);
      for (let i = 0; i < 40; i++) {
        const x = cx + (random() - 0.5) * size * 2.6;
        const y = cy - random() * size * 0.8;
        const lit = random();
        blob(x, y, size * (0.2 + random() * 0.35), lit > 0.4 ? '246,242,230' : '214,214,210', 0.45 + random() * 0.3);
        // A warm lit edge on the left of the heaps.
        if (lit > 0.75) blob(x - size * 0.15, y - size * 0.1, size * 0.18, '255,248,228', 0.5);
      }
    }
  });
}

/**
 * Age on limewashed plaster, as a colour map to multiply (white = clean):
 * broad faint clouds of grime, darker toward the floor where hands, brooms
 * and damp reach, a few patched repairs, and nail holes with rust tails.
 * One repeat covers `PLASTER_STAIN_TILE` metres.
 */
export const PLASTER_STAIN_TILE = 3.2;
export function plasterStains(strength = 1): THREE.CanvasTexture {
  return canvasTexture(`plaster-stains-${strength}`, 1024, 1024, (ctx) => {
    const random = rng(211);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 1024, 1024);
    const blot = (x: number, y: number, r: number, color: string, a: number) => {
      // Drawn at the three wrap offsets as well, so the repeat has no seam.
      for (const dx of [-1024, 0, 1024])
        for (const dy of [-1024, 0, 1024]) {
          const g = ctx.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
          g.addColorStop(0, color.replace('A', String(a * strength)));
          g.addColorStop(1, color.replace('A', '0'));
          ctx.fillStyle = g;
          ctx.fillRect(x + dx - r, y + dy - r, r * 2, r * 2);
        }
    };
    // Broad, uneven grime and yellowing.
    for (let i = 0; i < 60; i++) blot(random() * 1024, random() * 1024, 60 + random() * 220, random() < 0.5 ? 'rgba(120,100,70,A)' : 'rgba(150,130,95,A)', 0.04 + random() * 0.06);
    // Brighter fresh limewash patches.
    for (let i = 0; i < 10; i++) blot(random() * 1024, random() * 1024, 40 + random() * 90, 'rgba(255,252,240,A)', 0.25);
    // Small chips and repairs: hard-edged, slightly greyer.
    for (let i = 0; i < 5; i++) {
      const x = random() * 1024;
      const y = random() * 1024;
      ctx.fillStyle = `rgba(140,128,108,${(0.03 + random() * 0.04) * strength})`;
      ctx.beginPath();
      ctx.ellipse(x, y, 6 + random() * 26, 4 + random() * 14, random() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    // Nail holes, a few with a rust tail running down.
    for (let i = 0; i < 9; i++) {
      const x = random() * 1024;
      const y = random() * 1024;
      ctx.fillStyle = `rgba(50,40,30,${0.7 * strength})`;
      ctx.beginPath();
      ctx.arc(x, y, 1.6 + random() * 1.4, 0, Math.PI * 2);
      ctx.fill();
      if (random() < 0.5) {
        const g = ctx.createLinearGradient(x, y, x, y + 40);
        g.addColorStop(0, `rgba(120,70,30,${0.25 * strength})`);
        g.addColorStop(1, 'rgba(120,70,30,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x - 1.5, y, 3, 40);
      }
    }
  });
}

/** Grime rising from the floor: a vertical strip (V = height), darker at the foot. Use with V in metres / 1. */
export function footGrime(): THREE.CanvasTexture {
  return canvasTexture('foot-grime', 4, 256, (ctx) => {
    const g = ctx.createLinearGradient(0, 256, 0, 0);
    g.addColorStop(0, 'rgb(205,192,170)');
    g.addColorStop(0.18, 'rgb(236,228,214)');
    g.addColorStop(0.45, 'rgb(255,255,255)');
    g.addColorStop(1, 'rgb(255,255,255)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 4, 256);
  });
}

/** Plain square terracotta floor tiles, 5 × 5 to a metre, each fired a little differently, worn pale along the joints. */
export function terracottaFloor(): THREE.CanvasTexture {
  return canvasTexture('terracotta-floor', 1024, 1024, (ctx) => {
    const random = rng(97);
    ctx.fillStyle = '#6e4a36';
    ctx.fillRect(0, 0, 1024, 1024);
    const n = 5;
    const s = 1024 / n;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const l = 36 + random() * 12;
        ctx.fillStyle = `hsl(${14 + random() * 8}, ${38 + random() * 12}%, ${l}%)`;
        ctx.fillRect(i * s + 4, j * s + 4, s - 8, s - 8);
        // Wear: a paler bloom in the middle, a few dark spots.
        const g = ctx.createRadialGradient(i * s + s / 2, j * s + s / 2, 4, i * s + s / 2, j * s + s / 2, s * 0.6);
        g.addColorStop(0, `rgba(230,190,150,${0.06 + random() * 0.08})`);
        g.addColorStop(1, 'rgba(230,190,150,0)');
        ctx.fillStyle = g;
        ctx.fillRect(i * s, j * s, s, s);
        for (let k = 0; k < 6; k++) {
          ctx.fillStyle = `rgba(40,20,10,${0.08 + random() * 0.1})`;
          ctx.beginPath();
          ctx.arc(i * s + random() * s, j * s + random() * s, 1 + random() * 3, 0, Math.PI * 2);
          ctx.fill();
        }
      }
  });
}
