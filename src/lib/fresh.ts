import * as THREE from 'three';

declare const __BUILD_ID__: string;
declare const __PACKED__: string[];

/**
 * Each deploy's own version of a data file. Models, lightmaps and textures keep
 * their names from one deploy to the next while their contents change (a kit
 * rebuilt for a moved street, a re-bake). A browser that still holds the last
 * deploy's copy would draw the new page with the old model (on GitHub Pages a
 * file may be cached for ten minutes): windows hanging where the old street was.
 * So every relative URL the page loads carries the build's id.
 */
export const BUILD_ID: string = typeof __BUILD_ID__ === 'string' ? __BUILD_ID__ : 'dev';

/** Files a build ships packed, by the name the page asks for them under (scripts/pack-dist.mjs, which this must agree with). */
const PACKED = new Set(typeof __PACKED__ === 'object' ? __PACKED__ : []);
const packedName = (url: string) => (PACKED.has(url.replace(/^\.\//, '')) ? url.replace(/\.gltf\.json$/, '.glb').replace(/\.png$/, '.webp') : url);

/** The URL to load a data file from: this deploy's own copy, packed if the build packed it. */
export function fresh(url: string): string {
  if (/^(data:|blob:|https?:|\/\/)/.test(url) || /[?&]v=/.test(url)) return url;
  url = packedName(url);
  return `${url}${url.includes('?') ? '&' : '?'}v=${BUILD_ID}`;
}

/** three.js loaders (textures, images, files, glTF images) go through the default manager. */
THREE.DefaultLoadingManager.setURLModifier(fresh);
