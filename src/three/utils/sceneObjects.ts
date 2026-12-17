import * as THREE from 'three';

/** Apply the shared shadow policy to an imported component hierarchy. */
export function markMeshesRenderable(root: THREE.Object3D): void {
  root.traverse((part) => {
    if (part instanceof THREE.Mesh) {
      part.castShadow = true;
      part.receiveShadow = true;
    }
  });
}

/**
 * Every approved small motor exposes one model-specific PropellerMount anchor
 * (SmallMotorOpen_PropellerMount, SmallMotor_M2814_PropellerMount, ...).
 * Resolve it structurally and alias it to the stable runtime contract.
 */
export function findModelPropellerMount(root: THREE.Object3D): THREE.Object3D | undefined {
  let found: THREE.Object3D | undefined;
  root.traverse((part) => {
    if (!found && part.name.endsWith('_PropellerMount')) found = part;
  });
  return found;
}

/**
 * Dispose only procedural fallback resources. Cached GLB clones share their
 * geometry and materials, so imported assets must not be disposed here.
 */
export function disposeProceduralObject(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  root.traverse((part) => {
    if (part instanceof THREE.Mesh) {
      geometries.add(part.geometry);
      const meshMaterials = Array.isArray(part.material) ? part.material : [part.material];
      meshMaterials.forEach((material: THREE.Material) => materials.add(material));
    }
  });
  geometries.forEach((geometry) => geometry.dispose());
  materials.forEach((material) => material.dispose());
}
