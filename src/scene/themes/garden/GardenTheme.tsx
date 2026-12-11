import { useFrame, useThree } from '@react-three/fiber';
import { Component, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useMuseum } from '../../../state/store';
import * as THREE from 'three';
import { GARDEN } from '../../../content/rooms/garden';
import { LightDoor } from '../NightTheme';
import type { ThemeProps } from '../types';
import { loadGarden, loadModelParts, tilingMap, type GardenAssets } from './assets';
import { GardenSky, MORNING } from './GardenSky';
import { DAY, setDaylight } from './daylight';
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
    if (root.current) setDaylight(root.current.worldToLocal(eye.copy(camera.position)).x);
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
      {def.doorways.map((door, i) => (
        <LightDoor key={i} roomId={def.id} wall={room.walls[door.wall]} offset={door.offset} width={door.width} height={door.height} look={MORNING.veil} line={false} clearFrom={2.8} />
      ))}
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
      new THREE.MeshStandardMaterial({ map: willowLeaves, alphaTest: 0.3, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 0.75, color: '#c4cba8' }),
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
    scene.updateMatrixWorld(true);
    scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const role = (mesh.userData.mat as string | undefined) ?? '';
      const name = mesh.name;
      if (name.includes('lily-pad') || name.includes('lily-flower') || name.includes('reeds') || name.includes('bamboo')) {
        asset.set(name.includes('lily-pad') ? `pad${name.slice(-1)}` : name.includes('flower') ? 'flower' : name.includes('bamboo') ? 'bamboo' : 'reeds', mesh);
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
        baked.push(m);
      } else {
        m.material = live[role] ?? bark;
        liveMeshes.push(m);
      }
    });
    return { baked, live: liveMeshes, asset, willow, bark };
  }, [scene, lightMap, meta, willowLeaves, rosesMap, wisteriaMap]);

  // Far willows round the pond: copies of the three near ones, one instanced draw per part, only those in view (or in the pond's mirror).
  const far = useMemo(() => {
    const g = new THREE.Group();
    // Seen through the haze, far crowns are light, not shadow: paler and warmer, lit a little from within, as Monet lays in a far bank.
    const farLeaves = swaying(parts.willow.clone(), 'willow');
    farLeaves.color.set('#e4ecb4');
    farLeaves.emissive.set('#56683a');
    farLeaves.emissiveIntensity = 0.55;
    for (let v = 0; v < 3; v++) {
      const src = parts.live.filter((m) => (m.userData.mat === 'willow' || m.userData.mat === 'bark') && m.name.endsWith(String(v)) && m.name.includes('willow'));
      const foot = GARDEN.willows[v].at;
      const toFoot = new THREE.Matrix4().makeTranslation(-foot[0], 0, -foot[1]);
      const matrices = meta.farWillows
        .filter((w, k) => k % 3 === v && keepFarWillow(w, k))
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

  return (
    <>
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
      diffuseColor.rgb = mix(vec3(lum), diffuseColor.rgb, 0.25) / max(0.05, 0.42);`,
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
    const padMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, side: THREE.DoubleSide });
    for (let v = 0; v < 3; v++) {
      const src = pads.get(`pad${v}`);
      if (!src) continue;
      const list = meta.lilies.filter((l) => l[4] === v).map(([x, z, s, yaw]) => at(x, y, z, yaw, s));
      // Young pads fresher, old ones bronzed at the rim: a little hue and value per pad.
      const colors = list.map((_, i) => {
        const h = Math.sin(i * 12.9898 + v * 78.233) * 43758.5453;
        const f = h - Math.floor(h);
        // Three families: fresh yellow-green, deep blue-green, and bronzed old pads.
        const g2 = Math.abs(h * 7.7) % 1;
        if (g2 < 0.5) return new THREE.Color().setRGB(0.9 + 0.35 * f, 1.0 + 0.15 * f, 0.7 + 0.1 * f);
        if (g2 < 0.85) return new THREE.Color().setRGB(0.7 + 0.15 * f, 0.85 + 0.1 * f, 0.85 + 0.15 * f);
        return new THREE.Color().setRGB(1.15 + 0.2 * f, 0.9 + 0.1 * f, 0.65);
      });
      // Pads lie on the water: their mirror image would sit right under them, unseen, for a third of the pond's triangles.
      // Past a dozen metres a pad is a few pixels across: a coarser outline there.
      g.add(new Scatter([{ geometry: src.geometry, upTo: 12 }, { geometry: simplified(src.geometry, 0.3), upTo: Infinity }], padMat, list, { layer: UNMIRRORED_LAYER, colors }));
    }
    const flower = pads.get('flower');
    if (flower) {
      const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide, emissive: '#3a2a2a', emissiveIntensity: 0.25 });
      // Mostly white, some pink and rose, as Monet planted them.
      const hue = [new THREE.Color(1, 1, 1), new THREE.Color(1, 0.78, 0.84), new THREE.Color(1, 0.62, 0.72), new THREE.Color(1, 0.96, 0.82)];
      // In the noon pond pink and coral, as in the 1906 canvas.
      const noonHue = [new THREE.Color(1, 0.7, 0.76), new THREE.Color(1, 0.55, 0.52), new THREE.Color(1, 0.84, 0.88), new THREE.Color(1, 1, 1)];
      const colors = meta.flowers.map(([x], i) => {
        const h = Math.sin(i * 7.31 + 1.7) * 43758.5453;
        const f = h - Math.floor(h);
        return (x > GARDEN.noon.light.to ? noonHue : hue)[f < 0.5 ? 0 : f < 0.72 ? 1 : f < 0.88 ? 2 : 3];
      });
      const matrices = meta.flowers.map(([x, z, s, yaw]) => at(x, y + 0.01, z, yaw, s));
      g.add(new Scatter([{ geometry: flower.geometry, upTo: 14 }, { geometry: simplified(flower.geometry, 0.35), upTo: Infinity }], mat, matrices, { layer: UNMIRRORED_LAYER, colors }));
    }
    const reeds = pads.get('reeds');
    if (reeds) {
      const mat = swaying(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }), 'reeds');
      g.add(new Scatter([{ geometry: reeds.geometry, upTo: Infinity }], mat, meta.reeds.map(([x, z, s, yaw]) => at(x, GARDEN.waterY + 0.05, z, yaw, s)), { mirrorY: GARDEN.waterY }));
    }
    const bamboo = pads.get('bamboo');
    if (bamboo && meta.bamboo) {
      const mat = swaying(new THREE.MeshStandardMaterial({ map: assets.bambooMap, alphaTest: 0.5, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 0.8, color: '#e8ecd8' }), 'reeds');
      g.add(new Scatter([{ geometry: bamboo.geometry, upTo: Infinity }], mat, meta.bamboo.map(([x, y, z, yaw, s]) => at(x, y, z, yaw, s)), { mirrorY: GARDEN.waterY }));
    }
    return g;
  }, [meta, pads, assets.bambooMap]);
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
function keepFarWillow([x, z]: readonly number[], k: number) {
  const near = [GARDEN.pond, GARDEN.noon.pond].some(({ cx, cz, rx, rz }) => Math.hypot((x - cx) / rx, (z - cz) / rz) < 1.4);
  return near && unit(k * 3.1 + 0.5) < 0.45;
}

/** Share of each plant's spots that stay (the rest of the list is left out). */
const PLANT_KEEP: Record<string, number> = { grass_medium_02: 0.45, grass_medium_01: 0.7, shrub_03: 0.6, shrub_04: 0.7, nettle_plant: 0.6 };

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
