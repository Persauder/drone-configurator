import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { loadGltfAsset } from '../modelLoader';
import { resolveAssemblyModel } from '../assemblyModels';
import { BATTERY_MOTION_PATH } from '../batteryModels';
import { CAMERA_MOTION_PATH } from '../cameraModels';
import { GIMBAL_MOTION_PATH, GIMBAL_CAMERA_MOTION_PATH } from '../gimbalModels';

interface MotionCaches {
  assemblyCache: Map<string, Promise<GLTF>>;
  batteryMotionCache: Map<string, Promise<GLTF>>;
}

export interface MotionAssets {
  loadMotionAsset(): Promise<GLTF>;
  loadBatteryMotionAsset(): Promise<GLTF>;
  loadCameraMotionAsset(): Promise<GLTF | undefined>;
  loadGimbalMotionAsset(): Promise<GLTF | undefined>;
  loadGimbalCameraMotionAsset(): Promise<GLTF | undefined>;
}

export function createMotionAssets(caches: MotionCaches): MotionAssets {
  const {
    assemblyCache,
    batteryMotionCache,
  } = caches;
  const cameraMotionCache = new Map<string, Promise<GLTF | undefined>>();
  const gimbalMotionCache = new Map<string, Promise<GLTF | undefined>>();
  const gimbalCameraMotionCache = new Map<string, Promise<GLTF | undefined>>();

  const loadMotionAsset = (): Promise<GLTF> => {
    const path = resolveAssemblyModel('frame-aster-450', 4)!;
    let ready = assemblyCache.get(path);
    if (!ready) {
      ready = loadGltfAsset(path).catch((error: unknown) => {
        assemblyCache.delete(path);
        throw error;
      });
      assemblyCache.set(path, ready);
    }
    return ready;
  };

  const loadBatteryMotionAsset = (): Promise<GLTF> => {
    const path = BATTERY_MOTION_PATH;
    let ready = batteryMotionCache.get(path);
    if (!ready) {
      ready = loadGltfAsset(path).catch((error: unknown) => {
        batteryMotionCache.delete(path);
        console.warn('Battery-only motion unavailable; using full assembly motion.', error);
        return loadMotionAsset();
      });
      batteryMotionCache.set(path, ready);
    }
    return ready;
  };

  const loadCameraMotionAsset = (): Promise<GLTF | undefined> => {
    const path = CAMERA_MOTION_PATH;
    let ready = cameraMotionCache.get(path);
    if (!ready) {
      ready = loadGltfAsset(path).catch((error: unknown) => {
        cameraMotionCache.delete(path);
        console.warn('Aster 450 camera motion unavailable; mounting it in its final position.', error);
        return undefined;
      });
      cameraMotionCache.set(path, ready);
    }
    return ready;
  };

  const loadGimbalMotionAsset = (): Promise<GLTF | undefined> => {
    const path = GIMBAL_MOTION_PATH;
    let ready = gimbalMotionCache.get(path);
    if (!ready) {
      ready = loadGltfAsset(path).catch((error: unknown) => {
        gimbalMotionCache.delete(path);
        console.warn('Aster 450 gimbal motion unavailable; mounting it in its final position.', error);
        return undefined;
      });
      gimbalMotionCache.set(path, ready);
    }
    return ready;
  };

  const loadGimbalCameraMotionAsset = (): Promise<GLTF | undefined> => {
    const path = GIMBAL_CAMERA_MOTION_PATH;
    let ready = gimbalCameraMotionCache.get(path);
    if (!ready) {
      ready = loadGltfAsset(path).catch((error: unknown) => {
        gimbalCameraMotionCache.delete(path);
        console.warn('Aster 450 gimbal camera motion unavailable; mounting it in its final position.', error);
        return undefined;
      });
      gimbalCameraMotionCache.set(path, ready);
    }
    return ready;
  };

  return {
    loadMotionAsset,
    loadBatteryMotionAsset,
    loadCameraMotionAsset,
    loadGimbalMotionAsset,
    loadGimbalCameraMotionAsset,
  };
}
