import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { HARBOUR } from '../../../content/rooms/harbour';
import { garden } from '../../../content/rooms/garden';
import { tilingMap } from '../garden/assets';
import { WIND } from '../garden/wind';
import { introTexture } from '../../Passage';
import type { ThemeProps } from '../types';
import { AIR, airMaterial, mistMaterial, MIRROR_LAYER } from './air';
import { loadHarbour, type HarbourAssets } from './assets';
import { buildBoat, buildLantern } from './boat';
import { buildHarbourWater } from './water';

/**
 * The harbour at dawn, outside the lobby's west door: always built, part of
 * the museum's own world, and drawn only while its door is in view. (The
 * boat that carries the visitor is Ferry's: it goes on into the garden.)
 */
export function Harbour({ room }: ThemeProps) {
  const { placement } = room;
  const [assets, setAssets] = useState<HarbourAssets | null>(null);
  useEffect(() => {
    let alive = true;
    loadHarbour().then((a) => alive && setAssets(a), (e) => console.warn('[harbour]', e));
    return () => {
      alive = false;
    };
  }, []);
  const root = useRef<THREE.Group>(null);
  const inView = useDoorInView();
  useFrame(({ camera }, dt) => {
    const step = Math.min(dt, 0.1);
    WIND.time += step;
    AIR.uTime.value += step;
    if (root.current) root.current.visible = inView(camera);
  });
  return (
    <group position={[placement.position[0], 0, placement.position[1]]} rotation-y={placement.rotation}>
      <group ref={root}>
        <Surroundings />
        {assets && <Built assets={assets} />}
      </group>
    </group>
  );
}

/** Whether anything of the harbour can be seen: the visitor is out there, or its door is in their view. */
function useDoorInView() {
  return useMemo(() => {
    const pv = new THREE.Matrix4();
    const frustum = new THREE.Frustum();
    const c = new THREE.Vector4();
    const { width, height } = HARBOUR.door;
    // The opening, with room round it for the turn of a head within one frame.
    const box = new THREE.Box3();
    return (camera: THREE.Camera) => {
      const o = AIR.uOut.value;
      if (o.x * camera.position.x + o.z * camera.position.z + o.w > -1.2) return true;
      if (box.isEmpty()) {
        c.copy(o);
        const at = new THREE.Vector3(-c.x * c.w, 0, -c.z * c.w);
        box.setFromCenterAndSize(at.setY(height / 2), new THREE.Vector3(width + 1.6, height + 1.6, width + 1.6));
      }
      camera.updateMatrixWorld();
      pv.multiplyMatrices((camera as THREE.PerspectiveCamera).projectionMatrix, camera.matrixWorldInverse);
      return frustum.setFromProjectionMatrix(pv).intersectsBox(box);
    };
  }, []);
}

