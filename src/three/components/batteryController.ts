import * as THREE from 'three';
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { BATTERY_EXIT_DURATION } from '../animationTimings';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  BATTERY_TRAY_BASE_STOP_MM,
  resolveBatteryModel,
  resolveBatteryStopMm,
} from '../batteryModels';
import { prepareBatteryInstallation } from '../selectionAnimations';
import type { SelectionPlayback } from '../selectionAnimations';
import { loadComponentTemplate } from '../utils/assetCache';
import {
  assetLabel,
  beginAssetLoad,
  clearAssetFailure,
  failAssetLoad,
  finishAssetLoad,
} from '../assetStatus';

interface BatteryDependencies {
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  getFrame(): THREE.Group | undefined;
  isFrameAssembled(): boolean;
  isFallback(): boolean;
  getCurrentFrameId(): string | undefined;
  getCurrentRotorCount(): number | undefined;
  getLoadedFrameId(): string | undefined;
  getLoadedRotorCount(): number | undefined;
  loadMotionAsset(): Promise<GLTF>;
  afterRequired<T>(action: () => Promise<T>): Promise<T>;
  isFlightDemoActive(): boolean;
  cancelFlightDemo(): void;
  isEscStageActive(): boolean;
  continueToMotors(): void;
  batteryCache: Map<string, Promise<THREE.Group>>;
}

export interface BatteryController {
  setSelected(id?: string): Promise<void>;
  mount(continueToMotors?: boolean): Promise<void>;
  clear(): void;
  completeSelection(): void;
  update(delta: number): boolean;
  seek(seconds: number): boolean;
  hasSelected(): boolean;
  getMountedCount(): number;
  readonly ready: Promise<void>;
  readonly motion: SelectionPlayback | undefined;
  readonly duration: number;
}

