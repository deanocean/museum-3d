import * as THREE from 'three';

/**
 * The material every surface of a painted world wears.
 *
 * It projects the painting onto the surface from the painter's eye. Where the
 * painter could see the surface (inside the canvas and not hidden behind
 * something nearer, tested against a depth map made from the painter's eye),
 * it shows the painting; everywhere else it shows underdrawing: pencil lines
 * on the edges of things and a faint wash of the painting's colour on bare,
 * primed canvas. `reveal` fades the underdrawing in from black.
 */
export interface ProjectedUniforms {
  [name: string]: THREE.IUniform;
  uMap: THREE.IUniform<THREE.Texture | null>;
  uWash: THREE.IUniform<THREE.Texture | null>;
  uDepth: THREE.IUniform<THREE.Texture | null>;
  uViewProj: THREE.IUniform<THREE.Matrix4>;
  uReveal: THREE.IUniform<number>;
  uTime: THREE.IUniform<number>;
  /** 1 for a figure card: no depth test, alpha from the map. */
  uFigure: THREE.IUniform<number>;
  /** 1 to test against the painter's depth map. */
  uOccluded: THREE.IUniform<number>;
}

/** Uniforms one painted world shares between all its surfaces. */
export interface SharedWorldUniforms {
  uDepth: THREE.IUniform<THREE.Texture | null>;
  uViewProj: THREE.IUniform<THREE.Matrix4>;
  uReveal: THREE.IUniform<number>;
  uTime: THREE.IUniform<number>;
  uWash: THREE.IUniform<THREE.Texture | null>;
  /** The painter's eye, world space. */
  uEye: THREE.IUniform<THREE.Vector3>;
}

/** ?worlddebug colours surfaces by what the painter saw (red) and did not (blue). */
const DEBUG = typeof location !== 'undefined' && Number(new URLSearchParams(location.search).get('worlddebug') ?? 0) || (new URLSearchParams(location.search).has('worlddebug') ? 1 : 0);