/** Everything drawn in code: sky, water, drifting mist, the far bank, the mist and light at the door. */
function Surroundings() {
  const { camera } = useThree();
  const parts = useMemo(() => {
    // The sky is the mist itself, seen to no end; the sun a soft disc in it. None of it on the lobby's side of the wall.
    const sky = mistMaterial('1.0', THREE.BackSide);
    sky.transparent = false;
    sky.fragmentShader = sky.fragmentShader
      .replace('float depth = airDepth(vAirW);', 'if (airOut(vAirW) < -0.5) discard;')
      .replace(
        '#include <colorspace_fragment>',
        `vec3 sd = normalize(vAirW - cameraPosition);
        float disc = smoothstep(0.99972, 0.99988, dot(sd, uSunDir) + 0.00006 * airNoise(sd.yz * 160.0));
        gl_FragColor.rgb = mix(gl_FragColor.rgb, uGlow * vec3(1.35, 1.1, 1.0) + vec3(0.04, 0.02, 0.0), disc * min(1.0, uGlow.r * 1.2));
        #include <colorspace_fragment>`,
      );
    const dome = new THREE.Mesh(new THREE.SphereGeometry(58, 48, 24), sky);
    dome.renderOrder = -10;
    dome.frustumCulled = false;
    dome.layers.enable(MIRROR_LAYER);

    // Behind the wall and over it, nothing but mist: the lobby's dome never stands up over the cornice.
    const back = mistMaterial('1.0', THREE.FrontSide);
    back.transparent = false;
    back.depthWrite = true;
    const cap = new THREE.Group();
    const { half, height } = HARBOUR.wall;
    for (const [w, h, x, y] of [
      [140, 50, 0, height - 0.3 + 25],
      [60, height + 3, -half - 29.8, height / 2 - 1.5],
      [60, height + 3, half + 29.8, height / 2 - 1.5],
    ]) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), back);
      p.position.set(x, y, 0.02);
      p.rotation.y = Math.PI;
      p.layers.enable(MIRROR_LAYER);
      cap.add(p);
    }

    // Looking back in from out on the water, the lit lobby sinks into the mist as the wall round it does.
    const doorMist = new THREE.Mesh(
      new THREE.PlaneGeometry(HARBOUR.door.width, HARBOUR.door.height),
      mistMaterial('(1.0 - exp(-depth)) * step(0.02, airOut(cameraPosition))'),
    );
    doorMist.position.set(0, HARBOUR.door.height / 2, 0.03);
    doorMist.renderOrder = 4;

    // Sheets of mist drifting on the water, one behind another.
    const sheets = [
      [-3, -13.6, 26, 1.5, 0.34],
      [4, -16.9, 32, 2.0, 0.42],
      [-6, -21.4, 40, 2.6, 0.5],
      [3, -27.4, 54, 3.4, 0.55],
    ].map(([x, z, w, h, a], i) => {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(w, h),
        mistMaterial(
          `${a.toFixed(2)} * (0.55 + 0.9 * airNoise(vUv * vec2(6.0, 1.6) + vec2(uTime * ${(0.025 + 0.008 * i).toFixed(3)}, ${i}.7)))
          * smoothstep(1.0, 0.2, vUv.y + 0.7 * (airNoise(vUv * vec2(11.0, 2.0) - vec2(uTime * 0.03, ${i}.0)) - 0.5))
          * smoothstep(1.0, 0.55, vUv.y) * smoothstep(0.0, 0.3, vUv.y) * smoothstep(0.0, 0.2, vUv.x) * smoothstep(1.0, 0.8, vUv.x)
          * smoothstep(0.8, 3.5, distance(vAirW, cameraPosition))`,
        ),
      );
      m.position.set(x, HARBOUR.waterY + h / 2 - 0.02, z);
      m.renderOrder = 5 - i;
      return m;
    });

    // The far side: poplars, brushed in thin, their feet in the water.
    const far = new THREE.Group();
    const farTex = poplars();
    for (const [x, z, w, h, flip, tone] of [
      [-9, -36, 30, 13, 1, 0.85],
      [15, -42, 34, 15, -1, 1.0],
    ]) {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(w, h),
        airMaterial({ map: farTex, color: new THREE.Color().setRGB(0.12 * tone, 0.16 * tone, 0.2 * tone), unlit: true, transparent: true, depthWrite: false }),
      );
      m.scale.x = flip;
      m.material.side = THREE.DoubleSide;
      m.position.set(x, HARBOUR.waterY + h / 2 - 0.05, z);
      m.renderOrder = -5;
      m.layers.enable(MIRROR_LAYER);
      far.add(m);
    }

    // Dawn on the lobby's floor inside the door.
    const spill = new THREE.Mesh(
      new THREE.PlaneGeometry(4.6, 4.4),
      new THREE.ShaderMaterial({
        uniforms: { uMist: AIR.uMist },
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `uniform vec3 uMist; varying vec2 vUv;
          void main() {
            float along = 1.0 - vUv.y;
            float half_ = mix(0.27, 0.46, along);
            float side = smoothstep(half_ + 0.02 + 0.10 * along, half_ - 0.06 - 0.12 * along, abs(vUv.x - 0.5));
            gl_FragColor = vec4(uMist * vec3(0.95, 1.0, 1.08) * side * pow(1.0 - along, 1.7) * 0.34, 1.0);
          }`,
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      }),
    );
    spill.rotation.x = -Math.PI / 2;
    spill.position.set(0, 0.012, HARBOUR.door.depth + 2.2);
    for (const m of [dome, doorMist, spill, ...cap.children, ...sheets, ...far.children]) m.userData.bake = 'skip';
    return { dome, cap, doorMist, sheets, far, spill, water: buildHarbourWater() };
  }, []);
  useEffect(() => () => parts.water.dispose(), [parts]);
  useFrame(() => {
    // The dome goes out with the boat; seen from indoors it stays put.
    const o = AIR.uOut.value;
    const out = o.x * camera.position.x + o.z * camera.position.z + o.w;
    parts.dome.position.set(0, 0, -Math.max(0, out));
  });
  return (
    <>
      <primitive object={parts.dome} />
      <primitive object={parts.cap} />
      <primitive object={parts.water} />
      <primitive object={parts.far} />
      {parts.sheets.map((m) => (
        <primitive key={m.uuid} object={m} />
      ))}
      <primitive object={parts.doorMist} />
      <primitive object={parts.spill} />
    </>
  );
}

