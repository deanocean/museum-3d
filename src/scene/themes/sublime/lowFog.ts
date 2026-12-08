import * as THREE from 'three';
import { SEA_LEVEL } from './CloudSea';
import { WEATHER } from './weather';

/** Colour the rock fades to as it goes down into the cloud; updated from the weather each frame. */
export const LOW_FOG = { value: new THREE.Color() };

export function updateLowFog() {
  LOW_FOG.value.copy(WEATHER.seaLit).lerp(WEATHER.seaShade, 0.35);
}

/**
 * Makes a standard material melt into the cloud sea where it goes down into
 * it, so ridges and pinnacles never meet the cloud in a hard shoreline.
 */
export function meltIntoCloud(material: THREE.MeshStandardMaterial, top = 4, bottom = -0.5) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uLowFog = LOW_FOG;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vLowY;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvLowY = (modelMatrix * vec4(transformed, 1.0)).y;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uLowFog;\nvarying float vLowY;')
      .replace(
        '#include <fog_fragment>',
        `#include <fog_fragment>
        gl_FragColor.rgb = mix(gl_FragColor.rgb, uLowFog, smoothstep(${(SEA_LEVEL + top).toFixed(2)}, ${(SEA_LEVEL + bottom).toFixed(2)}, vLowY));`,
      );
  };
  material.customProgramCacheKey = () => `melt${top}${bottom}`;
  return material;
}
