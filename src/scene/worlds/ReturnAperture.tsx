import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useMuseum } from '../../state/store';
import { VISITOR_EYE, type PlacedWorld } from '../../world/paintingWorlds';
import { portalForWorld } from '../../world/portals';

/** Painter-frame z of the aperture: just behind where the painter stood. */
export const APERTURE_Z = 0.6;
const SIZE = { w: 0.62, h: 0.82 };

/**
 * The way back, inside a painted world: a small upright opening of light
 * hanging just behind the painter's place, showing the dark hall with its
 * marble floor, as if seen from the painting. Walking into it (or Q) returns
 * the visitor to the hall. The view through it is drawn once, on entering.
 */
export function ReturnAperture({ world }: { world: PlacedWorld }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const inside = useMuseum((s) => s.paintingWorld === world.def.id);
  const target = useMemo(() => new THREE.WebGLRenderTarget(512, 680, { type: THREE.HalfFloatType, samples: 4 }), []);
  const mats = useMemo(
    () => ({
      view: new THREE.MeshBasicMaterial({ map: target.texture }),
      rim: new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff1d6').multiplyScalar(2.2), toneMapped: false }),
      halo: new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: { uTime: { value: 0 } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: /* glsl */ `
          varying vec2 vUv;
          uniform float uTime;
          void main() {
            vec2 d = abs(vUv - 0.5) * 2.0;
            float box = max(d.x, d.y);
            float a = pow(max(0.0, 1.0 - box), 1.6) * (0.55 + 0.05 * sin(uTime * 1.3));
            gl_FragColor = vec4(vec3(1.0, 0.93, 0.8) * a * 0.6, 1.0);
          }
        `,
      }),
    }),
    [target],
  );
  useEffect(
    () => () => {
      target.dispose();
      Object.values(mats).forEach((m) => m.dispose());
    },
    [target, mats],
  );

  // Compile the hall's shaders for this view ahead of time (nothing is
  // drawn), so stepping in does not stall on it.
  const hallShown = useMuseum((s) => s.isolatedShown === portalForWorld(world.def.id)?.window.roomId);
  useEffect(() => {
    if (!hallShown) return;
    const id = setTimeout(() => {
      const previous = gl.getRenderTarget();
      gl.setRenderTarget(target);
      gl.compile(scene, new THREE.PerspectiveCamera());
      gl.setRenderTarget(previous);
    }, 2000);
    return () => clearTimeout(id);
  }, [hallShown, gl, scene, target]);

  // On entering, draw what the opening shows: the hall seen from the painting's window.
  const drawn = useRef(false);
  useEffect(() => {
    if (!inside) {
      drawn.current = false;
      return;
    }
    if (drawn.current) return;
    drawn.current = true;
    // Wait a frame so the hall is visible again (it hides nothing, but its theme may lazily build).
    requestAnimationFrame(draw);
  }, [inside]);

  function draw() {
    const portal = portalForWorld(world.def.id);
    if (!portal) return;
    {
      const cam = new THREE.PerspectiveCamera(46, SIZE.w / SIZE.h, 0.05, 60);
      const [nx, nz] = portal.normal;
      cam.position.set(portal.centre[0] + nx * 0.4, VISITOR_EYE, portal.centre[2] + nz * 0.4);
      cam.lookAt(cam.position.x + nx, VISITOR_EYE - 0.25, cam.position.z + nz);
      const previous = gl.getRenderTarget();
      const shadows = gl.shadowMap.autoUpdate;
      gl.shadowMap.autoUpdate = false;
      gl.setRenderTarget(target);
      gl.render(scene, cam);
      gl.setRenderTarget(previous);
      gl.shadowMap.autoUpdate = shadows;
    }
  }

  useFrame((_, delta) => {
    mats.halo.uniforms.uTime.value += delta;
  });

  const x = world.eye[0];
  const z = world.eye[1] + APERTURE_Z;
  const y = VISITOR_EYE - 0.08;
  const t = 0.008;
  return (
    // Faces −z, into the painted room.
    <group position={[x, y, z]} rotation-y={Math.PI}>
      <mesh material={mats.halo} position-z={-0.01}>
        <planeGeometry args={[SIZE.w * 2.4, SIZE.h * 2]} />
      </mesh>
      <mesh material={mats.view}>
        <planeGeometry args={[SIZE.w, SIZE.h]} />
      </mesh>
      {[
        [0, SIZE.h / 2, SIZE.w + t, t],
        [0, -SIZE.h / 2, SIZE.w + t, t],
        [-SIZE.w / 2, 0, t, SIZE.h + t],
        [SIZE.w / 2, 0, t, SIZE.h + t],
      ].map(([px, py, w, h], i) => (
        <mesh key={i} material={mats.rim} position={[px, py, 0.002]}>
          <planeGeometry args={[w, h]} />
        </mesh>
      ))}
    </group>
  );
}