export function createBatteryController(deps: BatteryDependencies): BatteryController {
  let selectedId: string | undefined;
  let version = 0;
  let ready: Promise<void> = Promise.resolve();
  let queue: Promise<void> = Promise.resolve();
  let motion: SelectionPlayback | undefined;
  let duration = 0;
  let mounted: THREE.Group[] = [];
  let continueToMotors = false;
  let restoreCamera: (() => void) | undefined;
  let stopBase: { front: THREE.Vector3; rear: THREE.Vector3 } | undefined;
  let exitTween: {
    group: THREE.Group;
    elapsed: number;
    duration: number;
    startPosition: THREE.Vector3;
    startScale: number;
    resolve: () => void;
    timeout: number;
  } | undefined;

  const updateTrayStops = (batteryId?: string): void => {
    const frame = deps.getFrame();
    if (!frame) return;
    const front = frame.getObjectByName('BatteryTray_FrontStop');
    const rear = frame.getObjectByName('BatteryTray_RearStop');
    const stopMm = resolveBatteryStopMm(batteryId);
    if (!front || !rear || stopMm === undefined) return;
    if (!stopBase) {
      stopBase = { front: front.position.clone(), rear: rear.position.clone() };
    }
    const delta = (stopMm - BATTERY_TRAY_BASE_STOP_MM) / 1000;
    front.position.copy(stopBase.front);
    rear.position.copy(stopBase.rear);
    front.position.z += delta;
    rear.position.z -= delta;
  };

  const focusDuringInstall = (component: THREE.Object3D): void => {
    const previousPosition = deps.camera.position.clone();
    const previousTarget = deps.controls.target.clone();
    const previousMinimum = deps.controls.minDistance;
    const bounds = new THREE.Box3().setFromObject(component);
    const center = bounds.isEmpty()
      ? component.getWorldPosition(new THREE.Vector3())
      : bounds.getCenter(new THREE.Vector3());
    deps.controls.minDistance = 0.08;
    deps.controls.target.copy(center);
    // Above/rear inspection view keeps the clean top deck and XT60 in frame.
    deps.camera.position.copy(center).add(new THREE.Vector3(0.16, 0.14, -0.18));
    deps.controls.update();
    restoreCamera = () => {
      deps.camera.position.copy(previousPosition);
      deps.controls.target.copy(previousTarget);
      deps.controls.minDistance = previousMinimum;
      deps.controls.update();
    };
  };

  const finishExit = (current: NonNullable<typeof exitTween>): void => {
    if (exitTween !== current) return;
    window.clearTimeout(current.timeout);
    current.group.position.y = current.startPosition.y + 0.025;
    current.group.scale.setScalar(Math.max(0.9, current.startScale - 0.1));
    exitTween = undefined;
    current.resolve();
  };

  const animateOut = (): Promise<void> => {
    const group = mounted[0];
    if (!group) return Promise.resolve();
    return new Promise((resolve) => {
      const tween = {
        group,
        elapsed: 0,
        duration: BATTERY_EXIT_DURATION,
        startPosition: group.position.clone(),
        startScale: group.scale.x,
        resolve,
        timeout: 0,
      };
      tween.timeout = window.setTimeout(
        () => finishExit(tween), BATTERY_EXIT_DURATION * 1000 + 100);
      exitTween = tween;
    });
  };

  const clear = (): void => {
    ++version;
    continueToMotors = false;
    motion?.cancel();
    motion = undefined;
    if (exitTween) {
      window.clearTimeout(exitTween.timeout);
      const resolve = exitTween.resolve;
      exitTween = undefined;
      resolve();
    }
    restoreCamera?.();
    restoreCamera = undefined;
    for (const battery of mounted) battery.removeFromParent();
    mounted = [];
  };

  const mountInternal = (continueSequence = false): Promise<void> => {
    clear();
    continueToMotors = continueSequence;
    const requestVersion = version;
    const frame = deps.getFrame();
    const path = resolveBatteryModel(selectedId);
    const continueAfter = (): void => {
      if (continueToMotors && deps.isFrameAssembled()) {
        continueToMotors = false;
        deps.continueToMotors();
      }
    };
    if (!frame || !deps.isFrameAssembled() || deps.isFallback() || !path
      || deps.getCurrentFrameId() !== 'frame-aster-450' || deps.getCurrentRotorCount() !== 4
      || deps.getLoadedFrameId() !== deps.getCurrentFrameId()
      || deps.getLoadedRotorCount() !== deps.getCurrentRotorCount()) {
      ready = Promise.resolve();
      continueAfter();
      return ready;
    }
    const label = assetLabel('battery', selectedId);
    const token = beginAssetLoad('battery', label);
    const anchor = frame.getObjectByName('SmallQuad_BatteryMount');
    if (!anchor) {
      console.warn('Aster 450 frame is missing SmallQuad_BatteryMount; battery was not placed.');
      finishAssetLoad('battery', token);
      ready = Promise.resolve();
      continueAfter();
      return ready;
    }
    updateTrayStops(selectedId);
    ready = Promise.all([loadComponentTemplate(path, deps.batteryCache),
      deps.loadMotionAsset().catch((error: unknown) => {
        console.warn('Aster 450 battery motion unavailable; mounting battery in its final position.', error);
        return undefined;
      })]).then(([template, asset]) => {
      if (requestVersion !== version || frame !== deps.getFrame()) {
        finishAssetLoad('battery', token);
        return;
      }
      const battery = new THREE.Group();
      battery.name = 'SmallQuad_Battery';
      battery.visible = false;
      const visual = template.clone(true);
      visual.name = 'SelectedBatteryVisual';
      visual.traverse((part) => {
        if (part instanceof THREE.Mesh) { part.castShadow = true; part.receiveShadow = true; }
      });
      battery.add(visual);
      anchor.add(battery);
      mounted = [battery];
      if (asset) {
        try {
          const prepared = prepareBatteryInstallation(frame, asset.animations);
          motion = prepared.playback;
          duration = prepared.window.duration;
        } catch (error) {
          console.warn('Aster 450 battery clip could not bind; mounting in its final position.', error);
        }
      }
      if (motion) focusDuringInstall(battery);
      battery.visible = true;
      finishAssetLoad('battery', token);
      if (!motion) continueAfter();
    }, (error: unknown) => {
      if (requestVersion === version) {
        failAssetLoad('battery', token, label, error, () => { void setSelected(selectedId); });
        console.warn(`Battery GLB "${path}" unavailable.`, error);
        continueAfter();
      } else {
        finishAssetLoad('battery', token);
      }
    });
    return ready;
  };

  const enqueue = <T>(action: () => Promise<T>): Promise<T> => {
    const result = queue.then(action, action);
    queue = result.then(() => undefined, () => undefined);
    return result;
  };

  const mount = (continueSequence = false): Promise<void> => {
    ready = enqueue(() => mountInternal(continueSequence));
    return ready;
  };

  const setSelected = (id?: string): Promise<void> => {
    if (deps.isFlightDemoActive()) deps.cancelFlightDemo();
    clearAssetFailure('battery');
    const previousId = selectedId;
    selectedId = id;
    ready = enqueue(() => deps.afterRequired(async () => {
      if (deps.isEscStageActive()) {
        clear();
        return;
      }
      if (mounted.length > 0 && previousId !== id) {
        await animateOut();
      }
      return mountInternal();
    }));
    return ready;
  };

  const completeSelection = (): void => {
    if (!motion) return;
    motion.finish();
    motion = undefined;
    restoreCamera?.();
    restoreCamera = undefined;
    if (continueToMotors) {
      continueToMotors = false;
      deps.continueToMotors();
    }
  };

  const update = (delta: number): boolean => {
    if (exitTween) {
      const current = exitTween;
      current.elapsed = Math.min(current.duration, current.elapsed + delta);
      const t = current.duration > 0 ? current.elapsed / current.duration : 1;
      const eased = t * t * (3 - 2 * t);
      current.group.position.y = current.startPosition.y + 0.025 * eased;
      current.group.scale.setScalar(current.startScale - 0.1 * eased);
      if (current.elapsed >= current.duration) finishExit(current);
      return true;
    }
    if (!motion) return false;
    if (motion.update(delta)) completeSelection();
    return true;
  };

  const seek = (seconds: number): boolean => {
    if (!motion) return false;
    motion.seek(seconds);
    if (motion.time >= motion.duration) completeSelection();
    return true;
  };

  return {
    setSelected,
    mount,
    clear,
    completeSelection,
    update,
    seek,
    hasSelected: () => selectedId !== undefined,
    getMountedCount: () => mounted.length,
    get ready() { return ready; },
    get motion() { return motion; },
    get duration() { return duration; },
  };
}
