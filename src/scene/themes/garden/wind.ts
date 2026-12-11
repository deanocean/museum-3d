import * as THREE from 'three';

/** Shared clock for everything the breeze moves in the garden. */
export const WIND = { time: 0 };

/**
 * Adds a gentle sway to a material.
 *  - 'willow': strands carry COLOR_0 (r = way down the strand, g = phase, b = shade), Blender-made;
 *    the tips swing most, and the inner strands are darker.
 *  - 'reeds': blades bend from the root up (their height is the model's y).
 */
export function swaying<M extends THREE.MeshStandardMaterial>(material: M, kind: 'willow' | 'reeds'): M {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = { get value() { return WIND.time; } } as unknown as THREE.IUniform;
    const head = /* glsl */ `
      uniform float uWindTime;
      ${kind === 'willow' ? 'attribute vec4 color;\nvarying float vShade;' : ''}
    `;
    shader.vertexShader = head + shader.vertexShader.replace(
      '#include <begin_vertex>',
      kind === 'willow'
        ? /* glsl */ `
        #include <begin_vertex>
        float along = color.r;
        float ph = color.g * 6.2832;
        float w = along * along;
        transformed.x += (sin(uWindTime * 0.8 + ph + position.y * 0.25) * 0.10 + 0.05) * w;
        transformed.z += cos(uWindTime * 0.63 + ph * 1.3) * 0.07 * w;
        vShade = color.b;`
        : /* glsl */ `
        #include <begin_vertex>
        float h = max(position.y, 0.0);
        float ph = dot(instanceMatrix[3].xz, vec2(0.37, 0.61));
        transformed.x += sin(uWindTime * 1.3 + ph) * 0.05 * h * h;
        transformed.z += cos(uWindTime * 1.1 + ph * 1.7) * 0.035 * h * h;`,
    );
    if (kind === 'willow') {
      shader.fragmentShader = ('varying float vShade;\n' + shader.fragmentShader)
        .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= mix(0.55, 1.0, vShade);')
        // Leaf cards carry the crown's own normals (outward from its middle): seen from behind they
        // still face out, so three's back-face flip is undone (it turned every crown's top black from below).
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n#ifdef DOUBLE_SIDED\n normal *= faceDirection;\n#endif');
    }
  };
  material.customProgramCacheKey = () => `garden-${kind}`;
  return material;
}
