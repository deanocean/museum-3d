import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { FrameStyle } from "../content/types";
import { textTexture, wrapText } from "../lib/proceduralTextures";
import { scannedMaterial } from "../lib/scannedMaterial";
import { useMuseum } from "../state/store";
import type { PlacedPainting } from "../world/world";
import { canvasLevel, spotFor } from "./PaintingLights";
import { sweepFrame } from "./frameProfiles";
import { reliefFor } from "./paintingRelief";
import { usePaintingTexture } from "./paintingTexture";
import type { ThemeEntry } from "./themes";

interface FrameSpec {
  /** Moulding width seen from the front, metres. */
  width: number;
  depth: number;
  material: () => THREE.MeshStandardMaterial;
  /** Thin gilded slip between moulding and canvas. */
  liner?: number;
}

const gold = () =>
  new THREE.MeshStandardMaterial({
    color: "#c4a062",
    metalness: 1,
    roughness: 0.32,
    envMapIntensity: 1,
  });

const FRAMES: Record<FrameStyle, FrameSpec> = {
  gilded: { width: 0.095, depth: 0.07, material: gold },
  // Old, worn gilding: darker and duller, for works seen out of doors where bright gold would glare.
  antiqueGilt: {
    width: 0.075,
    depth: 0.055,
    material: () =>
      new THREE.MeshStandardMaterial({
        color: "#8a6a3a",
        metalness: 0.75,
        roughness: 0.55,
        envMapIntensity: 0.7,
      }),
  },
  darkWood: {
    width: 0.075,
    depth: 0.06,
    liner: 0.014,
    material: () =>
      new THREE.MeshStandardMaterial({
        color: "#2b1c12",
        metalness: 0,
        roughness: 0.42,
      }),
  },
  blackLacquer: {
    width: 0.05,
    depth: 0.05,
    material: () =>
      new THREE.MeshStandardMaterial({
        color: "#0d0d0f",
        metalness: 0.1,
        roughness: 0.18,
      }),
  },
};

/** Canvas surface sits this far in front of the wall. */
const CANVAS_OFFSET = 0.045;

interface PaintingProps {
  placed: PlacedPainting;
  theme: ThemeEntry;
}

/** Wall label: 20 × 10 cm, centre 1.35 m above the floor, 25 cm right of the frame. */
const LABEL = { w: 0.2, h: 0.1, centreY: 1.35, gap: 0.25 };

/** Paintings, frames and labels stay lit live; in a bake they only cast shadow and bounce light. */
const OCCLUDER = { bake: "occluder" } as const;

/**
 * One painting on a wall: canvas at true size, a moulded frame, an optional
 * fabric bay behind it, and a wall label. Its light comes from PaintingLights.
 */

