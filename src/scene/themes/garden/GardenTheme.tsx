import { useFrame, useThree } from '@react-three/fiber';
import { Component, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useMuseum } from '../../../state/store';
import * as THREE from 'three';
import { GARDEN } from '../../../content/rooms/garden';
import { LightDoor } from '../NightTheme';
import type { ThemeProps } from '../types';
import { loadGarden, loadModelParts, tilingMap, type GardenAssets } from './assets';
import { GardenSky, MORNING } from './GardenSky';
import { DAY, MIST, setDaylight } from './daylight';
import { Ferry, FERRY, routeSamples } from './Ferry';
import { GardenWater } from './GardenWater';
import { PaintedShore } from './PaintedShore';
import { Scatter, simplified, updateScatters } from './scatter';
import { swaying, WIND } from './wind';

/**
 * Gallery III, the garden of light: Monet's pond on a summer morning. The
 * boards, the bridge and the banks are Blender's, lit there by the sun and
 * sky (a lightmap); willows, reeds, lilies and plants are lit live by the
 * same sun, so the two agree. The pond's mirror, the sky and the haze that
 * dissolves the far shore are drawn here.
 */
export function GardenTheme({ room }: ThemeProps) {
  const { def, placement } = room;
  const [assets, setAssets] = useState<GardenAssets | null>(null);
  useEffect(() => {
    let alive = true;
    loadGarden().then((a) => alive && setAssets(a), (e) => console.warn('[garden]', e));
    return () => {
      alive = false;
    };
  }, []);

  const camera = useThree((s) => s.camera);
  useEffect(() => {
    camera.layers.enable(UNMIRRORED_LAYER);
  }, [camera]);
  const sun = useRef<THREE.DirectionalLight>(null);
  const hemi = useRef<THREE.HemisphereLight>(null);
  const target = useMemo(() => new THREE.Object3D(), []);
  const eye = useMemo(() => new THREE.Vector3(), []);
  useFrame((_, delta) => {
    WIND.time += Math.min(delta, 0.1);
    // The light follows the visitor along the walk, from morning into noon.
    if (root.current) setDaylight(root.current.worldToLocal(eye.copy(camera.position)).x, MIST.clear);
    if (door.current) door.current.visible = MIST.landing;
    const s = sun.current;
    if (s) {
      s.position.set(DAY.sunDir.x * 40 + 6, DAY.sunDir.y * 40, DAY.sunDir.z * 40 - 9);
      s.color.copy(DAY.sunColor);
      s.intensity = DAY.sunStrength * Math.PI * 0.8;
    }
    const h = hemi.current;
    if (h) {
      h.color.copy(DAY.skyFill);
      h.groundColor.copy(DAY.groundFill);
      h.intensity = DAY.fill;
    }
  });
  // The scattered plants, pads and far willows are sorted for the visitor's eye just before each frame is drawn
  // (once the eye has moved for it), so nothing out of view is drawn and far copies are lighter.
  const root = useRef<THREE.Group>(null);
  const door = useRef<THREE.Group>(null);
  const scene = useThree((s) => s.scene);
  useEffect(() => {
    const prev = scene.onBeforeRender;
    scene.onBeforeRender = function (renderer, sc, cam, ...rest) {
      prev.call(this, renderer, sc, cam, ...rest);
      if (cam === camera && root.current) updateScatters(root.current, cam);
    };
    return () => {
      scene.onBeforeRender = prev;
    };
  }, [scene, camera]);

  return (
    <group ref={root} position={[placement.position[0], 0, placement.position[1]]} rotation-y={placement.rotation}>
      <GardenSky />
      <GardenWater />
      <PaintedShore />
      {assets && (
        <BuiltGuard>
          <Built assets={assets} />
        </BuiltGuard>
      )}
      <primitive object={target} position={[6, 0, -9]} />
      <directionalLight
        ref={sun}
        target={target}
        position={[MORNING.sunDir.x * 40 + 6, MORNING.sunDir.y * 40, MORNING.sunDir.z * 40 - 9]}
        color={MORNING.sunColor}
        intensity={MORNING.sunStrength * Math.PI * 0.8}
      />
      <hemisphereLight ref={hemi} args={[MORNING.skyFill, MORNING.groundFill, MORNING.fill]} />
      <Ferry rotation={placement.rotation} />
      {/* The door stands on the landing: out of sight once the mist has lifted (see Ferry). */}
      <group ref={door}>
        {def.doorways.map((d, i) => (
          <LightDoor key={i} roomId={def.id} wall={room.walls[d.wall]} offset={d.offset} width={d.width} height={d.height} look={MORNING.veil} line={false} clearFrom={2.8} dimFrom={1.1} />
        ))}
      </group>
    </group>
  );
}

