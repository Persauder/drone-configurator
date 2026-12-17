import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { SELECTION_TIMING } from '../animationTimings';
import { resolveMotorAsset, VEGA_MOTOR_MOUNT_HOUSING_PATH } from '../motorModels';
import { prepareMotorInstallation } from '../selectionAnimations';
import type { SelectionPlayback } from '../selectionAnimations';
import { loadGltfAsset } from '../modelLoader';
import { setVegaStabilizersVisible } from '../scene/vegaStabilizers';
import { findModelPropellerMount } from '../utils/sceneObjects';
import {
  assetLabel,
  beginAssetLoad,
  clearAssetFailure,
  failAssetLoad,
  finishAssetLoad,
} from '../assetStatus';

interface MotorDependencies {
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
  clearPropellers(): void;
  mountPropellers(): void;
  motorCache: Map<string, Promise<THREE.Group>>;
}

export interface MotorController {
  setSelected(id?: string): Promise<void>;
  remount(): Promise<void>;
  hasSelection(): boolean;
  getSelectedId(): string | undefined;
  mount(): Promise<void>;
  clear(): void;
  invalidate(): void;
  completeSelection(): void;
  update(delta: number): boolean;
  seek(seconds: number): boolean;
  getMotors(): readonly THREE.Group[];
  isAssembled(): boolean;
  isMotionActive(): boolean;
  readonly ready: Promise<void>;
  readonly motion: SelectionPlayback | undefined;
  readonly duration: number;
}

const VEGA_FRAME_ID = 'frame-aster-680';
// Standard VEGA motors keep sitting on top of the approved arm-end housing.
// Coaxial modules use their own origin at the arm centerline (position.y = 0)
// so the compact housing straddles the horizontal arm instead.
const VEGA_HOUSING_TOP_Y = 0.108;
const VEGA_MOTOR_DROP_HEIGHT = 0.16;
const VEGA_MOTOR_BASE_DURATION = 0.34;

/**
 * The VEGA frame GLBs include a standard flat top mounting plate on each arm
 * end (used by standard motors with the arm-end housing). Coaxial pods replace
 * that connection with their own centered cylindrical housing and side clamp,
 * so only those frame-owned plate meshes are hidden while a coaxial motor is
 * selected; standard mounting geometry is untouched and restored afterwards.
 */
function setVegaStandardMountPlatesVisible(frame: THREE.Group | undefined, visible: boolean): void {
  if (!frame) return;
  frame.traverse((part) => {
    if (!/^VegaMotorMount_(?:Quad|Hexa)_\d{2}$/.test(part.name)) return;
    for (const child of part.children) {
      if ((child as THREE.Mesh).isMesh
        && child.name.startsWith('VegaMotorMount_Template_Mesh')) {
        child.visible = visible;
      }
    }
  });
}

function createVegaMotorPlayback(
  instances: readonly THREE.Group[],
  dropHeight: number,
): SelectionPlayback {
  const stagger = SELECTION_TIMING.motor.stagger ?? 0;
  const baseDuration = VEGA_MOTOR_BASE_DURATION;
  const duration = baseDuration + Math.max(0, instances.length - 1) * stagger;
  let time = 0;
  let stopped = false;
  const apply = (current: number): void => {
    for (let index = 0; index < instances.length; index += 1) {
      const local = current - index * stagger;
      const progress = THREE.MathUtils.clamp(local / baseDuration, 0, 1);
      const eased = 1 - (1 - progress) ** 3;
      instances[index].position.y = dropHeight * (1 - eased);
      instances[index].visible = true;
    }
  };
  apply(0);
  return {
    duration,
    get time() { return time; },
    update(deltaSeconds: number): boolean {
      if (stopped) return true;
      time = Math.min(duration, time + Math.max(0, deltaSeconds));
      apply(time);
      if (time >= duration) stopped = true;
      return time >= duration;
    },
    seek(seconds: number): void {
      if (stopped) return;
      time = THREE.MathUtils.clamp(seconds, 0, duration);
      apply(time);
      if (time >= duration) stopped = true;
    },
    finish(): void {
      time = duration;
      apply(duration);
      stopped = true;
    },
    cancel(): void {
      stopped = true;
    },
  };
}