export function Painting({ placed, theme }: PaintingProps) {
  const { painting, widthM: w, heightM: h, frame } = placed;
  const focused = useMuseum((s) => s.focusedPaintingId === painting.id);
  const texture = usePaintingTexture(painting, focused);
  // A framing projector (theme spot.custom[id].canvas): the canvas lit evenly edge to edge, as if
  // the picture gave its own light, with no hot spot; its level follows the theme's cues.
  const own = theme.spot.custom?.[painting.id];
  const framed = own?.canvas ?? 0;
  const canvasMat = useRef<THREE.MeshPhysicalMaterial>(null);
  const framingColor = useMemo(() => new THREE.Color(own?.color ?? "#ffffff").lerp(new THREE.Color("#ffffff"), 0.5), [own?.color]);
  useFrame(() => {
    if (framed && canvasMat.current) canvasMat.current.emissiveIntensity = framed * (canvasLevel.get(painting.id) ?? 0);
  });
  // The framing light gathered into a pool on the canvas (spot.custom[id].pool), if the theme asks.
  const pool = framed ? own?.pool : undefined;
  const poolCompile = useMemo(() => {
    if (!pool) return undefined;
    return (shader: THREE.WebGLProgramParametersWithUniforms) => {
      shader.uniforms.uPool = { value: new THREE.Vector4(pool.at[0], pool.at[1], pool.radius, w / h) };
      shader.uniforms.uPoolK = { value: new THREE.Vector2(pool.edge, pool.peak) };
      shader.fragmentShader = 'uniform vec4 uPool;\nuniform vec2 uPoolK;\n' + shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
  {
    vec2 q = ( vMapUv - uPool.xy ) * vec2( 1.0, 1.0 / uPool.w );
    float d = length( q ) / uPool.z;
    totalEmissiveRadiance *= mix( uPoolK.y, uPoolK.x, smoothstep( 0.15, 1.0, d ) );
  }`,
      );
    };
  }, [pool, w, h]);
  const quality = useMuseum((s) => s.quality);
  const image = texture.image as
    | (CanvasImageSource & { width: number; height: number })
    | undefined;
  // From the decoded photograph only (not the placeholder), once per work.
  const isPhoto =
    typeof ImageBitmap !== "undefined" && image instanceof ImageBitmap;
  const relief = useMemo(
    () =>
      quality === "high" && isPhoto ? reliefFor(painting.id, image!) : null,
    [quality, isPhoto, painting.id, image],
  );
  // A fresco is part of its wall: the picture cut to its own outline, flush, with nothing round it.
  const frescoGeometry = useMemo(() => {
    if (!placed.fresco) return null;
    const geo = new THREE.ShapeGeometry(new THREE.Shape(placed.fresco.map(([x, y]) => new THREE.Vector2(x, y))));
    const p = geo.getAttribute("position");
    const uv = geo.getAttribute("uv");
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / w + 0.5, p.getY(i) / h + 0.5);
    return geo;
  }, [placed.fresco, w, h]);
  useEffect(() => () => frescoGeometry?.dispose(), [frescoGeometry]);
  const reliefStrength = 0.35 * (painting.impasto ?? 0.25);
  const spec = FRAMES[frame];
  const liner = spec.liner ?? 0;
  const band = liner + spec.width;

  const frameGeometry = useMemo(
    () => sweepFrame(frame, w, h, band, spec.depth, liner + 0.002),
    [frame, w, h, band, spec, liner],
  );
  const linerGeometry = useMemo(
    () =>
      liner
        ? buildFrameGeometry(w, h, liner + 0.002, CANVAS_OFFSET + 0.008, 0.002)
        : null,
    [w, h, liner],
  );
  const frameMaterial = useMemo(() => spec.material(), [spec]);
  const linerMaterial = useMemo(() => gold(), []);
  const label = useMemo(
    () => buildLabelTexture(placed, theme.label),
    [placed, theme.label],
  );
  const fixture = useMemo(
    () => (theme.spot.fixture ? spotFor(placed).position : null),
    [placed, theme.spot.fixture],
  );
  useEffect(
    () => () => {
      frameGeometry.dispose();
      linerGeometry?.dispose();
      frameMaterial.dispose();
      linerMaterial.dispose();
      label.dispose();
    },
    [frameGeometry, linerGeometry, frameMaterial, linerMaterial, label],
  );

  const labelX = w / 2 + band + LABEL.gap + LABEL.w / 2;
  const labelY = LABEL.centreY - placed.position[1];
  const bay = theme.backing
    ? { w: w + band * 2 + 0.9, h: h + band * 2 + 0.9 }
    : null;
  // Velvet-covered bay behind the work: scanned nap and sheen in the theme's colour.
  const bayMaterial = useMemo(
    () =>
      theme.backing
        ? scannedMaterial("velour_velvet", {
            uvTile: 1.2,
            color: theme.backing,
            useColorMap: false,
            roughness: 1,
          })
        : null,
    [theme.backing],
  );
  useEffect(() => () => bayMaterial?.dispose(), [bayMaterial]);

  // On an easel: a bare canvas leaning back, its painted face where the
  // position says, with nothing hung on a wall around it.
  const easel = placed.easelTilt !== undefined;
  const fresco = !!frescoGeometry;
  return (
    <>
      <group position={placed.position} rotation-y={placed.rotationY}>
        <group
          rotation-x={easel ? -placed.easelTilt! : 0}
          position-z={easel ? -CANVAS_OFFSET : 0}
        >
          {bay && (
            <mesh position-z={0.004} material={bayMaterial!} receiveShadow>
              <planeGeometry args={[bay.w, bay.h]} />
            </mesh>
          )}
          <mesh
            position-z={fresco ? 0.01 : CANVAS_OFFSET}
            userData={{ paintingId: painting.id, bake: "occluder" }}
          >
            {frescoGeometry ? <primitive object={frescoGeometry} attach="geometry" /> : <planeGeometry args={[w, h]} />}
            {theme.printSurface ? (
              // A print on paper: its own colours, no light or varnish on it.
              <meshBasicMaterial map={texture} fog={theme.canvasFog !== false} />
            ) : (
              // Varnished canvas: a thin clear coat over the paint, with relief from the strokes on high quality.
              <meshPhysicalMaterial
                ref={canvasMat}
                key={relief ? relief.uuid : "flat"}
                map={texture}
                {...(framed ? { emissiveMap: texture, emissive: framingColor, emissiveIntensity: 0 } : {})}
                {...(poolCompile ? { onBeforeCompile: poolCompile, customProgramCacheKey: () => `pool-${painting.id}` } : {})}
                roughness={0.62}
                metalness={0}
                normalMap={relief}
                normalScale={[reliefStrength, reliefStrength]}
                // (Under a framing light the varnish shows no glare: the light is evenly spread.)
                clearcoat={framed ? 0.08 : 0.35}
                clearcoatRoughness={0.38}
                fog={theme.canvasFog !== false}
                userData={{ envScale: 0.35 }}
              />
            )}
          </mesh>
          {/* Stretcher depth: dark sides so the canvas reads as an object, not a decal. */}
          {/* A painter's stretcher is about 2 cm deep; a hung one sits out from the wall. */}
          {!fresco && <mesh position-z={easel ? CANVAS_OFFSET - 0.013 : (CANVAS_OFFSET - 0.004) / 2} userData={OCCLUDER}>
            <boxGeometry args={[w, h, easel ? 0.02 : CANVAS_OFFSET - 0.004]} />
            {[0, 1, 2, 3, 4].map((i) => (
              // A painter's canvas shows its tacked linen edges; a hung one, dark sides.
              <meshStandardMaterial
                key={i}
                attach={`material-${i}`}
                color={easel ? "#9c8d70" : "#1a1410"}
                roughness={0.9}
              />
            ))}
            {/* The back, seen where a work floats free: raw linen, as on any canvas. */}
            <meshStandardMaterial
              attach="material-5"
              color="#a89a7c"
              roughness={1}
            />
          </mesh>}
          {!easel && !fresco && (
            <mesh
              geometry={frameGeometry}
              material={frameMaterial}
              castShadow
              receiveShadow
              userData={OCCLUDER}
            />
          )}
          {!easel && !fresco && linerGeometry && (
            <mesh
              geometry={linerGeometry}
              material={linerMaterial}
              userData={OCCLUDER}
            />
          )}
          {/* Hidden while the work is in close view, where the info card takes its place. */}
          <mesh
            position={[labelX, labelY, 0.008]}
            visible={!easel && !fresco && !focused && theme.labels !== false}
            userData={OCCLUDER}
          >
            <boxGeometry args={[LABEL.w, LABEL.h, 0.006]} />
            <meshStandardMaterial
              map={label}
              roughness={theme.label === "dark" ? 0.3 : 0.85}
            />
          </mesh>
        </group>
      </group>
      {fixture && (
        <mesh
          position={[fixture.x, fixture.y + 0.08, fixture.z]}
          userData={OCCLUDER}
        >
          <cylinderGeometry args={[0.045, 0.06, 0.16, 20]} />
          <meshStandardMaterial
            color="#0c0c0c"
            roughness={0.4}
            metalness={0.6}
          />
        </mesh>
      )}
    </>
  );
}

/**
 * A picture-frame ring with a stepped, bevelled profile, built as an extruded
 * rectangle with a rectangular hole. Its back sits on the wall (z = 0).
 */
function buildFrameGeometry(
  w: number,
  h: number,
  band: number,
  depth: number,
  gap = 0.002,
): THREE.BufferGeometry {
  const ox = w / 2 + band;
  const oy = h / 2 + band;
  const ix = w / 2 + gap;
  const iy = h / 2 + gap;
  const shape = new THREE.Shape();
  shape.moveTo(-ox, -oy);
  shape.lineTo(ox, -oy);
  shape.lineTo(ox, oy);
  shape.lineTo(-ox, oy);
  shape.closePath();
  const hole = new THREE.Path();
  hole.moveTo(-ix, -iy);
  hole.lineTo(-ix, iy);
  hole.lineTo(ix, iy);
  hole.lineTo(ix, -iy);
  hole.closePath();
  shape.holes.push(hole);
  const bevel = Math.min(band * 0.35, 0.02);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: depth - bevel,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel * 0.8,
    bevelSegments: 4,
    curveSegments: 1,
  });
  geo.translate(0, 0, bevel);
  return geo;
}

function buildLabelTexture(
  placed: PlacedPainting,
  style: "light" | "dark",
): THREE.Texture {
  const { painting } = placed;
  return textTexture(1024, 512, (ctx, W, H) => {
    const ink = style === "dark" ? "#d8d0bc" : "#1d1a16";
    const soft = style === "dark" ? "#9a927f" : "#5a534a";
    ctx.fillStyle = style === "dark" ? "#121a33" : "#f3efe6";
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = ink;
    ctx.textBaseline = "top";
    const pad = 64;
    ctx.font = '600 64px "Noto Serif TC", "Songti TC", "PMingLiU", serif';
    const titleLines = wrapText(ctx, painting.title.zh, W - pad * 2).slice(
      0,
      2,
    );
    titleLines.forEach((line, i) => ctx.fillText(line, pad, pad + i * 78));
    let y = pad + titleLines.length * 78 + 18;
    ctx.font = 'italic 34px Georgia, "Times New Roman", serif';
    ctx.fillStyle = soft;
    ctx.fillText(wrapText(ctx, painting.title.en, W - pad * 2)[0], pad, y);
    y += 64;
    ctx.font = '40px "Noto Sans TC", "PingFang TC", sans-serif';
    ctx.fillStyle = ink;
    ctx.fillText(`${painting.artist.zh}　${painting.year}`, pad, y);
    y += 56;
    ctx.font = '32px "Noto Sans TC", "PingFang TC", sans-serif';
    ctx.fillStyle = soft;
    ctx.fillText(wrapText(ctx, painting.collection.zh, W - pad * 2)[0], pad, y);
  });
}
