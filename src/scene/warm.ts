import * as THREE from 'three';
import { frames } from '../lib/loads';
import { useMuseum } from '../state/store';

/**
 * Making a hidden part of the scene ready to be shown, a little at a time.
 *
 * The first time three.js draws a thing it compiles its shader, uploads its
 * textures and geometry, and fills the shadow maps it casts into: for a whole
 * gallery at once, a freeze of a second or more. Here the same work is cut
 * into slices of a few milliseconds, one per frame, drawn into a tiny target
 * nobody sees, so whatever is on screen (a corridor, mist, a sliding boat)
 * keeps moving meanwhile.
 */

/** The layer only the slice being drawn is on (the scene's own layers are 0 and the shadow layers, see Street/Courtyard). */
const WARM_LAYER = 30;
/** How long one frame's slice may run on the main thread, ms. */
const SLICE = 6;

/** `on` while an unseen draw is under way: a mirror must not draw its reflection for it. */
export const WARMING = { on: false };

const isDrawn = (o: THREE.Object3D): o is THREE.Mesh => (o as THREE.Mesh).isMesh || (o as THREE.Points).isPoints || (o as THREE.Line).isLine || (o as THREE.Sprite).isSprite;
const materialsOf = (o: THREE.Mesh) => (Array.isArray(o.material) ? o.material : [o.material]);

function texturesOf(mat: THREE.Material, out: Set<THREE.Texture>) {
  const take = (v: unknown) => {
    const t = v as THREE.Texture | null;
    if (t?.isTexture && !(t as unknown as { isRenderTargetTexture?: boolean }).isRenderTargetTexture) out.add(t);
  };
  Object.values(mat).forEach(take);
  const uniforms = (mat as THREE.ShaderMaterial).uniforms;
  if (uniforms) Object.values(uniforms).forEach((u) => take(u?.value));
}

/** Everything drawn under `root`, whether or not `root` itself is on show; parts hidden inside it are left out. */
function drawnUnder(root: THREE.Object3D): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  const visit = (o: THREE.Object3D) => {
    if (!o.visible) return;
    if (isDrawn(o)) out.push(o);
    o.children.forEach(visit);
  };
  root.children.forEach(visit);
  return out;
}

/** Runs `step` for each item, as many per frame as fit in the slice. */
async function sliced<T>(items: Iterable<T>, alive: () => boolean, step: (item: T) => void | Promise<void>) {
  let t0 = performance.now();
  for (const item of items) {
    if (!alive()) return;
    if (performance.now() - t0 > SLICE) {
      await frames(1);
      t0 = performance.now();
    }
    await step(item);
  }
}

/**
 * Prepares everything under `root` (hidden, already in `scene`). `lights` are
 * the lights that will shine once it shows; their shadow maps are filled too.
 */
export async function warm(gl: THREE.WebGLRenderer, scene: THREE.Scene, root: THREE.Object3D, lights: THREE.Light[], alive: () => boolean): Promise<void> {
  // Multisampled like the screen's own target: some drivers build a shader anew for each kind of target.
  const samples = useMuseum.getState().quality === 'high' ? 4 : 0;
  const target = new THREE.WebGLRenderTarget(32, 20, { type: THREE.HalfFloatType, samples });
  const camera = new THREE.PerspectiveCamera(60, 1.6, 0.05, 80);
  camera.position.setFromMatrixPosition(root.matrixWorld);
  camera.updateMatrixWorld();
  const intoTarget = (draw: () => void) => {
    const before = gl.getRenderTarget();
    gl.setRenderTarget(target);
    try {
      draw();
    } finally {
      gl.setRenderTarget(before);
    }
  };

  try {
    const meshes = drawnUnder(root);

    // Shaders: one of each kind of (material, geometry), handed to the driver, which compiles beside us.
    const kinds = new Map<string, THREE.Mesh>();
    for (const m of meshes) {
      const shape = `${Object.keys(m.geometry?.attributes ?? {}).join()}|${(m as unknown as THREE.InstancedMesh).isInstancedMesh ?? false}|${m.receiveShadow}`;
      for (const mat of materialsOf(m)) if (mat?.visible) kinds.set(`${mat.uuid}|${shape}`, m);
    }
    const compiling: Promise<unknown>[] = [];
    await sliced(new Set(kinds.values()), alive, (m) => intoTarget(() => {
        const undo = setStage(root);
        try {
          compiling.push(gl.compileAsync(m, camera, scene));
        } finally {
          undo();
        }
      }));
    await Promise.race([Promise.all(compiling), new Promise((r) => setTimeout(r, 15000))]);

    // Textures: each decoded off the main thread first, then uploaded.
    const textures = new Set<THREE.Texture>();
    for (const m of meshes) for (const mat of materialsOf(m)) if (mat) texturesOf(mat, textures);
    await sliced(textures, alive, async (t) => {
      const image = t.image as HTMLImageElement | undefined;
      if (typeof HTMLImageElement !== 'undefined' && image instanceof HTMLImageElement) await image.decode().catch(() => {});
      gl.initTexture(t);
    });

    // Geometry, and whatever the steps above missed: every mesh drawn once, a few at a time.
    camera.layers.set(WARM_LAYER);
    for (let i = 0, n = 8; i < meshes.length && alive(); ) {
      const t0 = performance.now();
      const batch = meshes.slice(i, i + n);
      i += batch.length;
      intoTarget(() => drawOnly(gl, scene, camera, root, batch, null));
      const took = performance.now() - t0;
      if (took < SLICE / 2) n = Math.min(64, n * 2);
      else if (took > SLICE * 1.5) n = Math.max(4, n >> 1);
      await frames(1);
    }
    // Shadow maps, one light a frame.
    for (const light of lights) {
      if (!light.castShadow || !alive()) continue;
      intoTarget(() => drawOnly(gl, scene, camera, root, meshes, light));
      await frames(1);
    }
  } finally {
    target.dispose();
  }
}

