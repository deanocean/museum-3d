import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useMuseum } from '../../state/store';
import { roomToPainted, type Portal } from '../../world/portals';
import { useBuiltWorld, WINDOW_REVEAL } from './PaintingWorlds';

const NEAR = 0.01;
const FAR = 30;
/** Texture height of the live view through the window, pixels. */
const VIEW_PX = 1400;

const scratch = {
  a: new THREE.Vector3(),
  b: new THREE.Vector3(),
  c: new THREE.Vector3(),
  r: new THREE.Vector3(),
  u: new THREE.Vector3(0, 1, 0),
  n: new THREE.Vector3(),
};

/**
 * The material of a painting that is a window: it shows its painted world
 * live, drawn from the point that corresponds to the visitor's eye, through a
 * frustum cut to the window's edges (an off-axis "portal" view). From the
 * painter's spot it is the painting exactly; elsewhere the world behind shows
 * its depth. Until the world has loaded it shows the painting's image.
 */
export function usePortalMaterial(portal: Portal, width: number, height: number, fallback: THREE.Texture): THREE.ShaderMaterial {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const built = useBuiltWorld(portal.world.def.id);
  const target = useMemo(
    () => new THREE.WebGLRenderTarget(Math.round((VIEW_PX * width) / height), VIEW_PX, { type: THREE.HalfFloatType, samples: 4 }),
    [width, height],
  );
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: { uLive: { value: null }, uPicture: { value: null }, uLiveAmount: { value: 0 } },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
        `,
        fragmentShader: /* glsl */ `
          uniform sampler2D uLive;
          uniform sampler2D uPicture;
          uniform float uLiveAmount;
          varying vec2 vUv;
          void main() {
            vec3 picture = texture2D(uPicture, vUv).rgb;
            vec3 live = uLiveAmount > 0.001 ? texture2D(uLive, vUv).rgb : picture;
            gl_FragColor = vec4(mix(picture, live, uLiveAmount), 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }
        `,
        toneMapped: true,
      }),
    [],
  );
  useEffect(
    () => () => {
      target.dispose();
      material.dispose();
    },
    [target, material],
  );
  useEffect(() => {
    material.uniforms.uLive.value = target.texture;
    material.uniforms.uPicture.value = fallback;
    if (!built) material.uniforms.uLiveAmount.value = 0;
  }, [material, built, target, fallback]);

  const view = useMemo(() => new THREE.PerspectiveCamera(), []);

  useFrame(() => {
    if (!built) return;
    const s = useMuseum.getState();
    if (s.paintingWorld || s.isolatedShown !== portal.window.roomId) return;
    const k = scratch;
    const eye = camera.position;
    const [cx, cy, cz] = portal.centre;
    // From across the hall the window is the picture; from about the
    // painter's spot inward it opens into the world. At the painter's spot
    // the two are the same image, so the change cannot be seen happening.
    const across = Math.hypot(eye.x - cx, eye.z - cz);
    const reach = Math.hypot(portal.painterSpot[0] - cx, portal.painterSpot[1] - cz);
    const live = THREE.MathUtils.smoothstep(reach + 1.0 - across, 0, 1.6);
    material.uniforms.uLiveAmount.value = live;
    if (live < 0.001) return;
    k.r.set(portal.right[0], 0, portal.right[1]);
    k.n.set(portal.normal[0], 0, portal.normal[1]);
    // Window corners relative to the eye: bottom-left, bottom-right, top-left.
    const corner = (out: THREE.Vector3, sx: number, sy: number) =>
      out
        .set(cx, cy, cz)
        .addScaledVector(k.r, (sx * width) / 2)
        .addScaledVector(k.u, (sy * height) / 2)
        .sub(eye);
    const va = corner(k.a, -1, -1);
    const vb = corner(k.b, 1, -1);
    const vc = corner(k.c, -1, 1);
    const d = -va.dot(k.n);
    if (d < 0.02) return; // behind the window
    const f = NEAR / d;
    view.projectionMatrix.makePerspective(va.dot(k.r) * f, vb.dot(k.r) * f, vc.dot(k.u) * f, va.dot(k.u) * f, NEAR, FAR);
    view.projectionMatrixInverse.copy(view.projectionMatrix).invert();
    // The matching eye in the painted world, whose own axes are the window's:
    // the window's right is +x, up is +y, and out of the window is +z.
    // Exact near the glass, so stepping through is seamless; from further off
    // the sideways shift is damped, so a window seen across the hall still
    // shows the picture rather than the unpainted side of its world.
    const along = (eye.x - portal.painterSpot[0]) * k.r.x + (eye.z - portal.painterSpot[1]) * k.r.z;
    const keep = 1 - 0.7 * THREE.MathUtils.smoothstep(d, 1.2, 4.5);
    const there = roomToPainted(portal, [eye.x - k.r.x * along * (1 - keep), eye.z - k.r.z * along * (1 - keep)], eye.y, 0);
    view.position.set(there.position[0], there.eyeY, there.position[1]);
    view.quaternion.identity();
    view.updateMatrixWorld(true);

    const previous = gl.getRenderTarget();
    const shadows = gl.shadowMap.autoUpdate;
    gl.shadowMap.autoUpdate = false;
    built.shared.uReveal.value = WINDOW_REVEAL;
    gl.setRenderTarget(target);
    gl.render(scene, view);
    gl.setRenderTarget(previous);
    gl.shadowMap.autoUpdate = shadows;
  });

  return material;
}
