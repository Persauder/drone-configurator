import * as THREE from 'three';
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { resolveEscModel } from '../escModels';
import { prepareEscInstallation } from '../selectionAnimations';
import type { SelectionPlayback } from '../selectionAnimations';
import { loadComponentTemplate } from '../utils/assetCache';
import {
  assetLabel,
  beginAssetLoad,
  clearAssetFailure,
  failAssetLoad,
  finishAssetLoad,
} from '../assetStatus';

interface EscDependencies {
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
  cancelFlightDemo(): void;
  continueToBattery(): void;
  hasSelectedBattery(): boolean;
  getMountedBatteryCount(): number;
  mountBattery(): void;
  escCache: Map<string, Promise<THREE.Group>>;
}

// Installed quarter-turn around the drone vertical axis. Blender uses Z = -90
// degrees; glTF/Three.js Y is up, so the equivalent local visual rotation is
// Y = -90 degrees. The shared ESC animation clip targets only the wrapper
// translation, so this orientation is preserved through installation.
export const ESC_INSTALLED_ROTATION_Y = -Math.PI / 2;

export interface EscController {
  setSelected(id?: string): Promise<void>;
  mount(continueToBattery?: boolean): Promise<void>;
  clear(): void;
  completeSelection(): void;
  update(delta: number): boolean;
  seek(seconds: number): boolean;
  isStageActive(): boolean;
  isMotionActive(): boolean;
  readonly ready: Promise<void>;
  readonly motion: SelectionPlayback | undefined;
  readonly duration: number;
}

