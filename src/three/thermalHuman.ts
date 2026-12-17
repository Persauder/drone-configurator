import * as THREE from 'three';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';
import { loadGltfAsset } from './modelLoader';
import { attachThermalField } from './thermalField';

export const THERMAL_HUMAN_PATH = '/models/demos/thermal/human.glb';
export const THERMAL_HUMAN_HEIGHT_M = 1.78;

let templatePromise: Promise<Awaited<ReturnType<typeof loadGltfAsset>>> | undefined;
let cachedTemplate: Awaited<ReturnType<typeof loadGltfAsset>> | undefined;

function loadTemplate(): Promise<Awaited<ReturnType<typeof loadGltfAsset>>> {
  if (!templatePromise) {
    templatePromise = loadGltfAsset(THERMAL_HUMAN_PATH)
      .then((gltf) => {
        cachedTemplate = gltf;
        return gltf;
      })
      .catch((error: unknown) => {
        templatePromise = undefined;
        throw error;
      });
  }
  return templatePromise;
}

export interface ThermalHumanInstance {
  readonly root: THREE.Group;
  readonly meshes: readonly THREE.Mesh[];
  readonly clipName: string;
  readonly clipDuration: number;
  update(elapsedSeconds: number): void;
  dispose(): void;
}

export async function createThermalHumanInstance(): Promise<ThermalHumanInstance> {
  const template = await loadTemplate();
  const root = cloneSkeleton(template.scene) as THREE.Group;
  root.name = 'ThermalHuman';

  // The approved source no longer contains these, but keep the cleanup for
  // safety if the optimized GLB is ever rebuilt from the raw pack.
  const remove: THREE.Object3D[] = [];
  root.traverse((part) => {
    if (part.name === 'Icosphere' || part.name === 'Phone') remove.push(part);
  });
  for (const part of remove) part.removeFromParent();

  const meshes: THREE.Mesh[] = [];
  root.traverse((part) => {
    if (!(part instanceof THREE.Mesh)) return;
    part.geometry = part.geometry.clone();
    const sourceMaterials = Array.isArray(part.material) ? part.material : [part.material];
    const cloned = sourceMaterials.map((material) => material.clone());
    part.material = Array.isArray(part.material) ? cloned : cloned[0];
    part.castShadow = true;
    // Self-shadow reception on a dense skinned character produces acne at the
    // shadow-map resolution used by the configurator. The human still casts a
    // contact shadow onto the ground; the environment receives lighting.
    part.receiveShadow = false;
    // Animated skinned bounds are not reliably updated by Three.js; disabling
    // frustum culling avoids the subject disappearing when the drone circles it.
    part.frustumCulled = false;
    meshes.push(part);
  });
  if (meshes.length === 0) throw new Error('Thermal human GLB contains no mesh.');

  // Normalise height and place the soles exactly on the human anchor.
  root.updateMatrixWorld(true);
  const initialBox = new THREE.Box3().setFromObject(root);
  const initialHeight = initialBox.getSize(new THREE.Vector3()).y;
  if (!Number.isFinite(initialHeight) || initialHeight <= 0) {
    throw new Error('Thermal human GLB has an invalid height.');
  }
  root.scale.setScalar(THERMAL_HUMAN_HEIGHT_M / initialHeight);
  root.position.set(0, 0, 0);
  root.updateMatrixWorld(true);
  const scaledBox = new THREE.Box3().setFromObject(root);
  root.position.y = -scaledBox.min.y;
  root.updateMatrixWorld(true);

  attachThermalField(root);

  const clip = template.animations.find((candidate) => /idle/i.test(candidate.name))
    ?? template.animations.find((candidate) => /standing/i.test(candidate.name))
    ?? template.animations[0];
  const mixer = clip ? new THREE.AnimationMixer(root) : undefined;
  const clipDuration = clip?.duration ?? 0;
  if (clip && mixer) {
    const action = mixer.clipAction(clip);
    action.setLoop(THREE.LoopRepeat, Infinity);
    action.play();
    mixer.setTime(0);
  }

  return {
    root,
    meshes,
    clipName: clip?.name ?? '',
    clipDuration,
    update(elapsed) {
      if (mixer && clipDuration > 0) mixer.setTime(elapsed % clipDuration);
    },
    dispose() {
      mixer?.stopAllAction();
      if (mixer) mixer.uncacheRoot(root);
      for (const mesh of meshes) {
        const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const material of materials) material.dispose();
        mesh.geometry.dispose();
      }
      root.removeFromParent();
    },
  };
}

export function hasCachedThermalHuman(): boolean {
  return cachedTemplate !== undefined;
}