const _q = new THREE.Quaternion();
const _up = new THREE.Vector3(0, 1, 0);
const at = (x: number, y: number, z: number, yaw: number, s: number) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), _q.setFromAxisAngle(_up, yaw), new THREE.Vector3(s, s, s));
const unit = (seed: number) => {
  const h = Math.sin(seed * 12.9898) * 43758.5453;
  return h - Math.floor(h);
};

/** The Blender harbour, and the plants set about it. */
function Built({ assets }: { assets: HarbourAssets }) {
  const group = useMemo(() => {
    const g = new THREE.Group();
    const { meshes, lightMap } = assets;
    const lightMapIntensity = assets.range * Math.PI;
    const map = (id: string, repeat = 1) => {
      if (repeat === 1) return tilingMap(id);
      // (Its own load: a copy made before the shared one's picture is in would never get it.)
      const t = new THREE.TextureLoader().load(`textures/${id}/diff.jpg`);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 8;
      t.repeat.set(repeat, repeat);
      return t;
    };
    const baked = { lightMap, lightMapIntensity };
    const wet = HARBOUR.waterY;
    const materials: Record<string, THREE.Material> = {
      planks: airMaterial({ map: map('weathered_planks'), color: new THREE.Color().setRGB(3.4, 3.35, 3.3), wetBelow: wet, gloss: 0.12, ...baked }),
      stone: airMaterial({ map: map('white_plaster_02', 0.7), color: new THREE.Color('#d6cebd').multiplyScalar(2.9), calm: { keep: 0.5, mean: 0.24 }, wetBelow: wet, ...baked }),
      wall: airMaterial({ map: map('white_plaster_02', 0.42), color: new THREE.Color('#e0d5bf').multiplyScalar(2.7), calm: { keep: 0.5, mean: 0.24 }, ...baked }),
      rope: airMaterial({ color: '#b49a70', ...baked }),
      ground: airMaterial({ map: map('leafy_grass'), vertexColors: true, calm: { keep: 0.8, mean: 0.26 }, color: new THREE.Color().setRGB(14, 11.5, 11), ...baked }),
      iron: airMaterial({ color: '#33483d', gloss: 0.25 }),
      roses: airMaterial({ map: assets.roses, alphaTest: 0.4, alphaToCoverage: true, side: THREE.DoubleSide, leaf: true, sway: 'roses', color: new THREE.Color().setRGB(1.9, 1.85, 1.7) }),
      willow: airMaterial({ map: assets.willow, alphaTest: 0.15, alphaToCoverage: true, side: THREE.DoubleSide, leaf: true, sway: 'willow', lost: [3.5, 8.5], color: new THREE.Color().setRGB(0.92, 1.05, 0.95) }),
      bark: airMaterial({ map: map('bark_willow'), color: '#8d8578' }),
    };
    const add = (m: THREE.Mesh) => {
      m.layers.enable(MIRROR_LAYER);
      m.userData.bake = 'skip';
      g.add(m);
      return m;
    };
    for (const [name, src] of meshes) {
      if (name.startsWith('plant')) continue;
      add(new THREE.Mesh(src.geometry, materials[src.userData.mat as string]));
    }
    for (const w of HARBOUR.willows) {
      for (const [part, mat] of [['willow', 'willow'], ['trunk', 'bark']]) {
        const src = meshes.get(`plant${part}-${w.tree}`);
        if (!src) continue;
        const m = add(new THREE.Mesh(src.geometry, materials[mat]));
        m.position.set(w.at[0], HARBOUR.waterY + 0.25, w.at[1]);
        m.rotation.y = w.yaw;
        m.scale.setScalar(w.scale);
      }
    }
    const scatter = (name: string, material: THREE.Material, matrices: THREE.Matrix4[], tint?: (i: number) => THREE.Color) => {
      const src = meshes.get(name);
      if (!src) return;
      const m = new THREE.InstancedMesh(src.geometry, material, matrices.length);
      matrices.forEach((x, i) => {
        m.setMatrixAt(i, x);
        if (tint) m.setColorAt(i, tint(i));
      });
      m.frustumCulled = false;
      add(m as unknown as THREE.Mesh);
    };
    scatter('plantreeds', airMaterial({ vertexColors: true, side: THREE.DoubleSide, sway: 'reeds', leaf: true, color: new THREE.Color().setRGB(1.25, 1.2, 1.15) }), reedSpots());
    // Longer grass left standing by the path, round the bushes and the wall's foot.
    scatter('plantreeds', airMaterial({ vertexColors: true, side: THREE.DoubleSide, sway: 'reeds', leaf: true, color: new THREE.Color().setRGB(1.5, 1.35, 1.2) }), tufts());
    const pads = padSpots();
    scatter('plantpad', airMaterial({ map: assets.pad, alphaTest: 0.35, alphaToCoverage: true, side: THREE.DoubleSide, gloss: 0.1 }), pads, (i) => new THREE.Color().setRGB(0.85 + 0.4 * unit(i * 3.3), 0.95 + 0.2 * unit(i * 5.1), 0.75 + 0.35 * unit(i * 7.7)));
    scatter('plantflower', airMaterial({ vertexColors: true, side: THREE.DoubleSide, leaf: true }), pads.filter((_, i) => i % 11 === 4).map((m) => new THREE.Matrix4().makeTranslation(new THREE.Vector3().setFromMatrixPosition(m)).multiply(at(0.05, 0.02, 0, 1, 1.15))));

    // The lamp at the corner, still lit, and its bracket.
    const [lx, lz] = HARBOUR.lamp;
    const bracket = add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(lx, 1.36, lz), new THREE.Vector3(lx + 0.12, 1.5, lz), new THREE.Vector3(lx + 0.27, 1.5, lz), new THREE.Vector3(lx + 0.33, 1.44, lz)]), 16, 0.011, 6), materials.iron));
    bracket.name = 'lamp-bracket';
    const lantern = buildLantern();
    lantern.scale.setScalar(1.35);
    lantern.position.set(lx + 0.33, 1.44, lz);
    lantern.traverse((o) => o.layers.enable(MIRROR_LAYER));
    g.add(lantern);
    // Its halo in the mist, and its light on the post and boards beneath.
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTexture(), color: new THREE.Color('#ffb066').multiplyScalar(0.55), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
    halo.scale.setScalar(1.5);
    halo.position.set(lx + 0.33, 1.16, lz);
    halo.layers.enable(MIRROR_LAYER);
    g.add(halo);

    // Another boat out on the water, half gone in the mist.
    const other = buildBoat();
    other.position.set(-4.4, HARBOUR.waterY, -22);
    other.rotation.y = 0.5;
    other.traverse((o) => o.layers.enable(MIRROR_LAYER));
    g.add(other);
    return g;
  }, [assets]);
  return (
    <>
      <primitive object={group} />
      <NoticeBoard />
    </>
  );
}

