import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { tilingMap } from './assets';

/**
 * The boat that carries the visitor into the garden: a small double-ended
 * rowing boat of the kind the Seine boaters took out at Chatou, painted the
 * warm orange of Renoir's La Yole, varnished inside, with red-and-white
 * striped cushions on its seats, a pair of oars left trailing in their locks,
 * and a boater's straw hat left on the end seat.
 *
 * Boat frame: +x along the keel (either end may lead), +y up, origin on the
 * centreline at the waterline. Built once, shared.
 */
export const BOAT = {
  length: 3.8,
  beam: 1.18,
  /** Eye of a visitor sitting on the middle thwart, boat frame. */
  eye: new THREE.Vector3(0, 0.98, 0),
};

const HALF_L = BOAT.length / 2;
const STRAKES = 7;
const GIRTH_ROWS = STRAKES * 4;
const STATIONS = 56;

/** Half-beam at the sheer, station u in −1 … 1 (pointed at both ends). */
function halfBeam(u: number) {
  return (BOAT.beam / 2) * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u), 2.3)), 0.62);
}
/** Height of the sheer above the waterline: low amidships, sweeping up to both ends. */
function sheerY(u: number) {
  return 0.26 + 0.17 * Math.pow(Math.abs(u), 3.2);
}
/** Height of the keel: about a hand's depth below the water amidships, rising into the stems. */
function keelY(u: number) {
  return -0.17 + 0.2 * Math.pow(Math.abs(u), 5);
}

/**
 * A point on the hull's skin: station u (−1 … 1 along), girth t (0 keel … 1 sheer), side ±1,
 * pushed out by `out` metres (the planking's thickness, or the lap of a strake).
 */
function hullPoint(u: number, t: number, side: number, out: number, target: THREE.Vector3) {
  const phi = (t * Math.PI) / 2;
  const hb = halfBeam(u);
  const ky = keelY(u);
  const sy = sheerY(u);
  // Round bilge, the topsides flaring out a little.
  const s = Math.pow(Math.sin(phi), 0.78);
  const y = ky + (sy - ky) * (1 - Math.cos(phi)) ** 0.92;
  const nx = Math.sin(phi);
  const ny = -Math.cos(phi);
  return target.set(u * HALF_L, y + ny * out, side * (hb * s + nx * out));
}

/**
 * The hull as two skins: outside (painted, clinker laps stepping out strake by strake)
 * and inside (varnished), each a grid over station × girth, both sides.
 */
