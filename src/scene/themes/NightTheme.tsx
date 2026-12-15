import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { pointOnWall, type Wall } from '../../lib/geometry';
import { useMuseum } from '../../state/store';
import { WORLD } from '../../world/world';
import { constellationObjects } from './constellations';
import { PaintingSupports, supportStyle } from './PaintingSupports';
import { setScreenDim } from '../../ui/screenDim';
import { veilFragment, veilUniforms, veilVertex, type VeilLook } from '../ThresholdVeil';
import { StarDome } from './StarDome';
import type { ThemeProps } from './types';
import { WaterMirror } from './WaterMirror';

/** Radius of the sky and of the water that mirrors it, metres (inside the camera's far plane). */
const SKY_RADIUS = 60;
/** The cut in the water south of the gate, sized to clear the passage and the lobby. */
const CUT_HALF_WIDTH = 11;
const CUT_DEPTH = 22;
/** A crescent moon due south, right above the doorway back: what the visitor sees on turning to leave, its glitter leading to the door. */
const MOON_WORLD = (() => {
  const az = (180 * Math.PI) / 180;
  const alt = (24 * Math.PI) / 180;
  return new THREE.Vector3(Math.sin(az) * Math.cos(alt), Math.sin(alt), -Math.cos(az) * Math.cos(alt));
})();
const UP = new THREE.Vector3(0, 1, 0);
/**
 * The dome's moon direction, as handed to StarDome; zeroed while the water
 * draws its reflection, so the water shows only the moon's glitter path and
 * not a second, mirrored crescent on top of it.
 */
const MOON_LOCAL = MOON_WORLD.clone();
const moonSaved = new THREE.Vector3();
const HIDE_MOON_IN_REFLECTION = {
  before: () => {
    moonSaved.copy(MOON_LOCAL);
    MOON_LOCAL.set(0, 0, 0);
  },
  after: () => {
    MOON_LOCAL.copy(moonSaved);
  },
};
/** Render layer for constellation lines (see Sky). */
const SKY_LINES_LAYER = 1;
/** Radians per second the sky turns. */
const SKY_SPIN = 0.004;

/**
 * Gallery I, the night hall: no walls, no roof, nothing built. The visitor
 * stands on still black water under a sky that reaches the horizon all round
 * and is mirrored underfoot; the paintings float at the rim of the octagon,
 * each in its own light. The way back is a doorway drawn in light.
 */
export function NightTheme({ room }: ThemeProps) {
  const quality = useMuseum((s) => s.quality);
  const { def, placement } = room;

  // Water to almost the sky's edge. While the visitor is out in the passage or
  // the lobby, it has a cut where those stand (south of the gate) so it never
  // shows through their floors; inside the hall they are hidden (the theme is
  // isolated) and the water is whole, so looking back shows no seam.
  const inside = useMuseum((s) => s.insideRoom && s.currentRoomId === def.id);
  const water = useMemo(() => {
    const r = SKY_RADIUS - 1;
    const whole = new THREE.CircleGeometry(r, 128);
    const shape = new THREE.Shape().absarc(0, 0, r, 0, Math.PI * 2, false);
    const gate = Math.max(...def.polygon.map(([, z]) => z)) + 0.05;
    // Shape space is (x, -z): the group below lays it flat with rotation-x −90°.
    shape.holes.push(
      new THREE.Path()
        .moveTo(-CUT_HALF_WIDTH, -gate)
        .lineTo(-CUT_HALF_WIDTH, -(gate + CUT_DEPTH))
        .lineTo(CUT_HALF_WIDTH, -(gate + CUT_DEPTH))
        .lineTo(CUT_HALF_WIDTH, -gate),
    );
    return { whole, cut: new THREE.ShapeGeometry(shape, 128) };
  }, [def.polygon]);
  useEffect(() => () => (water.whole.dispose(), water.cut.dispose()), [water]);
  const waterGeometry = inside ? water.whole : water.cut;
  // Each work rests on a column of light rising out of the water.
  const supports = useMemo(
    () =>
      def.paintings.map((spot) => {
        const placed = WORLD.paintings.find((p) => p.roomId === def.id && p.painting.id === spot.paintingId)!;
        // Frame included: the band is about 0.1 m each side.
        return { wall: room.walls[spot.wall], offset: spot.offset, centreY: placed.position[1], width: placed.widthM + 0.2, height: placed.heightM + 0.2 };
      }),
    [def, room.walls],
  );
  const support = useMemo(supportStyle, []);
  const blackWater = useMemo(() => new THREE.MeshStandardMaterial({ color: '#02040a', roughness: 0.1, metalness: 0.9 }), []);
  useEffect(() => () => blackWater.dispose(), [blackWater]);

  return (
    <group position={[placement.position[0], 0, placement.position[1]]} rotation-y={placement.rotation}>
      <Sky swirlPaintingId={def.swirlPaintingId} />
      <group rotation-x={-Math.PI / 2}>
        {quality === 'high' ? <WaterMirror geometry={waterGeometry} clarity={0.2} tint="#b9c3e2" ripple={0.06} wake moon={MOON_WORLD} onReflect={HIDE_MOON_IN_REFLECTION} /> : <mesh geometry={waterGeometry} material={blackWater} />}
      </group>
      <PaintingSupports spots={supports} style={support} />

      {def.doorways.map((door, i) => (
        <LightDoor key={i} roomId={def.id} wall={room.walls[door.wall]} offset={door.offset} width={door.width} height={door.height} />
      ))}
    </group>
  );
}

