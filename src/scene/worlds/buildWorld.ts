import * as THREE from 'three';
import type { WorldShape } from '../../content/worlds/types';
import { painterToWorld, VISITOR_EYE, type PlacedWorld } from '../../world/paintingWorlds';
import { painterCamera, painterViewProjection } from './painterCamera';
import { painterDepthMaterial, projectedMaterial, type SharedWorldUniforms } from './projectedMaterial';

export interface WorldTextures {
  paint: THREE.Texture;
  plate: THREE.Texture;
  figure: THREE.Texture;
  /** Alpha of the figure, small, for shaping the relief. */
  figureAlpha: { data: Uint8ClampedArray; width: number; height: number };
}

export interface BuiltWorld {
  group: THREE.Group;
  /** Review hook: the painter-depth stored where a painter-frame point projects, and that point's own depth. */
  probe(gl: THREE.WebGLRenderer, p: [number, number, number]): { stored: number; own: number; uv: [number, number] };
  shared: SharedWorldUniforms;
  /** Renders the painter's depth map; call once the world is on the GPU. */
  renderDepth(gl: THREE.WebGLRenderer): void;
  dispose(): void;
}

const DEPTH_SIZE = 2048;

/**
 * Builds a painted world from its data: every shape as a mesh wearing the
 * projected painting, the figures as relief cards, and the painter's depth map
 * that tells the material what the painter could and could not see.
 */
export function buildPaintedWorld(w: PlacedWorld, tex: WorldTextures): BuiltWorld {
  const cam = painterCamera(w);
  const depthTarget = new THREE.WebGLRenderTarget(DEPTH_SIZE, DEPTH_SIZE, {
    type: THREE.HalfFloatType,
    format: THREE.RGBAFormat,
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
    depthBuffer: true,
  });
  const shared: SharedWorldUniforms = {
    uDepth: { value: depthTarget.texture },
    uViewProj: { value: painterViewProjection(cam) },
    uReveal: { value: 1 },
    uTime: { value: 0 },
    uWash: { value: tex.plate },
    uEye: { value: cam.position.clone() },
  };

  const group = new THREE.Group();
  group.name = `painted-world:${w.def.id}`;
  const depthScene = new THREE.Scene();
  const disposables: { dispose(): void }[] = [depthTarget];

  const add = (geometry: THREE.BufferGeometry, skin: 'paint' | 'plate', side: THREE.Side, position: THREE.Vector3, rotationY = 0, occludes = true) => {
    const material = projectedMaterial(skin === 'plate' ? tex.plate : tex.paint, shared, { side });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.copy(position);
    mesh.rotation.y = rotationY;
    group.add(mesh);
    disposables.push(geometry, material);
    if (!occludes) return;
    const depthMaterial = painterDepthMaterial(side);
    const ghost = new THREE.Mesh(geometry, depthMaterial);
    ghost.position.copy(position);
    ghost.rotation.y = rotationY;
    depthScene.add(ghost);
    disposables.push(depthMaterial);
  };

  for (const shape of w.def.shapes) addShape(shape);

  function addShape(shape: WorldShape) {
    if (shape.kind === 'room') {
      const size = shape.max.map((v, i) => v - shape.min[i]) as [number, number, number];
      const centre = shape.max.map((v, i) => (v + shape.min[i]) / 2) as [number, number, number];
      add(new THREE.BoxGeometry(...size), shape.skin, THREE.BackSide, new THREE.Vector3(...painterToWorld(w, centre)));
    } else if (shape.kind === 'box') {
      add(new THREE.BoxGeometry(...shape.size), shape.skin, THREE.FrontSide, new THREE.Vector3(...painterToWorld(w, shape.center)), -(shape.yaw ?? 0), shape.occludes);
    } else {
      // Rounded like a loaf, a bowl's rim or a jug's belly rather than a tin can.
      const r = shape.radius;
      const h = shape.height;
      const profile = [
        [0, -h / 2], [r * 0.92, -h / 2], [r, -h * 0.3], [r * 0.97, h * 0.1], [r * 0.85, h * 0.32], [r * 0.6, h * 0.46], [0, h / 2 + 0.002],
      ].map(([x, y]) => new THREE.Vector2(x, y));
      const geometry = new THREE.LatheGeometry(profile, 40);
      const [x, y, z] = shape.base;
      add(geometry, shape.skin, THREE.FrontSide, new THREE.Vector3(...painterToWorld(w, [x, y + shape.height / 2, z])), 0, shape.occludes);
    }
  }

  // Figures: a card at their depth, filling the painter's view at that distance,
  // bulged toward the painter along the painter's own rays so that from the
  // painter's eye nothing moves, and from a step aside the figure has body.
  for (const fig of w.def.figures) {
    const geometry = figureCard(w, fig.depth, fig.relief, tex.figureAlpha);
    const material = projectedMaterial(tex.figure, shared, { figure: true, side: THREE.DoubleSide, occluded: false });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.renderOrder = 1;
    group.add(mesh);
    disposables.push(geometry, material);
  }

  if (w.def.stream) group.add(milkStream(w, disposables));

  let depthDone = false;
  return {
    group,
    shared,
    probe(gl, p) {
      const v = new THREE.Vector4(...painterToWorld(w, p), 1).applyMatrix4(shared.uViewProj.value);
      const uv: [number, number] = [(v.x / v.w) * 0.5 + 0.5, (v.y / v.w) * 0.5 + 0.5];
      const out = new Uint16Array(4);
      gl.readRenderTargetPixels(depthTarget, Math.floor(uv[0] * DEPTH_SIZE), Math.floor(uv[1] * DEPTH_SIZE), 1, 1, out);
      return { stored: THREE.DataUtils.fromHalfFloat(out[0]), own: v.w, uv };
    },
    renderDepth(gl) {
      if (depthDone) return;
      depthDone = true;
      const previous = gl.getRenderTarget();
      const clear = gl.getClearColor(new THREE.Color()).clone();
      const alpha = gl.getClearAlpha();
      gl.setRenderTarget(depthTarget);
      // Cleared to 0, which the material reads as "nothing there": seen.
      gl.setClearColor('#000000', 0);
      gl.clear();
      gl.render(depthScene, cam);
      gl.setRenderTarget(previous);
      gl.setClearColor(clear, alpha);
    },
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}

/** The painter's rays at a given depth form a rectangle; this is that rectangle as a relief. */
function figureCard(w: PlacedWorld, depth: number, relief: number, alpha: WorldTextures['figureAlpha']): THREE.BufferGeometry {
  const { imagePx, principalPx, focalPx } = w.def.camera;
  const [W, H] = imagePx;
  const [cx, cy] = principalPx;
  const SEG_X = 96;
  const SEG_Y = 108;
  const geometry = new THREE.PlaneGeometry(1, 1, SEG_X, SEG_Y);
  const pos = geometry.attributes.position as THREE.BufferAttribute;
  const eye = new THREE.Vector3(w.eye[0], VISITOR_EYE, w.eye[1]);
  const p = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i) + 0.5; // 0..1 across the image
    const v = pos.getY(i) + 0.5; // 0..1 up the image
    const px = u * W;
    const py = (1 - v) * H;
    // How far inside the figure this point is (soft alpha), for the bulge.
    const ax = Math.min(alpha.width - 1, Math.max(0, Math.round(u * (alpha.width - 1))));
    const ay = Math.min(alpha.height - 1, Math.max(0, Math.round((1 - v) * (alpha.height - 1))));
    const inside = alpha.data[ay * alpha.width + ax] / 255;
    const d = depth - relief * Math.sqrt(inside);
    p.set(((px - cx) / focalPx) * d, ((cy - py) / focalPx) * d, -d).add(eye);
    pos.setXYZ(i, p.x, p.y, p.z);
  }
  geometry.computeVertexNormals();
  return geometry;
}

