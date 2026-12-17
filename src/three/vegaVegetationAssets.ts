import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { loadGltfAsset } from './modelLoader';

/**
 * Shared, cached CC0 Poly Haven vegetation assets for the VEGA agricultural
 * environment (and future agricultural demos). Template resources stay cached
 * and shared across environment instances; each environment clones meshes or
 * builds instanced batches without loading/parsing the assets again.
 */
export const VEGA_VEGETATION_BASE = '/models/demos/agriculture/vegetation';

export const VEGA_VEGETATION_URLS = Object.freeze({
  treeBillboard: `${VEGA_VEGETATION_BASE}/tree_small_02_billboard.png`,
  shrubModel: `${VEGA_VEGETATION_BASE}/shrub_02.glb`,
  shrubBillboard: `${VEGA_VEGETATION_BASE}/shrub_02_a_billboard.png`,
  grassLarge: `${VEGA_VEGETATION_BASE}/grass_medium_large.glb`,
  grassMid: `${VEGA_VEGETATION_BASE}/grass_medium_mid.glb`,
  grassTall: `${VEGA_VEGETATION_BASE}/grass_medium_tall.glb`,
});

const templateCache = new Map<string, Promise<THREE.Object3D>>();
const textureCache = new Map<string, Promise<THREE.Texture>>();

export function loadVegaVegetationTemplate(url: string): Promise<THREE.Object3D> {
  let pending = templateCache.get(url);
  if (!pending) {
    pending = loadGltfAsset(url)
      .then((asset: GLTF) => asset.scene)
      .catch((error: unknown) => {
        templateCache.delete(url);
        throw error;
      });
    templateCache.set(url, pending);
  }
  return pending;
}

export function loadVegaVegetationTexture(url: string): Promise<THREE.Texture> {
  let pending = textureCache.get(url);
  if (!pending) {
    pending = (async () => {
      if (typeof document === 'undefined') {
        const fallback = new THREE.Texture();
        fallback.name = url.split('/').pop() ?? 'vegetation-texture';
        fallback.colorSpace = THREE.SRGBColorSpace;
        return fallback;
      }
      return await new Promise<THREE.Texture>((resolve, reject) => {
        new THREE.TextureLoader().load(
          url,
          (texture) => {
            texture.name = url.split('/').pop() ?? 'vegetation-texture';
            texture.colorSpace = THREE.SRGBColorSpace;
            texture.anisotropy = 8;
            texture.minFilter = THREE.LinearMipmapLinearFilter;
            texture.magFilter = THREE.LinearFilter;
            texture.needsUpdate = true;
            resolve(texture);
          },
          undefined,
          (error) => reject(error),
        );
      });
    })().catch((error: unknown) => {
      textureCache.delete(url);
      throw error;
    });
    textureCache.set(url, pending);
  }
  return pending;
}

/** Extract the first renderable mesh from a cached vegetation template. */
export function firstVegetationMesh(
  root: THREE.Object3D,
): THREE.Mesh | undefined {
  let found: THREE.Mesh | undefined;
  root.traverse((part) => {
    if (!found && (part as THREE.Mesh).isMesh) found = part as THREE.Mesh;
  });
  return found;
}

export function disposeClonedVegetation(root: THREE.Object3D): void {
  // Geometry, materials and textures are owned by the shared template cache.
  root.removeFromParent();
  root.traverse((part) => {
    const mesh = part as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.geometry = undefined as unknown as THREE.BufferGeometry;
      (mesh as THREE.Mesh).material = undefined as unknown as THREE.Material;
    }
  });
}