/** The Blender garden: baked surfaces, willows, and everything scattered from meta.json. */
function Built({ assets }: { assets: GardenAssets }) {
  const { scene, lightMap, meta, willowLeaves, rosesMap, wisteriaMap } = assets;
  const parts = useMemo(() => {
    const baked: THREE.Mesh[] = [];
    const liveMeshes: THREE.Mesh[] = [];
    const asset = new Map<string, THREE.Mesh>();
    const gain = meta.lightmap.range * Math.PI * BAKE_GAIN;
    const planks = tilingMap('oak_veneer_01');
    const ground = tilingMap('leafy_grass');
    const iron = new THREE.MeshStandardMaterial({ color: '#3f6b45', roughness: 0.55, metalness: 0.3 });
    // Willow bark (Poly Haven), wrapped twice round each trunk, its furrows running up it.
    const barkMap = new THREE.TextureLoader().load('textures/bark_willow/diff.jpg');
    barkMap.wrapS = barkMap.wrapT = THREE.RepeatWrapping;
    barkMap.colorSpace = THREE.SRGBColorSpace;
    barkMap.repeat.set(2, 1);
    const bark = new THREE.MeshStandardMaterial({ map: barkMap, color: '#8a8070', roughness: 0.95 });
    const willow = swaying(
      new THREE.MeshStandardMaterial({ map: willowLeaves, alphaTest: 0.15, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 0.85, color: '#b8c4a2' }),
      'willow',
    );
    const roses = new THREE.MeshStandardMaterial({ map: rosesMap, alphaTest: 0.5, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 0.8 });
    const shoreMap = tilingMap('leafy_grass');
    const shore = new THREE.MeshStandardMaterial({ map: shoreMap, vertexColors: true, roughness: 0.95, color: new THREE.Color().setRGB(2.2, 2.2, 2.2) });
    calmGround(shore);
    // The painter's things: an old walnut easel and a palette of wet colours.
    const easelWood = new THREE.MeshStandardMaterial({ map: planks, color: new THREE.Color('#5c4a3a'), roughness: 0.75 });
    const palette = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4 });
    // Wisteria over the pergola: leaf sprays and hanging racemes, swaying like the willow strands.
    const wisteria = swaying(
      new THREE.MeshStandardMaterial({ map: wisteriaMap, alphaTest: 0.4, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 0.8 }),
      'willow',
    );
    const live = { willow, iron, roses, shore, easel: easelWood, palette, wisteria } as Record<string, THREE.Material>;
    // The landing at the door, its arch and roses: shown only while the mist hides them from the lawn (MIST.landing).
    const landing: THREE.Mesh[] = [];
    const bakedMats: { m: THREE.MeshBasicMaterial; gain: number }[] = [];
    scene.updateMatrixWorld(true);
    scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const role = (mesh.userData.mat as string | undefined) ?? '';
      const name = mesh.name;
      if (name.includes('lily-pad') || name.includes('lily-flower') || name.includes('reeds')) {
        asset.set(name.includes('lily-pad') ? `pad${name.slice(-1)}` : name.includes('flower') ? 'flower' : 'reeds', mesh);
        return;
      }
      const m = mesh.clone();
      m.matrix.copy(mesh.matrixWorld);
      m.matrixAutoUpdate = false;
      if (role === 'planks' || role === 'paint' || role === 'ground') {
        const weathered = mesh.userData.tone === 'weathered';
        m.material = new THREE.MeshBasicMaterial({
          map: role === 'ground' ? ground : role === 'paint' ? null : planks,
          vertexColors: role === 'ground',
          color:
            role === 'paint'
              ? new THREE.Color('#8a9e7c')
              : role === 'ground'
                ? new THREE.Color().setRGB(1.45, 1.42, 1.3)
                : weathered ? new THREE.Color().setRGB(0.66, 0.64, 0.66) : new THREE.Color().setRGB(0.82, 0.8, 0.74),
          lightMap,
          // Under the noon sun the bake runs hot: these boards are held below white, grey wood rather than blond.
          lightMapIntensity: weathered ? gain * 0.55 : gain,
        });
        if (role === 'ground') calmGround(m.material as THREE.MeshBasicMaterial);
        bakedMats.push({ m: m.material as THREE.MeshBasicMaterial, gain: (m.material as THREE.MeshBasicMaterial).lightMapIntensity });
        // (three's loader drops the ':' from node names: 'baked:boards' arrives as 'bakedboards'.)
        if (name.replace(':', '') === 'bakedboards') {
          // The boards are the landing and the old walk to the lawn; the walk is water now (the boat crosses it).
          m.geometry = keepTriangles(m.geometry, (z) => z > GARDEN.landing.z0 - 0.015);
          landing.push(m);
        } else baked.push(m);
      } else {
        m.material = live[role] ?? bark;
        if (['livearch', 'liveroses'].includes(name.replace(':', ''))) landing.push(m);
        else liveMeshes.push(m);
      }
    });
    return { baked, live: liveMeshes, landing, bakedMats, asset, willow, bark };
  }, [scene, lightMap, meta, willowLeaves, rosesMap, wisteriaMap]);

  // Far willows round the pond: copies of the three near ones, one instanced draw per part, only those in view (or in the pond's mirror).
  const far = useMemo(() => {
    const g = new THREE.Group();
    // Seen through the haze, far crowns are light, not shadow: paler and warmer, lit a little from within, as Monet lays in a far bank.
    const farLeaves = swaying(parts.willow.clone(), 'willow');
    farLeaves.color.set('#d2dfb6');
    farLeaves.emissive.set('#4a6244');
    farLeaves.emissiveIntensity = 0.5;
    for (let v = 0; v < 3; v++) {
      const src = parts.live.filter((m) => (m.userData.mat === 'willow' || m.userData.mat === 'bark') && m.name.endsWith(String(v)) && m.name.includes('willow'));
      const foot = GARDEN.willows[v].at;
      const toFoot = new THREE.Matrix4().makeTranslation(-foot[0], 0, -foot[1]);
      const matrices = [...meta.farWillows, ...SOUTH_BANK_WILLOWS]
        .filter((w, k) => k % 3 === v && (k >= meta.farWillows.length || keepFarWillow(w, k)))
        .map(([x, z, s, yaw]) => {
          // Each a little different: some taller and narrower, some broad and low.
          const tall = 0.8 + ((((x * 7.13 + z * 3.71) % 1) + 1) % 1) * 0.45;
          return new THREE.Matrix4()
            .compose(new THREE.Vector3(x, 0, z), new THREE.Quaternion().setFromAxisAngle(_up, yaw), new THREE.Vector3(s, s * tall, s))
            .multiply(toFoot);
        });
      // The whole tree's bounds for every part, so a trunk and its crown come and go together.
      const box = new THREE.Box3();
      for (const m of src) box.union(new THREE.Box3().setFromBufferAttribute(m.geometry.getAttribute('position') as THREE.BufferAttribute));
      for (const m of src) g.add(new Scatter([{ geometry: m.geometry, upTo: Infinity }], m.userData.mat === 'willow' ? farLeaves : (m.material as THREE.Material), matrices, { mirrorY: GARDEN.waterY, bounds: box.getBoundingSphere(new THREE.Sphere()) }));
    }
    return g;
  }, [parts, meta]);

  // The garden is in: the boat may bring the visitor out of the mist now.
  useEffect(() => {
    FERRY.ready = true;
    return () => {
      FERRY.ready = false;
    };
  }, []);
  const landingSet = useRef<THREE.Group>(null);
  useFrame(() => {
    if (landingSet.current) landingSet.current.visible = MIST.landing;
    // Under the mist the baked boards and banks are lit by its grey; the sun's share comes back with the sun.
    const k = 0.62 + 0.38 * MIST.sun;
    for (const { m, gain } of parts.bakedMats) m.lightMapIntensity = gain * k;
  });

  return (
    <>
      <group ref={landingSet}>
        {parts.landing.map((m) => (
          <primitive key={m.uuid} object={m} />
        ))}
      </group>
      {parts.baked.map((m) => (
        <primitive key={m.uuid} object={m} />
      ))}
      {parts.live.map((m) => (
        <primitive key={m.uuid} object={m} />
      ))}
      <primitive object={far} />
      <Lilies assets={assets} pads={parts.asset} />
      {Object.entries(meta.plants).map(([id, spots]) => (
        <Plants key={id} id={id} spots={spots} keep={PLANT_KEEP[id] ?? 1} />
      ))}
    </>
  );
}