/** The thin stream of milk, flowing: a narrow ribbon with moving streaks. */
function milkStream(w: PlacedWorld, disposables: { dispose(): void }[]): THREE.Mesh {
  const s = w.def.stream!;
  const from = new THREE.Vector3(...painterToWorld(w, s.from));
  const to = new THREE.Vector3(...painterToWorld(w, s.to));
  const length = from.distanceTo(to);
  const geometry = new THREE.PlaneGeometry(s.width, length, 1, 12);
  const material = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(s.color) } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      uniform float uTime;
      void main() {
        vUv = uv;
        vec3 p = position;
        p.x += sin(uv.y * 9.0 + uTime * 7.0) * 0.0015 * (1.0 - uv.y);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform float uTime;
      uniform vec3 uColor;
      void main() {
        float edge = 1.0 - min(1.0, (vUv.x - 0.5) * (vUv.x - 0.5) * 4.0);
        float streak = 0.85 + 0.15 * sin(vUv.y * 80.0 + uTime * 30.0);
        gl_FragColor = vec4(uColor * streak, edge * 0.95);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.copy(from).lerp(to, 0.5);
  // Stand the ribbon along the stream, turned to face the painter.
  const dir = to.clone().sub(from).normalize();
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir);
  mesh.renderOrder = 2;
  mesh.onBeforeRender = () => {
    material.uniforms.uTime.value = performance.now() / 1000;
  };
  disposables.push(geometry, material);
  return mesh;
}
