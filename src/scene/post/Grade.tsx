import { useFrame } from '@react-three/fiber';
import { BlendFunction, Effect } from 'postprocessing';
import { forwardRef, useImperativeHandle, useMemo } from 'react';
import * as THREE from 'three';
import { useMuseum } from '../../state/store';

/**
 * The theatre's grade: its shadows go cool. Candlelight is all amber, and the dark wood and
 * lacquer it falls on are nearly black, so without this every shadow is a brown-black and the
 * whole house one warm tone. Here the darkest values are drawn toward a slate blue (keeping
 * their brightness) and black is lifted a hair, blue: the lit parts stay warm, the dark goes cool,
 * the way a painter would set them against each other. Runs before tone mapping, on linear colour.
 */
const fragment = /* glsl */ `
uniform float uStrength;
void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec3 c = max(inputColor.rgb, vec3(0.0));
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float shadow = 1.0 - smoothstep(0.003, 0.055, l);
  vec3 cool = l * vec3(0.7, 0.93, 1.5);
  vec3 g = mix(c, cool, shadow * 0.72) + vec3(0.0005, 0.0009, 0.002) * shadow;
  outputColor = vec4(mix(c, g, uStrength), inputColor.a);
}
`;

class GradeEffect extends Effect {
  constructor() {
    super('GradeEffect', fragment, {
      blendFunction: BlendFunction.NORMAL,
      uniforms: new Map<string, THREE.Uniform>([['uStrength', new THREE.Uniform(0)]]),
    });
  }
}

/** On while the visitor is inside the theatre of light, easing in and out at its door. */
export const TheaterGrade = forwardRef<GradeEffect>(function TheaterGrade(_, ref) {
  const effect = useMemo(() => new GradeEffect(), []);
  useImperativeHandle(ref, () => effect, [effect]);
  useFrame((_, dt) => {
    const s = useMuseum.getState();
    const target = s.currentRoomId === 'theater' ? 1 : 0;
    const u = effect.uniforms.get('uStrength')!;
    u.value += (target - u.value) * Math.min(1, dt * 2);
    if (target === 0 && u.value < 0.002) u.value = 0;
  });
  return <primitive object={effect} dispose={null} />;
});