export function createEscController(deps: EscDependencies): EscController {
  let selectedId: string | undefined;
  let version = 0;
  let ready: Promise<void> = Promise.resolve();
  let motion: SelectionPlayback | undefined;
  let duration = 0;
  let mounted: THREE.Group[] = [];
  let continueToBattery = false;
  let stageActive = false;
  let restorePlateMaterials: Array<() => void> = [];
  let restoreCamera: (() => void) | undefined;

  const revealDuringInstall = (frame: THREE.Group): void => {
    const fade = (root: THREE.Object3D | undefined): void => {
      root?.traverse((part) => {
        if (!(part instanceof THREE.Mesh)) return;
        const original = part.material;
        const originals = Array.isArray(original) ? original : [original];
        const temporary = originals.map((material: THREE.Material) => {
          const copy = material.clone() as THREE.MeshStandardMaterial;
          copy.transparent = true;
          copy.opacity = 0.26;
          copy.depthWrite = false;
          return copy;
        });
        part.material = Array.isArray(original) ? temporary : temporary[0];
        restorePlateMaterials.push(() => {
          part.material = original;
          temporary.forEach((material) => material.dispose());
        });
      });
    };
    fade(frame.getObjectByName('SmallQuad_TopPlate'));
    // The battery tray sits above the internal ESC bay. Reveal it only while the
    // ESC is being installed so the lower electronics remain visible.
    fade(frame.getObjectByName('SmallQuad_BatteryTray'));
    frame.traverse((part) => {
      if (part instanceof THREE.Mesh && part.name.startsWith('BatteryTray_PowerLead')) fade(part);
    });
  };

  const focusDuringInstall = (component: THREE.Object3D): void => {
    const previousPosition = deps.camera.position.clone();
    const previousTarget = deps.controls.target.clone();
    const previousMinimum = deps.controls.minDistance;
    const bounds = new THREE.Box3().setFromObject(component);
    const center = bounds.isEmpty()
      ? component.getWorldPosition(new THREE.Vector3())
      : bounds.getCenter(new THREE.Vector3());
    deps.controls.minDistance = 0.025;
    deps.controls.target.copy(center);
    // Close top-down inspection: the top plate and tray are temporarily faded
    // so the internal ESC stage remains visible.
    deps.camera.position.copy(center).add(new THREE.Vector3(0.035, 0.085, 0.035));
    deps.controls.update();
    restoreCamera = () => {
      deps.camera.position.copy(previousPosition);
      deps.controls.target.copy(previousTarget);
      deps.controls.minDistance = previousMinimum;
      deps.controls.update();
    };
  };

  const clear = (): void => {
    ++version;
    continueToBattery = false;
    stageActive = false;
    motion?.cancel();
    motion = undefined;
    restorePlateMaterials.forEach((restore) => restore());
    restorePlateMaterials = [];
    restoreCamera?.();
    restoreCamera = undefined;
    for (const esc of mounted) esc.removeFromParent();
    mounted = [];
  };

  const mount = (continueSequence = false): Promise<void> => {
    clear();
    continueToBattery = continueSequence;
    const requestVersion = version;
    const frame = deps.getFrame();
    const path = resolveEscModel(selectedId);
    if (!frame || !deps.isFrameAssembled() || deps.isFallback() || !path
      || deps.getCurrentFrameId() !== 'frame-aster-450' || deps.getCurrentRotorCount() !== 4
      || deps.getLoadedFrameId() !== deps.getCurrentFrameId()
      || deps.getLoadedRotorCount() !== deps.getCurrentRotorCount()) {
      ready = Promise.resolve();
      if (continueToBattery && deps.isFrameAssembled()) {
        continueToBattery = false;
        deps.continueToBattery();
      }
      return ready;
    }
    stageActive = true;
    const label = assetLabel('esc', selectedId);
    const token = beginAssetLoad('esc', label);
    const anchor = frame.getObjectByName('SmallQuad_ESCMount');
    if (!anchor) {
      console.warn('Aster 450 frame is missing its central ESCMount anchor; ESC was not placed.');
      finishAssetLoad('esc', token);
      ready = Promise.resolve();
      if (continueToBattery) {
        continueToBattery = false;
        stageActive = false;
        deps.continueToBattery();
      }
      return ready;
    }
    ready = Promise.all([loadComponentTemplate(path, deps.escCache),
      deps.loadMotionAsset().catch((error: unknown) => {
        console.warn('Aster 450 ESC motion unavailable; mounting ESCs in final positions.', error);
        return undefined;
      })]).then(([template, asset]) => {
      if (requestVersion !== version || frame !== deps.getFrame()) {
        finishAssetLoad('esc', token);
        return;
      }
      const esc = new THREE.Group();
      esc.name = 'SmallQuad_ESC_4in1';
      esc.visible = false;
      const visual = template.clone(true);
      visual.name = 'SelectedEscVisual_4in1';
      visual.rotation.y = ESC_INSTALLED_ROTATION_Y;
      visual.traverse((part) => {
        if (part instanceof THREE.Mesh) { part.castShadow = true; part.receiveShadow = true; }
      });
      esc.add(visual);
      anchor.add(esc);
      mounted = [esc];
      if (asset) {
        try {
          const prepared = prepareEscInstallation(frame, asset.animations);
          motion = prepared.playback;
          duration = prepared.window.duration;
        } catch (error) {
          console.warn('Aster 450 ESC clips could not bind; mounting in final positions.', error);
        }
      }
      if (motion) {
        revealDuringInstall(frame);
        focusDuringInstall(esc);
      }
      esc.visible = true;
      finishAssetLoad('esc', token);
      if (!motion) {
        stageActive = false;
        if (continueToBattery) {
          continueToBattery = false;
          deps.continueToBattery();
        } else if (deps.hasSelectedBattery() && deps.getMountedBatteryCount() === 0) {
          deps.mountBattery();
        }
      }
    }, (error: unknown) => {
      if (requestVersion === version) {
        failAssetLoad('esc', token, label, error, () => { void mount(); });
        stageActive = false;
        console.warn(`ESC GLB "${path}" unavailable.`, error);
        if (continueToBattery) {
          continueToBattery = false;
          deps.continueToBattery();
        } else if (deps.hasSelectedBattery() && deps.getMountedBatteryCount() === 0) {
          deps.mountBattery();
        }
      } else {
        finishAssetLoad('esc', token);
      }
    });
    return ready;
  };

  const setSelected = (id?: string): Promise<void> => {
    deps.cancelFlightDemo();
    clearAssetFailure('esc');
    selectedId = id;
    ready = deps.afterRequired(() => mount());
    return ready;
  };

  const completeSelection = (): void => {
    if (!motion) return;
    motion.finish();
    motion = undefined;
    stageActive = false;
    restorePlateMaterials.forEach((restore) => restore());
    restorePlateMaterials = [];
    restoreCamera?.();
    restoreCamera = undefined;
    if (continueToBattery) {
      continueToBattery = false;
      deps.continueToBattery();
    } else if (deps.hasSelectedBattery() && deps.getMountedBatteryCount() === 0) {
      deps.mountBattery();
    }
  };

  const update = (delta: number): boolean => {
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
    isStageActive: () => stageActive,
    isMotionActive: () => motion !== undefined,
    get ready() { return ready; },
    get motion() { return motion; },
    get duration() { return duration; },
  };
}
