import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { CROSSING, NAVE } from '../../../content/rooms/temple';
import { NOISE } from './materials';

/** Direction from the eye in the room's own frame, for skies and far landscapes. */
const DIR_VERTEX = /* glsl */ `
varying vec3 vDir;
varying vec3 vRoom;
void main() {
  vec3 eye = ( inverse( modelMatrix ) * vec4( cameraPosition, 1.0 ) ).xyz;
  vDir = position - eye;
  vRoom = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
}`;

const SKY_GLSL = /* glsl */ `
${NOISE}
uniform float uTime;
vec3 skyColor( vec3 d ) {
  float up = d.y;
  // Raphael's blue overhead, warm and pale toward the horizon.
  vec3 zen = vec3( 0.11, 0.27, 0.62 );
  vec3 mid = vec3( 0.36, 0.56, 0.82 );
  vec3 low = vec3( 0.86, 0.84, 0.72 );
  // Over the sea (west) the light goes the painting's pale green-blue; over the grove a cool silver.
  low = mix( low, vec3( 0.70, 0.79, 0.74 ), smoothstep( 0.0, 0.8, -d.x ) );
  low = mix( low, vec3( 0.20, 0.27, 0.32 ), smoothstep( 0.0, 0.8, d.x ) );
  vec3 c = mix( low, mid, smoothstep( 0.0, 0.42, up ) );
  c = mix( c, zen, smoothstep( 0.35, 1.0, up ) );
  // Soft heaped clouds, lit from above: a flat layer seen from below.
  vec2 p = d.xz / ( max( up, 0.0 ) + 0.22 );
  p += vec2( uTime * 0.004, uTime * 0.0015 );
  float n = fbm( p * 1.25 + 3.0 );
  float w = fbm( p * 3.1 + n * 1.6 );
  float cover = smoothstep( 0.47, 0.70, n + 0.28 * ( w - 0.5 ) );
  float lit = clamp( 0.62 + 1.5 * ( fbm( p * 1.25 + vec2( 3.06, 3.10 ) ) - n ) + 0.5 * ( w - 0.4 ), 0.0, 1.0 );
  vec3 cloud = mix( vec3( 0.60, 0.65, 0.74 ), vec3( 1.10, 1.03, 0.92 ), lit );
  c = mix( c, cloud, cover * smoothstep( 0.02, 0.25, up ) * 0.92 );
  return c;
}`;

/** The sky over the open hall, carried along with the visitor so it always lies at the same distance. */
export function Sky() {
  const ref = useRef<THREE.Mesh>(null);
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 } },
        vertexShader: DIR_VERTEX,
        fragmentShader: `varying vec3 vDir;\n${SKY_GLSL}\nvoid main() { gl_FragColor = vec4( skyColor( normalize( vDir ) ), 1.0 ); }`,
        side: THREE.BackSide,
        depthWrite: false,
      }),
    [],
  );
  const v = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera }, dt) => {
    mat.uniforms.uTime.value += dt;
    const m = ref.current;
    if (!m?.parent) return;
    m.position.copy(m.parent.worldToLocal(v.copy(camera.position)));
  });
  return (
    <mesh ref={ref} material={mat} renderOrder={-20} frustumCulled={false}>
      <sphereGeometry args={[70, 48, 24]} />
    </mesh>
  );
}

/**
 * What lies beyond the Mona Lisa's loggia: her own country, blue-green rock
 * and water sinking into mist, a road winding through the nearer hills. A pane
 * behind the arch coloured by direction alone, so it lies as far off as a
 * real landscape and slides behind the columns as one walks past.
 */
