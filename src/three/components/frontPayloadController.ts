import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { CAMERA_CATALOG_ID, CAMERA_MODEL_PATH } from '../cameraModels';
import { GIMBAL_CATALOG_ID, GIMBAL_MODEL_PATH } from '../gimbalModels';
import {
  prepareCameraInstallation,
  prepareGimbalCameraInstallation,
  prepareGimbalInstallation,
} from '../selectionAnimations';
import type { SelectionPlayback } from '../selectionAnimations';
import { loadComponentTemplate } from '../utils/assetCache';
import {
  beginAssetLoad,
  clearAssetFailure,
  failAssetLoad,
  finishAssetLoad,
} from '../assetStatus';

interface FrontPayloadDependencies {
  getFrame(): THREE.Group | undefined;
  isFrameAssembled(): boolean;
  isFallback(): boolean;
  getCurrentFrameId(): string | undefined;
  getCurrentRotorCount(): number | undefined;
  getLoadedFrameId(): string | undefined;
  getLoadedRotorCount(): number | undefined;
  isFlightDemoActive(): boolean;
  cancelFlightDemo(): void;
  isRequiredElectronicsActive(): boolean;
  loadCameraMotionAsset(): Promise<GLTF | undefined>;
  loadGimbalMotionAsset(): Promise<GLTF | undefined>;
  loadGimbalCameraMotionAsset(): Promise<GLTF | undefined>;
  cameraCache: Map<string, Promise<THREE.Group>>;
  gimbalCache: Map<string, Promise<THREE.Group>>;
}

export interface FrontPayloadController {
  set(cameraId?: string, gimbalId?: string): Promise<void>;
  setCamera(cameraId?: string): Promise<void>;
  setGimbal(gimbalId?: string): Promise<void>;
  mount(): Promise<void>;
  clear(): void;
  resetSelection(): void;
  completeCameraSelection(): void;
  completeGimbalSelection(): void;
  completeGimbalCameraSelection(): void;
  completeSelection(): void;
  update(delta: number): void;
  seek(seconds: number): boolean;
  isMotionActive(): boolean;
  recordCameraDuration(value: number): void;
  recordGimbalDuration(value: number): void;
  recordGimbalCameraDuration(value: number): void;
  readonly selectedCameraId: string | undefined;
  readonly selectedGimbalId: string | undefined;
  readonly mountedCamera: THREE.Group | undefined;
  readonly mountedGimbal: THREE.Group | undefined;
  readonly mountedGimbalCameraNode: THREE.Object3D | undefined;
  readonly stage: 'idle' | 'gimbal' | 'camera';
  readonly done: Promise<void>;
  readonly ready: Promise<void>;
  readonly mode: 'camera' | 'gimbal' | undefined;
  readonly cameraAssembled: boolean;
  readonly gimbalAssembled: boolean;
  readonly gimbalMotion: SelectionPlayback | undefined;
  readonly gimbalCameraMotion: SelectionPlayback | undefined;
  readonly cameraMotion: SelectionPlayback | undefined;
  readonly cameraDuration: number;
  readonly gimbalDuration: number;
  readonly gimbalCameraDuration: number;
}