/** Reeds and flag irises: round the edges of the lawn and the banks. */
function reedSpots(): THREE.Matrix4[] {
  const out: THREE.Matrix4[] = [];
  const put = (x: number, z: number, i: number, s = 1) => {
    // Never in the boat's way.
    if (HARBOUR.route.some(([rx, rz]) => Math.hypot(rx - x, rz - z) < 1.7) || (z < -15.4 && Math.abs(x - 3.6) < 1.6)) return;
    out.push(at(x, HARBOUR.waterY + 0.03, z, unit(i * 5.3) * 6.283, s * (0.75 + 0.5 * unit(i * 1.9))));
  };
  let i = 1;
  for (const bank of [...HARBOUR.banks, HARBOUR.lawn])
    bank.forEach(([ax, az], k) => {
      // (Not along the lawn's back, at the wall, nor under the quay.)
      if (bank === HARBOUR.lawn && (k === bank.length - 1 || Math.abs(ax) < 4 && az < -7)) return;
      const [bx, bz] = bank[(k + 1) % bank.length];
      const n = Math.round(Math.hypot(bx - ax, bz - az) / 0.42);
      for (let j = 0; j < n; j++, i++) {
        if (unit(i * 9.1) < 0.28) continue;
        const t = j / n;
        put(ax + (bx - ax) * t + (unit(i * 3.3) - 0.5) * 0.7, az + (bz - az) * t + (unit(i * 6.1) - 0.5) * 0.7, i, 1.05);
      }
    });
  return out;
}