export function createMotorController(deps: MotorDependencies): MotorController {
  let selectedId: string | undefined;
  let version = 0;
  let ready: Promise<void> = Promise.resolve();
  let motion: SelectionPlayback | undefined;
  let duration = 0;
  let mounted: THREE.Group[] = [];
  let assembled = false;
  let mountedKind: 'aster' | 'vega' | undefined;
  let housingTemplatePromise: Promise<THREE.Group> | undefined;

  const clearInternal = (): void => {
    motion?.cancel();
    motion = undefined;
    assembled = false;
    for (const motor of mounted) motor.removeFromParent();
    mounted = [];
    mountedKind = undefined;
    // Removing propulsion modules returns the frame to its default visible
    // stabilization stands and standard mounting plates; the next mount hides
    // them again for coaxial motors.
    setVegaStabilizersVisible(deps.getFrame(), true);
    setVegaStandardMountPlatesVisible(deps.getFrame(), true);
  };

  const clear = (): void => {
    deps.clearPropellers();
    clearInternal();
  };

  const loadHousingTemplate = (): Promise<THREE.Group> => {
    if (!housingTemplatePromise) {
      housingTemplatePromise = loadGltfAsset(VEGA_MOTOR_MOUNT_HOUSING_PATH)
        .then((asset) => asset.scene)
        .catch((error: unknown) => {
          housingTemplatePromise = undefined;
          throw error;
        });
    }
    return housingTemplatePromise;
  };

  const mountVega = (
    frame: THREE.Group,
    motorAsset: NonNullable<ReturnType<typeof resolveMotorAsset>>,
    layout: 'quad' | 'hexa',
    rotorCount: 4 | 6,
    requestVersion: number,
  ): Promise<void> => {
    const coaxial = motorAsset.coaxial === true;
    const architecture = coaxial ? 'coaxial' : 'standard';
    const path = motorAsset.path;
    const label = assetLabel('motor', selectedId);
    const token = beginAssetLoad('motor', label);
    let templateReady = deps.motorCache.get(path);
    if (!templateReady) {
      templateReady = loadGltfAsset(path)
        .then((asset) => asset.scene)
        .catch((error: unknown) => {
          deps.motorCache.delete(path);
          throw error;
        });
      deps.motorCache.set(path, templateReady);
    }
    const instances: THREE.Group[] = [];
    const handleError = (error: unknown): void => {
      instances.forEach((motor) => motor.removeFromParent());
      if (requestVersion === version) {
        failAssetLoad('motor', token, label, error, () => { void mount(); });
        console.warn(`Motor GLB "${path}" unavailable.`, error);
      } else {
        finishAssetLoad('motor', token);
      }
    };
    ready = Promise.all([templateReady, loadHousingTemplate()]).then(([template, housing]) => {
      try {
        if (requestVersion !== version || frame !== deps.getFrame()) {
          finishAssetLoad('motor', token);
          return;
        }
        if (!template.getObjectByName(motorAsset.signature)) {
          throw new Error(
            `Motor GLB "${path}" is missing its expected source signature "${motorAsset.signature}".`,
          );
        }
        const layoutLabel = layout === 'quad' ? 'Quad' : 'Hexa';
        for (let index = 1; index <= rotorCount; index += 1) {
          const suffix = String(index).padStart(2, '0');
          const anchor = frame.getObjectByName(`VegaMotorMount_${layoutLabel}_${suffix}`);
          if (!anchor) {
            console.warn(`VEGA motor mount VegaMotorMount_${layoutLabel}_${suffix} is missing.`);
            instances.forEach((motor) => motor.removeFromParent());
            finishAssetLoad('motor', token);
            return;
          }
          // Defensive cleanup: no stale propulsion node may survive on an active arm.
          for (const child of [...anchor.children]) {
            if (child.userData.vegaPropulsion === true
              || child.name.startsWith('VegaMotor_')
              || child.name.startsWith('VegaMotorMountHousing_')) {
              child.removeFromParent();
            }
          }
          const root = new THREE.Group();
          root.name = `VegaMotor_${layoutLabel}_${suffix}`;
          root.visible = true;
          root.userData.vegaPropulsion = true;
          root.userData.motorId = motorAsset.id;
          root.userData.motorUrl = motorAsset.path;
          root.userData.sourceSignature = motorAsset.signature;
          root.userData.layout = layout;
          root.userData.rotorCount = rotorCount;
          root.userData.slotIndex = index;
          root.userData.propulsionArchitecture = architecture;
          if (coaxial) {
            // One compact integrated coaxial motor block per arm. It has one
            // top and one bottom visual propeller mounting point.
            root.userData.motorCount = 1;
            root.userData.motorBlockCount = 1;
            root.userData.representedRotorCount = 2;
            root.userData.propellerCount = 2;
            root.userData.armIndex = index;
            root.userData.coaxialModule = true;
          }

          if (!coaxial) {
            const housingGroup = new THREE.Group();
            housingGroup.name = `VegaMotorMountHousing_${layoutLabel}_${suffix}`;
            housingGroup.userData.vegaPropulsion = true;
            const housingClone = housing.clone(true);
            housingClone.name = `VegaArmEndHousing_${layoutLabel}_${suffix}`;
            housingClone.traverse((part) => {
              if (part instanceof THREE.Mesh) {
                part.castShadow = true;
                part.receiveShadow = true;
              }
            });
            housingGroup.add(housingClone);
            root.add(housingGroup);
          }

          const visual = template.clone(true);
          visual.name = `SelectedMotorVisual_${layoutLabel}_${suffix}`;
          // Coaxial module origin is the horizontal arm centerline; standard
          // motors retain their existing seat on top of the arm-end housing.
          visual.position.y = coaxial ? 0 : VEGA_HOUSING_TOP_Y;
          visual.userData.motorId = motorAsset.id;
          visual.userData.motorUrl = motorAsset.path;
          visual.userData.sourceSignature = motorAsset.signature;
          visual.userData.role = coaxial ? 'coaxial-module' : 'single';
          if (coaxial) {
            const topMount = visual.getObjectByName(motorAsset.signature.replace(/_Housing$/, '_TopPropellerMount'))
              ?? (() => {
                let found: THREE.Object3D | undefined;
                visual.traverse((part) => {
                  if (!found && part.name.endsWith('_TopPropellerMount')) found = part;
                });
                return found;
              })();
            const bottomMount = visual.getObjectByName(motorAsset.signature.replace(/_Housing$/, '_BottomPropellerMount'))
              ?? (() => {
                let found: THREE.Object3D | undefined;
                visual.traverse((part) => {
                  if (!found && part.name.endsWith('_BottomPropellerMount')) found = part;
                });
                return found;
              })();
            if (!topMount || !bottomMount) {
              throw new Error(`Coaxial motor GLB "${path}" must expose TopPropellerMount and BottomPropellerMount anchors.`);
            }
            topMount.name = `VegaMotor_${layoutLabel}_${suffix}_TopPropellerMount`;
            bottomMount.name = `VegaMotor_${layoutLabel}_${suffix}_BottomPropellerMount`;
            visual.traverse((part) => {
              if (part instanceof THREE.Mesh) {
                part.castShadow = true;
                part.receiveShadow = true;
              }
            });
            root.add(visual);
            root.userData.motorModelKind = 'coaxial-module';
            root.userData.armCenterlineMount = true;
            root.userData.topPropellerMountName = topMount.name;
            root.userData.bottomPropellerMountName = bottomMount.name;
            root.userData.motorVisualName = visual.name;
          } else {
            const propellerMount = findModelPropellerMount(visual);
            if (!propellerMount) {
              throw new Error(`Motor GLB "${path}" has no PropellerMount anchor.`);
            }
            propellerMount.name = `VegaMotor_${layoutLabel}_${suffix}_PropellerMount`;
            visual.traverse((part) => {
              if (part instanceof THREE.Mesh) {
                part.castShadow = true;
                part.receiveShadow = true;
              }
            });
            root.add(visual);
            root.userData.mountHousingName = `VegaMotorMountHousing_${layoutLabel}_${suffix}`;
            root.userData.motorModelKind = 'standard';
            root.userData.lowerMotorName = visual.name;
            root.userData.lowerPropellerMountName = propellerMount.name;
          }

          anchor.add(root);
          instances.push(root);
        }
        mounted = instances;
        mountedKind = 'vega';
        const playback = createVegaMotorPlayback(instances, VEGA_MOTOR_DROP_HEIGHT);
        motion = playback;
        duration = playback.duration;
        assembled = false;
        finishAssetLoad('motor', token);
      } catch (error: unknown) {
        handleError(error);
      }
    }, handleError);
    return ready;
  };

  const mount = (): Promise<void> => {
    const requestVersion = ++version;
    // A motor swap invalidates any propeller geometry/motion mounted to the
    // previous motor's model-specific anchors before the motors are removed.
    deps.clearPropellers();
    clearInternal();
    const frame = deps.getFrame();
    const motorAsset = resolveMotorAsset(selectedId);
    // Standard -> coaxial hides the additional under-pod stands and standard
    // arm-end mounting plates after old motors/propellers are cleared;
    // coaxial -> standard restores them.
    setVegaStabilizersVisible(frame, motorAsset?.coaxial !== true);
    setVegaStandardMountPlatesVisible(frame, motorAsset?.coaxial !== true);
    const path = motorAsset?.path;
    const frameId = deps.getCurrentFrameId();
    const rotorCount = deps.getCurrentRotorCount();
    const loadedFrameId = deps.getLoadedFrameId();
    const loadedRotorCount = deps.getLoadedRotorCount();
    const isAster = frameId === 'frame-aster-450' && rotorCount === 4
      && loadedFrameId === frameId && loadedRotorCount === rotorCount
      && motorAsset?.coaxial !== true;
    const isVega = frameId === VEGA_FRAME_ID && (rotorCount === 4 || rotorCount === 6)
      && loadedFrameId === frameId && loadedRotorCount === rotorCount;
    if (!frame || !deps.isFrameAssembled() || deps.isFallback() || !path || !motorAsset
      || !(isAster || isVega)) {
      ready = Promise.resolve();
      return ready;
    }
    if (isVega) {
      return mountVega(
        frame,
        motorAsset,
        rotorCount === 4 ? 'quad' : 'hexa',
        rotorCount as 4 | 6,
        requestVersion,
      );
    }
    let templateReady = deps.motorCache.get(path);
    const label = assetLabel('motor', selectedId);
    const token = beginAssetLoad('motor', label);
    if (!templateReady) {
      templateReady = loadGltfAsset(path).then((asset) => asset.scene).catch((error: unknown) => {
        deps.motorCache.delete(path);
        throw error;
      });
      deps.motorCache.set(path, templateReady);
    }
    ready = Promise.all([templateReady, deps.loadMotionAsset().catch((error: unknown) => {
      console.warn('Aster 450 motor motion unavailable; mounting motors in their final positions.', error);
      return undefined;
    })]).then(([template, asset]) => {
      if (requestVersion !== version || frame !== deps.getFrame()) {
        finishAssetLoad('motor', token);
        return;
      }
      if (!template.getObjectByName(motorAsset.signature)) {
        throw new Error(`Motor GLB "${path}" is missing its expected source signature "${motorAsset.signature}".`);
      }
      if (import.meta.env.DEV) {
        const size = new THREE.Box3().setFromObject(template).getSize(new THREE.Vector3());
        console.debug('[MOTOR]', {
          id: motorAsset.id,
          url: path,
          signature: motorAsset.signature,
          diameter: Math.max(size.x, size.z),
        });
      }
      const instances: THREE.Group[] = [];
      for (let index = 1; index <= 4; index++) {
        const suffix = String(index).padStart(2, '0');
        const anchor = frame.getObjectByName(`SmallQuad_MotorMount_${suffix}`);
        if (!anchor) {
          console.warn(`Aster 450 motor mount ${suffix} is missing from the frame GLB.`);
          instances.forEach((motor) => motor.removeFromParent());
          finishAssetLoad('motor', token);
          return;
        }
        const motor = new THREE.Group();
        motor.name = `SmallQuad_Motor_${suffix}`;
        motor.visible = false;
        const visual = template.clone(true);
        visual.name = `SelectedMotorVisual_${suffix}`;
        visual.userData.motorId = motorAsset.id;
        visual.userData.motorUrl = motorAsset.path;
        visual.userData.sourceSignature = motorAsset.signature;
        const propellerMount = findModelPropellerMount(visual);
        if (!propellerMount) throw new Error(`Motor GLB "${path}" has no PropellerMount anchor.`);
        propellerMount.name = `SmallQuad_Motor${suffix}_PropellerMount`;
        visual.traverse((part) => {
          if (part instanceof THREE.Mesh) {
            part.castShadow = true;
            part.receiveShadow = true;
          }
        });
        motor.userData.motorId = motorAsset.id;
        motor.userData.motorUrl = motorAsset.path;
        motor.add(visual);
        anchor.add(motor);
        instances.push(motor);
      }
      mounted = instances;
      mountedKind = 'aster';
      if (asset) {
        try {
          const prepared = prepareMotorInstallation(frame, asset.animations);
          motion = prepared.playback;
          duration = prepared.window.duration;
        } catch (error) {
          console.warn('Aster 450 motor clips could not bind; mounting motors in their final positions.', error);
        }
      }
      instances.forEach((motor) => { motor.visible = true; });
      finishAssetLoad('motor', token);
      assembled = !motion;
      if (assembled) deps.mountPropellers();
    }, (error: unknown) => {
      if (requestVersion === version) {
        failAssetLoad('motor', token, label, error, () => { void mount(); });
        console.warn(`Motor GLB "${path}" unavailable.`, error);
      } else {
        finishAssetLoad('motor', token);
      }
    });
    return ready;
  };

  const setSelected = (id?: string): Promise<void> => {
    if (deps.isFlightDemoActive()) deps.cancelFlightDemo();
    clearAssetFailure('motor');
    selectedId = id;
    ready = deps.afterRequired(mount);
    return ready;
  };

  const remount = (): Promise<void> => {
    if (!selectedId) {
      clear();
      ready = Promise.resolve();
      return ready;
    }
    clearAssetFailure('motor');
    ready = deps.afterRequired(mount);
    return ready;
  };

  const completeSelection = (): void => {
    if (!motion) return;
    motion.finish();
    motion = undefined;
    if (mounted.length > 0) {
      assembled = true;
      if (mountedKind === 'aster' && mounted.length === 4) deps.mountPropellers();
      else if (mountedKind === 'vega') deps.mountPropellers();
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
    remount,
    hasSelection: () => Boolean(selectedId),
    getSelectedId: () => selectedId,
    mount,
    clear,
    invalidate: () => { ++version; clear(); },
    completeSelection,
    update,
    seek,
    getMotors: () => mounted,
    isAssembled: () => assembled,
    isMotionActive: () => motion !== undefined,
    get ready() { return ready; },
    get motion() { return motion; },
    get duration() { return duration; },
  };
}