/** The sky and its constellations, turning together very slowly about the vertical. */
function Sky({ swirlPaintingId }: { swirlPaintingId?: string }) {
  const dpr = useThree((s) => s.viewport.dpr);
  const objects = useMemo(() => constellationObjects(SKY_RADIUS - 4, dpr), [dpr]);
  useEffect(() => () => objects.dispose(), [objects]);
  // Constellation lines live on a layer the water's reflection camera does not
  // see: drawn lines mirrored in the water only clutter the paintings' reflections.
  const camera = useThree((s) => s.camera);
  useEffect(() => {
    objects.lines.layers.set(SKY_LINES_LAYER);
    camera.layers.enable(SKY_LINES_LAYER);
  }, [objects, camera]);
  const group = useRef<THREE.Group>(null);
  // The stars turn; the moon stays over its painting. The dome draws it in its
  // own turning frame, so hand it the moon's direction turned back.
  const moonLocal = MOON_LOCAL;
  useFrame((_, delta) => {
    if (group.current) {
      group.current.rotation.y += delta * SKY_SPIN;
      moonLocal.copy(MOON_WORLD).applyAxisAngle(UP, -group.current.rotation.y);
    }
    objects.time.value += delta;
  });
  return (
    <group ref={group}>
      <StarDome radius={SKY_RADIUS} baseY={0} swirlPaintingId={swirlPaintingId} rimFade={false} below moon={moonLocal} meteors />
      <primitive object={objects.lines} />
      <primitive object={objects.stars} />
    </group>
  );
}

/**
 * The way back: no wall, only the outline of a doorway drawn in thin light.
 * From afar the sky shows straight through it; walking up to it, the inside
 * of the frame darkens into the starred dark of the passage veil beyond, so
 * stepping through is one continuous fall into night.
 */
export function LightDoor({ roomId, wall, offset, width, height, look, lineColor = '#ffe2b8', line = true, clearFrom = 5, dimFrom = 2.2 }: { roomId: string; wall: Wall; offset: number; width: number; height: number; look?: VeilLook; lineColor?: string; /** Draw the outline of light (off where the theme frames the door itself). */ line?: boolean; /** Metres from the door at which its veil begins to show. */ clearFrom?: number; /** Metres from the door, inside, at which the screen starts fading into the veil. */ dimFrom?: number }) {
  const materials = useMemo(
    () => ({
      line: new THREE.MeshBasicMaterial({ color: new THREE.Color(lineColor).multiplyScalar(1.4), toneMapped: false }),
      dark: new THREE.ShaderMaterial({
        vertexShader: veilVertex,
        fragmentShader: veilFragment,
        uniforms: {
          uTime: { value: 0 },
          uAlpha: { value: 0 },
          uSeed: { value: 3.3 },
          uSize: { value: new THREE.Vector2(width, height) },
          uBack: { value: 1 },
          ...veilUniforms(look),
        },
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    }),
    [width, height, look, lineColor],
  );
  const pane = useRef<THREE.Mesh>(null);
  const dim = useRef(0);
  const armed = useRef(false);
  const centre = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera }, delta) => {
    const u = materials.dark.uniforms;
    u.uTime.value += delta;
    if (!pane.current) return;
    pane.current.getWorldPosition(centre);
    const d = Math.hypot(camera.position.x - centre.x, camera.position.z - centre.z);
    // Clear from 5 m away, fully dark from 0.8 m.
    const k = THREE.MathUtils.clamp((clearFrom - d) / (clearFrom - 0.8), 0, 1);
    u.uAlpha.value = k * k * (3 - 2 * k);
    pane.current.visible = u.uAlpha.value > 0.002;
    // Walking out, the whole screen goes to black just before the threshold,
    // so the world changes unseen; past it, the black lifts slowly onto the
    // star veil of the passage.
    const s = useMuseum.getState();
    const inHall = s.insideRoom && s.currentRoomId === roomId;
    // Only on the way out: stepping in, the visitor arrives inside dimFrom and must not be dimmed until they have walked clear of the door once.
    if (inHall && d > dimFrom + 0.4) armed.current = true;
    if (!inHall) armed.current = false;
    if (inHall && armed.current) {
      const t = THREE.MathUtils.clamp((dimFrom - d) / (dimFrom - 0.4), 0, 1);
      dim.current = t * t * (3 - 2 * t);
    } else if (dim.current > 0) {
      dim.current = Math.max(0, dim.current - delta / 1.1);
    } else return;
    setScreenDim(dim.current, look?.base);
  });
  useEffect(() => () => Object.values(materials).forEach((m) => m.dispose()), [materials]);
  const [x, z] = pointOnWall(wall, offset, 0.01);
  const t = 0.018;
  return (
    <group position={[x, 0, z]} rotation-y={wall.facingAngle} userData={{ bake: 'skip' }}>
      <mesh ref={pane} position={[0, height / 2, 0]} material={materials.dark} renderOrder={5}>
        <planeGeometry args={[width, height]} />
      </mesh>
      {line && (
        <>
          <mesh position={[-width / 2, height / 2, 0]} material={materials.line}>
            <boxGeometry args={[t, height, t]} />
          </mesh>
          <mesh position={[width / 2, height / 2, 0]} material={materials.line}>
            <boxGeometry args={[t, height, t]} />
          </mesh>
          <mesh position={[0, height, 0]} material={materials.line}>
            <boxGeometry args={[width + t, t, t]} />
          </mesh>
        </>
      )}
    </group>
  );
}