function hullSkin(inside: boolean): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const p = new THREE.Vector3();
  const cols = GIRTH_ROWS + STRAKES + 1;
  for (const side of [-1, 1]) {
    const base = pos.length / 3;
    for (let i = 0; i <= STATIONS; i++) {
      // Stations bunched toward the ends, where the hull turns fastest.
      const a = -1 + (2 * i) / STATIONS;
      const u = Math.sign(a) * (1 - Math.pow(1 - Math.abs(a), 1.35)) * 0.999;
      let g = 0;
      for (let k = 0; k <= STRAKES; k++) {
        // Each strake's lower edge laps outside the one below it, tapering to nothing at its top.
        const rows = k === STRAKES ? 1 : 5;
        for (let r = 0; r < rows; r++) {
          const f = k === STRAKES ? 0 : r / 4;
          const t = Math.min(1, (k + f) / STRAKES);
          const lap = inside || k === STRAKES ? 0 : 0.009 * (1 - f) * (k === 0 ? 0 : 1);
          const out = inside ? -0.016 : lap;
          hullPoint(u, t, side, out, p);
          pos.push(p.x, p.y, p.z);
          uv.push(p.x * 2.2, t * 2.6 + (inside ? 0.37 : 0));
          g++;
        }
      }
      if (g !== cols) throw new Error('boat: girth rows');
    }
    for (let i = 0; i < STATIONS; i++) {
      for (let j = 0; j < cols - 1; j++) {
        const a = base + i * cols + j;
        const b = a + cols;
        // Outward faces outside, inward faces inside, on either side.
        const flip = (side > 0) !== inside;
        if (flip) idx.push(a, b, a + 1, b, b + 1, a + 1);
        else idx.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/** A round rod along points (gunwales, stems, oar shafts). */
function rod(points: THREE.Vector3[], radius: number, radial = 8) {
  const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal');
  return new THREE.TubeGeometry(curve, Math.max(8, points.length * 6), radius, radial, false);
}

/** Red and white ticking, as on the boaters' cushions at Chatou. */
function stripes(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#efe6d4';
  g.fillRect(0, 0, 256, 64);
  for (let x = 0; x < 256; x += 32) {
    g.fillStyle = '#b8322a';
    g.fillRect(x + 4, 0, 13, 64);
    g.fillStyle = 'rgba(184,50,42,0.55)';
    g.fillRect(x + 21, 0, 3, 64);
  }
  // A little weave, so the cloth is not flat paint up close.
  for (let i = 0; i < 1400; i++) {
    g.fillStyle = `rgba(60,40,30,${Math.random() * 0.06})`;
    g.fillRect(Math.random() * 256, Math.random() * 64, 2, 1);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/** Plaited straw: fine rows of light and shade going round the hat. */
function strawWeave(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#d9c48f';
  g.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 4) {
    for (let x = 0; x < 128; x += 6) {
      const o = (y / 4) % 2 ? 3 : 0;
      g.fillStyle = `rgba(255,246,214,${0.35 + Math.random() * 0.25})`;
      g.fillRect(x + o, y, 4, 2);
      g.fillStyle = `rgba(120,96,50,${0.18 + Math.random() * 0.12})`;
      g.fillRect(x + o + 4, y + 2, 2, 2);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3, 3);
  return t;
}

/** Inside half-width of the hull at station u and height y (for fitting thwarts between the sides). */
function insideHalfWidth(u: number, y: number) {
  const p = new THREE.Vector3();
  let best = 0;
  for (let t = 0; t <= 1.0001; t += 0.02) {
    hullPoint(u, t, 1, -0.016, p);
    if (p.y <= y) best = p.z;
  }
  return best;
}

export function buildBoat(): THREE.Group {
  const boat = new THREE.Group();
  boat.name = 'garden-boat';

  const planks = tilingMap('oak_veneer_01');
  // Orange paint over oak: the grain still shows faintly through it.
  const paint = new THREE.MeshStandardMaterial({ map: planks, color: '#f08a3a', roughness: 0.55 });
  // Inside too the boat is La Yole's orange, a varnished, deeper shade of it.
  const varnish = new THREE.MeshStandardMaterial({ map: planks, color: '#e07a38', roughness: 0.42 });
  const trim = new THREE.MeshStandardMaterial({ map: planks, color: '#8a5a34', roughness: 0.45 });
  const cream = new THREE.MeshStandardMaterial({ color: '#efe5cf', roughness: 0.5 });
  const cloth = new THREE.MeshStandardMaterial({ map: stripes(), roughness: 0.9 });
  const brass = new THREE.MeshStandardMaterial({ color: '#b08a4a', roughness: 0.35, metalness: 0.8 });

  const outside = new THREE.Mesh(hullSkin(false), paint);
  const inside = new THREE.Mesh(hullSkin(true), varnish);
  boat.add(outside, inside);

  // Gunwales: a varnished rail capping the sheer on each side, and a cream line just under it.
  for (const side of [-1, 1]) {
    const top: THREE.Vector3[] = [];
    const line: THREE.Vector3[] = [];
    for (let i = 0; i <= 24; i++) {
      const u = -0.985 + (1.97 * i) / 24;
      top.push(hullPoint(u, 1, side, -0.004, new THREE.Vector3()).add(new THREE.Vector3(0, 0.012, 0)));
      line.push(hullPoint(u, 0.9, side, 0.012, new THREE.Vector3()));
    }
    boat.add(new THREE.Mesh(rod(top, 0.024, 8), trim));
    boat.add(new THREE.Mesh(rod(line, 0.008, 5), cream));
  }
  // Stem posts at both ends, rising a hand above the sheer.
  for (const end of [-1, 1]) {
    const pts = [0, 0.25, 0.5, 0.75, 1].map((t) => hullPoint(end * 0.999, t, 1, 0.012, new THREE.Vector3()).setZ(0));
    pts.push(pts[pts.length - 1].clone().add(new THREE.Vector3(end * 0.03, 0.07, 0)));
    boat.add(new THREE.Mesh(rod(pts, 0.026, 7), trim));
  }

  // Floorboards along the bottom.
  for (let k = -2; k <= 2; k++) {
    const fb = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.018, 0.1), varnish);
    fb.position.set(0, keelY(0) + 0.07 + Math.abs(k) * 0.012, k * 0.115);
    boat.add(fb);
  }

  // Thwarts: the visitor's in the middle, and a seat at each end, cushioned.
  const seat = (u: number, y: number, depth: number) => {
    const hw = insideHalfWidth(u, y) - 0.005;
    const s = new THREE.Mesh(new RoundedBoxGeometry(depth, 0.035, hw * 2, 2, 0.008), varnish);
    s.position.set(u * HALF_L, y, 0);
    boat.add(s);
    return hw;
  };
  const cushion = (x: number, y: number, w: number, d: number) => {
    const c = new THREE.Mesh(new RoundedBoxGeometry(d, 0.07, w, 4, 0.03), cloth);
    c.position.set(x, y, 0);
    boat.add(c);
  };
  const midW = seat(0, 0.16, 0.24);
  cushion(0, 0.2, midW * 1.5, 0.3);
  for (const end of [-1, 1]) {
    const u = end * 0.6;
    const w = seat(u, 0.19, 0.42);
    cushion(u * HALF_L, 0.235, w * 1.55, 0.38);
  }

  // Oarlocks, and the oars left in them as the rower let go: handles inboard ahead of the seat,
  // blades trailing astern alongside the hull, just above the water.
  for (const side of [-1, 1]) {
    const lock = hullPoint(0.16, 1, side, 0, new THREE.Vector3()).add(new THREE.Vector3(0, 0.05, 0));
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.007, 6, 12, Math.PI), brass);
    ring.position.copy(lock);
    ring.rotation.y = Math.PI / 2;
    boat.add(ring);
    const d = new THREE.Vector3(-1, -0.16, side * 0.2).normalize();
    const a = lock.clone().addScaledVector(d, -0.8).add(new THREE.Vector3(0, 0, -side * 0.06));
    const b = lock.clone().addScaledVector(d, 1.25);
    boat.add(new THREE.Mesh(rod([a, lock, b], 0.019, 8), varnish));
    // Leather sleeve where the oar works in its lock.
    const sleeve = new THREE.Mesh(rod([lock.clone().addScaledVector(d, -0.08), lock.clone().addScaledVector(d, 0.1)], 0.023, 8), new THREE.MeshStandardMaterial({ color: '#4a3326', roughness: 0.7 }));
    boat.add(sleeve);
    const along = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), d);
    const blade = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 8), varnish);
    blade.scale.set(0.27, 0.008, 0.075);
    blade.quaternion.copy(along);
    blade.position.copy(b).addScaledVector(d, 0.22);
    boat.add(blade);
    // The blade's tip painted, as racing oars were.
    const tip = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 6), cream);
    tip.scale.set(0.07, 0.0085, 0.06);
    tip.quaternion.copy(along);
    tip.position.copy(blade.position).addScaledVector(d, 0.2);
    boat.add(tip);
  }

  // A boater's straw hat, left on the end seat, its red band faded.
  const straw = new THREE.MeshStandardMaterial({ map: strawWeave(), color: '#ead7a2', roughness: 0.85 });
  const hat = new THREE.Group();
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.008, 28), straw);
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.1, 0.075, 24), straw);
  crown.position.y = 0.04;
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.101, 0.101, 0.025, 24, 1, true), new THREE.MeshStandardMaterial({ color: '#7a2a2a', roughness: 0.7, side: THREE.DoubleSide }));
  band.position.y = 0.02;
  hat.add(brim, crown, band);
  hat.position.set(0.62 * HALF_L + 0.04, 0.276, 0.16);
  hat.rotation.set(0.05, 0.6, -0.04);
  boat.add(hat);

  boat.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) {
      o.castShadow = false;
      o.receiveShadow = false;
    }
  });
  return boat;
}

