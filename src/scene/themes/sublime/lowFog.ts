import * as THREE from 'three';
import { SEA_LEVEL } from './CloudSea';
import { WEATHER } from './weather';

/** Colour the rock fades to as it goes down into the cloud; updated from the weather each frame. */
export const LOW_FOG = { value: new THREE.Color() };

export function updateLowFog() {
  LOW_FOG.value.copy(WEATHER.seaLit).lerp(WEATHER.seaShade, 0.3);
}

/**
 * Makes a standard material melt into the cloud sea where it goes down into
 * it, so ridges and pinnacles never meet the cloud in a hard shoreline.
 * The rock is all cloud by `bottom` (just above the highest mist layer), so
 * the mist sheets never cut visible bands where they pass through it; the
 * fade starts at the lowest point of the walk.
 */
export function meltIntoCloud(material: THREE.MeshStandardMaterial, top = 7, bottom = 3.9, haze?: { near: number; far: number; amount: number }) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uLowFog = LOW_FOG;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vLowY;\nvarying float vLowDist;')
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vec4 lowP = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          lowP = instanceMatrix * lowP;
        #endif
        vLowY = (modelMatrix * lowP).y;
        vLowDist = length((modelViewMatrix * lowP).xyz);`,
      );
    const far = haze ? `gl_FragColor.rgb = mix(gl_FragColor.rgb, uLowFog, ${haze.amount.toFixed(2)} * smoothstep(${haze.near.toFixed(1)}, ${haze.far.toFixed(1)}, vLowDist));` : '';
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uLowFog;\nvarying float vLowY;\nvarying float vLowDist;')
      .replace(
        '#include <fog_fragment>',
        `#include <fog_fragment>
        gl_FragColor.rgb = mix(gl_FragColor.rgb, uLowFog, smoothstep(${(SEA_LEVEL + top).toFixed(2)}, ${(SEA_LEVEL + bottom).toFixed(2)}, vLowY));
        ${far}`,
      );
  };
  material.customProgramCacheKey = () => `melt${top}${bottom}${haze ? `${haze.near}-${haze.far}-${haze.amount}` : ''}`;
  return material;
}