export function createFrontPayloadController(
  deps: FrontPayloadDependencies,
): FrontPayloadController {
  let selectedCameraId: string | undefined;
  let selectedGimbalId: string | undefined;
  let version = 0;
  let ready: Promise<void> = Promise.resolve();
  let done: Promise<void> = Promise.resolve();
  let resolveDone: (() => void) | undefined;
  let mountedCamera: THREE.Group | undefined;
  let mountedGimbal: THREE.Group | undefined;
  let mountedGimbalCameraNode: THREE.Object3D | undefined;
  let cameraMotion: SelectionPlayback | undefined;
  let gimbalMotion: SelectionPlayback | undefined;
  let gimbalCameraMotion: SelectionPlayback | undefined;
  let stage: 'idle' | 'gimbal' | 'camera' = 'idle';
  let cameraAssembled = false;
  let gimbalAssembled = false;
  let cameraDuration = 0;
  let gimbalDuration = 0;
  let gimbalCameraDuration = 0;

  const beginCompletion = (): void => {
    if (!resolveDone) {
      done = new Promise<void>((resolve) => { resolveDone = resolve; });
    }
  };

  const finishCompletion = (): void => {
    const resolve = resolveDone;
    resolveDone = undefined;
    resolve?.();
  };

  const clear = (): void => {
    ++version;
    cameraMotion?.cancel();
    cameraMotion = undefined;
    gimbalMotion?.cancel();
    gimbalMotion = undefined;
    gimbalCameraMotion?.cancel();
    gimbalCameraMotion = undefined;
    stage = 'idle';
    mountedCamera?.removeFromParent();
    mountedCamera = undefined;
    mountedGimbal?.removeFromParent();
    mountedGimbal = undefined;
    mountedGimbalCameraNode = undefined;
    cameraAssembled = false;
    gimbalAssembled = false;
    if (resolveDone) {
      const resolve = resolveDone;
      resolveDone = undefined;
      resolve();
    }
    done = Promise.resolve();
  };

  const mount = (): Promise<void> => {
    clear();
    const requestVersion = version;
    const frame = deps.getFrame();
    if (!selectedCameraId || selectedCameraId !== CAMERA_CATALOG_ID || !frame
      || !deps.isFrameAssembled() || deps.isFallback()
      || deps.getCurrentFrameId() !== 'frame-aster-450' || deps.getCurrentRotorCount() !== 4
      || deps.getLoadedFrameId() !== deps.getCurrentFrameId()
      || deps.getLoadedRotorCount() !== deps.getCurrentRotorCount()) {
      ready = Promise.resolve();
      return ready;
    }
    const anchor = frame.getObjectByName('SmallQuad_CameraMount');
    if (!anchor) {
      console.warn('Aster 450 frame is missing SmallQuad_CameraMount; front payload was not placed.');
      ready = Promise.resolve();
      return ready;
    }
    beginCompletion();

    if (selectedGimbalId === GIMBAL_CATALOG_ID) {
      const label = 'the selected gimbal camera model';
      const token = beginAssetLoad('gimbal', label);
      ready = Promise.all([
        loadComponentTemplate(GIMBAL_MODEL_PATH, deps.gimbalCache),
        deps.loadGimbalMotionAsset(),
        deps.loadGimbalCameraMotionAsset(),
      ]).then(([template, gimbalAsset, cameraAsset]) => {
        if (requestVersion !== version || frame !== deps.getFrame() || !selectedCameraId
          || selectedGimbalId !== GIMBAL_CATALOG_ID) {
          finishAssetLoad('gimbal', token);
          return;
        }
        const gimbalGroup = new THREE.Group();
        gimbalGroup.name = 'SmallQuad_Gimbal';
        gimbalGroup.visible = true;
        const visual = template.clone(true);
        visual.name = 'SelectedGimbalVisual';
        visual.traverse((part) => {
          if (part !== visual && part.name === 'SmallQuad_Gimbal') part.name = 'SmallGimbal_Assembly';
          if (part instanceof THREE.Mesh) { part.castShadow = true; part.receiveShadow = true; }
        });
        gimbalGroup.add(visual);
        anchor.add(gimbalGroup);
        const cameraNode = gimbalGroup.getObjectByName('SmallQuad_GimbalCamera');
        if (!cameraNode) {
          console.warn('Gimbal GLB is missing SmallQuad_GimbalCamera; front payload was not placed.');
          gimbalGroup.removeFromParent();
          failAssetLoad(
            'gimbal',
            token,
            label,
            new Error('Gimbal GLB is missing SmallQuad_GimbalCamera.'),
            () => { void mount(); },
          );
          finishCompletion();
          return;
        }
        cameraNode.visible = false;
        mountedGimbal = gimbalGroup;
        mountedGimbalCameraNode = cameraNode;
        if (gimbalAsset) {
          try {
            const prepared = prepareGimbalInstallation(gimbalGroup, gimbalAsset.animations);
            gimbalMotion = prepared.playback;
            gimbalDuration = prepared.window.duration;
          } catch (error) {
            console.warn('Aster 450 gimbal clip could not bind; mounting it in its final position.', error);
          }
        }
        if (cameraAsset) {
          try {
            const prepared = prepareGimbalCameraInstallation(gimbalGroup, cameraAsset.animations);
            gimbalCameraMotion = prepared.playback;
            gimbalCameraDuration = prepared.window.duration;
          } catch (error) {
            console.warn('Aster 450 gimbal camera clip could not bind; mounting it in its final position.', error);
          }
        }
        if (gimbalMotion) {
          stage = 'gimbal';
          gimbalAssembled = false;
          cameraAssembled = false;
        } else {
          cameraNode.visible = true;
          if (gimbalCameraMotion) {
            stage = 'camera';
            gimbalAssembled = true;
            cameraAssembled = false;
          } else {
            stage = 'idle';
            gimbalAssembled = true;
            cameraAssembled = true;
            finishCompletion();
          }
        }
        finishAssetLoad('gimbal', token);
      }, (error: unknown) => {
        if (requestVersion === version) {
          failAssetLoad('gimbal', token, label, error, () => { void mount(); });
          console.warn(`Gimbal GLB "${GIMBAL_MODEL_PATH}" unavailable.`, error);
          finishCompletion();
        } else {
          finishAssetLoad('gimbal', token);
        }
      });
      return ready;
    }

    const label = 'the selected RGB camera model';
    const token = beginAssetLoad('camera', label);
    ready = Promise.all([
      loadComponentTemplate(CAMERA_MODEL_PATH, deps.cameraCache),
      deps.loadCameraMotionAsset(),
    ]).then(([template, asset]) => {
      if (requestVersion !== version || frame !== deps.getFrame() || !selectedCameraId
        || selectedGimbalId === GIMBAL_CATALOG_ID) {
        finishAssetLoad('camera', token);
        return;
      }
      const cameraGroup = new THREE.Group();
      cameraGroup.name = 'SmallQuad_Camera';
      cameraGroup.visible = false;
      const visual = template.clone(true);
      visual.name = 'SelectedCameraVisual';
      visual.traverse((part) => {
        if (part instanceof THREE.Mesh) { part.castShadow = true; part.receiveShadow = true; }
      });
      cameraGroup.add(visual);
      anchor.add(cameraGroup);
      mountedCamera = cameraGroup;
      if (asset) {
        try {
          const prepared = prepareCameraInstallation(cameraGroup, asset.animations);
          cameraMotion = prepared.playback;
          cameraDuration = prepared.window.duration;
        } catch (error) {
          console.warn('Aster 450 camera clip could not bind; mounting it in its final position.', error);
        }
      }
      cameraGroup.visible = true;
      stage = cameraMotion ? 'camera' : 'idle';
      cameraAssembled = !cameraMotion;
      gimbalAssembled = true;
      finishAssetLoad('camera', token);
      if (!cameraMotion) finishCompletion();
    }, (error: unknown) => {
      if (requestVersion === version) {
        failAssetLoad('camera', token, label, error, () => { void mount(); });
        console.warn(`Camera GLB "${CAMERA_MODEL_PATH}" unavailable.`, error);
        finishCompletion();
      } else {
        finishAssetLoad('camera', token);
      }
    });
    return ready;
  };

  const set = (cameraId?: string, gimbalId?: string): Promise<void> => {
    if (deps.isFlightDemoActive()) deps.cancelFlightDemo();
    clearAssetFailure('camera');
    clearAssetFailure('gimbal');
    selectedCameraId = cameraId;
    selectedGimbalId = gimbalId;
    if (!cameraId) {
      clear();
      ready = Promise.resolve();
      return ready;
    }
    if (deps.isRequiredElectronicsActive()) {
      // The frame chain will mount the payload after required electronics.
      ready = Promise.resolve();
      return ready;
    }
    ready = mount();
    return ready;
  };

  const completeCameraSelection = (): void => {
    if (!cameraMotion) return;
    cameraMotion.finish();
    cameraMotion = undefined;
    stage = 'idle';
    cameraAssembled = true;
    finishCompletion();
  };

  const completeGimbalSelection = (): void => {
    if (!gimbalMotion) return;
    gimbalMotion.finish();
    gimbalMotion = undefined;
    gimbalAssembled = true;
    if (mountedGimbalCameraNode) mountedGimbalCameraNode.visible = true;
    if (gimbalCameraMotion) {
      stage = 'camera';
    } else {
      stage = 'idle';
      cameraAssembled = true;
      finishCompletion();
    }
  };

  const completeGimbalCameraSelection = (): void => {
    if (!gimbalCameraMotion) return;
    gimbalCameraMotion.finish();
    gimbalCameraMotion = undefined;
    stage = 'idle';
    cameraAssembled = true;
    finishCompletion();
  };

  const completeSelection = (): void => {
    if (gimbalMotion) {
      gimbalMotion.finish();
      gimbalMotion = undefined;
      gimbalAssembled = true;
      if (mountedGimbalCameraNode) mountedGimbalCameraNode.visible = true;
    }
    if (gimbalCameraMotion) {
      gimbalCameraMotion.finish();
      gimbalCameraMotion = undefined;
    }
    if (cameraMotion) {
      cameraMotion.finish();
      cameraMotion = undefined;
    }
    if (mountedCamera || mountedGimbal) {
      stage = 'idle';
      cameraAssembled = true;
      finishCompletion();
    }
  };

  const update = (delta: number): void => {
    if (gimbalMotion && gimbalMotion.update(delta)) completeGimbalSelection();
    if (gimbalCameraMotion && stage === 'camera'
      && gimbalCameraMotion.update(delta)) completeGimbalCameraSelection();
    if (cameraMotion && cameraMotion.update(delta)) completeCameraSelection();
  };

  const seek = (seconds: number): boolean => {
    if (gimbalMotion) {
      gimbalMotion.seek(seconds);
      if (gimbalMotion.time >= gimbalMotion.duration) completeGimbalSelection();
      return true;
    }
    if (gimbalCameraMotion) {
      gimbalCameraMotion.seek(seconds);
      if (gimbalCameraMotion.time >= gimbalCameraMotion.duration) completeGimbalCameraSelection();
      return true;
    }
    if (cameraMotion) {
      cameraMotion.seek(seconds);
      if (cameraMotion.time >= cameraMotion.duration) completeCameraSelection();
      return true;
    }
    return false;
  };

  return {
    set,
    setCamera: (cameraId) => set(cameraId, selectedGimbalId),
    setGimbal: (gimbalId) => set(selectedCameraId, gimbalId),
    mount,
    clear,
    resetSelection() {
      selectedCameraId = undefined;
      selectedGimbalId = undefined;
      clear();
    },
    completeCameraSelection,
    completeGimbalSelection,
    completeGimbalCameraSelection,
    completeSelection,
    update,
    seek,
    isMotionActive: () => Boolean(gimbalMotion || gimbalCameraMotion || cameraMotion),
    recordCameraDuration: (value) => { cameraDuration = value; },
    recordGimbalDuration: (value) => { gimbalDuration = value; },
    recordGimbalCameraDuration: (value) => { gimbalCameraDuration = value; },
    get selectedCameraId() { return selectedCameraId; },
    get selectedGimbalId() { return selectedGimbalId; },
    get mountedCamera() { return mountedCamera; },
    get mountedGimbal() { return mountedGimbal; },
    get mountedGimbalCameraNode() { return mountedGimbalCameraNode; },
    get stage() { return stage; },
    get done() { return done; },
    get ready() { return ready; },
    get mode() {
      return selectedGimbalId === GIMBAL_CATALOG_ID ? 'gimbal' : selectedCameraId ? 'camera' : undefined;
    },
    get cameraAssembled() { return cameraAssembled; },
    get gimbalAssembled() { return gimbalAssembled; },
    get gimbalMotion() { return gimbalMotion; },
    get gimbalCameraMotion() { return gimbalCameraMotion; },
    get cameraMotion() { return cameraMotion; },
    get cameraDuration() { return cameraDuration; },
    get gimbalDuration() { return gimbalDuration; },
    get gimbalCameraDuration() { return gimbalCameraDuration; },
  };
}
