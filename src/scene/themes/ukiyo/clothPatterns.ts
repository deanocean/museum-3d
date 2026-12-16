import * as THREE from 'three';

/**
 * The dyed cloth of the gatehouse: eight traditional patterns, painted once
 * on canvases. Resist-dyed (katazome) as the real cloths are, so a pattern is
 * the undyed cloth left pale in a dyed ground, its edges a little soft and
 * uneven, and the ground itself never quite one colour.
 *
 * Two kinds of design:
 *  - a repeat (`tile`, metres per repeat): the all-over textiles (hemp leaf,
 *    seven treasures, arrow feathers, blossom on water, clouds, blue sea waves);
 *  - a picture across a whole layer (`span`, metres it covers): the shop
 *    noren at the lobby door and the great waves hung last, facing the sea.
 */

export interface ClothDesign {
  texture: THREE.CanvasTexture;
  /** Repeat size in metres [w, h], or null for a picture spread over the layer. */
  tile: [number, number] | null;
}

type Paint = (ctx: CanvasRenderingContext2D, W: number, H: number) => void;

function canvas(W: number, H: number, paint: Paint, repeat: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  paint(ctx, W, H);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

/** A small seeded random, so the cloth is the same on every visit. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

/** The ground: the dye colour, mottled where it took more or less (seamless: drawn wrapped). */
function ground(ctx: CanvasRenderingContext2D, W: number, H: number, color: string, seed: number, amount = 0.07) {
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, W, H);
  const r = rng(seed);
  for (let i = 0; i < 90; i++) {
    const x = r() * W;
    const y = r() * H;
    const rad = (0.05 + r() * 0.18) * Math.max(W, H);
    const dark = r() < 0.5;
    for (const [dx, dy] of WRAP(W, H)) {
      const g = ctx.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, rad);
      const a = amount * 0.3 * (0.3 + r() * 0.7);
      g.addColorStop(0, dark ? `rgba(0,0,0,${a})` : `rgba(255,255,255,${a * 0.6})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x + dx - rad, y + dy - rad, rad * 2, rad * 2);
    }
  }
}

/** Offsets that draw a shape once in the tile and again across every edge, so the tile repeats seamlessly. */
const WRAP = (W: number, H: number): [number, number][] => [
  [0, 0], [W, 0], [-W, 0], [0, H], [0, -H], [W, H], [-W, -H], [W, -H], [-W, H],
];

/** A resist line: pale, its edge softened as the paste bled a little. */
function resist(ctx: CanvasRenderingContext2D, color: string, width: number) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.shadowColor = color;
  ctx.shadowBlur = width * 0.2;
}

function plain(ctx: CanvasRenderingContext2D) {
  ctx.shadowBlur = 0;
  ctx.shadowColor = 'transparent';
}

// ---------------------------------------------------------------------------
// The repeats.

/** 麻の葉 Hemp leaf: a six-pointed star in every hexagon of a triangle lattice. Tile: one rhombus pair, s × s√3. */
const asanoha: Paint = (ctx, W, H) => {
  ground(ctx, W, H, '#c8643a', 11);
  const s = W; // lattice side
  const h = (s * Math.sqrt(3)) / 2;
  resist(ctx, '#f4e2c2', W * 0.012);
  ctx.beginPath();
  // Triangles of the lattice that fall in and around the tile.
  for (let j = -1; j <= 2; j++)
    for (let i = -2; i <= 2; i++) {
      const x0 = i * s + (j % 2 ? s / 2 : 0);
      const y0 = j * h;
      // Up and down triangles with this vertex as their top-left.
      const tris: [number, number][][] = [
        [[x0, y0], [x0 + s, y0], [x0 + s / 2, y0 + h]],
        [[x0 + s / 2, y0 + h], [x0 + s, y0], [x0 + (3 * s) / 2, y0 + h]],
      ];
      for (const t of tris) {
        const cx = (t[0][0] + t[1][0] + t[2][0]) / 3;
        const cy = (t[0][1] + t[1][1] + t[2][1]) / 3;
        // The triangle's edges and the three spokes to its centre: the hemp leaf.
        ctx.moveTo(t[0][0], t[0][1]);
        ctx.lineTo(t[1][0], t[1][1]);
        ctx.lineTo(t[2][0], t[2][1]);
        ctx.closePath();
        for (const p of t) {
          ctx.moveTo(p[0], p[1]);
          ctx.lineTo(cx, cy);
        }
      }
    }
  ctx.stroke();
  plain(ctx);
};

/** 七宝 Seven treasures: circles overlapping a quarter each way, a small four-petal flower where four meet. Tile 2r × 2r. */
const shippo: Paint = (ctx, W, H) => {
  ground(ctx, W, H, '#e2b23e', 23, 0.06);
  const r = W / 2;
  resist(ctx, '#5c3a17', W * 0.018);
  ctx.beginPath();
  for (const [cx, cy] of [
    [0, 0], [W, 0], [0, H], [W, H], [r, r],
    [r, -r], [r, H + r], [-r, r], [W + r, r],
  ]) {
    ctx.moveTo(cx + r, cy);
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
  }
  ctx.stroke();
  plain(ctx);
  // The flowers at the lenses' meeting points (the circle centres' midpoints), pale on the yellow.
  ctx.fillStyle = '#f6e7bd';
  for (const [x, y] of [[r, 0], [0, r], [W, r], [r, H]]) {
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 2 + Math.PI / 4;
      ctx.beginPath();
      ctx.ellipse(x + Math.cos(a) * W * 0.035, y + Math.sin(a) * W * 0.035, W * 0.035, W * 0.018, a, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.fillStyle = '#5c3a17';
  for (const [x, y] of [[r, 0], [0, r], [W, r], [r, H]]) {
    ctx.beginPath();
    ctx.arc(x, y, W * 0.014, 0, Math.PI * 2);
    ctx.fill();
  }
};

/** 矢絣 Arrow feathers: columns of chevrons, purple and white turn about, each column half a step from the next. */
const yagasuri: Paint = (ctx, W, H) => {
  ground(ctx, W, H, '#7b55a3', 37, 0.06);
  const col = W / 2;
  const step = H / 2;
  ctx.fillStyle = '#f2e9ee';
  ctx.shadowColor = '#f2e9ee';
  ctx.shadowBlur = W * 0.006;
  for (let c = 0; c < 2; c++) {
    const x0 = c * col;
    for (let k = -1; k < 3; k++) {
      // Feathers point down in one column, the white band one step, the purple the next.
      const y0 = k * step + (c ? step / 2 : 0);
      if ((k + 2) % 2) continue;
      const dip = step * 0.42;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x0 + col / 2, y0 + dip);
      ctx.lineTo(x0 + col, y0);
      ctx.lineTo(x0 + col, y0 + step);
      ctx.lineTo(x0 + col / 2, y0 + step + dip);
      ctx.lineTo(x0, y0 + step);
      ctx.closePath();
      for (const [dx, dy] of [[0, 0], [0, H], [0, -H]]) {
        ctx.save();
        ctx.translate(dx, dy);
        ctx.fill();
        ctx.restore();
      }
    }
  }
  plain(ctx);
  // The shaft: a fine line down the middle of each column.
  ctx.strokeStyle = 'rgba(60,30,80,0.45)';
  ctx.lineWidth = W * 0.006;
  ctx.beginPath();
  for (let c = 0; c < 2; c++) {
    ctx.moveTo(c * col + col / 2, 0);
    ctx.lineTo(c * col + col / 2, H);
    ctx.moveTo(c * col, 0);
    ctx.lineTo(c * col, H);
  }
  ctx.stroke();
};

/** A five-petalled cherry blossom, petals notched at the tip. */
function blossom(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, turn: number, petal: string, heart: string) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(turn);
  ctx.fillStyle = petal;
  for (let k = 0; k < 5; k++) {
    ctx.rotate((Math.PI * 2) / 5);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(-r * 0.55, -r * 0.25, -r * 0.6, -r * 0.85, -r * 0.18, -r);
    ctx.lineTo(0, -r * 0.84);
    ctx.lineTo(r * 0.18, -r);
    ctx.bezierCurveTo(r * 0.6, -r * 0.85, r * 0.55, -r * 0.25, 0, 0);
    ctx.fill();
  }
  ctx.fillStyle = heart;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.18, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** 桜流水 Blossom on running water: the water drawn in bands of long curling lines (kanze-mizu), the blossoms riding it. */
const sakuraNagashi: Paint = (ctx, W, H) => {
  ground(ctx, W, H, '#b0303d', 51);
  resist(ctx, 'rgba(248,222,226,0.85)', W * 0.006);
  // Bands of water, each three lines that swell and curl over at the crest.
  for (let b = 0; b < 4; b++) {
    const y0 = (b / 4) * H;
    for (const dy of [0, H, -H])
      for (let l = 0; l < 3; l++) {
        ctx.beginPath();
        for (let i = 0; i <= 120; i++) {
          const x = (i / 120) * W;
          const y = dy + y0 + l * H * 0.022 + Math.sin((x / W) * Math.PI * 2 * 2 + b * 1.7) * H * 0.04;
          i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
        }
        ctx.stroke();
      }
  }
  plain(ctx);
  const r = rng(52);
  const flowers: [number, number, number, number][] = [];
  for (let i = 0; i < 11; i++) flowers.push([r() * W, r() * H, W * (0.035 + r() * 0.03), r() * 6]);
  for (const [x, y, s, a] of flowers)
    for (const [dx, dy] of WRAP(W, H)) blossom(ctx, x + dx, y + dy, s, a, '#fbeff0', '#d9667a');
  // A few single petals drifting.
  ctx.fillStyle = '#f6d8de';
  for (let i = 0; i < 16; i++) {
    const x = r() * W, y = r() * H, a = r() * 6, s = W * 0.012;
    for (const [dx, dy] of WRAP(W, H)) {
      ctx.beginPath();
      ctx.ellipse(x + dx, y + dy, s * 1.4, s * 0.8, a, 0, Math.PI * 2);
      ctx.fill();
    }
  }
};

/** 雲 Auspicious clouds: banks of round lobes with curling tails, pale on light indigo-green. */
const kumo: Paint = (ctx, W, H) => {
  ground(ctx, W, H, '#5bb3bd', 61);
  const r = rng(62);
  const cloud = (x: number, y: number, s: number, flip: number) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(flip * s, s);
    // The bank: lobes along a gentle line, then a long tail drawn out to one side.
    ctx.beginPath();
    const lobes: [number, number, number][] = [[-0.9, 0.05, 0.32], [-0.45, -0.18, 0.42], [0.1, -0.26, 0.5], [0.62, -0.1, 0.38], [0.98, 0.08, 0.26]];
    for (const [lx, ly, lr] of lobes) {
      ctx.moveTo(lx + lr, ly);
      ctx.arc(lx, ly, lr, 0, Math.PI * 2);
    }
    ctx.rect(-0.95, 0.0, 1.95, 0.28);
    ctx.fillStyle = '#eef6f2';
    ctx.fill();
    // Tail.
    ctx.beginPath();
    ctx.moveTo(-0.95, 0.28);
    ctx.bezierCurveTo(-1.4, 0.3, -1.8, 0.22, -2.3, 0.3);
    ctx.lineTo(-2.25, 0.36);
    ctx.bezierCurveTo(-1.8, 0.32, -1.3, 0.42, -0.9, 0.42);
    ctx.fill();
    // The curls inside each lobe, in the ground colour.
    ctx.strokeStyle = '#5bb3bd';
    ctx.lineWidth = 0.045;
    ctx.lineCap = 'round';
    for (const [lx, ly, lr] of lobes.slice(1, 4)) {
      ctx.beginPath();
      ctx.arc(lx, ly + lr * 0.15, lr * 0.55, Math.PI * 0.9, Math.PI * 2.25);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(-0.95, 0.28);
    ctx.lineTo(1.0, 0.28);
    ctx.stroke();
    ctx.restore();
  };
  const spots: [number, number, number, number][] = [
    [0.25, 0.18, 0.095, 1], [0.72, 0.42, 0.08, -1], [0.3, 0.68, 0.085, -1], [0.8, 0.9, 0.07, 1], [0.95, 0.15, 0.05, -1],
    [0.55, 0.06, 0.06, -1], [0.08, 0.45, 0.065, 1], [0.6, 0.72, 0.055, 1],
  ];
  for (const [x, y, s, f] of spots) for (const [dx, dy] of WRAP(W, H)) cloud(x * W + dx, y * H + dy, s * W * (0.9 + r() * 0.2), f);
};

/** 青海波 Blue sea waves: rows of concentric arcs, each row half overlapping the one behind it. */
const seigaiha: Paint = (ctx, W, H) => {
  ground(ctx, W, H, '#1c3a6b', 71, 0.06);
  const R = W / 2;
  // Rows every R/2 down, alternate rows shifted half a scale; drawn back to front so each covers the last.
  const rows: [number, number][] = [];
  for (let j = -1; j <= Math.ceil(H / (R / 2)) + 1; j++) for (let i = -1; i <= 2; i++) rows.push([i * W + (j % 2 ? R : 0), j * (R / 2)]);
  for (const [cx, cy] of rows) {
    for (let k = 0; k < 5; k++) {
      const rr = R * (1 - k * 0.19);
      ctx.beginPath();
      ctx.arc(cx, cy, rr, Math.PI, 0);
      ctx.closePath();
      ctx.fillStyle = k % 2 ? '#1c3a6b' : '#d7e2ee';
      ctx.fill();
      if (k === 0) {
        // A dark rim between scales.
        ctx.strokeStyle = '#132a52';
        ctx.lineWidth = W * 0.012;
        ctx.stroke();
      }
    }
  }
};

// ---------------------------------------------------------------------------
// The pictures.

/**
 * The shop curtain at the lobby door, the room's sign: three panels of
 * indigo, white waves rolling along their foot and, in the middle panel, a
 * crest of a wave in a ring. One canvas spans all three panels.
 */
const norenWaves: Paint = (ctx, W, H) => {
  ground(ctx, W, H, '#1e3152', 81, 0.08);
  const white = '#f1ebdc';
  // Rows of rolling crests along the foot, the nearest the biggest.
  const row = (y0: number, size: number, phase: number) => {
    const n = Math.ceil(W / size) + 2;
    for (let i = -1; i < n; i++) {
      const x = i * size + phase * size;
      ctx.save();
      ctx.translate(x, y0);
      ctx.scale(size, size);
      // A crest: a rising swell whose top curls forward into a hook, with two lines of foam inside.
      ctx.beginPath();
      ctx.moveTo(-0.1, 0.6);
      ctx.bezierCurveTo(0.15, 0.55, 0.3, 0.12, 0.62, 0.05);
      ctx.bezierCurveTo(0.86, 0.0, 1.02, 0.18, 0.92, 0.36);
      ctx.bezierCurveTo(0.84, 0.5, 0.66, 0.42, 0.7, 0.3);
      ctx.bezierCurveTo(0.6, 0.34, 0.62, 0.55, 0.78, 0.6);
      ctx.lineTo(1.0, 0.62);
      ctx.lineTo(1.0, 1.4);
      ctx.lineTo(-0.1, 1.4);
      ctx.closePath();
      ctx.fillStyle = white;
      ctx.fill();
      ctx.strokeStyle = '#1e3152';
      ctx.lineWidth = 0.035;
      ctx.lineCap = 'round';
      for (const o of [0.16, 0.32]) {
        ctx.beginPath();
        ctx.moveTo(0.05 + o * 0.4, 0.62 + o * 0.5);
        ctx.bezierCurveTo(0.25 + o * 0.3, 0.45 + o * 0.6, 0.4 + o * 0.25, 0.2 + o * 0.7, 0.62 + o * 0.2, 0.15 + o * 0.6);
        ctx.stroke();
      }
      ctx.restore();
    }
  };
  row(H * 0.66, H * 0.2, 0.3);
  ctx.fillStyle = '#1e3152';
  ctx.fillRect(0, H * 0.83, W, H * 0.02);
  row(H * 0.76, H * 0.24, 0.0);
  // The crest in its ring, on the middle panel.
  const cx = W / 2, cy = H * 0.34, R = H * 0.19;
  ctx.strokeStyle = white;
  ctx.lineWidth = R * 0.1;
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.stroke();
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, R * 0.86, 0, Math.PI * 2);
  ctx.clip();
  row(cy - R * 0.2, R * 0.9, 0.1);
  ctx.restore();
  // The sleeve at the top, where the rod runs through: a band of deeper indigo.
  ctx.fillStyle = 'rgba(8,14,30,0.55)';
  ctx.fillRect(0, 0, W, H * 0.05);
};

/**
 * Hung last, facing the sea: great waves in Prussian blue on the paper-white
 * cloth, the crest of the biggest reaching over with its claws of foam, a
 * small Fuji under it. One picture over both panels (seen from the sea).
 */
const greatWaves: Paint = (ctx, W, H) => {
  ground(ctx, W, H, '#ebe2c9', 91, 0.05);
  const blue = '#1f3e6e';
  const pale = '#5f86b4';
  const ink = '#152640';
  const foam = '#f4eedf';
  // The sky over the waves: a band of blue wiped down from the top (bokashi).
  const sky = ctx.createLinearGradient(0, 0, 0, H * 0.16);
  sky.addColorStop(0, 'rgba(31,62,110,0.85)');
  sky.addColorStop(1, 'rgba(31,62,110,0)');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H * 0.16);

  // Fuji, small and far, in the trough to the right.
  ctx.save();
  ctx.translate(W * 0.68, H * 0.87);
  ctx.beginPath();
  ctx.moveTo(-W * 0.11, 0);
  ctx.quadraticCurveTo(-W * 0.03, -H * 0.04, -W * 0.012, -H * 0.075);
  ctx.lineTo(W * 0.012, -H * 0.075);
  ctx.quadraticCurveTo(W * 0.03, -H * 0.04, W * 0.11, 0);
  ctx.closePath();
  ctx.fillStyle = '#3c5a82';
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-W * 0.03, -H * 0.05);
  ctx.lineTo(-W * 0.012, -H * 0.075);
  ctx.lineTo(W * 0.012, -H * 0.075);
  ctx.lineTo(W * 0.03, -H * 0.05);
  ctx.lineTo(W * 0.015, -H * 0.055);
  ctx.lineTo(0, -H * 0.047);
  ctx.lineTo(-W * 0.015, -H * 0.055);
  ctx.closePath();
  ctx.fillStyle = foam;
  ctx.fill();
  ctx.restore();

  // A wave: its body as one path in unit space, placed and scaled.
  const wave = (x: number, y: number, s: number, flip: number, claws: boolean) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(flip * s, s);
    const body = new Path2D();
    body.moveTo(-1.1, 1.3);
    body.bezierCurveTo(-0.8, 0.6, -0.45, 0.05, 0.05, -0.12); // the back rising to the crest
    body.bezierCurveTo(0.45, -0.24, 0.8, -0.12, 0.92, 0.12); // over the top
    body.bezierCurveTo(0.98, 0.3, 0.86, 0.42, 0.74, 0.36); // the lip turning down
    body.bezierCurveTo(0.64, 0.3, 0.7, 0.18, 0.62, 0.14); // the hook
    body.bezierCurveTo(0.42, 0.06, 0.22, 0.2, 0.18, 0.44); // under the curl
    body.bezierCurveTo(0.12, 0.8, 0.3, 1.1, 0.7, 1.3); // the hollow's face, down to the sea
    body.closePath();
    ctx.fillStyle = blue;
    ctx.fill(body);
    // Inside the body: a paler band under the crest, and the long lines of the water's run.
    ctx.save();
    ctx.clip(body);
    ctx.strokeStyle = pale;
    ctx.lineWidth = 0.09;
    ctx.beginPath();
    ctx.moveTo(-0.9, 1.2);
    ctx.bezierCurveTo(-0.6, 0.6, -0.3, 0.12, 0.08, -0.02);
    ctx.bezierCurveTo(0.42, -0.14, 0.74, -0.04, 0.84, 0.14);
    ctx.stroke();
    ctx.strokeStyle = foam;
    ctx.lineWidth = 0.012;
    ctx.lineCap = 'round';
    for (let k = 1; k <= 6; k++) {
      const o = k * 0.085;
      ctx.beginPath();
      ctx.moveTo(-1.0 + o * 0.6, 1.3);
      ctx.bezierCurveTo(-0.7 + o * 0.8, 0.7 + o * 0.2, -0.35 + o * 0.9, 0.2 + o * 0.35, 0.05 + o * 0.9, 0.05 + o * 0.55);
      ctx.stroke();
    }
    ctx.restore();
    ctx.strokeStyle = ink;
    ctx.lineWidth = 0.012;
    ctx.stroke(body);
    if (claws) {
      // The claws: fingers of foam along the lip, each hooked at its tip, smaller toward the hook.
      const lip: [number, number][] = [];
      for (let i = 0; i <= 26; i++) {
        const t = i / 26;
        // Along the top and down the lip: the same curves as the body, sampled.
        const p = t < 0.55 ? bez([0.05, -0.12], [0.45, -0.24], [0.8, -0.12], [0.92, 0.12], t / 0.55) : bez([0.92, 0.12], [0.98, 0.3], [0.86, 0.42], [0.74, 0.36], (t - 0.55) / 0.45);
        lip.push(p);
      }
      for (let i = 1; i < lip.length - 1; i++) {
        const [px, py] = lip[i];
        const [ax, ay] = lip[i - 1];
        const [bx, by] = lip[i + 1];
        let tx = bx - ax, ty = by - ay;
        const l = Math.hypot(tx, ty);
        tx /= l;
        ty /= l;
        // Outward normal (away from the body: to the left of the path's direction).
        const nx = ty, ny = -tx;
        const jr = rng(200 + i);
        const len = 0.07 * (1 - (i / lip.length) * 0.5) * (0.6 + 0.8 * jr());
        const lean = 0.4 + 0.6 * jr();
        ctx.beginPath();
        ctx.moveTo(px - tx * 0.022, py - ty * 0.022);
        ctx.quadraticCurveTo(px + nx * len, py + ny * len, px + nx * len * 0.9 + tx * len * lean, py + ny * len * 0.9 + ty * len * lean);
        ctx.quadraticCurveTo(px + nx * len * 0.55 + tx * len * lean * 0.5, py + ny * len * 0.55 + ty * len * lean * 0.5, px + tx * 0.022, py + ty * 0.022);
        ctx.closePath();
        ctx.fillStyle = foam;
        ctx.fill();
        ctx.lineWidth = 0.006;
        ctx.strokeStyle = ink;
        ctx.stroke();
      }
      // Spray: drops flung off the crest.
      const r = rng(93);
      ctx.fillStyle = blue;
      for (let i = 0; i < 40; i++) {
        const t = r();
        const [px, py] = bez([0.05, -0.12], [0.45, -0.24], [0.8, -0.12], [0.92, 0.12], t);
        const d = 0.06 + r() * 0.22;
        ctx.beginPath();
        ctx.arc(px + (r() - 0.3) * 0.15, py - d, 0.008 + r() * 0.01, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  };
  // The small waves first, behind; then the great one, from the left, curling right.
  wave(W * 1.02, H * 0.82, W * 0.19, -1, false);
  wave(W * 0.36, H * 0.47, W * 0.58, 1, true);
  // The sea at the foot: flat blue with lines of white, then the hem.
  ctx.fillStyle = blue;
  ctx.fillRect(0, H * 0.93, W, H * 0.07);
  ctx.strokeStyle = foam;
  ctx.lineWidth = H * 0.003;
  for (let k = 0; k < 3; k++) {
    ctx.beginPath();
    for (let i = 0; i <= 80; i++) {
      const x = (i / 80) * W;
      const y = H * (0.945 + k * 0.015) + Math.sin(i * 0.9 + k) * H * 0.003;
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.stroke();
  }
  // The sleeve at the top.
  ctx.fillStyle = 'rgba(21,38,64,0.7)';
  ctx.fillRect(0, 0, W, H * 0.03);
};

function bez(a: [number, number], b: [number, number], c: [number, number], d: [number, number], t: number): [number, number] {
  const u = 1 - t;
  return [
    u * u * u * a[0] + 3 * u * u * t * b[0] + 3 * u * t * t * c[0] + t * t * t * d[0],
    u * u * u * a[1] + 3 * u * u * t * b[1] + 3 * u * t * t * c[1] + t * t * t * d[1],
  ];
}

// ---------------------------------------------------------------------------

export type ClothId = 'noren' | 'asanoha' | 'shippo' | 'yagasuri' | 'sakura' | 'kumo' | 'seigaiha' | 'waves';

/** [painter, canvas px w, h, repeat metres (w) or null for a picture] — a repeat's height follows the canvas's aspect. */
const DESIGNS: Record<ClothId, [Paint, number, number, number | null]> = {
  noren: [norenWaves, 2048, 1232, null],
  asanoha: [asanoha, 1024, 1774, 0.24],
  shippo: [shippo, 1024, 1024, 0.22],
  yagasuri: [yagasuri, 1024, 1280, 0.28],
  sakura: [sakuraNagashi, 1024, 1024, 0.62],
  kumo: [kumo, 1024, 1024, 0.75],
  seigaiha: [seigaiha, 1024, 1024, 0.24],
  waves: [greatWaves, 2048, 2512, null],
};

const made = new Map<ClothId, ClothDesign>();

/** The cloth's design (painted once, shared; never disposed). */
export function clothDesign(id: ClothId): ClothDesign {
  const hit = made.get(id);
  if (hit) return hit;
  const [paint, w, h, tileW] = DESIGNS[id];
  const d: ClothDesign = { texture: canvas(w, h, paint, tileW !== null), tile: tileW === null ? null : [tileW, (tileW * h) / w] };
  made.set(id, d);
  return d;
}
