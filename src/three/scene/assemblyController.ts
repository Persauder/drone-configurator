import * as THREE from 'three';
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { loadGltfAsset } from '../modelLoader';
import { resolvePresentationModel } from '../assemblyModels';
import { CAMERA_MODEL_PATH } from '../cameraModels';
import { GIMBAL_CATALOG_ID, GIMBAL_MODEL_PATH } from '../gimbalModels';
import {
  prepareCameraInstallation,
  prepareGimbalCameraInstallation,
  prepareGimbalInstallation,
} from '../selectionAnimations';
import type { SelectionPlayback } from '../selectionAnimations';
import { loadComponentTemplate } from '../utils/assetCache';

export type AssemblyStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'complete' | 'error';

interface AssemblyDependencies {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  getGroundY(): number;
  getCurrentFrame(): THREE.Group | undefined;
  getCurrentFrameId(): string | undefined;
  getCurrentRotorCount(): number | undefined;
  getSelectedCameraId(): string | undefined;
  getSelectedGimbalId(): string | undefined;
  setModelBounds(bounds: THREE.Box3): void;
  frameModel(resetView: boolean): void;
  cancelFlightDemo(): void;
  completeFrameSelection(): void;
  clearRequiredElectronics(): void;
  restoreConfiguration(): void;
  completeEscSelection(): void;
  completeBatterySelection(): void;
  completeMotorSelection(): void;
  completePropellerSelection(): void;
  completeFrontPayloadSelection(): void;
  getEscReady(): Promise<void>;
  getBatteryReady(): Promise<void>;
  getMotorReady(): Promise<void>;
  getPropellerReady(): Promise<void>;
  assemblyCache: Map<string, Promise<GLTF>>;
  cameraCache: Map<string, Promise<THREE.Group>>;
  gimbalCache: Map<string, Promise<THREE.Group>>;
  loadCameraMotionAsset(): Promise<GLTF | undefined>;
  loadGimbalMotionAsset(): Promise<GLTF | undefined>;
  loadGimbalCameraMotionAsset(): Promise<GLTF | undefined>;
  setCameraSelectionDuration(duration: number): void;
  setGimbalSelectionDuration(duration: number): void;
  setGimbalCameraSelectionDuration(duration: number): void;
}

export interface AssemblyController {
  enter(): Promise<boolean>;
  pause(): void;
  resume(): void;
  restart(): void;
  seek(seconds: number): void;
  exit(restore?: boolean): void;
  update(delta: number): boolean;
  isActive(): boolean;
  isActiveOrLoading(): boolean;
  onStatusChange(listener: (status: AssemblyStatus) => void): void;
  readonly status: AssemblyStatus;
  readonly duration: number;
  readonly time: number;
  readonly baseDuration: number;
  readonly payloadStart: number;
  readonly payloadMode: 'camera' | 'gimbal' | undefined;
  readonly payloadStage: 'idle' | 'gimbal' | 'camera';
  readonly payloadActive: boolean;
}