/** The grass photo's speckle, quietened: mostly its light and shade, its colour from the banks' own broad patches (Blender vertex colours). */
function calmGround(m: THREE.Material) {
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      `#include <map_fragment>
      float lum = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
      // Most of the photo's contrast: the leaf litter's light and dark read as a lawn's soft texture, not as straw.
      diffuseColor.rgb = mix(vec3(0.42), mix(vec3(lum), diffuseColor.rgb, 0.2), 0.72) / 0.42;`,
    );
  };
  m.customProgramCacheKey = () => 'garden-ground';
}

/** Drawn by the visitor's camera but not by the pond's reflection camera. */
export const UNMIRRORED_LAYER = 9;

/** The lightmap is the only light on baked surfaces: this is its exposure against the live sun. */
const BAKE_GAIN = 1.55;

const _q = new THREE.Quaternion();
const _up = new THREE.Vector3(0, 1, 0);
function at(x: number, y: number, z: number, yaw: number, s: number) {
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), _q.setFromAxisAngle(_up, yaw), new THREE.Vector3(s, s, s));
}

/** Lily pads, water lilies and reeds, one instanced mesh each. */
function Lilies({ assets, pads }: { assets: GardenAssets; pads: Map<string, THREE.Mesh> }) {
  const { meta } = assets;
  const group = useMemo(() => {
    const g = new THREE.Group();
    const y = GARDEN.waterY + 0.006;
    // Painted pads (lilypad.png): a round, notched, mottled face, its outline soft under the multisampling.
    // Matte (Lambert): a pad's waxy sheen would catch the low sun and wash whole rafts to white.
    const padMat = revealing(new THREE.MeshLambertMaterial({ map: assets.padMap, alphaTest: 0.35, alphaToCoverage: true, side: THREE.DoubleSide }), 0);
    // Open water down the boat's way (GARDEN.ferry).
    const lane = routeSamples(0.35);
    const clearOf = (x: number, z: number, r: number) => lane.every(([lx, lz]) => (lx - x) ** 2 + (lz - z) ** 2 > r * r);
    for (let v = 0; v < 3; v++) {
      const src = pads.get(`pad${v}`);
      if (!src) continue;
      // Each pad a hair above the last, so where two overlap one lies cleanly over the other.
      const list = meta.lilies.filter((l) => l[4] === v && clearOf(l[0], l[1], 0.85)).map(([x, z, s, yaw], i) => at(x, y + (i % 9) * 0.0015 + v * 0.0004, z, yaw, s));
      // Young pads fresher, old ones bronzed at the rim: a little hue and value per pad.
      const colors = list.map((_, i) => {
        const h = Math.sin(i * 12.9898 + v * 78.233) * 43758.5453;
        const f = h - Math.floor(h);
        // Three families: fresh yellow-green, deep blue-green, and bronzed old pads.
        const g2 = Math.abs(h * 7.7) % 1;
        // Held down from the painted texture's own colour: in full sun bright pads read as plastic.
        if (g2 < 0.5) return new THREE.Color().setRGB(0.78 + 0.18 * f, 0.84 + 0.1 * f, 0.66 + 0.08 * f);
        if (g2 < 0.85) return new THREE.Color().setRGB(0.6 + 0.1 * f, 0.74 + 0.08 * f, 0.8 + 0.12 * f);
        return new THREE.Color().setRGB(0.96 + 0.12 * f, 0.8 + 0.08 * f, 0.6);
      });
      // Pads lie on the water: their mirror image would sit right under them, unseen, for a third of the pond's triangles.
      g.add(new Scatter([{ geometry: src.geometry, upTo: Infinity }], padMat, list, { layer: UNMIRRORED_LAYER, colors }));
    }
    const flower = pads.get('flower');
    if (flower) {
      const mat = revealing(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide, emissive: '#3a2a2a', emissiveIntensity: 0.25 }), 0.15);
      const flowers = meta.flowers.filter(([x, z]) => clearOf(x, z, 0.85));
      // Mostly white, some pink and rose, as Monet planted them.
      const hue = [new THREE.Color(1, 1, 1), new THREE.Color(1, 0.78, 0.84), new THREE.Color(1, 0.62, 0.72), new THREE.Color(1, 0.96, 0.82)];
      // In the noon pond pink and coral, as in the 1906 canvas.
      const noonHue = [new THREE.Color(1, 0.7, 0.76), new THREE.Color(1, 0.55, 0.52), new THREE.Color(1, 0.84, 0.88), new THREE.Color(1, 1, 1)];
      const colors = flowers.map(([x], i) => {
        const h = Math.sin(i * 7.31 + 1.7) * 43758.5453;
        const f = h - Math.floor(h);
        return (x > GARDEN.noon.light.to ? noonHue : hue)[f < 0.5 ? 0 : f < 0.72 ? 1 : f < 0.88 ? 2 : 3];
      });
      const matrices = flowers.map(([x, z, s, yaw]) => at(x, y + 0.01, z, yaw, s));
      g.add(new Scatter([{ geometry: flower.geometry, upTo: 14 }, { geometry: simplified(flower.geometry, 0.35), upTo: Infinity }], mat, matrices, { layer: UNMIRRORED_LAYER, colors }));
    }
    const reeds = pads.get('reeds');
    if (reeds) {
      const mat = swaying(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }), 'reeds');
      const spots = [...meta.reeds.filter(([x, z]) => clearOf(x, z, 0.8)), ...laneReeds()];
      g.add(new Scatter([{ geometry: reeds.geometry, upTo: Infinity }], mat, spots.map(([x, z, s, yaw]) => at(x, GARDEN.waterY + 0.05, z, yaw, s)), { mirrorY: GARDEN.waterY }));
    }
    return g;
  }, [meta, pads, assets.padMap]);
  return <primitive object={group} />;
}

