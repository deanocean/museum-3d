import * as THREE from 'three';

/**
 * Age on a tiled wall material, so one brick tile does not read as wallpaper
 * across a whole street: large soft blotches of lighter and darker brick,
 * finer mottling, rain streaks running down, grime rising from the ground and
 * a little lime bloom. All in world space, so each house gets its own; `seed`
 * shifts the pattern between materials. Kept through light bakes
 * (bakedLighting chains a material's own shader edits).
 */
export function weathered(
  mat: THREE.MeshStandardMaterial,
  { seed = 0, ground = 0, grime = 0.28, streaks = 0.16, mottle = 0.2, bloom = 0.18 }: { seed?: number; ground?: number; grime?: number; streaks?: number; mottle?: number; bloom?: number } = {},
): THREE.MeshStandardMaterial {
  const f = (x: number) => x.toFixed(4);
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = 'varying vec3 vWeatherPos;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vWeatherPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader =
      /* glsl */ `varying vec3 vWeatherPos;
      float wHash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
      float wNoise(vec3 p) {
        vec3 i = floor(p); vec3 q = fract(p); q = q * q * (3.0 - 2.0 * q);
        return mix(mix(mix(wHash(i), wHash(i + vec3(1, 0, 0)), q.x), mix(wHash(i + vec3(0, 1, 0)), wHash(i + vec3(1, 1, 0)), q.x), q.y),
                   mix(mix(wHash(i + vec3(0, 0, 1)), wHash(i + vec3(1, 0, 1)), q.x), mix(wHash(i + vec3(0, 1, 1)), wHash(i + vec3(1, 1, 1)), q.x), q.y), q.z);
      }
      ` +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        /* glsl */ `#include <map_fragment>
        {
          vec3 wp = vWeatherPos + vec3(${f(seed * 13.1)}, 0.0, ${f(seed * 7.3)});
          float big = wNoise(wp * 0.42) * 0.65 + wNoise(wp * 0.9) * 0.35;
          float mid = wNoise(wp * 3.1);
          float streak = wNoise(vec3((wp.x + wp.z) * 9.0, wp.y * 0.3, (wp.x - wp.z) * 9.0));
          float tone = 1.0 + ${f(mottle)} * ((big - 0.5) * 1.8 + (mid - 0.5) * 0.6);
          tone *= 1.0 - ${f(streaks)} * smoothstep(0.5, 0.85, streak) * smoothstep(0.3, 0.7, wNoise(wp * vec3(0.8, 0.15, 0.8)));
          tone *= mix(1.0 - ${f(grime)}, 1.0, smoothstep(${f(ground)}, ${f(ground + 1.5)}, wp.y));
          diffuseColor.rgb *= tone;
          float l = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(l * 1.08), ${f(bloom)} * smoothstep(0.55, 0.85, big));
        }`,
      );
  };
  mat.customProgramCacheKey = () => `weathered-${seed}-${grime}-${streaks}-${mottle}-${bloom}-${ground}`;
  mat.needsUpdate = true;
  return mat;
}
