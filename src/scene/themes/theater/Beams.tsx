import { useFrame } from '@react-three/fiber';
import { useMemo } from 'react';
import * as THREE from 'three';

/**
 * Shafts of light in the stage smoke: a soft open cone from a lamp to the canvas it lights,
 * drawn additively, brightest along its axis and fading at its rim, at the lamp and where it
 * meets the wall. The smoke is smooth and slow (a hazer's, not dust): a faint drift of density
 * along the shaft, no motes.
 */
export interface BeamSpec {
  from: THREE.Vector3;
  to: THREE.Vector3;
  /** Radius where it meets the canvas. */
  radius: number;
  color: THREE.Color;
  /** Brightness at full strength. */
  strength: number;
  /** Live level, 0..1 (the cue's share of this light). */
  level: () => number;
}

const VERT = /* glsl */ `
  varying vec3 vWorld;
  varying vec3 vNormalW;
  varying float vT;
  varying float vU;
  void main() {
    vT = uv.y;
    vU = uv.x;
    vec4 w = modelMatrix * vec4( position, 1.0 );
    vWorld = w.xyz;
    vNormalW = normalize( mat3( modelMatrix ) * normal );
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

const FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uLevel;
  uniform float uTime;
  uniform vec3 uTarget;
  varying vec3 vWorld;
  varying vec3 vNormalW;
  varying float vT;
  varying float vU;
  void main() {
    vec3 v = normalize( cameraPosition - vWorld );
    // Thickest where the eye looks through the middle of the shaft, nothing at its rim.
    float through = pow( abs( dot( normalize( vNormalW ), v ) ), 3.0 );
    // Out of the dark near the lamp, and thinning out well before it reaches the canvas.
    float along = smoothstep( 0.0, 0.35, vT ) * ( 1.0 - smoothstep( 0.55, 0.95, vT ) );
    // Close to the work the haze clears: a shaft seen end-on from in front of it would only veil it.
    along *= smoothstep( 3.5, 8.0, distance( cameraPosition, uTarget ) );
    // Slow rolls of denser smoke.
    vec3 p = vWorld * 0.7 + vec3( uTime * 0.05, uTime * 0.02, -uTime * 0.03 );
    float smoke = 0.6 + 0.4 * sin( p.x * 2.1 + sin( p.y * 1.7 + p.z ) ) * sin( p.z * 1.6 + sin( p.x * 1.3 - p.y ) );
    // Rays: faint streaks fanning out from the lamp, as a beam in haze shows them (the lens, the smoke's grain).
    float a = vU * 6.2832;
    float rays = 0.65 + 0.35 * sin( a * 9.0 + sin( a * 4.0 + uTime * 0.07 ) * 1.6 ) * sin( a * 23.0 - uTime * 0.05 );
    // Warm, hot near the lamp and ambering as it goes: candle and limelight, not a grey cone.
    vec3 tint = mix( vec3( 1.25, 1.0, 0.72 ), vec3( 1.0, 0.68, 0.36 ), vT );
    gl_FragColor = vec4( uColor * tint * ( uLevel * through * along * smoke * rays ), 1.0 );
  }
`;

function beamMesh(spec: BeamSpec): { mesh: THREE.Mesh; mat: THREE.ShaderMaterial } {
  const len = spec.from.distanceTo(spec.to);
  // An open cone along +y from the lamp (a small radius, not a point: the lamp has a lens) to the canvas.
  // (CylinderGeometry's v runs from 0 at the bottom, the lamp, to 1 at the top, the canvas.)
  const geo = new THREE.CylinderGeometry(spec.radius, spec.radius * 0.08, len, 40, 8, true);
  geo.translate(0, len / 2, 0);
  const mat = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms: { uColor: { value: spec.color.clone().multiplyScalar(spec.strength) }, uLevel: { value: 0 }, uTime: { value: 0 }, uTarget: { value: new THREE.Vector3() } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
    fog: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.copy(spec.from);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), spec.to.clone().sub(spec.from).normalize());
  mesh.renderOrder = 10;
  mesh.frustumCulled = false;
  mesh.userData.bake = 'skip';
  return { mesh, mat };
}

export function Beams({ beams }: { beams: BeamSpec[] }) {
  const built = useMemo(() => beams.map(beamMesh), [beams]);
  const group = useMemo(() => {
    const g = new THREE.Group();
    for (const b of built) g.add(b.mesh);
    return g;
  }, [built]);
  useFrame(({ clock }) => {
    built.forEach((b, i) => {
      const l = beams[i].level();
      b.mat.uniforms.uLevel.value = l;
      b.mat.uniforms.uTime.value = clock.elapsedTime;
      // (the target in world space: the beams hang in the room's frame)
      b.mat.uniforms.uTarget.value.copy(beams[i].to);
      b.mesh.parent?.localToWorld(b.mat.uniforms.uTarget.value);
      b.mesh.visible = l > 0.003;
    });
  });
  return <primitive object={group} />;
}