/** One Poly Haven plant model, a variant instanced at each spot meta.json gives. */
function Plants({ id, spots, keep }: { id: string; spots: readonly (readonly number[])[]; keep: number }) {
  const [group, setGroup] = useState<THREE.Group | null>(null);
  useEffect(() => {
    let alive = true;
    loadModelParts(id).then(
      (variants) => {
        if (!alive) return;
        const g = new THREE.Group();
        // Spot k shows variant k mod n (as the bake's shadows do).
        variants.forEach((parts, v) => {
          const matrices = spots.filter((_, k) => k % variants.length === v && unit(k * 1.618 + id.length) < keep).map(([x, y, z, yaw, s]) => at(x, y, z, yaw, s));
          if (!matrices.length) return;
          // The whole plant's bounds for each of its parts, so a plant never shows only some of its leaves.
          const box = new THREE.Box3();
          for (const p of parts) box.union(new THREE.Box3().setFromBufferAttribute(p.geometry.getAttribute('position') as THREE.BufferAttribute));
          const bounds = box.getBoundingSphere(new THREE.Sphere());
          for (const p of parts) {
            const mat = (p.material as THREE.MeshStandardMaterial).clone();
            mat.side = THREE.DoubleSide;
            if (mat.transparent) {
              // Blended grass leaves are drawn as cut-outs, edges softened by the multisampling:
              // no back-to-front sorting, and nothing drawn a second time for the ambient occlusion's transparency pass.
              mat.transparent = false;
              mat.depthWrite = true;
              mat.alphaTest = 0.4;
              mat.alphaToCoverage = true;
            }
            // Full leaves near; past 12 m about a third of the triangles, past 28 m about a tenth.
            const levels = [
              { geometry: p.geometry, upTo: 12 },
              { geometry: simplified(p.geometry, 0.3), upTo: 28 },
              { geometry: simplified(p.geometry, 0.1, 0.05), upTo: Infinity },
            ];
            // Small plants are left out of the pond's mirror: too many triangles for too little.
            g.add(new Scatter(levels, mat, matrices, { layer: UNMIRRORED_LAYER, bounds }));
          }
        });
        setGroup(g);
      },
      (e) => console.warn(`[garden] ${id}:`, e),
    );
    return () => {
      alive = false;
    };
  }, [id, spots, keep]);
  return group ? <primitive object={group} /> : null;
}

