import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';

const vertex = /* glsl */ `
  varying vec3 vLocal;
  void main() {
    vLocal = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/**
 * A doorway that seems to open onto a deep, dark tunnel of night, drawn on a
 * single plane: each pixel follows the view ray into an imaginary box behind
 * the opening ("interior mapping"). The box's sides darken with depth, and
 * faint points of light hang at several depths, so they shift against each
 * other as the visitor moves. Nothing reaches outside the opening.
 */
const fragment = /* glsl */ `
  uniform vec3 uCam;
  uniform vec2 uHalf;
  uniform float uDepth;
  uniform float uTime;
  varying vec3 vLocal;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  void main() {
    vec3 ro = vec3(vLocal.xy, 0.0);
    vec3 rd = normalize(ro - uCam);
    if (rd.z > -1e-4) discard;
    // Where the ray leaves the box: a side, the floor or ceiling, or the far end.
    float tx = (sign(rd.x) * uHalf.x - ro.x) / (abs(rd.x) > 1e-5 ? rd.x : 1e-5);
    float ty = (sign(rd.y) * uHalf.y - ro.y) / (abs(rd.y) > 1e-5 ? rd.y : 1e-5);
    float tz = -uDepth / rd.z;
    float tExit = min(min(abs(tx), abs(ty)), tz);
    float hitDepth = -(ro + rd * tExit).z;
    // Surfaces fade from night blue at the opening to black deep inside.
    float k = hitDepth / uDepth;
    vec3 col = mix(vec3(0.02, 0.03, 0.075), vec3(0.0), smoothstep(0.0, 0.55, pow(k, 0.7)));
    // The floor guide line from the passage, running on into the dark.
    if (abs(ty) < min(abs(tx), tz) && rd.y < 0.0) {
      vec3 hit = ro + rd * tExit;
      float line = exp(-pow(hit.x / 0.03, 2.0));
      col += vec3(1.0, 0.85, 0.62) * line * pow(1.0 - k, 1.6) * 0.9;
    }
    // Points of light at several depths in front of whatever the ray hits.
    for (int i = 0; i < 7; i++) {
      float d = (float(i) + 0.5) / 7.0 * uDepth * 0.9;
      float t = d / -rd.z;
      if (t > tExit) break;
      vec2 p = (ro + rd * t).xy;
      vec2 q = p * 6.0 + vec2(float(i) * 3.7, uTime * 0.05 * (1.0 + float(i) * 0.1));
      vec2 cell = floor(q);
      vec2 f = fract(q) - 0.5;
      float h = hash(cell + float(i) * 11.0);
      if (h > 0.93) {
        vec2 o = vec2(hash(cell + 3.1), hash(cell + 7.7)) - 0.5;
        float s = smoothstep(0.09, 0.0, length(f - o * 0.6));
        float tw = 0.6 + 0.4 * sin(uTime * (0.6 + h * 2.0) + h * 70.0);
        col += vec3(0.65, 0.75, 1.0) * s * tw * (1.0 - d / uDepth) * 0.9;
      }
    }
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

export function DepthPortal({ width, height, depth = 6 }: { width: number; height: number; depth?: number }) {
  const mesh = useRef<THREE.Mesh>(null);
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: vertex,
        fragmentShader: fragment,
        uniforms: { uCam: { value: new THREE.Vector3() }, uHalf: { value: new THREE.Vector2(width / 2, height / 2) }, uDepth: { value: depth }, uTime: { value: 0 } },
      }),
    [width, height, depth],
  );
  useEffect(() => () => material.dispose(), [material]);
  useFrame(({ camera }, delta) => {
    material.uniforms.uTime.value += delta;
    if (mesh.current) material.uniforms.uCam.value.copy(camera.position).applyMatrix4(mesh.current.matrixWorld.clone().invert());
  });
  return (
    <mesh ref={mesh} position-y={height / 2} material={material} userData={{ bake: 'skip' }}>
      <planeGeometry args={[width, height]} />
    </mesh>
  );
}
