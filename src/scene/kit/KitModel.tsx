import { useEffect, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

/**
 * A kit built in Blender (see exportKit): one model, in the root's own space,
 * standing in for every part tagged userData.kit under that root. Until it
 * has loaded (or if it is missing) the page's own simple parts show; once it
 * is in, they are hidden.
 *
 * The model's materials are named after the page's: `material(name)` gives
 * the page's material, which is cloned to take the model's vertex colours
 * (Blender bakes ambient occlusion and wear into them).
 */
export function KitModel({
  url,
  root,
  material,
}: {
  url: string;
  root: React.RefObject<THREE.Object3D | null>;
  material: (name: string) => THREE.Material | undefined;
}) {
  const [model, setModel] = useState<THREE.Object3D | null>(null);
  useEffect(() => {
    let alive = true;
    new GLTFLoader().loadAsync(url).then(
      (g) => {
        if (!alive) return;
        const cache = new Map<string, THREE.Material>();
        g.scene.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (!mesh.isMesh) return;
          const own = mesh.material as THREE.MeshStandardMaterial;
          const name = own.name.replace(/\.\d+$/, '');
          const colours = !!mesh.geometry.getAttribute('color');
          const key = `${name}|${colours}`;
          let m = cache.get(key);
          if (!m) {
            const page = material(name);
            if (page) {
              m = page.clone();
              (m as THREE.MeshStandardMaterial).vertexColors = colours;
            } else {
              own.vertexColors = colours;
              m = own;
            }
            cache.set(key, m);
          }
          mesh.material = m;
          mesh.castShadow = mesh.receiveShadow = true;
        });
        g.scene.userData.kitSkip = true;
        // In a light bake the kit only casts shadow; it keeps live light (like the scanned props).
        g.scene.userData.bake = 'occluder';
        root.current?.traverse((o) => {
          if (o.userData.kit && !o.userData.kit.keep) o.visible = false;
        });
        setModel(g.scene);
      },
      (e) => console.warn(`[kit] ${url}:`, e),
    );
    return () => {
      alive = false;
    };
  }, [url, root, material]);
  return model ? <primitive object={model} /> : null;
}