/** A steady pseudo-random number in [0, 1) for a seed. */
function unit(seed: number) {
  const h = Math.sin(seed * 12.9898) * 43758.5453;
  return h - Math.floor(h);
}

/**
 * Fewer things, more air: the painted haze carries the distance, so only the
 * first ring of far willows is modelled (fewer than half of it), and the
 * ground cover is thinned where it was densest. The far shore beyond is
 * PaintedShore's one soft band of trees.
 */
function keepFarWillow([x, z, s]: readonly number[], k: number) {
  const near = [GARDEN.pond, GARDEN.noon.pond].some(({ cx, cz, rx, rz }) => Math.hypot((x - cx) / rx, (z - cz) / rz) < 1.4);
  // None whose strands would hang over the boat's way (a stray strand across the view in the mist reads as a fault).
  const reach = 3.6 * s + 0.8;
  const overLane = FERRY_LANE.some(([lx, lz]) => (lx - x) ** 2 + (lz - z) ** 2 < reach * reach);
  return near && !overLane && unit(k * 3.1 + 0.5) < 0.45;
}
const FERRY_LANE = routeSamples(0.5);

/**
 * With the walk gone, the visitor on the lawn looks back across open water to the bank behind the
 * landing, which the door used to fill: a few willows there, clear of the door's line, so it is
 * not a bare hill. (x, z, scale, yaw; any index works, k mod 3 picks the model.)
 */