export function createAssemblyController(deps: AssemblyDependencies): AssemblyController {
  let version = 0;
  let root: THREE.Group | undefined;
  let mixer: THREE.AnimationMixer | undefined;
  let actions: THREE.AnimationAction[] = [];
  let duration = 0;
  let time = 0;
  let status: AssemblyStatus = 'idle';
  let statusListener: ((status: AssemblyStatus) => void) | undefined;
  let payloadRoot: THREE.Group | undefined;
  let payloadCameraNode: THREE.Object3D | undefined;
  let payloadMode: 'camera' | 'gimbal' | undefined;
  let payloadGimbalMotion: SelectionPlayback | undefined;
  let payloadCameraMotion: SelectionPlayback | undefined;
  let payloadStage: 'idle' | 'gimbal' | 'camera' = 'idle';
  let payloadStart = 0;
  let baseDuration = 0;
  let payloadGimbalClips: readonly THREE.AnimationClip[] | undefined;
  let payloadCameraClips: readonly THREE.AnimationClip[] | undefined;
  let payloadGimbalDuration = 0;

  const setStatus = (next: AssemblyStatus): void => {
    status = next;
    statusListener?.(next);
  };

  const clearPayload = (): void => {
    payloadGimbalMotion?.cancel();
    payloadGimbalMotion = undefined;
    payloadCameraMotion?.cancel();
    payloadCameraMotion = undefined;
    payloadStage = 'idle';
    payloadRoot?.removeFromParent();
    payloadRoot = undefined;
    payloadCameraNode = undefined;
    payloadMode = undefined;
    payloadGimbalClips = undefined;
    payloadCameraClips = undefined;
    payloadStart = 0;
    baseDuration = 0;
  };

  const buildPayloadPlaybacks = (): void => {
    payloadGimbalMotion?.cancel();
    payloadGimbalMotion = undefined;
    payloadCameraMotion?.cancel();
    payloadCameraMotion = undefined;
    if (!payloadRoot) return;
    if (payloadMode === 'gimbal') {
      if (payloadGimbalClips) {
        try {
          const prepared = prepareGimbalInstallation(payloadRoot, payloadGimbalClips);
          payloadGimbalMotion = prepared.playback;
          payloadGimbalMotion.seek(0);
          payloadGimbalDuration = prepared.window.duration;
          deps.setGimbalSelectionDuration(prepared.window.duration);
        } catch (error) {
          console.warn('Presentation gimbal clip could not bind.', error);
        }
      }
      if (payloadCameraClips) {
        try {
          const prepared = prepareGimbalCameraInstallation(payloadRoot, payloadCameraClips);
          payloadCameraMotion = prepared.playback;
          payloadCameraMotion.seek(0);
          deps.setGimbalCameraSelectionDuration(prepared.window.duration);
        } catch (error) {
          console.warn('Presentation gimbal camera clip could not bind.', error);
        }
      }
    } else if (payloadCameraClips) {
      try {
        const prepared = prepareCameraInstallation(payloadRoot, payloadCameraClips);
        payloadCameraMotion = prepared.playback;
        payloadCameraMotion.seek(0);
        deps.setCameraSelectionDuration(prepared.window.duration);
      } catch (error) {
        console.warn('Presentation camera clip could not bind.', error);
      }
    }
  };

  const resetPayload = (): void => {
    payloadGimbalMotion?.cancel();
    payloadGimbalMotion = undefined;
    payloadCameraMotion?.cancel();
    payloadCameraMotion = undefined;
    payloadStage = 'idle';
    if (!payloadRoot) return;
    payloadRoot.visible = false;
    if (payloadMode === 'gimbal' && payloadCameraNode) {
      payloadCameraNode.visible = false;
    }
    buildPayloadPlaybacks();
  };

  const startPayload = (): void => {
    if (!payloadRoot) return;
    payloadRoot.visible = true;
    if (payloadMode === 'gimbal') {
      if (payloadGimbalMotion) {
        payloadStage = 'gimbal';
      } else if (payloadCameraMotion) {
        if (payloadCameraNode) payloadCameraNode.visible = true;
        payloadStage = 'camera';
      }
    } else if (payloadCameraMotion) {
      payloadStage = 'camera';
    }
  };

  const updatePayload = (delta: number): void => {
    if (!payloadRoot || time < payloadStart) return;
    if (payloadStage === 'idle') startPayload();
    if (payloadStage === 'gimbal') {
      if (payloadGimbalMotion?.update(delta)) {
        payloadGimbalMotion = undefined;
        if (payloadCameraNode) payloadCameraNode.visible = true;
        if (payloadCameraMotion) payloadStage = 'camera';
        else payloadStage = 'idle';
      }
    } else if (payloadStage === 'camera') {
      if (payloadCameraMotion?.update(delta)) {
        payloadCameraMotion = undefined;
        payloadStage = 'idle';
      }
    }
  };

  const seekPayload = (seconds: number): void => {
    resetPayload();
    if (!payloadRoot || seconds < payloadStart) return;
    const local = seconds - payloadStart;
    payloadRoot.visible = true;
    if (payloadMode === 'gimbal' && payloadGimbalMotion) {
      if (local < payloadGimbalMotion.duration) {
        payloadStage = 'gimbal';
        payloadGimbalMotion.seek(local);
        return;
      }
      payloadGimbalMotion.finish();
      payloadGimbalMotion = undefined;
      if (payloadCameraNode) payloadCameraNode.visible = true;
      const cameraLocal = local - payloadGimbalDuration;
      if (payloadCameraMotion && cameraLocal > 0) {
        payloadStage = 'camera';
        if (cameraLocal >= payloadCameraMotion.duration) {
          payloadCameraMotion.finish();
          payloadCameraMotion = undefined;
          payloadStage = 'idle';
        } else {
          payloadCameraMotion.seek(cameraLocal);
        }
      }
    } else if (payloadCameraMotion) {
      payloadStage = 'camera';
      if (local >= payloadCameraMotion.duration) {
        payloadCameraMotion.finish();
        payloadCameraMotion = undefined;
        payloadStage = 'idle';
      } else {
        payloadCameraMotion.seek(local);
      }
    }
  };

  const focusPayload = (): void => {
    if (!payloadRoot) return;
    payloadRoot.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(payloadRoot);
    if (bounds.isEmpty()) return;
    const center = bounds.getCenter(new THREE.Vector3());
    deps.controls.enabled = true;
    deps.controls.minDistance = 0.02;
    deps.controls.target.copy(center);
    deps.camera.position.copy(center).add(new THREE.Vector3(0.14, 0.065, 0.19));
    deps.controls.update();
  };

  const exit = (restore = true): void => {
    ++version;
    mixer?.stopAllAction();
    if (mixer && root) mixer.uncacheRoot(root.children[0]);
    actions = [];
    mixer = undefined;
    duration = 0;
    time = 0;
    clearPayload();
    root?.removeFromParent();
    root = undefined;
    const frame = deps.getCurrentFrame();
    if (frame && !frame.parent) deps.scene.add(frame);
    if (frame) {
      deps.setModelBounds(new THREE.Box3().setFromObject(frame));
      deps.frameModel(true);
    }
    deps.controls.enabled = true;
    setStatus('idle');
    if (restore) deps.restoreConfiguration();
  };

  const restart = (): void => {
    if (!mixer || actions.length === 0) return;
    for (const action of actions) {
      action.reset();
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
      action.play();
    }
    mixer.setTime(0);
    time = 0;
    resetPayload();
    deps.frameModel(true);
    deps.controls.enabled = false;
    setStatus('playing');
  };

  const pause = (): void => {
    if (status !== 'playing') return;
    actions.forEach((action) => { action.paused = true; });
    deps.controls.enabled = true;
    setStatus('paused');
  };

  const resume = (): void => {
    if (status !== 'paused') return;
    actions.forEach((action) => { action.paused = false; });
    deps.controls.enabled = false;
    setStatus('playing');
  };

  const seek = (seconds: number): void => {
    if (!mixer || !Number.isFinite(seconds)) return;
    time = THREE.MathUtils.clamp(seconds, 0, duration);
    mixer.setTime(time);
    seekPayload(time);
    if (time >= duration) {
      deps.controls.enabled = true;
      focusPayload();
      setStatus('complete');
    } else if (status === 'complete') {
      deps.controls.enabled = true;
      setStatus('paused');
    }
  };

  const enter = async (): Promise<boolean> => {
    const path = resolvePresentationModel(deps.getCurrentFrameId(), deps.getCurrentRotorCount());
    if (!path) return false;
    if (root) { restart(); return true; }
    deps.cancelFlightDemo();
    const requestVersion = ++version;
    setStatus('loading');
    deps.completeFrameSelection();
    deps.clearRequiredElectronics();
    await deps.getEscReady();
    deps.completeEscSelection();
    await deps.getBatteryReady();
    deps.completeBatterySelection();
    await deps.getMotorReady();
    deps.completeMotorSelection();
    await deps.getPropellerReady();
    deps.completePropellerSelection();
    deps.completeFrontPayloadSelection();
    deps.cancelFlightDemo();
    if (requestVersion !== version
      || !resolvePresentationModel(deps.getCurrentFrameId(), deps.getCurrentRotorCount())) return false;

    let assetReady = deps.assemblyCache.get(path);
    if (!assetReady) {
      assetReady = loadGltfAsset(path).catch((error: unknown) => {
        deps.assemblyCache.delete(path);
        throw error;
      });
      deps.assemblyCache.set(path, assetReady);
    }

    try {
      const asset = await assetReady;
      if (requestVersion !== version
        || !resolvePresentationModel(deps.getCurrentFrameId(), deps.getCurrentRotorCount())) return false;
      if (asset.animations.length === 0) throw new Error('Assembly GLB has no animation clips.');
      const instance = asset.scene.clone(true);
      const wrapper = new THREE.Group();
      wrapper.name = 'Aster450_AssemblyPresentation';
      wrapper.add(instance);
      const nextMixer = new THREE.AnimationMixer(instance);
      const nextActions = asset.animations.map((clip) => nextMixer.clipAction(clip));
      const animationDuration = Math.max(...asset.animations.map((clip) => clip.duration));
      // Fit the whole imported hierarchy by moving only its wrapper. Children
      // retain every Blender animation transform.
      nextActions.forEach((action) => action.play());
      nextMixer.setTime(animationDuration);
      instance.updateMatrixWorld(true);
      const finalBounds = new THREE.Box3().setFromObject(instance);
      const center = finalBounds.getCenter(new THREE.Vector3());
      wrapper.position.set(-center.x, deps.getGroundY() + 0.01 - finalBounds.min.y, -center.z);
      nextMixer.setTime(0);
      wrapper.updateMatrixWorld(true);
      const initialBounds = new THREE.Box3().setFromObject(wrapper);
      finalBounds.translate(wrapper.position);
      initialBounds.union(finalBounds);

      // Optional front payload: append a short gimbal/camera installation
      // after the approved presentation timeline. The presentation GLB itself
      // is not modified and all existing stages keep their timing.
      if (deps.getSelectedCameraId()) {
        try {
          const nextPayloadMode = deps.getSelectedGimbalId() === GIMBAL_CATALOG_ID ? 'gimbal' : 'camera';
          const mount = instance.getObjectByName('SmallQuad_CameraMount');
          if (!mount) {
            console.warn('Presentation asset is missing SmallQuad_CameraMount.');
          } else if (nextPayloadMode === 'gimbal') {
            const [template, gimbalAsset, cameraAsset] = await Promise.all([
              loadComponentTemplate(GIMBAL_MODEL_PATH, deps.gimbalCache),
              deps.loadGimbalMotionAsset(),
              deps.loadGimbalCameraMotionAsset(),
            ]);
            if (requestVersion !== version) return false;
            const gimbalGroup = new THREE.Group();
            gimbalGroup.name = 'SmallQuad_Gimbal';
            const visual = template.clone(true);
            visual.name = 'SelectedGimbalVisual';
            visual.traverse((part) => {
              if (part !== visual && part.name === 'SmallQuad_Gimbal') part.name = 'SmallGimbal_Assembly';
              if (part instanceof THREE.Mesh) { part.castShadow = true; part.receiveShadow = true; }
            });
            gimbalGroup.add(visual);
            gimbalGroup.visible = false;
            mount.add(gimbalGroup);
            const cameraNode = gimbalGroup.getObjectByName('SmallQuad_GimbalCamera');
            if (!cameraNode) throw new Error('Presentation gimbal is missing SmallQuad_GimbalCamera.');
            cameraNode.visible = false;
            payloadRoot = gimbalGroup;
            payloadCameraNode = cameraNode;
            payloadMode = 'gimbal';
            payloadGimbalClips = gimbalAsset?.animations;
            payloadCameraClips = cameraAsset?.animations;
            buildPayloadPlaybacks();
          } else {
            const [template, cameraAsset] = await Promise.all([
              loadComponentTemplate(CAMERA_MODEL_PATH, deps.cameraCache),
              deps.loadCameraMotionAsset(),
            ]);
            if (requestVersion !== version) return false;
            const cameraGroup = new THREE.Group();
            cameraGroup.name = 'SmallQuad_Camera';
            cameraGroup.visible = false;
            const visual = template.clone(true);
            visual.name = 'SelectedCameraVisual';
            visual.traverse((part) => {
              if (part instanceof THREE.Mesh) { part.castShadow = true; part.receiveShadow = true; }
            });
            cameraGroup.add(visual);
            mount.add(cameraGroup);
            payloadRoot = cameraGroup;
            payloadCameraNode = cameraGroup;
            payloadMode = 'camera';
            payloadCameraClips = cameraAsset?.animations;
            buildPayloadPlaybacks();
          }
          if (requestVersion !== version) return false;
          baseDuration = animationDuration;
          const payloadDuration = (payloadGimbalMotion?.duration ?? 0)
            + (payloadCameraMotion?.duration ?? 0);
          payloadStart = payloadDuration > 0 ? animationDuration + 0.30 : animationDuration;
          duration = payloadStart + payloadDuration;
          resetPayload();
          wrapper.updateMatrixWorld(true);
          if (payloadRoot) {
            const payloadBounds = new THREE.Box3().setFromObject(payloadRoot);
            if (!payloadBounds.isEmpty()) initialBounds.union(payloadBounds);
          }
        } catch (error) {
          console.warn('Presentation front payload could not be prepared.', error);
          clearPayload();
          baseDuration = animationDuration;
          payloadStart = animationDuration;
          duration = animationDuration;
        }
      } else {
        baseDuration = animationDuration;
        payloadStart = animationDuration;
        duration = animationDuration;
      }

      const frame = deps.getCurrentFrame();
      if (frame) deps.scene.remove(frame);
      deps.scene.add(wrapper);
      root = wrapper;
      mixer = nextMixer;
      actions = nextActions;
      deps.setModelBounds(initialBounds);
      deps.frameModel(true);
      restart();
      return true;
    } catch (error) {
      if (requestVersion !== version) return false;
      console.error(`Assembly GLB "${path}" could not be loaded.`, error);
      deps.controls.enabled = true;
      setStatus('error');
      return false;
    }
  };

  const update = (delta: number): boolean => {
    if (status !== 'playing' || !mixer) return false;
    mixer.update(delta);
    time = Math.min(duration, time + delta);
    updatePayload(delta);
    if (time >= duration) {
      mixer.setTime(duration);
      deps.controls.enabled = true;
      focusPayload();
      setStatus('complete');
    }
    return true;
  };

  return {
    enter,
    pause,
    resume,
    restart,
    seek,
    exit,
    update,
    isActive: () => root !== undefined,
    isActiveOrLoading: () => root !== undefined || status === 'loading',
    onStatusChange(listener) {
      statusListener = listener;
      listener(status);
    },
    get status() { return status; },
    get duration() { return duration; },
    get time() { return time; },
    get baseDuration() { return baseDuration; },
    get payloadStart() { return payloadStart; },
    get payloadMode() { return payloadMode; },
    get payloadStage() { return payloadStage; },
    get payloadActive() { return payloadRoot !== undefined; },
  };
}