const vertex = /* glsl */ `
  varying vec3 vWorld;
  varying vec2 vUv;
  varying vec3 vNormalW;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    vUv = uv;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const fragment = /* glsl */ `
  uniform sampler2D uMap;
  uniform sampler2D uWash;
  uniform sampler2D uDepth;
  uniform mat4 uViewProj;
  uniform float uReveal;
  uniform float uTime;
  uniform float uFigure;
  uniform float uOccluded;
  uniform float uDebug;
  uniform vec3 uEye;
  varying vec3 vWorld;
  varying vec2 vUv;
  varying vec3 vNormalW;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
  }

  // Pencil on the edges of every face, about 1.5 px wide, wavering a little.
  float pencil(vec2 w) {
    vec2 e = min(vUv, 1.0 - vUv);
    vec2 px = e / max(fwidth(vUv), vec2(1e-5));
    float waver = 0.6 + 0.8 * noise(w * 18.0);
    return 1.0 - smoothstep(0.6 * waver, 1.8 * waver, min(px.x, px.y));
  }

  // The surface's own plane coordinates, so canvas grain holds still as you move.
  vec2 planeCoords() {
    vec3 a = abs(vNormalW);
    return a.y > 0.5 ? vWorld.xz : (a.x > 0.5 ? vWorld.zy : vWorld.xy);
  }

  // Outside the canvas: the primed ground, warm grey, with pencil underdrawing
  // and a faint wash of the painting's nearest colours, as if laid in first.
  // Like the image in a camera obscura, the world is lit only by the picture:
  // bright where it was painted, falling into warm dark away from it.
  vec3 groundAndPencil(vec2 pu, float inFront) {
    vec2 w = planeCoords();
    float grain = noise(w * 60.0) * 0.6 + noise(w * 210.0) * 0.4;
    vec3 ground = vec3(0.12, 0.1, 0.07) * (0.92 + 0.12 * grain);
    // The painting's colour bleeds out a little way past its edge, blurred hard so it does not streak.
    vec3 wash = texture(uWash, clamp(pu, 0.04, 0.96), 9.0).rgb;
    float out_ = inFront > 0.5 ? max(max(-pu.x, pu.x - 1.0), max(-pu.y, pu.y - 1.0)) : 3.0;
    float washAmount = 0.45 * (1.0 - smoothstep(0.0, 0.5, out_));
    vec3 col = mix(ground, ground * 0.45 + wash * 0.7, washAmount);
    float lum = dot(wash, vec3(0.3, 0.55, 0.15));
    float hatch = smoothstep(0.55, 0.95, sin((w.x + w.y) * 260.0 + noise(w * 7.0) * 3.0) * 0.5 + 0.5);
    float shade = (1.0 - smoothstep(0.05, 0.3, lum)) * washAmount;
    float light = mix(0.05, 1.0, exp(-out_ * 3.5));
    float line = pencil(w) * (0.7 + 0.3 * grain);
    // Pencil darkens the lit ground; in the dark it catches what light there is, like chalk.
    return col * light * (1.0 - 0.6 * line * light - 0.2 * hatch * shade) + vec3(0.05, 0.045, 0.035) * line * (1.0 - light);
  }

  // Inside the canvas but hidden from the painter: the dead colouring, the
  // painting's first monochrome lay-in, soft and brown, with the drawing on it.
  vec3 deadColouring(vec2 pu) {
    vec2 w = planeCoords();
    vec3 blur = texture(uWash, pu, 6.0).rgb;
    float lum = dot(blur, vec3(0.3, 0.55, 0.15));
    vec3 umber = vec3(0.30, 0.22, 0.14);
    vec3 col = mix(blur, umber * (0.35 + lum * 1.6), 0.5) * 0.62;
    return col * (1.0 - 0.55 * pencil(w));
  }

  void main() {
    vec4 clip = uViewProj * vec4(vWorld, 1.0);
    // Never divide by (near) zero: surfaces crossing the painter's own plane would
    // give infinite coordinates, NaN colours, and bloom would spread them over the screen.
    vec2 pu = clamp(clip.xy / max(clip.w, 1e-3) * 0.5 + 0.5, vec2(-20.0), vec2(20.0));
    float inFront = step(0.0, clip.w);
    vec2 border = min(pu, 1.0 - pu);
    // Inside the world the painting's edge melts into the lay-in; through the window it stays crisp.
    float soft = mix(0.003, 0.03, clamp((uReveal - 0.55) / 0.45, 0.0, 1.0));
    float inFrame = inFront * smoothstep(0.0, soft, min(border.x, border.y));
    float seen = inFrame;
    if (uOccluded > 0.5) {
      float stored = texture(uDepth, pu).r;
      // Slope-scaled: a surface the painter saw at a grazing angle changes depth fast across one texel.
      float facing = abs(dot(normalize(vNormalW), normalize(uEye - vWorld)));
      float bias = 0.02 + clip.w * (0.006 + 0.0025 / max(facing, 0.06));
      if (stored > 0.01) seen *= 1.0 - smoothstep(bias, bias * 2.0, clip.w - stored);
      // Seen only edge-on, the painting smears into streaks; let it settle into the lay-in there.
      // Measured against the visitor's view: a surface seen as obliquely as the painter saw it is fine.
      float viewFacing = abs(dot(normalize(vNormalW), normalize(cameraPosition - vWorld)));
      seen *= 1.0 - smoothstep(2.0, 4.0, viewFacing / max(facing, 0.005));
    }
    vec4 paint = texture(uMap, pu);
    if (uFigure > 0.5) {
      // A figure exists only where it was painted; elsewhere the card is not there.
      float a = paint.a * inFrame;
      if (a < 0.02) discard;
      gl_FragColor = vec4(paint.rgb, a);
    } else {
      // Painted where the painter saw; dead colouring where the canvas hid it; ground and pencil beyond.
      vec3 beyond = groundAndPencil(pu, inFront) * uReveal;
      vec3 hidden = deadColouring(pu) * uReveal;
      gl_FragColor = vec4(max(mix(mix(beyond, hidden, inFrame), paint.rgb, seen), vec3(0.0)), 1.0);
      if (uDebug > 1.5) { float st = texture(uDepth, pu).r; gl_FragColor = vec4(clamp((clip.w - st) * 4.0, 0.0, 1.0), clamp((st - clip.w) * 4.0, 0.0, 1.0), st / 5.0, 1.0); }
      else if (uDebug > 0.5) gl_FragColor = vec4(mix(vec3(0.1, 0.2, 1.0), vec3(1.0, 0.2, 0.1), seen) * (0.6 + 0.4 * fract(vUv.x * 4.0)), 1.0);
    }
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function projectedMaterial(
  map: THREE.Texture,
  shared: SharedWorldUniforms,
  opts: { figure?: boolean; occluded?: boolean; side?: THREE.Side } = {},
): THREE.ShaderMaterial {
  const uniforms: ProjectedUniforms = {
    uMap: { value: map },
    uWash: shared.uWash,
    uDepth: shared.uDepth,
    uViewProj: shared.uViewProj,
    uReveal: shared.uReveal,
    uTime: shared.uTime,
    uFigure: { value: opts.figure ? 1 : 0 },
    uOccluded: { value: opts.occluded === false ? 0 : 1 },
    uDebug: { value: DEBUG },
    uEye: shared.uEye,
  };
  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader: vertex,
    fragmentShader: fragment,
    side: opts.side ?? THREE.FrontSide,
    transparent: !!opts.figure,
    depthWrite: true,
  });
}

/** Writes each surface's distance from the painter's eye (clip w), for the visibility test. */
export function painterDepthMaterial(side: THREE.Side): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
      varying float vDepth;
      void main() {
        vec4 clip = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
        vDepth = clip.w;
        gl_Position = clip;
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vDepth;
      void main() { gl_FragColor = vec4(vDepth, 0.0, 0.0, 1.0); }
    `,
    side,
  });
}
