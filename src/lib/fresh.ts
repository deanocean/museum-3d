import * as THREE from 'three';

declare const __BUILD_ID__: string;

/**
 * Each deploy's own version of a data file. Models, lightmaps and textures keep
 * their names from one deploy to the next while their contents change (a kit
 * rebuilt for a moved street, a re-bake). A browser that still holds the last
 * deploy's copy would draw the new page with the old model (on GitHub Pages a
 * file may be cached for ten minutes): windows hanging where the old street was.
 * So every relative URL the page loads carries the build's id.
 */
export const BUILD_ID: string = typeof __BUILD_ID__ === 'string' ? __BUILD_ID__ : 'dev';

export function fresh(url: string): string {
  if (/^(data:|blob:|https?:|\/\/)/.test(url) || /[?&]v=/.test(url)) return url;
  return `${url}${url.includes('?') ? '&' : '?'}v=${BUILD_ID}`;
}

/** three.js loaders (textures, images, files, glTF images) go through the default manager. */
THREE.DefaultLoadingManager.setURLModifier(fresh);