/**
 * Puts `root`'s world on stage, as it will be when it shows: its hidden ancestors shown and, if it is seen alone
 * (isolated, and not looking back through its door: ThemeEntry.seesBack), every other room hidden. The lights in the scene must be the ones it will be seen by, or its shaders would be built again.
 */
function setStage(root: THREE.Object3D): () => void {
  const undo: (() => void)[] = [];
  const set = (o: THREE.Object3D, visible: boolean) => {
    if (o.visible === visible) return;
    o.visible = visible;
    undo.push(() => (o.visible = !visible));
  };
  let own: THREE.Object3D | null = null;
  let top: THREE.Object3D = root;
  for (let o: THREE.Object3D | null = root; o; o = o.parent) {
    set(o, true);
    if (o.userData.roomVisibility) own = o;
    top = o;
  }
  if (own?.userData.alone) top.traverse((o) => o.userData.roomVisibility && o !== own && set(o, false));
  return () => undo.reverse().forEach((f) => f());
}

/** One unseen draw of `batch` alone, under the scene's full set of lights; with `shadowOf`, only into that light's shadow map. */
function drawOnly(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, root: THREE.Object3D, batch: THREE.Mesh[], shadowOf: THREE.Light | null) {
  const undo: (() => void)[] = [];
  undo.push(setStage(root));
  scene.traverseVisible((o) => {
    const light = o as THREE.Light;
    if (!light.isLight) return;
    const mask = light.layers.mask;
    light.layers.enable(WARM_LAYER);
    undo.push(() => (light.layers.mask = mask));
    const shadow = (light as THREE.SpotLight).shadow as THREE.LightShadow | undefined;
    if (!light.castShadow || !shadow) return;
    const { autoUpdate, needsUpdate } = shadow;
    shadow.autoUpdate = false;
    shadow.needsUpdate = light === shadowOf;
    undo.push(() => {
      shadow.autoUpdate = autoUpdate;
      shadow.needsUpdate = needsUpdate;
    });
  });
  for (const m of batch) {
    const { mask } = m.layers;
    const culled = m.frustumCulled;
    m.layers.enable(WARM_LAYER);
    // Filling a shadow map wants every caster in the light's view but nothing drawn to the camera's.
    m.frustumCulled = shadowOf !== null;
    undo.push(() => {
      m.layers.mask = mask;
      m.frustumCulled = culled;
    });
  }
  const at = camera.position.y;
  if (shadowOf) camera.position.y = -500;
  camera.updateMatrixWorld();
  try {
    WARMING.on = true;
    gl.render(scene, camera);
  } finally {
    WARMING.on = false;
    camera.position.y = at;
    undo.forEach((f) => f());
  }
}

/**
 * Gives back the GPU memory of everything under `root`: geometry and textures,
 * except textures something else in the scene is using. The scene keeps the
 * data they were made from, so warm() can bring it all back.
 */
export function cool(scene: THREE.Scene, root: THREE.Object3D) {
  const mine = new Set<THREE.Texture>();
  const theirs = new Set<THREE.Texture>();
  const myShapes = new Set<THREE.BufferGeometry>();
  const theirShapes = new Set<THREE.BufferGeometry>();
  const visit = (o: THREE.Object3D, inside: boolean) => {
    const under = inside || o === root;
    if (isDrawn(o)) {
      (under ? myShapes : theirShapes).add(o.geometry);
      for (const mat of materialsOf(o)) if (mat) texturesOf(mat, under ? mine : theirs);
    }
    o.children.forEach((c) => visit(c, under));
  };
  visit(scene, false);
  if (scene.environment) theirs.add(scene.environment);
  for (const t of mine) if (!theirs.has(t)) t.dispose();
  for (const g of myShapes) if (!theirShapes.has(g)) g.dispose();
}