/** The mooring post at the landing's end, with a lantern lit in the mist. */
export function buildMooring(): THREE.Group {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ map: tilingMap('oak_veneer_01'), color: '#5a4636', roughness: 0.85 });
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 1.75, 10), wood);
  post.position.y = 1.75 / 2 - 0.75;
  g.add(post);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), wood);
  cap.position.y = 1.0;
  g.add(cap);
  // An iron arm and a small lantern hanging from it.
  const iron = new THREE.MeshStandardMaterial({ color: '#2f3a32', roughness: 0.6, metalness: 0.4 });
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.018, 0.018), iron);
  arm.position.set(0.12, 0.93, 0);
  g.add(arm);
  const lantern = new THREE.Group();
  lantern.position.set(0.22, 0.78, 0);
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.13, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffd79a').multiplyScalar(2.2), toneMapped: false }));
  const roof = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.06, 8), iron);
  roof.position.y = 0.095;
  const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.015, 8), iron);
  foot.position.y = -0.07;
  for (let k = 0; k < 4; k++) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.14, 0.008), iron);
    const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
    bar.position.set(Math.cos(a) * 0.05, 0, Math.sin(a) * 0.05);
    lantern.add(bar);
  }
  const hook = new THREE.Mesh(new THREE.TorusGeometry(0.018, 0.004, 5, 10), iron);
  hook.position.y = 0.135;
  lantern.add(glass, roof, foot, hook);
  g.add(lantern);
  return g;
}