export function LoggiaView() {
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: DIR_VERTEX,
        fragmentShader: /* glsl */ `
varying vec3 vDir;
${NOISE}
// A ridge line's height at bearing a: jagged rock (rough) or rolling hills.
float ridge( float a, float seed, float amp, float freq, float rough ) {
  float n = fbm( vec2( a * freq + seed, seed * 1.7 ) );
  // Weathered peaks: ridged noise at three sizes, rounded at the very top.
  float j = 0.0, w = 0.55;
  float x = a * freq * 1.6 + seed * 3.1;
  for ( int k = 0; k < 3; k ++ ) {
    float r = abs( 2.0 * vnoise( vec2( x, seed + float( k ) ) ) - 1.0 );
    j += w * ( 1.0 - sqrt( r * r + 0.012 ) );
    w *= 0.42; x *= 2.3;
  }
  return amp * mix( n, n * 0.4 + 0.75 * j, rough );
}
void main() {
  vec3 d = normalize( vDir );
  float a = atan( d.z, -d.x );
  float h = d.y / length( d.xz );
  // Sfumato sky: greenish gold at the horizon to a dusty blue.
  vec3 mist = vec3( 0.30, 0.355, 0.27 );
  vec3 c = mix( mist, vec3( 0.13, 0.215, 0.25 ), smoothstep( 0.1, 0.7, h ) );
  c += 0.05 * ( fbm( vec2( a * 3.0, h * 9.0 ) ) - 0.5 );
  float px = fwidth( h ) * 1.5 + 0.004;
  // From the farthest, palest crags to the brown hills below.
  for ( int i = 0; i < 6; i ++ ) {
    float f = float( i );
    float t = f / 5.0;
    float base = mix( 0.0, -0.36, pow( t, 0.85 ) );
    float r = base + ridge( a, 3.7 + f * 5.3, mix( 0.50, 0.20, t ), mix( 2.6, 2.2, t ), 1.0 - t );
    vec3 col = mix( vec3( 0.085, 0.155, 0.155 ), vec3( 0.105, 0.072, 0.026 ), smoothstep( 0.15, 1.0, t ) );
    float depth = r - h;
    // Light down one flank of the rock, mist pooled at the foot of each range.
    float relief = fbm( vec2( a * mix( 26.0, 9.0, t ) + f * 9.0, h * mix( 16.0, 9.0, t ) - a * 6.0 ) );
    col *= 0.35 + 1.3 * relief;
    col = mix( col, mist, mix( 0.38, 0.0, t ) + smoothstep( 0.05, 0.40, depth ) * mix( 0.5, 0.1, t ) );
    c = mix( c, col, smoothstep( -px, px, depth ) );
    if ( i == 3 ) {
      // A still lake between the ranges, holding the sky.
      float lake = smoothstep( 0.012, 0.0, abs( h + 0.13 + 0.01 * sin( a * 9.0 ) ) - 0.016 );
      c = mix( c, vec3( 0.32, 0.38, 0.31 ), lake * 0.8 );
    }
  }
  // The winding road.
  float s = -0.17 - h;
  if ( s > 0.0 ) {
    float x = a - 0.16 - 0.16 * sin( 22.0 * pow( s, 0.62 ) ) * ( 0.25 + s * 1.6 );
    float wd = 0.004 + 0.055 * s;
    c = mix( c, vec3( 0.25, 0.165, 0.07 ), 0.75 * smoothstep( wd, wd * 0.5, abs( x ) ) * smoothstep( 0.0, 0.03, s ) );
  }
  gl_FragColor = vec4( c * 0.95, 1.0 );
}`,
      }),
    [],
  );
  const geo = useMemo(() => {
    const g = new THREE.PlaneGeometry(12, 9);
    g.rotateY(Math.PI / 2);
    g.translate(-NAVE.half - 3, 3, NAVE.bays[1]);
    return g;
  }, []);
  return <mesh geometry={geo} material={mat} renderOrder={-10} />;
}

/** The light behind the Sistine Madonna: warm cloud, its heads of vapour barely more than breath, slowly rising. */
export function MadonnaGlow() {
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 } },
        vertexShader: 'varying vec2 vP;\nvoid main() { vP = vec2( position.z, position.y ); gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
        fragmentShader: /* glsl */ `
varying vec2 vP;
uniform float uTime;
${NOISE}
void main() {
  vec2 p = vP - vec2( ${NAVE.bays[1].toFixed(1)}, 3.1 );
  float r = length( p * vec2( 1.0, 0.8 ) );
  float n = fbm( p * 1.5 + vec2( 0.0, -uTime * 0.012 ) );
  float m = fbm( p * 3.4 + n * 2.0 + vec2( uTime * 0.01, 0.0 ) );
  vec3 c = mix( vec3( 1.25, 1.12, 0.82 ), vec3( 0.62, 0.68, 0.70 ), smoothstep( 0.4, 2.6, r + 0.8 * ( n - 0.5 ) ) );
  c *= 0.78 + 0.5 * m;
  c *= mix( 0.62, 1.0, smoothstep( -2.6, -0.4, p.y ) );
  gl_FragColor = vec4( c, 1.0 );
}`,
      }),
    [],
  );
  useFrame((_, dt) => void (mat.uniforms.uTime.value += dt));
  const geo = useMemo(() => {
    const g = new THREE.PlaneGeometry(3.4, 5.4);
    g.rotateY(-Math.PI / 2);
    g.translate(NAVE.half + 1.27, 2.7, NAVE.bays[1]);
    return g;
  }, []);
  return <mesh geometry={geo} material={mat} />;
}

