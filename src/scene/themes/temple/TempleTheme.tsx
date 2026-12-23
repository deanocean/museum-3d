import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { ambience } from '../../../audio/ambience';
import { CHAPEL, CROSSING, NAVE } from '../../../content/rooms/temple';
import { toLocal } from '../../../lib/geometry';
import { textTexture } from '../../../lib/proceduralTextures';
import { useMuseum } from '../../../state/store';
import { canvasLevel } from '../../PaintingLights';
import type { VeilLook } from '../../ThresholdVeil';
import { LightDoor } from '../NightTheme';
import type { ThemeProps } from '../types';
import { loadTemple, type TempleAssets } from './assets';
import { Grove } from './Grove';
import { FLOOR_MIRROR, templeMaterials } from './materials';
import { Sea } from './Sea';
import { LostSail, MadonnaGlow, Sky, Sunbeam } from './Sky';

/** Daylight haze at the threshold: the hall is all light from outside. */
export const TEMPLE_VEIL: VeilLook = { base: '#c9ad78', mist: '#33280f', stars: false };

/**
 * Gallery IV, the sanctuary: the hall of Raphael's School of Athens, built
 * (see src/content/rooms/temple.ts for the plan). The building is modelled
 * and lit in Blender (scripts/blender/temple.py); the sky, the sea, the grove
 * and the far hills round it are drawn here.
 */
export function TempleTheme({ room }: ThemeProps) {
  const { placement, def } = room;
  const mirror = useMuseum((s) => s.quality === 'high');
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
  // The sea, the grove and the voices, each louder toward its own side of the hall.
  const facing = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera }) => {
    const s = useMuseum.getState();
    if (!s.insideRoom || s.currentRoomId !== def.id) return;
    const [x, z] = toLocal([camera.position.x, camera.position.z], placement);
    camera.getWorldDirection(facing);
    const yaw = Math.atan2(facing.x, facing.z) - placement.rotation;
    // West on the visitor's right hand (1) or left (−1): −1 when they face north.
    const seaPan = Math.cos(yaw);
    const near = (d: number, k: number) => 1 / (1 + (d / k) ** 2);
    const across = z > NAVE.z1 ? NAVE.z1 - z : 0;
    const sea = near(Math.hypot(x + 9, across * 0.8), 6);
    const birds = near(Math.hypot(x - 9, across * 0.8), 6);
    const choir = 0.25 + 0.75 * near(z - CHAPEL.z1, 12);
    ambience.setTemple(sea, birds, choir, seaPan);
  });
  return (
    <group position={[placement.position[0], 0, placement.position[1]]} rotation-y={placement.rotation}>
      <Sky />
      {assets && <Built assets={assets} mirror={mirror} />}
      <LostSail />
      <MadonnaGlow />
      <Inscription />
      <WayOut />
      <Sea />
      <Grove />
      {assets && <Sunbeam sun={assets.sun} />}
      {def.doorways.map((door, i) => (
        <LightDoor key={i} roomId={def.id} wall={room.walls[door.wall]} offset={door.offset} width={door.width} height={door.height} look={TEMPLE_VEIL} line={false} />
      ))}
    </group>
  );
}

/** Through the door one came in by, seen from the hall: the lamplit passage back, a warm dusk after so much sky. */
function WayOut() {
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
        fragmentShader: `varying vec2 vUv;
void main() {
  // The passage in perspective: its far end aglow, walls and floor falling into shade toward the door.
  vec2 p = ( vUv - vec2( 0.5, 0.42 ) ) * vec2( 2.0, 2.0 );
  float e = max( abs( p.x ), abs( p.y ) * 0.95 );
  float far = 1.0 - smoothstep( 0.30, 0.38, e );
  vec3 c = mix( vec3( 0.10, 0.072, 0.040 ), vec3( 0.30, 0.215, 0.115 ), 1.0 - smoothstep( 0.3, 1.0, e ) );
  c = mix( c, vec3( 0.46, 0.35, 0.20 ), far );
  gl_FragColor = vec4( c, 1.0 );
}`,
        side: THREE.DoubleSide,
      }),
    [],
  );
  return (
    <mesh position={[0, 1.95, 0.12]} material={mat}>
      <planeGeometry args={[2.8, 4]} />
    </mesh>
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
      <meshBasicMaterial map={map} color="#7a6440" transparent alphaTest={0.1} />
    </mesh>
  );
}

/**
 * The hall reflected in its polished floor: drawn from below just before the floor is, into a small
 * picture the floor's own material lays over the stone (materials.ts, FLOOR_MIRROR).
 */
function useFloorMirror(group: THREE.Group, on: boolean) {
  const size = useThree((s) => s.size);
  const mirror = useMemo(() => {
    const m = new Reflector(new THREE.PlaneGeometry(1, 1), { textureWidth: 512, textureHeight: 512, clipBias: 0.002, multisample: 0 });
    // Lying on the ground, facing up.
    m.rotation.x = -Math.PI / 2;
    return m;
  }, []);
  useEffect(() => () => mirror.dispose(), [mirror]);
  useEffect(() => {
    const h = 420;
    mirror.getRenderTarget().setSize(Math.round((h * size.width) / Math.max(1, size.height)), h);
  }, [mirror, size]);
  useEffect(() => {
    const floor = group.getObjectByName('lm:floor') as THREE.Mesh | undefined;
    if (!floor) return;
    FLOOR_MIRROR.uMirrorOn.value = on ? 1 : 0;
    if (!on) return;
    const texel = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    let drawing = false;
    floor.onBeforeRender = (gl, scene, camera) => {
      if (drawing) return;
      drawing = true;
      floor.updateWorldMatrix(true, false);
      mirror.matrixWorld.multiplyMatrices(floor.matrixWorld, mirror.matrix.makeRotationX(-Math.PI / 2));
      floor.visible = false;
      (mirror.onBeforeRender as (r: THREE.WebGLRenderer, s: THREE.Scene, c: THREE.Camera) => void)(gl, scene as THREE.Scene, camera);
      floor.visible = true;
      const eye = mirror.getReflectionCamera(camera);
      FLOOR_MIRROR.uMirrorMatrix.value.copy(texel).multiply(eye.projectionMatrix).multiply(eye.matrixWorldInverse).multiply(floor.matrixWorld);
      FLOOR_MIRROR.uMirror.value = mirror.getRenderTarget().texture;
      drawing = false;
    };
    return () => {
      floor.onBeforeRender = () => {};
      FLOOR_MIRROR.uMirrorOn.value = 0;
    };
  }, [group, mirror, on]);
}

/** The Blender building: each mesh with its material and its baked light. */
function Built({ assets, mirror }: { assets: TempleAssets; /** Draw the polished floor's reflection. */ mirror: boolean }) {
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
  useFloorMirror(group, mirror);
  return <primitive object={group} />;
}
