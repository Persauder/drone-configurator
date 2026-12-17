import * as THREE from 'three';
import { PROP_GUARD_TIMING } from '../animationTimings';
import { resolvePropellerGuardModel } from '../propGuardModels';
import type { SelectionPlayback } from '../selectionAnimations';
import { loadComponentTemplate } from '../utils/assetCache';
import {
  assetLabel,
  beginAssetLoad,
  clearAssetFailure,
  failAssetLoad,
  finishAssetLoad,
} from '../assetStatus';

interface PropGuardDependencies {
  getFrame(): THREE.Group | undefined;
  isFrameAssembled(): boolean;
  isMotorAssembled(): boolean;
  getMotorCount(): number;
  isFallback(): boolean;
  getCurrentFrameId(): string | undefined;
  getCurrentRotorCount(): number | undefined;
  getLoadedFrameId(): string | undefined;
  getLoadedRotorCount(): number | undefined;
  isFlightDemoActive(): boolean;
  cancelFlightDemo(): void;
  afterRequired<T>(action: () => Promise<T>): Promise<T>;
  onSeated(): void;
  propGuardCache: Map<string, Promise<THREE.Group>>;
}

export interface PropGuardController {
  setSelected(id?: string): Promise<void>;
  mount(): Promise<void>;
  clear(): void;
  reset(): void;
  completeSelection(): void;
  update(delta: number): boolean;
  seek(seconds: number): boolean;
  hasSelected(): boolean;
  getSelectedId(): string | undefined;
  isSeated(): boolean;
  isMotionActive(): boolean;
  readonly count: number;
  readonly ready: Promise<void>;
  readonly motion: SelectionPlayback | undefined;
  readonly duration: number;
}

const GUARD_COUNT = 4;
const INSTALL_START_STEP = PROP_GUARD_TIMING.stagger;
const INSTALL_DURATION = PROP_GUARD_TIMING.duration;
const INSTALL_TOTAL = PROP_GUARD_TIMING.total;
const UP = new THREE.Vector3(0, 1, 0);

function smoothStep(value: number): number {
  const t = THREE.MathUtils.clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
}