/** Sunlight falling through the open dome: a soft-edged shaft along the baked sun's direction, with motes in it. */
export function Sunbeam({ sun }: { sun: [number, number, number] }) {
  const group = useMemo(() => {
    const g = new THREE.Group();
    const top = 16.2;
    const dir = new THREE.Vector3(...sun);
    const k = top / dir.y;
    const shear = new THREE.Vector2(-dir.x * k, -dir.z * k);
    const uniforms = { uTime: { value: 0 } };
    // Nested shells: each adds a little light, so the shaft is densest in its middle.
    const mat = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: /* glsl */ `
varying vec3 vN; varying vec3 vV; varying vec3 vP;
void main() {
  vP = position;
  vec4 mv = modelViewMatrix * vec4( position, 1.0 );
  vV = -mv.xyz; vN = normalMatrix * normal;
  gl_Position = projectionMatrix * mv;
}`,
      fragmentShader: /* glsl */ `
varying vec3 vN; varying vec3 vV; varying vec3 vP;
uniform float uTime;
${NOISE}
void main() {
  float f = abs( dot( normalize( vN ), normalize( vV ) ) );
  float a = f * f * smoothstep( 0.0, 3.0, length( vV ) );
  float s = 0.65 + 0.7 * fbm( vec2( vP.x + vP.z * 0.7, vP.y * 0.12 ) * 1.1 + uTime * 0.02 );
  a *= s * smoothstep( 16.0, 9.0, vP.y ) * ( 0.45 + 0.55 * smoothstep( 0.0, 5.0, vP.y ) );
  gl_FragColor = vec4( vec3( 1.0, 0.86, 0.62 ) * a * 0.05, 1.0 );
}`,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.BackSide,
    });
    for (const r of [4.1, 3.0, 1.9]) {
      const geo = new THREE.CylinderGeometry(r, r, top, 48, 1, true);
      geo.translate(0, top / 2, 0);
      const p = geo.getAttribute('position');
      for (let i = 0; i < p.count; i++) {
        const t = 1 - p.getY(i) / top;
        p.setX(i, p.getX(i) + shear.x * t);
        p.setZ(i, p.getZ(i) + shear.y * t);
      }
      const m = new THREE.Mesh(geo, mat);
      m.position.z = CROSSING.cz;
      m.renderOrder = 8;
      g.add(m);
    }
    // Motes.
    const n = 420;
    const pos = new Float32Array(n * 3);
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < n; i++) {
      const y = rnd() * 9;
      const a = rnd() * Math.PI * 2;
      const r = Math.sqrt(rnd()) * 3.9;
      const t = 1 - y / top;
      pos.set([Math.cos(a) * r + shear.x * t, y, CROSSING.cz + Math.sin(a) * r + shear.y * t], i * 3);
    }
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pm = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: /* glsl */ `
uniform float uTime; varying float vA;
void main() {
  vec3 p = position;
  float s = fract( p.x * 13.7 + p.z * 7.3 );
  p += 0.35 * vec3( sin( uTime * 0.13 + s * 40.0 ), sin( uTime * 0.09 + s * 70.0 ), cos( uTime * 0.11 + s * 55.0 ) );
  vec4 mv = modelViewMatrix * vec4( p, 1.0 );
  vA = ( 0.35 + 0.65 * sin( uTime * ( 0.4 + s ) + s * 90.0 ) ) * smoothstep( 0.4, 1.4, -mv.z );
  gl_PointSize = clamp( 16.0 / -mv.z, 1.0, 4.0 );
  gl_Position = projectionMatrix * mv;
}`,
      fragmentShader: 'varying float vA;\nvoid main() { float d = length( gl_PointCoord - 0.5 ); gl_FragColor = vec4( vec3( 1.0, 0.88, 0.66 ) * smoothstep( 0.5, 0.1, d ) * max( vA, 0.0 ) * 0.5, 1.0 ); }',
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const pts = new THREE.Points(pg, pm);
    pts.renderOrder = 9;
    pts.frustumCulled = false;
    g.add(pts);
    g.userData.uniforms = uniforms;
    return g;
  }, [sun]);
  useFrame((_, dt) => void (group.userData.uniforms.uTime.value += dt));
  return <primitive object={group} />;
}
