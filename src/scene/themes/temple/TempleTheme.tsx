import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { CROSSING } from '../../../content/rooms/temple';
import { textTexture } from '../../../lib/proceduralTextures';
import { canvasLevel } from '../../PaintingLights';
import type { VeilLook } from '../../ThresholdVeil';
import { LightDoor } from '../NightTheme';
import type { ThemeProps } from '../types';
import { loadTemple, type TempleAssets } from './assets';
import { Grove } from './Grove';
import { templeMaterials } from './materials';
import { Sea } from './Sea';
import { LoggiaView, MadonnaGlow, Sky, Sunbeam } from './Sky';

/** Daylight haze at the threshold: the hall is all light from outside. */
export const TEMPLE_VEIL: VeilLook = { base: '#e9dcbf', mist: '#2a2417', stars: false };

/**
 * Gallery IV, the sanctuary: the hall of Raphael's School of Athens, built
 * (see src/content/rooms/temple.ts for the plan). The building is modelled
 * and lit in Blender (scripts/blender/temple.py); the sky, the sea, the grove
 * and the far hills round it are drawn here.
 */
export function TempleTheme({ room }: ThemeProps) {
  const { placement, def } = room;
  const [assets, setAssets] = useState<TempleAssets | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    loadTemple().then((a) => alive.current && setAssets(a), (e) => console.error('[temple]', e));
    // Every picture evenly lit by the day: its framing light stays full on.
    for (const p of def.paintings) canvasLevel.set(p.paintingId, 1);
    return () => {
      alive.current = false;
    };
  }, [def]);
  return (
    <group position={[placement.position[0], 0, placement.position[1]]} rotation-y={placement.rotation}>
      <Sky />
      {assets && <Built assets={assets} />}
      <LoggiaView />
      <MadonnaGlow />
      <Inscription />
      <Sea />
      <Grove />
      {assets && <Sunbeam sun={assets.sun} />}
      {def.doorways.map((door, i) => (
        <LightDoor key={i} roomId={def.id} wall={room.walls[door.wall]} offset={door.offset} width={door.width} height={door.height} look={TEMPLE_VEIL} line={false} />
      ))}
    </group>
  );
}

/** 「CAVSARVM COGNITIO」, "knowledge of causes": the words over the School of Athens in its own room, in gilt on the frieze before it. */
function Inscription() {
  const map = useMemo(
    () =>
      textTexture(2048, 128, (g, w, h) => {
        g.clearRect(0, 0, w, h);
        g.fillStyle = '#ffffff';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.font = '600 104px "Trajan Pro", "Cormorant Garamond", "Times New Roman", serif';
        g.letterSpacing = '26px';
        g.fillText('CAVSARVM · COGNITIO', w / 2, h / 2 + 6);
      }),
    [],
  );
  return (
    <mesh position={[0, 7.49, CROSSING.cz - CROSSING.half + 0.05]}>
      <planeGeometry args={[3.84, 0.24]} />
      <meshBasicMaterial map={map} color="#e0b866" transparent alphaTest={0.1} />
    </mesh>
  );
}

/** The Blender building: each mesh with its material and its baked light. */
function Built({ assets }: { assets: TempleAssets }) {
  const group = useMemo(() => {
    const mats = templeMaterials(assets);
    const g = new THREE.Group();
    assets.scene.updateMatrixWorld(true);
    assets.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const { mode, mat } = mesh.userData as { mode: 'lm' | 'vc'; mat: string };
      // (The glow behind the Madonna is drawn live: MadonnaGlow.)
      if (mat === 'glow') return;
      const geo = mesh.geometry.clone();
      // Out of the file's packed units and into the room's own metres, which the materials draw by.
      const packed = geo.getAttribute('position');
      const p = new THREE.Vector3();
      const metres = new Float32Array(packed.count * 3);
      for (let i = 0; i < packed.count; i++) p.fromBufferAttribute(packed, i).applyMatrix4(mesh.matrixWorld).toArray(metres, i * 3);
      geo.setAttribute('position', new THREE.BufferAttribute(metres, 3));
      geo.computeBoundingBox();
      geo.computeBoundingSphere();
      if (mode === 'vc') {
        geo.setAttribute('bakeLight', geo.getAttribute('color'));
        geo.deleteAttribute('color');
      }
      const m = new THREE.Mesh(geo, mats[`${mode}:${mat}`] ?? mats[`${mode}:marble`]);
      m.name = `${mode}:${mat}`;
      g.add(m);
    });
    return g;
  }, [assets]);
  useEffect(() => {
    (window as unknown as { __templeReady?: boolean }).__templeReady = true;
  }, [group]);
  return <primitive object={group} />;
}