export function createPropGuardController(
  deps: PropGuardDependencies,
): PropGuardController {
  let selectedId: string | undefined;
  let version = 0;
  let ready: Promise<void> = Promise.resolve();
  let motion: SelectionPlayback | undefined;
  let motionTime = 0;
  let guards: THREE.Group[] = [];
  let anchors: THREE.Object3D[] = [];
  let startPositions: THREE.Vector3[] = [];
  let seatedNotified = false;

  const notifySeated = (): void => {
    if (seatedNotified) return;
    seatedNotified = true;
    deps.onSeated();
  };

  const applyState = (time: number): void => {
    for (let index = 0; index < guards.length; index++) {
      const guard = guards[index];
      const startPosition = startPositions[index];
      if (!startPosition) continue;
      const local = time - index * INSTALL_START_STEP;
      if (local < 0) {
        guard.visible = false;
        guard.position.copy(startPosition);
      } else if (local < INSTALL_DURATION) {
        guard.visible = true;
        const eased = smoothStep(local / INSTALL_DURATION);
        guard.position.lerpVectors(startPosition, new THREE.Vector3(), eased);
      } else {
        guard.visible = true;
        guard.position.set(0, 0, 0);
      }
    }
    motionTime = time;
  };

  const completeSelection = (): void => {
    if (!motion) return;
    applyState(INSTALL_TOTAL);
    motion = undefined;
    notifySeated();
  };

  const clear = (): void => {
    ++version;
    motion?.cancel();
    motion = undefined;
    motionTime = 0;
    for (const guard of guards) guard.removeFromParent();
    for (const anchor of anchors) anchor.removeFromParent();
    guards = [];
    anchors = [];
    startPositions = [];
    ready = Promise.resolve();
  };

  const mount = (): Promise<void> => {
    clear();
    seatedNotified = false;
    const requestVersion = version;
    const frame = deps.getFrame();
    const asset = resolvePropellerGuardModel(selectedId);
    if (!frame || !deps.isFrameAssembled() || deps.isFallback() || !asset
      || deps.getCurrentFrameId() !== 'frame-aster-450' || deps.getCurrentRotorCount() !== 4
      || deps.getLoadedFrameId() !== deps.getCurrentFrameId()
      || deps.getLoadedRotorCount() !== deps.getCurrentRotorCount()) {
      ready = Promise.resolve();
      notifySeated();
      return ready;
    }
    if (!deps.isMotorAssembled() || deps.getMotorCount() !== 4) {
      // Guarded propellers can be selected in the same rapid batch as a motor
      // replacement. Wait for the four motors instead of seating guards on the
      // old/partial motor state.
      ready = new Promise<void>((resolve) => {
        let attempts = 0;
        const retry = (): void => {
          if (++attempts > 80 || !deps.isFrameAssembled() || deps.isFallback()
            || frame !== deps.getFrame()) {
            notifySeated();
            resolve();
            return;
          }
          if (!deps.isMotorAssembled() || deps.getMotorCount() !== 4) {
            window.setTimeout(retry, 25);
            return;
          }
          void mount().then(resolve, resolve);
        };
        window.setTimeout(retry, 25);
      });
      return ready;
    }

    let templateReady = deps.propGuardCache.get(asset.path);
    const label = assetLabel('propeller-guard', selectedId);
    const token = beginAssetLoad('propeller-guard', label);
    if (!templateReady) {
      templateReady = loadComponentTemplate(asset.path, deps.propGuardCache).catch((error: unknown) => {
        deps.propGuardCache.delete(asset.path);
        throw error;
      });
    }

    ready = templateReady.then((template) => {
      if (requestVersion !== version || frame !== deps.getFrame()) {
        finishAssetLoad('propeller-guard', token);
        return;
      }
      template.updateMatrixWorld(true);
      if (!template.getObjectByName(asset.sourceRoot)) {
        throw new Error(`Prop guard GLB "${asset.path}" is missing ${asset.sourceRoot}.`);
      }
      const strut = template.getObjectByName('PropGuard_Strut_A');
      let strutAngle = 0;
      if (strut) {
        const center = new THREE.Box3().setFromObject(strut).getCenter(new THREE.Vector3());
        strutAngle = Math.atan2(center.z, center.x);
      }
      const frameCenter = frame.getWorldPosition(new THREE.Vector3());

      for (let index = 1; index <= GUARD_COUNT; index++) {
        const suffix = String(index).padStart(2, '0');
        const mountNode = frame.getObjectByName(`SmallQuad_MotorMount_${suffix}`);
        if (!mountNode) {
          console.warn(`Aster 450 prop guard mount ${suffix} is missing; guards were not placed.`);
          continue;
        }
        mountNode.updateWorldMatrix(true, false);
        const mountWorld = mountNode.getWorldPosition(new THREE.Vector3());
        const outward = new THREE.Vector3(mountWorld.x - frameCenter.x, 0, mountWorld.z - frameCenter.z);
        if (outward.lengthSq() < 1e-8) outward.set(0, 0, 1);
        outward.normalize();

        const anchor = new THREE.Group();
        anchor.name = `SmallQuad_PropGuardMount_${suffix}`;
        mountNode.add(anchor);
        anchors.push(anchor);

        const guard = template.clone(true);
        guard.name = `SmallQuad_PropGuard_${suffix}`;
        guard.visible = false;
        guard.userData.guardId = asset.id;
        guard.userData.assetUrl = asset.path;
        guard.userData.mountIndex = index;
        const parentWorldQuaternion = mountNode.getWorldQuaternion(new THREE.Quaternion());
        const targetAngle = Math.atan2(mountWorld.z - frameCenter.z, mountWorld.x - frameCenter.x);
        // Rotate the approved prototype so its radial Strut_A lies along the
        // arm direction (strutAngle is the strut center in the guard's local XZ).
        const desiredWorld = new THREE.Quaternion().setFromAxisAngle(
          UP, strutAngle - targetAngle,
        );
        guard.quaternion.copy(parentWorldQuaternion.clone().invert().multiply(desiredWorld));
        guard.traverse((part) => {
          if (part instanceof THREE.Mesh) {
            part.castShadow = true;
            part.receiveShadow = true;
          }
        });
        anchor.add(guard);
        anchor.updateWorldMatrix(true, true);
        const startWorld = mountWorld.clone()
          .addScaledVector(outward, 0.045)
          .add(new THREE.Vector3(0, 0.075, 0));
        guard.position.copy(anchor.worldToLocal(startWorld.clone()));
        guards.push(guard);
        startPositions.push(guard.position.clone());
      }

      if (guards.length !== GUARD_COUNT) {
        failAssetLoad(
          'propeller-guard',
          token,
          label,
          new Error('Prop guard asset did not provide four guard instances.'),
          () => { void setSelected(selectedId); },
        );
        clear();
        notifySeated();
        return;
      }

      const playback: SelectionPlayback = {
        get duration() { return INSTALL_TOTAL; },
        get time() { return motionTime; },
        update(delta: number): boolean {
          if (motion !== playback) return false;
          applyState(Math.min(INSTALL_TOTAL, motionTime + Math.max(0, delta)));
          if (motionTime >= INSTALL_TOTAL) completeSelection();
          return true;
        },
        finish(): void {
          if (motion !== playback) return;
          completeSelection();
        },
        cancel(): void {
          if (motion !== playback) return;
          for (const guard of guards) guard.visible = false;
        },
        seek(seconds: number): void {
          if (motion !== playback) return;
          applyState(THREE.MathUtils.clamp(seconds, 0, INSTALL_TOTAL));
          if (motionTime >= INSTALL_TOTAL) completeSelection();
        },
      };
      motion = playback;
      applyState(0);
      finishAssetLoad('propeller-guard', token);
    }).catch((error: unknown) => {
      if (requestVersion === version) {
        failAssetLoad('propeller-guard', token, label, error, () => { void setSelected(selectedId); });
        console.warn(`Prop guard GLB "${asset.path}" unavailable.`, error);
        clear();
        notifySeated();
      } else {
        finishAssetLoad('propeller-guard', token);
      }
      ready = Promise.resolve();
    }) as Promise<void>;

    return ready;
  };

  const setSelected = (id?: string): Promise<void> => {
    if (deps.isFlightDemoActive()) deps.cancelFlightDemo();
    clearAssetFailure('propeller-guard');
    selectedId = id;
    if (!id) {
      clear();
      return Promise.resolve();
    }
    ready = deps.afterRequired(mount);
    return ready;
  };

  const reset = (): void => {
    selectedId = undefined;
    clear();
  };

  return {
    setSelected,
    mount,
    clear,
    reset,
    completeSelection,
    update: (delta) => motion?.update(delta) ?? false,
    seek: (seconds) => {
      if (!motion) return false;
      motion.seek(seconds);
      return true;
    },
    hasSelected: () => Boolean(selectedId),
    getSelectedId: () => selectedId,
    isSeated: () => guards.length === GUARD_COUNT && !motion,
    isMotionActive: () => motion !== undefined,
    get count() { return guards.length; },
    get ready() { return ready; },
    get motion() { return motion; },
    get duration() { return INSTALL_TOTAL; },
  };
}
