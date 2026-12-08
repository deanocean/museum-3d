import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import type { Localized } from '../../content/types';
import { pointOnWall, type Wall } from '../../lib/geometry';
import { textTexture, woodPlanks } from '../../lib/proceduralTextures';
import { scannedMaterial } from '../../lib/scannedMaterial';
import { sweepProfile, type P } from '../frameProfiles';
import { mouldingGeometry } from '../mouldings';

/**
 * The rotunda's doorways, built in the wall's own frame (x along the wall,
 * y up, z into the room):
 *
 * - a deep stone surround: a three-fascia architrave whose inner face runs
 *   back to the wall as the reveal, so the door (or the passage) sits well
 *   behind the face of the stone;
 * - an overdoor: a frieze with the gallery's name cut and gilded in the
 *   stone, carried on two scroll consoles and capped by a cornice;
 * - for a gallery still to come, tall walnut double doors with fielded
 *   panels and long brass pulls.
 */
const SERIF = '"Noto Serif TC", "Songti TC", "PMingLiU", serif';

/** Architrave band seen from the front, and how far its face stands off the wall. */
export const BAND = 0.34;
const DEPTH = 0.36;
const FRIEZE = 0.52;
const CORNICE = 0.3;

/**
 * Outer edge at the wall up to a cyma-backed band, down over two fascias,
 * then straight back to the wall along the opening: that last face is the
 * reveal, about a quarter metre deep.
 */
const ARCHITRAVE: P[] = [
  [0, 0],
  [0, 0.66],
  [0.03, 0.8],
  [0.07, 0.9],
  [0.12, 0.96],
  [0.18, 1],
  [0.24, 1],
  [0.25, 0.94],
  [0.28, 0.9],
  [0.52, 0.9],
  [0.53, 0.86],
  [0.56, 0.83],
  [0.8, 0.83],
  [0.82, 0.79],
  [0.86, 0.77],
  [0.97, 0.77],
  [1, 0.74],
  [1, 0],
];

/** Raised (bolection) moulding round a door panel: rises from the stile, rounds over, steps down to the field. */
const BOLECTION: P[] = [
  [0, 0],
  [0.05, 0.55],
  [0.15, 0.9],
  [0.3, 1],
  [0.45, 0.92],
  [0.6, 0.7],
  [0.75, 0.62],
  [1, 0.6],
  [1, 0.3],
];

function useDoorwayMaterials() {
  const mats = useMemo(() => {
    const t = woodPlanks('#4a3324', 41, 2);
    return {
      stone: new THREE.MeshStandardMaterial({ color: '#d2c5ae', roughness: 0.62 }),
      wood: scannedMaterial('european_walnut_veneer_04', { uvTile: 1, color: '#7a5a43', roughness: 0.38 }, { map: t.map, roughnessMap: t.roughness }),
      field: scannedMaterial('european_walnut_veneer_04', { uvTile: 1, color: '#6b4d38', roughness: 0.32 }, { map: t.map, color: '#d8c8b8', roughness: 0.32 }),
      brass: new THREE.MeshStandardMaterial({ color: '#b8955a', metalness: 1, roughness: 0.28 }),
    };
  }, []);
  useEffect(() => () => Object.values(mats).forEach((m) => m.dispose()), [mats]);
  return mats;
}
type DoorwayMaterials = ReturnType<typeof useDoorwayMaterials>;

export interface DoorwayProps {
  wall: Wall;
  offset: number;
  width: number;
  /** Height of the clear opening (for the entrance, the doors and transom together). */
  height: number;
  title: Localized;
  subtitle?: Localized;
  /** Name in grey: a gallery not open yet. */
  muted?: boolean;
  /** What fills the opening. */
  fill: 'open' | 'doors' | 'entrance';
  /** Entrance only: height of the doors below the transom. */
  doorHeight?: number;
}

export function Doorway({ wall, offset, width: W, height: Hd, title, subtitle, muted, fill, doorHeight }: DoorwayProps) {
  const mats = useDoorwayMaterials();
  const [x, z] = pointOnWall(wall, offset);
  // The sill runs below the floor, where it is never seen.
  const sink = BAND + 0.05;
  const surround = useMemo(() => sweepProfile(ARCHITRAVE, W, Hd + sink, BAND, DEPTH), [W, Hd, sink]);
  useEffect(() => () => surround.dispose(), [surround]);
  const outerW = W + 2 * BAND;
  const top = Hd + BAND;

  return (
    <group position={[x, 0, z]} rotation-y={wall.facingAngle}>
      <mesh geometry={surround} material={mats.stone} position-y={(Hd - sink) / 2} castShadow receiveShadow />
      <Overdoor y={top} width={outerW} mats={mats} title={title} subtitle={subtitle} muted={muted} />
      {fill === 'doors' && <DoubleDoors width={W} height={Hd} mats={mats} />}
      {fill === 'entrance' && <EntranceFill width={W} height={Hd} doorHeight={doorHeight ?? Hd - 1} mats={mats} />}
    </group>
  );
}

