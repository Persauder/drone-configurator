import type * as THREE from 'three';
import { loadGltfAsset } from '../modelLoader';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';

export type ComponentCache = Map<string, Promise<THREE.Group>>;

export function loadComponentTemplate(path: string, cache: ComponentCache): Promise<THREE.Group> {
  let ready = cache.get(path);
  if (!ready) {
    ready = loadGltfAsset(path).then((asset) => asset.scene).catch((error: unknown) => {
      cache.delete(path);
      throw error;
    });
    cache.set(path, ready);
  }
  return ready;
}

export function loadOptionalMotion(
  path: string,
  cache: Map<string, Promise<GLTF | undefined>>,
  warning: string,
): Promise<GLTF | undefined> {
  let ready = cache.get(path);
  if (!ready) {
    ready = loadGltfAsset(path).catch((error: unknown) => {
      cache.delete(path);
      console.warn(warning, error);
      return undefined;
    });
    cache.set(path, ready);
  }
  return ready;
}