/** Tufts of grass, small copies of the reeds: in drifts along the path's edges and here and there on the lawn. */
function tufts(): THREE.Matrix4[] {
  const out: THREE.Matrix4[] = [];
  const { path, treads } = HARBOUR;
  for (let i = 0; i < 230; i++) {
    const side = i % 2 ? 1 : -1;
    const near = i < 130;
    const x = side * (near ? path.half - 0.02 + 0.35 * unit(i * 3.7) ** 2 : 1.7 + 5 * unit(i * 3.7));
    const z = near ? path.z1 - 0.1 - 5.8 * unit(i * 5.9) : -0.35 - 5.6 * unit(i * 5.9);
    if (Math.sin(z * 2.6 + side * 1.3) + unit(i * 8.1) < 0.1) continue;
    if (Math.abs(x) < treads[0].half + 0.1 && z > path.z1 - 0.05) continue;
    out.push(at(x, HARBOUR.quayY - 0.03, z, unit(i * 1.3) * 6.283, 0.14 + 0.14 * unit(i * 2.3)));
  }
  return out;
}

/** A few drifts of lily pads: the garden's first word. */
function padSpots(): THREE.Matrix4[] {
  const out: THREE.Matrix4[] = [];
  const drifts = [
    [-3.0, -12.8, 1.9, 0.42, 70],
    [-1.2, -16.2, 2.4, 0.4, 64],
    [6.0, -11.6, 1.6, 0.5, 60],
    [-3.4, -19.4, 3.4, 0.5, 60],
  ];
  let i = 0;
  for (const [cx, cz, rx, rz, n] of drifts)
    for (let k = 0; k < n; k++, i++) {
      const a = unit(i * 1.7) * 6.283;
      const r = Math.sqrt(unit(i * 2.9));
      const x = cx + Math.cos(a) * r * rx;
      const z = cz + Math.sin(a) * r * rz;
      if (HARBOUR.route.some(([rx0, rz0]) => Math.hypot(rx0 - x, rz0 - z) < 1.5)) continue;
      out.push(at(x, HARBOUR.waterY + 0.006 + (i % 9) * 0.0012, z, unit(i * 4.1) * 6.283, 0.1 + 0.15 * unit(i * 8.3) ** 1.5));
    }
  return out;
}

