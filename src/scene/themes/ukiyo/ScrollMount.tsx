import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { printMaterial } from './printMaterial';

/**
 * A print mounted as a hanging scroll (kakejiku) on a free-standing frame:
 * plain silk above and below (ten, chi), a brocade surround (chūberi), thin
 * gold strips over and under the print (ichimonji), a roller with knobs at
 * the foot, two hanging bands (fūtai) from the top stave, a cord over a
 * hook on the frame's top rail. The print itself is drawn by Painting.
 *
 * Local frame: the print's centre at (0, centreY, 0), facing +z.
 */

const SILK = printMaterial({ color: '#2f3d52', shade: '#232e40' });
const BROCADE = printMaterial({ color: '#b39a62', shade: '#857048', grain: 0.35, grainAxis: 'x', grainScale: 60 });
const GOLD = printMaterial({ color: '#d8bc72', shade: '#a68c50' });
const ROLLER = printMaterial({ color: '#2a1f1a' });
const KNOB = printMaterial({ color: '#efe6d0', shade: '#c4b99e' });
const FRAME = printMaterial({ color: '#3a2a20', grain: 0.6, grainAxis: 'y', grainScale: 18 });
const BACKING = printMaterial({ color: '#d8caa6', shade: '#b9a986', grain: 0.3, grainAxis: 'y', grainScale: 14 });
const CORD = printMaterial({ color: '#7a2f2a' });

export function ScrollMount({ width, height, centreY }: { width: number; height: number; centreY: number }) {
  const border = 0.07;
  const ichi = 0.035;
  const top = centreY + height / 2;
  const bottom = centreY - height / 2;
  const mountW = width + 2 * border + 0.12;
  const tenTop = top + border + ichi + 0.6;
  const chiBottom = bottom - border - ichi - 0.34;
  const railY = tenTop + 0.32;
  const postH = railY + 0.12;
  const z = -0.03;
  // Brocade surround: a frame of four strips round the print.
  const strips = useMemo(
    () => [
      [0, top + ichi + border / 2, width + 2 * border, border],
      [0, bottom - ichi - border / 2, width + 2 * border, border],
      [-(width / 2 + border / 2), centreY, border, height + 2 * ichi + 2 * border],
      [width / 2 + border / 2, centreY, border, height + 2 * ichi + 2 * border],
    ],
    [width, height, centreY, top, bottom],
  );
  const cord = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.32, tenTop + 0.02, z - 0.01),
      new THREE.Vector3(-0.12, railY - 0.02, z - 0.02),
      new THREE.Vector3(0, railY - 0.06, z - 0.03),
      new THREE.Vector3(0.12, railY - 0.02, z - 0.02),
      new THREE.Vector3(0.32, tenTop + 0.02, z - 0.01),
    ]);
    return new THREE.TubeGeometry(curve, 20, 0.008, 5, false);
  }, [tenTop, railY, z]);
  useEffect(() => () => cord.dispose(), [cord]);

  return (
    <group>
      {/* Plain silk: the whole length of the scroll behind everything. */}
      <mesh material={SILK} position={[0, (tenTop + chiBottom) / 2, z - 0.006]}>
        <boxGeometry args={[mountW, tenTop - chiBottom, 0.008]} />
      </mesh>
      {/* Behind: the paper it is backed with, and the mounter's seal. */}
      <mesh material={BACKING} position={[0, (tenTop + chiBottom) / 2, z - 0.012]}>
        <boxGeometry args={[mountW - 0.05, tenTop - chiBottom - 0.03, 0.006]} />
      </mesh>
      <mesh material={CORD} position={[-mountW * 0.36, chiBottom + 0.3, z - 0.016]}>
        <boxGeometry args={[0.07, 0.1, 0.004]} />
      </mesh>
      {strips.map(([x, y, w, h], i) => (
        <mesh key={i} material={BROCADE} position={[x, y, z + 0.002]}>
          <boxGeometry args={[w, h, 0.006]} />
        </mesh>
      ))}
      {[top + ichi / 2, bottom - ichi / 2].map((y) => (
        <mesh key={y} material={GOLD} position={[0, y, z + 0.004]}>
          <boxGeometry args={[width, ichi, 0.006]} />
        </mesh>
      ))}
      {/* Top stave and the two hanging bands. */}
      <mesh material={ROLLER} position={[0, tenTop - 0.012, z]}>
        <boxGeometry args={[mountW + 0.02, 0.025, 0.03]} />
      </mesh>
      {[-1, 1].map((s) => (
        <group key={s}>
          <mesh material={BROCADE} position={[s * mountW * 0.22, tenTop - 0.22, z + 0.008]}>
            <boxGeometry args={[0.045, 0.42, 0.004]} />
          </mesh>
          <mesh material={GOLD} position={[s * mountW * 0.22, tenTop - 0.415, z + 0.011]}>
            <boxGeometry args={[0.045, 0.012, 0.003]} />
          </mesh>
        </group>
      ))}
      {/* Roller at the foot, its knobs standing out past the silk. */}
      <mesh material={ROLLER} position={[0, chiBottom - 0.02, z]} rotation-z={Math.PI / 2}>
        <cylinderGeometry args={[0.025, 0.025, mountW + 0.02, 12]} />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} material={KNOB} position={[s * (mountW / 2 + 0.05), chiBottom - 0.02, z]} rotation-z={Math.PI / 2}>
          <cylinderGeometry args={[0.035, 0.03, 0.08, 12]} />
        </mesh>
      ))}
      <mesh geometry={cord} material={CORD} />

      {/* The stand: two posts on splayed feet, a top rail with lifted ends, a lower tie. */}
      {[-1, 1].map((s) => (
        <group key={s} position={[s * (mountW / 2 + 0.22), 0, -0.12]}>
          <mesh material={FRAME} position-y={postH / 2}>
            <boxGeometry args={[0.07, postH, 0.07]} />
          </mesh>
          <mesh material={FRAME} position-y={0.05}>
            <boxGeometry args={[0.1, 0.1, 0.7]} />
          </mesh>
        </group>
      ))}
      <mesh material={FRAME} position={[0, railY, -0.12]}>
        <boxGeometry args={[mountW + 0.62, 0.07, 0.08]} />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} material={FRAME} position={[s * (mountW / 2 + 0.36), railY + 0.05, -0.12]} rotation-z={-s * 0.35}>
          <boxGeometry args={[0.18, 0.05, 0.08]} />
        </mesh>
      ))}
      <mesh material={FRAME} position={[0, 0.42, -0.12]}>
        <boxGeometry args={[mountW + 0.44, 0.05, 0.05]} />
      </mesh>
      {/* The hook the cord hangs from. */}
      <mesh material={ROLLER} position={[0, railY - 0.05, -0.08]}>
        <boxGeometry args={[0.02, 0.06, 0.02]} />
      </mesh>
    </group>
  );
}
