import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { ambience } from '../../../audio/ambience';
import type { Vec2 } from '../../../content/types';
import { pointOnWall, toLocal } from '../../../lib/geometry';
import { useMuseum } from '../../../state/store';
import { LightDoor } from '../NightTheme';
import type { ThemeProps } from '../types';
import { CloudSea, CloudVeil } from './CloudSea';
import { Crag } from './Crag';
import { Peaks } from './Peaks';
import { Pinnacles } from './Pinnacles';
import { updateLowFog } from './lowFog';
import { Sky } from './Sky';
import { Storm } from './Storm';
import { Trees } from './Trees';
import { settleWeather, stepWeather, strike, SUMMIT_VEIL, WEATHER } from './weather';

/**
 * Gallery VII, the sublime: a ridge of rock above a sea of cloud, open to the
 * sky. The weather follows the paintings (see weather.ts); in the storm,
 * lightning flickers inside the cloud and thunder rolls in after it.
 */
export function SublimeTheme({ room }: ThemeProps) {
  const { def, placement } = room;
  const keepClear = useMemo<Vec2[]>(() => def.paintings.map((p) => pointOnWall(room.walls[p.wall], p.offset)), [def, room.walls]);

  const sun = useRef<THREE.DirectionalLight>(null);
  const sky = useRef<THREE.HemisphereLight>(null);
  const target = useMemo(() => new THREE.Object3D(), []);
  const settled = useRef(false);
  const last = useRef<Vec2>([0, 0]);
  const bolt = useRef({ next: 3, t: -1, strength: 1 });
  // Review screenshots (?debug): hold a strike in the sky, `hold` its brightness (0 lets go).
  const held = useRef(0);
  useEffect(() => {
    if (!new URLSearchParams(location.search).has('debug')) return;
    (window as unknown as { __sublime: unknown }).__sublime = {
      strike(az: number, dist: number, hold: number) {
        strike(az, dist);
        held.current = hold;
      },
    };
  }, []);
  useFrame(({ camera }, delta) => {
    const s = useMuseum.getState();
    const inside = s.insideRoom && s.currentRoomId === def.id;
    const at = toLocal([camera.position.x, camera.position.z], placement);
    // A jump (a teleport, or the first frame) takes the weather of the new place at once.
    const jumped = Math.hypot(at[0] - last.current[0], at[1] - last.current[1]) > 3;
    last.current = at;
    if (!settled.current || !inside || jumped) {
      // Outside, keep the weather of the doorway ready for the moment one steps in.
      settleWeather(inside ? at : [0, -1]);
      settled.current = inside;
    } else stepWeather(at, Math.min(delta, 0.1));

    // Lightning: a double flicker in the cloud now and then while the storm holds; thunder after.
    const b = bolt.current;
    b.next -= delta;
    if (b.t < 0 && b.next <= 0) {
      if (inside && WEATHER.storm > 0.3) {
        b.t = 0;
        b.strength = WEATHER.storm * (0.6 + Math.random() * 0.4);
        // Most strikes fall out over the storm side (east), some behind.
        strike(40 + Math.random() * 110 + (Math.random() < 0.25 ? 150 : 0), 32 + Math.random() * 22);
        ambience.thunder(0.6 + Math.random() * 2.2, b.strength);
      }
      b.next = 5 + Math.random() * 9;
    }
    if (b.t >= 0) {
      b.t += delta;
      const f = (t: number, at0: number) => Math.max(0, 1 - Math.abs(t - at0) / 0.06);
      WEATHER.flash = b.strength * Math.max(f(b.t, 0.05), 0.6 * f(b.t, 0.2), 0.8 * f(b.t, 0.32));
      if (b.t > 0.5) (b.t = -1), (WEATHER.flash = 0);
    }
    if (held.current > 0) WEATHER.flash = held.current;
    if (inside) ambience.setGale(WEATHER.storm);
    updateLowFog();

    if (sun.current) {
      sun.current.position.copy(WEATHER.sunDir).multiplyScalar(40).add(target.position);
      sun.current.color.copy(WEATHER.sunColor);
      sun.current.intensity = WEATHER.light * Math.min(1, WEATHER.sunDir.y * 6 + 0.25) + WEATHER.flash * 3;
    }
    if (sky.current) {
      sky.current.color.copy(WEATHER.zenith).lerp(WEATHER.horizon, 0.4);
      sky.current.groundColor.copy(WEATHER.seaShade);
      sky.current.intensity = WEATHER.fill + WEATHER.flash * 1.5;
    }
  });

  return (
    <group position={[placement.position[0], 0, placement.position[1]]} rotation-y={placement.rotation}>
      <Sky />
      <CloudSea />
      <CloudVeil />
      <Peaks />
      <Pinnacles />
      <Crag outline={def.polygon} keepClear={keepClear} />
      <Trees outline={def.polygon} keepClear={keepClear} />
      <Storm />
      <primitive object={target} position={[0, 0, -18]} />
      <directionalLight ref={sun} target={target} />
      <hemisphereLight ref={sky} />
      {def.doorways.map((door, i) => (
        <LightDoor key={i} roomId={def.id} wall={room.walls[door.wall]} offset={door.offset} width={door.width} height={door.height} look={SUMMIT_VEIL} lineColor="#fff4e2" />
      ))}
    </group>
  );
}