/** The gallery's name and introduction on a painter's board, standing against the wall by the steps. */
function NoticeBoard() {
  const parts = useMemo(() => {
    const wood = airMaterial({ map: tilingMap('oak_veneer_01'), color: '#6b523c' });
    const board = airMaterial({ color: '#22302e' });
    const text = introTexture(garden.name.zh, garden.subtitle.zh, garden.intro);
    return { wood, board, text: airMaterial({ map: text, transparent: true, unlit: true, color: new THREE.Color().setRGB(0.62, 0.64, 0.64) }) };
  }, []);
  const w = 1.16;
  const h = w * 0.62;
  return (
    // Beside the steps on the left, turned to whoever comes down them.
    <group position={[-2.5, HARBOUR.quayY, -2.1]} rotation-y={0.72}>
      <group position-y={1.0} rotation-x={-0.12}>
        <mesh material={parts.board}>
          <boxGeometry args={[w + 0.06, h + 0.06, 0.02]} />
        </mesh>
        <mesh material={parts.text} position-z={0.012}>
          <planeGeometry args={[w, h]} />
        </mesh>
        {[
          [0, h / 2 + 0.045, w + 0.14, 0.035],
          [0, -h / 2 - 0.045, w + 0.14, 0.05],
          [-w / 2 - 0.045, 0, 0.035, h + 0.1],
          [w / 2 + 0.045, 0, 0.035, h + 0.1],
        ].map(([x, y, sw, sh], i) => (
          <mesh key={i} position={[x, y, 0.004]} material={parts.wood}>
            <boxGeometry args={[sw, sh, 0.04]} />
          </mesh>
        ))}
      </group>
      {[-0.42, 0.42].map((x) => (
        <mesh key={x} position={[x, 0.72, -0.03]} rotation-x={-0.12} material={parts.wood}>
          <boxGeometry args={[0.04, 1.5, 0.03]} />
        </mesh>
      ))}
      <mesh position={[0, 0.66, -0.34]} rotation-x={0.3} material={parts.wood}>
        <boxGeometry args={[0.035, 1.42, 0.025]} />
      </mesh>
    </group>
  );
}

/** A soft round glow. */
function haloTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,255,255,0.8)');
  r.addColorStop(0.12, 'rgba(255,255,255,0.3)');
  r.addColorStop(0.4, 'rgba(255,255,255,0.07)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

/** The far bank: a few tall poplars of uneven height in a loose group, low bushes; white on clear. */
function poplars() {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 448;
  const g = c.getContext('2d')!;
  let seed = 3;
  const rnd = () => unit(++seed * 1.37);
  const dab = (x: number, y: number, w: number, h: number, a: number) => {
    g.fillStyle = `rgba(255,255,255,${a})`;
    g.beginPath();
    g.ellipse(x, y, w, h, (rnd() - 0.5) * 0.7, 0, 6.283);
    g.fill();
  };
  const base = 440;
  for (let x = 40; x < 984; x += 7) {
    const k = Math.min(1, Math.min(x - 40, 984 - x) / 200);
    const h = (16 + 26 * Math.abs(Math.sin(x * 0.011) * Math.sin(x * 0.027 + 1))) * k;
    dab(x, base - h * 0.4, 11, h * 0.62, 0.5);
  }
  for (const [x, h, w] of [
    [210, 300, 22],
    [262, 372, 26],
    [318, 336, 23],
    [402, 250, 21],
    [640, 400, 27],
    [700, 318, 22],
  ])
    for (let k = 0; k < 170; k++) {
      const t = rnd();
      const taper = Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.88)) ** 0.7;
      dab(x + (rnd() - 0.5) * 2 * w * taper, base - h * (0.08 + 0.92 * t), 5 + 4 * rnd(), 9 + 9 * rnd(), 0.34);
    }
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 4;
  return t;
}