const SOUTH_BANK_WILLOWS: number[][] = [
  [-4.2, 4.3, 1.1, 0.6],
  [3.4, 4.9, 1.2, 2.2],
  [-8.6, 3.2, 1.0, 4.1],
  [8.2, 4.4, 1.15, 5.0],
];

/** Share of each plant's spots that stay (the rest of the list is left out). */
const PLANT_KEEP: Record<string, number> = { grass_medium_02: 0.6, grass_medium_01: 0.8, shrub_03: 0.6, nettle_plant: 0.5 };

/** If building the garden from its files throws, say so on screen instead of leaving an empty pond. */
class BuiltGuard extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(e: unknown) {
    console.error('[garden] build', e);
    useMuseum.setState({ loadNotice: `光之花園建置失敗：${(e instanceof Error ? e.message : String(e)).slice(0, 120)}` });
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/** Keeps only the triangles whose centre's z passes `keep` (geometry in the room's frame). */
function keepTriangles(geometry: THREE.BufferGeometry, keep: (z: number) => boolean): THREE.BufferGeometry {
  const pos = geometry.getAttribute('position');
  const src = geometry.index ? Array.from(geometry.index.array) : Array.from({ length: pos.count }, (_, i) => i);
  const out: number[] = [];
  for (let i = 0; i < src.length; i += 3) {
    const z = (pos.getZ(src[i]) + pos.getZ(src[i + 1]) + pos.getZ(src[i + 2])) / 3;
    if (keep(z)) out.push(src[i], src[i + 1], src[i + 2]);
  }
  const g = geometry.clone();
  g.setIndex(out);
  return g;
}

/**
 * Lily pads and flowers that open one by one as the mist lifts: each copy
 * (known by where it floats) has its own moment in MIST.lilies, and grows
 * from nothing to its size over a short while after it. `late` holds a
 * material's copies back (the flowers come after their pads).
 */
function revealing<M extends THREE.Material>(material: M, late: number): M {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uReveal = { get value() { return MIST.lilies; } } as unknown as THREE.IUniform;
    // Before the sun is through, the mist's own light: a pad in shade must not read as a black hole in the water.
    shader.uniforms.uLift = { get value() { return 0.45 * (1 - MIST.sun); } } as unknown as THREE.IUniform;
    shader.fragmentShader = 'uniform float uLift;\n' + shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * uLift;',
    );
    shader.vertexShader = 'uniform float uReveal;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      #ifdef USE_INSTANCING
      float hOpen = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453);
      float at = ${late.toFixed(2)} + hOpen * ${(0.8 - late).toFixed(2)};
      transformed *= smoothstep(at, at + 0.2, uReveal);
      #endif`,
    );
  };
  material.customProgramCacheKey = () => `garden-reveal-${late}`;
  return material;
}

/** Reeds either side of the boat's first stretch, so it leaves the landing down a narrow lane of water. */
function laneReeds(): number[][] {
  const out: number[][] = [];
  const lane = routeSamples(0.3);
  const { x0, x1 } = GARDEN.ferry.lane;
  for (let i = 1; i < lane.length; i++) {
    const [x, z] = lane[i];
    if (x < x0 || x > x1 || lane[i][1] < lane[0][1] - 1.2) continue;
    const [px, pz] = lane[i - 1];
    const len = Math.hypot(x - px, z - pz) || 1;
    const nx = -(z - pz) / len;
    const nz = (x - px) / len;
    for (const side of [-1, 1]) {
      for (let k = 0; k < 2; k++) {
        const r = unit(i * 7.1 + side * 3.3 + k * 1.7);
        const off = 1.2 + r * 0.6 + k * 0.45;
        out.push([x + nx * off * side + (unit(i + k * 9.1) - 0.5) * 0.25, z + nz * off * side, 0.85 + 0.45 * unit(i * 3.7 + k), unit(i * 5.3 + side) * 6.283]);
      }
    }
  }
  return out;
}