/** Frieze with the cut and gilded name, two consoles, and a cornice over all. */
function Overdoor({
  y,
  width,
  mats,
  title,
  subtitle,
  muted,
}: {
  y: number;
  width: number;
  mats: DoorwayMaterials;
  title: Localized;
  subtitle?: Localized;
  muted?: boolean;
}) {
  const tex = useMemo(() => inscription(title, subtitle, muted, width, FRIEZE), [title, subtitle, muted, width]);
  const textMat = useMemo(
    () => new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, metalness: 0, transparent: true }),
    [tex],
  );
  useEffect(() => () => (tex.dispose(), textMat.dispose()), [tex, textMat]);
  const console = useMemo(() => consoleGeometry(), []);
  useEffect(() => () => console.dispose(), [console]);
  const friezeDepth = DEPTH * 0.72;
  const corniceW = width + 0.5;
  return (
    <group position-y={y}>
      {/* Frieze */}
      <mesh position={[0, FRIEZE / 2, friezeDepth / 2]} material={mats.stone} castShadow receiveShadow>
        <boxGeometry args={[width - 0.02, FRIEZE, friezeDepth]} />
      </mesh>
      <mesh position={[0, FRIEZE / 2, friezeDepth + 0.002]} material={textMat}>
        <planeGeometry args={[width - 0.5, FRIEZE]} />
      </mesh>
      {/* Consoles at either end of the frieze, reaching up under the cornice */}
      {[-1, 1].map((s) => (
        <mesh key={s} geometry={console} material={mats.stone} position={[s * (width / 2 + 0.02), -0.22, 0]} castShadow receiveShadow />
      ))}
      {/* Cornice */}
      <mesh
        geometry={mouldingGeometry('cornice', corniceW, CORNICE, DEPTH + 0.16)}
        material={mats.stone}
        position-y={FRIEZE}
        castShadow
        receiveShadow
      />
      {/* A thin fillet between architrave and frieze */}
      <mesh position={[0, 0.015, (DEPTH * 0.8) / 2]} material={mats.stone}>
        <boxGeometry args={[width + 0.04, 0.03, DEPTH * 0.8]} />
      </mesh>
    </group>
  );
}

/**
 * A scroll console seen from the side: flat against the wall, swelling out
 * at the top to carry the cornice and curling back to a small scroll below.
 * About 0.18 m wide, 0.78 m tall, standing on its scroll at y = 0.
 */
function consoleGeometry(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  const H = FRIEZE + 0.22;
  const out = DEPTH * 0.95;
  s.moveTo(0, 0);
  s.lineTo(0, H);
  s.lineTo(out, H);
  s.lineTo(out, H - 0.05);
  // Big upper curl falling in, then the S down to the small lower scroll.
  s.bezierCurveTo(out - 0.02, H - 0.2, out * 0.45, H - 0.22, out * 0.42, H * 0.5);
  s.bezierCurveTo(out * 0.4, H * 0.28, out * 0.6, 0.12, out * 0.48, 0.04);
  s.bezierCurveTo(out * 0.42, -0.01, out * 0.28, -0.01, out * 0.22, 0.03);
  s.lineTo(0, 0.03);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, { depth: 0.18, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 2, curveSegments: 14 });
  // Shape x is out from the wall (local z); extrude runs along local x.
  geo.rotateY(-Math.PI / 2);
  geo.translate(0.09, 0, 0);
  return geo;
}

/** Name cut into the stone and gilded: dark incision shadow under gold leaf, on a transparent ground. */
function inscription(title: Localized, subtitle: Localized | undefined, muted: boolean | undefined, width: number, height: number): THREE.CanvasTexture {
  const pxPerM = 700;
  const w = Math.round((width - 0.5) * pxPerM);
  const h = Math.round(height * pxPerM);
  return textTexture(w, h, (ctx) => {
    ctx.clearRect(0, 0, w, h);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const cut = (text: string, size: number, yy: number, gold: string, spacing: number) => {
      ctx.font = `700 ${size}px ${SERIF}`;
      (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${spacing}px`;
      // Incision: the upper edge of a V-cut falls in shadow, the lower catches light.
      ctx.fillStyle = 'rgba(60,45,25,0.75)';
      ctx.fillText(text, w / 2, yy - 4);
      ctx.fillStyle = 'rgba(255,250,235,0.35)';
      ctx.fillText(text, w / 2, yy + 3);
      ctx.fillStyle = gold;
      ctx.fillText(text, w / 2, yy);
    };
    const name = title.zh.replace('　', ' · ');
    if (subtitle) {
      cut(name, h * 0.38, h * 0.36, muted ? '#7a6548' : '#86622a', h * 0.05);
      ctx.globalAlpha = muted ? 0.8 : 1;
      cut(subtitle.zh, h * 0.24, h * 0.8, muted ? '#7d7262' : '#8c6a32', h * 0.05);
      ctx.globalAlpha = 1;
    } else {
      cut(name, h * 0.44, h * 0.52, '#86622a', h * 0.08);
    }
  });
}

/** Closed walnut double doors, each leaf with three fielded panels, and long brass pulls. */
function DoubleDoors({ width, height, mats }: { width: number; height: number; mats: DoorwayMaterials }) {
  const leafW = width / 2 - 0.006;
  return (
    <group>
      {[-1, 1].map((s) => (
        <group key={s} position-x={s * (leafW / 2 + 0.006)}>
          <Leaf width={leafW} height={height} mats={mats} />
          {/* Pull: a long bar on two standoffs beside the meeting stiles */}
          <group position={[-s * (leafW / 2 - 0.11), 1.15, 0.06]}>
            <mesh position-z={0.06} material={mats.brass} castShadow>
              <cylinderGeometry args={[0.017, 0.017, 0.72, 20]} />
            </mesh>
            {[-0.3, 0.3].map((dy) => (
              <mesh key={dy} position={[0, dy, 0.03]} rotation-x={Math.PI / 2} material={mats.brass}>
                <cylinderGeometry args={[0.011, 0.014, 0.06, 12]} />
              </mesh>
            ))}
          </group>
        </group>
      ))}
      {/* Astragal covering the meeting stiles */}
      <mesh position={[0, height / 2, 0.065]} material={mats.wood} castShadow>
        <boxGeometry args={[0.04, height - 0.01, 0.03]} />
      </mesh>
    </group>
  );
}

/** One leaf: stiles and rails as a slab, three fielded panels with bolection mouldings (short, tall, middle-rail, lower). */
function Leaf({ width, height, mats }: { width: number; height: number; mats: DoorwayMaterials }) {
  const stile = Math.min(0.17, width * 0.13);
  const rail = 0.2;
  const bottomRail = 0.3;
  const inner = width - 2 * stile;
  const avail = height - bottomRail - rail * 3;
  // Classical proportions: a short top panel, a tall middle one, and a lower one below the lock rail.
  const panels = [avail * 0.18, avail * 0.52, avail * 0.3];
  const ys: number[] = [];
  let yy = bottomRail;
  for (const ph of [panels[2], panels[1], panels[0]]) {
    ys.push(yy + ph / 2);
    yy += ph + rail;
  }
  const heights = [panels[2], panels[1], panels[0]];
  const geos = useMemo(
    () => heights.map((ph) => sweepProfile(BOLECTION, inner - 0.12, ph - 0.12, 0.06, 0.035)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [inner, ...heights],
  );
  useEffect(() => () => geos.forEach((g) => g.dispose()), [geos]);
  const slab = 0.06;
  return (
    <group>
      <mesh position={[0, height / 2, slab / 2]} material={mats.wood} castShadow receiveShadow>
        <boxGeometry args={[width, height, slab]} />
      </mesh>
      {ys.map((cy, i) => (
        <group key={i} position={[0, cy, slab]}>
          <mesh geometry={geos[i]} material={mats.wood} castShadow receiveShadow />
          {/* Raised field with a bevelled margin */}
          <mesh position-z={0.012} material={mats.field} receiveShadow>
            <boxGeometry args={[inner - 0.2, heights[i] - 0.2, 0.024]} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/** The front doors: double doors with daylight in a brass-barred transom above. */
function EntranceFill({ width, height, doorHeight, mats }: { width: number; height: number; doorHeight: number; mats: DoorwayMaterials }) {
  const glow = useMemo(
    () => new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff4e0').multiplyScalar(1.4), toneMapped: false }),
    [],
  );
  useEffect(() => () => glow.dispose(), [glow]);
  const transomH = height - doorHeight - 0.14;
  const bars = 7;
  return (
    <group>
      <DoubleDoors width={width} height={doorHeight} mats={mats} />
      {/* Transom bar */}
      <mesh position={[0, doorHeight + 0.07, 0.05]} material={mats.wood} castShadow>
        <boxGeometry args={[width, 0.14, 0.1]} />
      </mesh>
      <mesh position={[0, doorHeight + 0.14 + transomH / 2, 0.005]} material={glow}>
        <planeGeometry args={[width, transomH]} />
      </mesh>
      {Array.from({ length: bars }, (_, i) => (
        <mesh key={i} position={[((i + 1) / (bars + 1) - 0.5) * width, doorHeight + 0.14 + transomH / 2, 0.03]} material={mats.brass}>
          <boxGeometry args={[0.025, transomH, 0.03]} />
        </mesh>
      ))}
      <mesh position={[0, doorHeight + 0.14 + transomH / 2, 0.03]} material={mats.brass}>
        <boxGeometry args={[width, 0.025, 0.03]} />
      </mesh>
    </group>
  );
}
