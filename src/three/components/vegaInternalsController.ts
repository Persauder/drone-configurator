import * as THREE from 'three';
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { loadGltfAsset } from '../modelLoader';
import { clearAssetFailure, reportAssetFailure } from '../assetStatus';
import {
  VEGA_FRONT_CAMERA_SLOT,
  VEGA_FRONT_CAMERA_TILT,
  VEGA_FRONT_CAMERA_TIMING,
  VEGA_INTERNAL_BAY_CAMERA_OFFSET,
  VEGA_INTERNAL_BAY_CENTER,
  VEGA_INTERNAL_ESC_BANK,
  VEGA_INTERNAL_KIT_PATH,
  VEGA_INTERNAL_REQUIRED_ORDER,
  VEGA_INTERNAL_SLOTS,
  VEGA_SHELL_TIMING,
  type VegaInternalSlotKey,
  type VegaInternalSlotSpec,
} from '../vegaInternalModels';
import {
  CAMERA_CATALOG_ID,
  VEGA_RGB_CAMERA_LENS_ANCHOR,
  VEGA_RGB_CAMERA_MODEL_PATH,
  VEGA_RGB_CAMERA_ROOT,
  VEGA_RGB_CAMERA_RUNTIME_NAME,
} from '../cameraModels';
import type { VegaFrameController } from '../scene/vegaFrameController';
import { resolveVegaEscAsset } from '../escModels';
import { resolveVegaBatteryAsset } from '../batteryModels';
import { escs } from '../../data/escs';
import { batteries } from '../../data/batteries';

interface VegaInternalsDependencies {
  camera: THREE.PerspectiveCamera;
  controls: Pick<OrbitControls, 'target' | 'minDistance' | 'update'>;
  getInternalsRoot(): THREE.Group | undefined;
  getVegaController(): VegaFrameController | undefined;
  isVegaActive(): boolean;
  /** Optional VEGA layout context; defaults are neutral Quad/standard. */
  getRotorCount?(): number | undefined;
  isCoaxial?(): boolean;
  onStateChanged?(): void;
}

export interface VegaInternalsController {
  mountRequired(): Promise<void>;
  setSelectedEsc(id?: string): Promise<void>;
  setSelectedBattery(id?: string): Promise<void>;
  refreshLayout(): Promise<void>;
  showInternals(): boolean;
  closeInternals(): boolean;
  toggleInternals(): boolean;
  raiseCover(): boolean;
  lowerCover(): boolean;
  toggleCover(): boolean;
  cancelAnimation(): void;
  clear(): void;
  update(deltaSeconds: number): void;
  isActive(): boolean;
  isAvailable(): boolean;
  isOpen(): boolean;
  isShellAnimating(): boolean;
  hasComponent(key: VegaInternalSlotKey): boolean;
  hasFrontCamera(): boolean;
  getFrontCameraRoot(): THREE.Group | undefined;
  getFrontCameraTiltPivot(): THREE.Group | undefined;
  getFrontCameraLensAnchor(): THREE.Object3D | undefined;
  setFrontCameraTilt(degrees: number, options?: { immediate?: boolean }): number;
  nudgeFrontCameraTilt(deltaDegrees: number): number;
  setFrontCameraTiltSweep(enabled: boolean): void;
  getFrontCameraTilt(): number;
  getFrontCameraTiltTarget(): number;
  isFrontCameraTiltSweepEnabled(): boolean;
  getMountedEscId(): string | undefined;
  getMountedEscModuleCount(): number;
  getMountedBatteryId(): string | undefined;
  readonly ready: Promise<void>;
}

interface CameraSnapshot {
  position: THREE.Vector3;
  target: THREE.Vector3;
  minDistance: number;
}

interface CameraTween {
  from: CameraSnapshot;
  to: CameraSnapshot;
  elapsed: number;
  duration: number;
  onComplete?: () => void;
}

interface ComponentRecord {
  spec: VegaInternalSlotSpec;
  wrapper: THREE.Group;
  visual: THREE.Object3D;
  selectedId?: string;
  settled: boolean;
  escRotorCount?: number;
  escCoaxial?: boolean;
  escModuleCount?: number;
}

interface FrontCameraRecord {
  wrapper: THREE.Group;
  tiltPivot: THREE.Group;
  visual: THREE.Object3D;
  settled: boolean;
}

interface InstallSequence {
  version: number;
  pending: ComponentRecord[];
  pendingCamera?: FrontCameraRecord;
  phase:
    | 'opening'
    | 'installing'
    | 'closing'
    | 'camera-focus'
    | 'camera-installing'
    | 'camera-restoring';
  installElapsed: number;
  totalInstall: number;
  cameraElapsed: number;
  savedCamera: CameraSnapshot;
  cameraRestoreStarted: boolean;
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function easeInOutCubic(value: number): number {
  const t = clamp01(value);
  return t < 0.5 ? 4 * t * t * t : 1 - ((-2 * t + 2) ** 3) / 2;
}

function easeOutCubic(value: number): number {
  return 1 - (1 - clamp01(value)) ** 3;
}

function lookUpName(selectedId: string | undefined, kind: 'esc' | 'battery'): string | undefined {
  if (!selectedId) return undefined;
  if (kind === 'esc') return escs.find((esc) => esc.id === selectedId)?.name;
  return batteries.find((battery) => battery.id === selectedId)?.name;
}

export function createVegaInternalsController(
  deps: VegaInternalsDependencies,
): VegaInternalsController {
  let version = 0;
  let ready: Promise<void> = Promise.resolve();
  let kitTemplatePromise: Promise<THREE.Object3D> | undefined;
  let cameraTemplatePromise: Promise<THREE.Object3D> | undefined;
  const escTemplateCache = new Map<string, Promise<THREE.Object3D>>();
  const batteryTemplateCache = new Map<string, Promise<THREE.Object3D>>();
  let requiredRequested = false;
  let selectedEscId: string | undefined;
  let selectedBatteryId: string | undefined;
  const mounted = new Map<VegaInternalSlotKey, ComponentRecord>();
  let frontCameraRecord: FrontCameraRecord | undefined;
  let frontCameraTiltCurrent: number = VEGA_FRONT_CAMERA_TILT.defaultDegrees;
  let frontCameraTiltTarget: number = VEGA_FRONT_CAMERA_TILT.defaultDegrees;
  let frontCameraTiltSweep = false;
  let frontCameraTiltSweepDirection: number = 1;
  let sequence: InstallSequence | undefined;
  let cameraTween: CameraTween | undefined;
  let inspectSavedCamera: CameraSnapshot | undefined;
  let inspectTargetOpen = false;

  const notify = (): void => deps.onStateChanged?.();

  const captureCamera = (): CameraSnapshot => ({
    position: deps.camera.position.clone(),
    target: deps.controls.target.clone(),
    minDistance: deps.controls.minDistance,
  });

  const applyCameraSnapshot = (snapshot: CameraSnapshot): void => {
    deps.camera.position.copy(snapshot.position);
    deps.controls.target.copy(snapshot.target);
    deps.controls.minDistance = snapshot.minDistance;
    deps.camera.updateProjectionMatrix();
    deps.controls.update();
  };

  const applyCameraTween = (tween: CameraTween, progress: number): void => {
    const eased = easeInOutCubic(progress);
    deps.camera.position.lerpVectors(tween.from.position, tween.to.position, eased);
    deps.controls.target.lerpVectors(tween.from.target, tween.to.target, eased);
    deps.controls.minDistance = THREE.MathUtils.lerp(
      tween.from.minDistance, tween.to.minDistance, eased,
    );
    deps.camera.updateProjectionMatrix();
    deps.controls.update();
  };

  const focusSnapshot = (
    localCenter?: readonly [number, number, number],
  ): CameraSnapshot => {
    const root = deps.getInternalsRoot();
    const center = new THREE.Vector3(...(localCenter ?? VEGA_INTERNAL_BAY_CENTER));
    if (root) {
      root.updateWorldMatrix(true, false);
      center.applyMatrix4(root.matrixWorld);
    }
    const offset = new THREE.Vector3(...VEGA_INTERNAL_BAY_CAMERA_OFFSET);
    const saved = captureCamera();
    return {
      // `position`/`target` describe the destination; `saved` callers keep the
      // previous snapshot separately for restoration.
      position: center.clone().add(offset),
      target: center,
      minDistance: Math.min(saved.minDistance, 0.12),
    };
  };

  const focusFrontCameraSnapshot = (): CameraSnapshot => {
    const frameController = deps.getVegaController();
    const center = new THREE.Vector3(...VEGA_FRONT_CAMERA_SLOT);
    const mount = frameController?.frontCameraMount;
    if (mount) {
      mount.updateWorldMatrix(true, false);
      center.set(0, 0, 0).applyMatrix4(mount.matrixWorld);
    } else {
      const root = deps.getInternalsRoot();
      if (root) {
        root.updateWorldMatrix(true, false);
        center.applyMatrix4(root.matrixWorld);
      }
    }
    const offset = new THREE.Vector3(...VEGA_FRONT_CAMERA_TIMING.focusOffset);
    const saved = captureCamera();
    return {
      position: center.clone().add(offset),
      target: center,
      minDistance: Math.min(saved.minDistance, 0.12),
    };
  };

  const startCameraTween = (
    destination: CameraSnapshot,
    duration: number,
    onComplete?: () => void,
  ): void => {
    const from = captureCamera();
    if (duration <= 0) {
      applyCameraSnapshot(destination);
      cameraTween = undefined;
      onComplete?.();
      return;
    }
    cameraTween = {
      from,
      to: {
        position: destination.position.clone(),
        target: destination.target.clone(),
        minDistance: destination.minDistance,
      },
      elapsed: 0,
      duration,
      onComplete,
    };
  };

  const restoreCameraImmediate = (snapshot: CameraSnapshot | undefined): void => {
    cameraTween = undefined;
    if (snapshot) applyCameraSnapshot(snapshot);
  };

  const updateCameraTween = (deltaSeconds: number): void => {
    if (!cameraTween) return;
    const tween = cameraTween;
    tween.elapsed = Math.min(tween.duration, tween.elapsed + Math.max(0, deltaSeconds));
    const progress = tween.duration > 0 ? tween.elapsed / tween.duration : 1;
    applyCameraTween(tween, progress);
    if (progress >= 1) {
      applyCameraSnapshot(tween.to);
      cameraTween = undefined;
      tween.onComplete?.();
    }
  };

  const loadKitTemplate = (): Promise<THREE.Object3D> => {
    if (!kitTemplatePromise) {
      kitTemplatePromise = loadGltfAsset(VEGA_INTERNAL_KIT_PATH)
        .then((asset) => asset.scene)
        .catch((error: unknown) => {
          kitTemplatePromise = undefined;
          reportAssetFailure(
            'required:vega-internals',
            'required-electronics',
            'the conceptual VEGA internal electronics layout',
            error,
            () => { void mountRequired(); },
          );
          throw error;
        });
    }
    return kitTemplatePromise;
  };

  const loadVegaCameraTemplate = (): Promise<THREE.Object3D> => {
    if (!cameraTemplatePromise) {
      cameraTemplatePromise = loadGltfAsset(VEGA_RGB_CAMERA_MODEL_PATH)
        .then((asset) => {
          clearAssetFailure('required:vega-rgb-camera');
          return asset.scene.getObjectByName(VEGA_RGB_CAMERA_ROOT) ?? asset.scene;
        })
        .catch((error: unknown) => {
          cameraTemplatePromise = undefined;
          reportAssetFailure(
            'required:vega-rgb-camera',
            'required-electronics',
            'the conceptual VEGA front RGB camera model',
            error,
            () => { void mountRequired(); },
          );
          throw error;
        });
    }
    return cameraTemplatePromise;
  };

  const loadVegaEscTemplate = (selectedId: string): Promise<THREE.Object3D> => {
    const asset = resolveVegaEscAsset(selectedId);
    if (!asset) throw new Error(`Unknown VEGA ESC model "${selectedId}".`);
    let pending = escTemplateCache.get(asset.path);
    if (!pending) {
      pending = loadGltfAsset(asset.path)
        .then((loaded) => loaded.scene)
        .catch((error: unknown) => {
          escTemplateCache.delete(asset.path);
          throw error;
        });
      escTemplateCache.set(asset.path, pending);
    }
    return pending;
  };

  const loadVegaBatteryTemplate = (selectedId: string): Promise<THREE.Object3D> => {
    const asset = resolveVegaBatteryAsset(selectedId);
    if (!asset) throw new Error(`Unknown VEGA battery model "${selectedId}".`);
    let pending = batteryTemplateCache.get(asset.path);
    if (!pending) {
      pending = loadGltfAsset(asset.path)
        .then((loaded) => loaded.scene)
        .catch((error: unknown) => {
          batteryTemplateCache.delete(asset.path);
          throw error;
        });
      batteryTemplateCache.set(asset.path, pending);
    }
    return pending;
  };

  const createRecord = (
    root: THREE.Group,
    template: THREE.Object3D,
    spec: VegaInternalSlotSpec,
    selectedId?: string,
  ): ComponentRecord => {
    const source = template.getObjectByName(spec.kitNodeName);
    if (!source) {
      throw new Error(
        `VEGA internal electronics kit is missing its "${spec.kitNodeName}" module.`,
      );
    }
    const visual = source.clone(true);
    const slotPosition = visual.position.clone();
    visual.position.set(0, 0, 0);
    visual.name = `${spec.runtimeName}_Visual`;
    visual.traverse((part) => {
      if (part instanceof THREE.Mesh) {
        part.castShadow = true;
        part.receiveShadow = true;
      }
    });
    const wrapper = new THREE.Group();
    wrapper.name = spec.runtimeName;
    wrapper.position.copy(slotPosition);
    wrapper.userData.vegaInternalElectronics = true;
    wrapper.userData.slotKey = spec.key;
    wrapper.userData.role = spec.role;
    wrapper.userData.componentId = spec.componentId;
    if (selectedId) {
      wrapper.userData.selectedCatalogId = selectedId;
      const selectedName = lookUpName(selectedId, spec.key === 'esc' ? 'esc' : 'battery');
      if (selectedName) wrapper.userData.selectedCatalogName = selectedName;
    }
    wrapper.add(visual);
    root.add(wrapper);
    return { spec, wrapper, visual, selectedId, settled: false };
  };

  const createEscRecord = (
    root: THREE.Group,
    kitTemplate: THREE.Object3D,
    escTemplate: THREE.Object3D | undefined,
    selectedId: string,
    rotorCount: number,
    coaxial: boolean,
  ): ComponentRecord => {
    const spec = VEGA_INTERNAL_SLOTS.esc;
    const asset = resolveVegaEscAsset(selectedId);
    const source = escTemplate
      ? (asset ? escTemplate.getObjectByName(asset.root) ?? escTemplate : escTemplate)
      : kitTemplate.getObjectByName(spec.kitNodeName);
    if (!source) {
      throw new Error(
        `VEGA internal electronics kit is missing its "${spec.kitNodeName}" fallback module.`,
      );
    }
    source.updateWorldMatrix(true, true);
    const bounds = new THREE.Box3().setFromObject(source);
    const size = bounds.getSize(new THREE.Vector3());
    const visualCount = rotorCount === 6 ? 6 : 4;
    const cols = visualCount === 6 ? 3 : 2;
    const gap = VEGA_INTERNAL_ESC_BANK.gap;
    const modulesPerRow = cols;
    const rowsUsed = Math.ceil(visualCount / modulesPerRow);
    const baseLength = Math.max(0.02, size.x);
    const baseWidth = Math.max(0.02, size.z);
    const fitScale = Math.max(0.5, Math.min(
      1,
      (VEGA_INTERNAL_ESC_BANK.maxWidth - (modulesPerRow - 1) * gap)
        / (modulesPerRow * baseLength),
      (VEGA_INTERNAL_ESC_BANK.maxDepth - (rowsUsed - 1) * gap)
        / (rowsUsed * baseWidth),
    ));
    const pitchX = baseLength * fitScale + gap;
    const pitchZ = baseWidth * fitScale + gap;

    const wrapper = new THREE.Group();
    wrapper.name = spec.runtimeName;
    wrapper.userData.vegaInternalElectronics = true;
    wrapper.userData.slotKey = spec.key;
    wrapper.userData.role = spec.role;
    wrapper.userData.selectedCatalogId = selectedId;
    const selectedName = lookUpName(selectedId, 'esc');
    if (selectedName) wrapper.userData.selectedCatalogName = selectedName;
    wrapper.userData.escTopology = 'individual';
    wrapper.userData.escRotorCount = rotorCount;
    wrapper.userData.escVisualModuleCount = visualCount;
    wrapper.userData.escGroupedPresentation = true;
    wrapper.userData.escVisualScale = Number(fitScale.toFixed(4));
    if (coaxial) {
      wrapper.userData.escCoaxialConcept = true;
      wrapper.userData.escQuantitySemantics = 'conceptual-coaxial-unavailable';
    } else {
      wrapper.userData.escPhysicalQuantity = visualCount;
      wrapper.userData.escQuantitySemantics = 'individual-per-arm';
    }

    for (let index = 0; index < visualCount; index += 1) {
      const col = index % cols;
      const row = Math.floor(index / cols);
      const moduleRoot = new THREE.Group();
      moduleRoot.name = `VegaInternal_ESC_${String(index + 1).padStart(2, '0')}`;
      moduleRoot.position.set(
        (col - (cols - 1) / 2) * pitchX,
        0,
        (row - (rowsUsed - 1) / 2) * pitchZ,
      );
      moduleRoot.userData.escModuleIndex = index + 1;
      moduleRoot.userData.escModuleCount = visualCount;
      moduleRoot.userData.selectedCatalogId = selectedId;
      moduleRoot.userData.escTopology = 'individual';
      const clone = source.clone(true);
      clone.name = `${moduleRoot.name}_Visual`;
      clone.position.set(0, 0, 0);
      clone.scale.multiplyScalar(fitScale);
      clone.traverse((part) => {
        if (part instanceof THREE.Mesh) {
          part.castShadow = true;
          part.receiveShadow = true;
        }
      });
      moduleRoot.add(clone);
      wrapper.add(moduleRoot);
    }

    wrapper.position.set(spec.slot[0], spec.slot[1], spec.slot[2]);
    root.add(wrapper);
    return {
      spec,
      wrapper,
      visual: wrapper,
      selectedId,
      settled: false,
      escRotorCount: rotorCount,
      escCoaxial: coaxial,
      escModuleCount: visualCount,
    };
  };

  const createBatteryRecord = (
    root: THREE.Group,
    kitTemplate: THREE.Object3D,
    batteryTemplate: THREE.Object3D | undefined,
    selectedId: string,
    coaxial: boolean,
  ): ComponentRecord => {
    const spec = VEGA_INTERNAL_SLOTS.battery;
    const asset = resolveVegaBatteryAsset(selectedId);
    const source = batteryTemplate
      ? (asset ? batteryTemplate.getObjectByName(asset.root) ?? batteryTemplate : batteryTemplate)
      : kitTemplate.getObjectByName(spec.kitNodeName);
    if (!source) {
      throw new Error(
        `VEGA internal electronics kit is missing its "${spec.kitNodeName}" fallback module.`,
      );
    }
    const visual = source.clone(true);
    visual.name = `${spec.runtimeName}_Visual`;
    visual.position.set(0, 0, 0);
    visual.traverse((part) => {
      if (part instanceof THREE.Mesh) {
        part.castShadow = true;
        part.receiveShadow = true;
      }
    });
    const wrapper = new THREE.Group();
    wrapper.name = spec.runtimeName;
    wrapper.position.set(spec.slot[0], spec.slot[1], spec.slot[2]);
    wrapper.userData.vegaInternalElectronics = true;
    wrapper.userData.slotKey = spec.key;
    wrapper.userData.role = spec.role;
    wrapper.userData.selectedCatalogId = selectedId;
    const selectedName = lookUpName(selectedId, 'battery');
    if (selectedName) wrapper.userData.selectedCatalogName = selectedName;
    wrapper.userData.batteryFamily = 'VEGA hard-case concept';
    wrapper.userData.replaceable = true;
    wrapper.userData.coaxialConcept = coaxial;
    if (coaxial) wrapper.userData.quantitySemantics = 'conceptual-coaxial-unavailable';
    wrapper.add(visual);
    root.add(wrapper);
    return { spec, wrapper, visual, selectedId, settled: false };
  };

  const removeRecord = (key: VegaInternalSlotKey): void => {
    const record = mounted.get(key);
    if (!record) return;
    record.wrapper.removeFromParent();
    mounted.delete(key);
  };

  const clampFrontCameraTilt = (degrees: number): number => {
    if (!Number.isFinite(degrees)) return VEGA_FRONT_CAMERA_TILT.defaultDegrees;
    return THREE.MathUtils.clamp(
      degrees,
      VEGA_FRONT_CAMERA_TILT.minDegrees,
      VEGA_FRONT_CAMERA_TILT.maxDegrees,
    );
  };

  const applyFrontCameraTilt = (): void => {
    if (!frontCameraRecord) return;
    // Positive UI degrees mean look upward; Three.js positive X rotation
    // pitches the +Z lens downward, so negate the angle here.
    frontCameraRecord.tiltPivot.rotation.x = -THREE.MathUtils.degToRad(
      frontCameraTiltCurrent,
    );
  };

  const resetFrontCameraTilt = (): void => {
    frontCameraTiltCurrent = VEGA_FRONT_CAMERA_TILT.defaultDegrees;
    frontCameraTiltTarget = VEGA_FRONT_CAMERA_TILT.defaultDegrees;
    frontCameraTiltSweep = false;
    frontCameraTiltSweepDirection = 1;
  };

  const removeFrontCamera = (): void => {
    frontCameraRecord?.wrapper.removeFromParent();
    frontCameraRecord = undefined;
    resetFrontCameraTilt();
  };

  const setFrontCameraTilt = (
    degrees: number,
    options?: { immediate?: boolean },
  ): number => {
    const target = clampFrontCameraTilt(degrees);
    frontCameraTiltSweep = false;
    frontCameraTiltTarget = target;
    if (options?.immediate) {
      frontCameraTiltCurrent = target;
      applyFrontCameraTilt();
    }
    return target;
  };

  const nudgeFrontCameraTilt = (deltaDegrees: number): number => (
    setFrontCameraTilt(frontCameraTiltTarget + deltaDegrees)
  );

  const setFrontCameraTiltSweep = (enabled: boolean): void => {
    frontCameraTiltSweep = enabled;
    if (enabled) {
      frontCameraTiltTarget = frontCameraTiltCurrent;
      const midpoint = (VEGA_FRONT_CAMERA_TILT.sweepMinDegrees
        + VEGA_FRONT_CAMERA_TILT.sweepMaxDegrees) / 2;
      frontCameraTiltSweepDirection = frontCameraTiltCurrent <= midpoint ? 1 : -1;
    } else {
      frontCameraTiltTarget = frontCameraTiltCurrent;
    }
  };

  const updateFrontCameraTilt = (deltaSeconds: number): void => {
    if (!frontCameraRecord) return;
    const delta = Math.max(0, deltaSeconds);
    if (delta === 0) return;
    if (frontCameraTiltSweep) {
      frontCameraTiltTarget += frontCameraTiltSweepDirection
        * VEGA_FRONT_CAMERA_TILT.sweepDegreesPerSecond * delta;
      if (frontCameraTiltTarget >= VEGA_FRONT_CAMERA_TILT.sweepMaxDegrees) {
        frontCameraTiltTarget = VEGA_FRONT_CAMERA_TILT.sweepMaxDegrees;
        frontCameraTiltSweepDirection = -1;
      } else if (frontCameraTiltTarget <= VEGA_FRONT_CAMERA_TILT.sweepMinDegrees) {
        frontCameraTiltTarget = VEGA_FRONT_CAMERA_TILT.sweepMinDegrees;
        frontCameraTiltSweepDirection = 1;
      }
    }
    const maxStep = VEGA_FRONT_CAMERA_TILT.degreesPerSecond * delta;
    const difference = frontCameraTiltTarget - frontCameraTiltCurrent;
    if (Math.abs(difference) <= maxStep || maxStep <= 0) {
      frontCameraTiltCurrent = frontCameraTiltTarget;
    } else {
      frontCameraTiltCurrent += Math.sign(difference) * maxStep;
    }
    applyFrontCameraTilt();
  };

  const applyFrontCameraPose = (record: FrontCameraRecord, progress: number): void => {
    const eased = easeOutCubic(progress);
    const offset = VEGA_FRONT_CAMERA_TIMING.startOffset;
    record.wrapper.position.set(
      offset[0] * (1 - eased),
      offset[1] * (1 - eased),
      offset[2] * (1 - eased),
    );
    record.wrapper.scale.setScalar(0.94 + 0.06 * eased);
  };

  const settleFrontCamera = (record: FrontCameraRecord): void => {
    record.wrapper.position.set(0, 0, 0);
    record.wrapper.scale.setScalar(1);
    record.wrapper.visible = true;
    record.settled = true;
  };

  const createFrontCameraRecord = (
    mount: THREE.Group,
    template: THREE.Object3D,
  ): FrontCameraRecord => {
    resetFrontCameraTilt();
    const visual = template.clone(true);
    visual.name = VEGA_RGB_CAMERA_ROOT;
    const pivot = VEGA_FRONT_CAMERA_TILT.pivot;
    visual.position.set(-pivot[0], -pivot[1], -pivot[2]);
    visual.traverse((part) => {
      if (part instanceof THREE.Mesh) {
        part.castShadow = true;
        part.receiveShadow = true;
      }
    });
    const tiltPivot = new THREE.Group();
    tiltPivot.name = 'VegaFrontCamera_TiltPivot';
    tiltPivot.position.set(pivot[0], pivot[1], pivot[2]);
    tiltPivot.userData.vegaFrontCameraTiltPivot = true;
    tiltPivot.add(visual);
    const wrapper = new THREE.Group();
    wrapper.name = VEGA_RGB_CAMERA_RUNTIME_NAME;
    wrapper.userData.vegaFrontCamera = true;
    wrapper.userData.catalogId = CAMERA_CATALOG_ID;
    wrapper.userData.role = 'required-front-rgb-camera';
    wrapper.userData.required = true;
    wrapper.add(tiltPivot);
    mount.add(wrapper);
    return { wrapper, tiltPivot, visual, settled: false };
  };

  const ensureFrontCameraRecord = (
    mount: THREE.Group,
    template: THREE.Object3D,
    pending: { camera?: FrontCameraRecord },
  ): FrontCameraRecord => {
    const existing = frontCameraRecord;
    if (existing) {
      if (existing.wrapper.parent !== mount) mount.add(existing.wrapper);
      if (!existing.settled) pending.camera = existing;
      return existing;
    }
    const record = createFrontCameraRecord(mount, template);
    frontCameraRecord = record;
    applyFrontCameraPose(record, 0);
    record.wrapper.visible = false;
    pending.camera = record;
    return record;
  };

  const settleRecord = (record: ComponentRecord): void => {
    record.wrapper.visible = true;
    const [x, y, z] = record.spec.slot;
    record.wrapper.position.set(x, y, z);
    record.wrapper.scale.setScalar(1);
    record.settled = true;
  };

  const ensureRecord = (
    root: THREE.Group,
    template: THREE.Object3D,
    key: VegaInternalSlotKey,
    selectedId: string | undefined,
    pending: ComponentRecord[],
  ): ComponentRecord => {
    const existing = mounted.get(key);
    if (existing && existing.selectedId === selectedId) {
      if (!existing.settled) pending.push(existing);
      return existing;
    }
    if (existing) removeRecord(key);
    const record = createRecord(root, template, VEGA_INTERNAL_SLOTS[key], selectedId);
    mounted.set(key, record);
    const [x, y, z] = record.spec.slot;
    record.wrapper.position.set(x, y + record.spec.dropHeight, z);
    record.wrapper.scale.setScalar(0.94);
    record.wrapper.visible = false;
    pending.push(record);
    return record;
  };

  const ensureEscRecord = (
    root: THREE.Group,
    kitTemplate: THREE.Object3D,
    escTemplate: THREE.Object3D | undefined,
    selectedId: string,
    rotorCount: number,
    coaxial: boolean,
    pending: ComponentRecord[],
  ): ComponentRecord => {
    const existing = mounted.get('esc');
    if (existing
      && existing.selectedId === selectedId
      && existing.escRotorCount === rotorCount
      && existing.escCoaxial === coaxial) {
      if (!existing.settled) pending.push(existing);
      return existing;
    }
    if (existing) removeRecord('esc');
    const record = createEscRecord(
      root, kitTemplate, escTemplate, selectedId, rotorCount, coaxial,
    );
    mounted.set('esc', record);
    const [x, y, z] = record.spec.slot;
    record.wrapper.position.set(x, y + record.spec.dropHeight, z);
    record.wrapper.scale.setScalar(0.94);
    record.wrapper.visible = false;
    pending.push(record);
    return record;
  };

  const ensureBatteryRecord = (
    root: THREE.Group,
    kitTemplate: THREE.Object3D,
    batteryTemplate: THREE.Object3D | undefined,
    selectedId: string,
    coaxial: boolean,
    pending: ComponentRecord[],
  ): ComponentRecord => {
    const existing = mounted.get('battery');
    if (existing && existing.selectedId === selectedId) {
      existing.wrapper.userData.coaxialConcept = coaxial;
      if (coaxial) existing.wrapper.userData.quantitySemantics = 'conceptual-coaxial-unavailable';
      else delete existing.wrapper.userData.quantitySemantics;
      if (!existing.settled) pending.push(existing);
      return existing;
    }
    if (existing) removeRecord('battery');
    const record = createBatteryRecord(root, kitTemplate, batteryTemplate, selectedId, coaxial);
    mounted.set('battery', record);
    const [x, y, z] = record.spec.slot;
    record.wrapper.position.set(x, y + record.spec.dropHeight, z);
    record.wrapper.scale.setScalar(0.94);
    record.wrapper.visible = false;
    pending.push(record);
    return record;
  };

  const ensureTray = (root: THREE.Group, template: THREE.Object3D): void => {
    const existing = mounted.get('tray');
    if (existing) {
      existing.settled = true;
      existing.wrapper.visible = true;
      return;
    }
    const record = createRecord(root, template, VEGA_INTERNAL_SLOTS.tray);
    settleRecord(record);
    mounted.set('tray', record);
  };

  const finishPending = (pending: readonly ComponentRecord[]): void => {
    for (const record of pending) settleRecord(record);
  };

  const cameraRestoreDuration = VEGA_SHELL_TIMING.restoreSeconds;

  const finishSequence = (): void => {
    const active = sequence;
    if (!active) return;
    sequence = undefined;
    finishPending(active.pending);
    if (active.pendingCamera) settleFrontCamera(active.pendingCamera);
    restoreCameraImmediate(active.savedCamera);
  };

  const cancelSequence = (finalizeComponents: boolean): void => {
    const active = sequence;
    if (!active) return;
    sequence = undefined;
    if (finalizeComponents) {
      finishPending(active.pending);
      if (active.pendingCamera) settleFrontCamera(active.pendingCamera);
    } else {
      for (const record of active.pending) {
        if (!record.settled) removeRecord(record.spec.key);
      }
      if (active.pendingCamera && !active.pendingCamera.settled) {
        if (frontCameraRecord === active.pendingCamera) removeFrontCamera();
        else active.pendingCamera.wrapper.removeFromParent();
      }
    }
    restoreCameraImmediate(active.savedCamera);
    const frameController = deps.getVegaController();
    if (frameController && (frameController.isShellOpen() || frameController.isShellAnimating())) {
      frameController.restoreShell();
    }
  };

  const startSequence = (
    frameController: VegaFrameController,
    pending: ComponentRecord[],
    pendingCamera: FrontCameraRecord | undefined,
    requestVersion: number,
  ): void => {
    let savedCamera: CameraSnapshot;
    if (inspectTargetOpen && inspectSavedCamera) {
      savedCamera = inspectSavedCamera;
      inspectSavedCamera = undefined;
      inspectTargetOpen = false;
    } else {
      savedCamera = captureCamera();
    }
    const stagger = VEGA_SHELL_TIMING.componentStagger;
    const totalInstall = pending.length > 0
      ? Math.max(
        ...pending.map((record, index) => index * stagger + record.spec.durationSeconds),
      )
      : 0;
    sequence = {
      version: requestVersion,
      pending,
      pendingCamera,
      phase: 'opening',
      installElapsed: 0,
      totalInstall,
      cameraElapsed: 0,
      savedCamera,
      cameraRestoreStarted: false,
    };
    frameController.openShell();
    const batteryOnly = pending.length === 1 && pending[0].spec.key === 'battery';
    const batterySlot = VEGA_INTERNAL_SLOTS.battery.slot;
    startCameraTween(
      focusSnapshot(batteryOnly ? [batterySlot[0], batterySlot[1] + 0.020, batterySlot[2]] : undefined),
      VEGA_SHELL_TIMING.focusSeconds,
    );
    notify();
  };

  const syncAndPlay = (requestVersion: number): Promise<void> => {
    const root = deps.getInternalsRoot();
    const frameController = deps.getVegaController();
    if (!root || !frameController || !deps.isVegaActive()) {
      return Promise.resolve();
    }
    const escId = selectedEscId;
    const batteryId = selectedBatteryId;
    const escTemplatePromise = escId === undefined
      ? Promise.resolve(undefined)
      : Promise.resolve().then(() => loadVegaEscTemplate(escId)).catch((error: unknown) => {
        console.warn(`VEGA ESC model for "${escId}" unavailable; using internal bay fallback.`, error);
        return undefined;
      });
    const batteryTemplatePromise = batteryId === undefined
      ? Promise.resolve(undefined)
      : Promise.resolve().then(() => loadVegaBatteryTemplate(batteryId)).catch((error: unknown) => {
        console.warn(`VEGA battery model for "${batteryId}" unavailable; using internal bay fallback.`, error);
        return undefined;
      });
    const cameraTemplatePromise = requiredRequested && !frontCameraRecord
      ? Promise.resolve().then(() => loadVegaCameraTemplate()).catch((error: unknown) => {
        console.warn('VEGA front RGB camera model unavailable; continuing without it.', error);
        return undefined;
      })
      : Promise.resolve(undefined);
    const promise = Promise.all([
      loadKitTemplate(), escTemplatePromise, batteryTemplatePromise, cameraTemplatePromise,
    ])
      .then(([template, escTemplate, batteryTemplate, cameraTemplate]) => {
      if (requestVersion !== version) return;
      const currentRoot = deps.getInternalsRoot();
      const currentController = deps.getVegaController();
      if (!currentRoot || currentRoot !== root || !currentController || !deps.isVegaActive()) {
        return;
      }
      ensureTray(currentRoot, template);
      const pending: ComponentRecord[] = [];
      if (requiredRequested) {
        for (const key of VEGA_INTERNAL_REQUIRED_ORDER) {
          ensureRecord(currentRoot, template, key, undefined, pending);
        }
      }
      const cameraPending: { camera?: FrontCameraRecord } = {};
      if (requiredRequested && cameraTemplate) {
        ensureFrontCameraRecord(
          currentController.frontCameraMount, cameraTemplate, cameraPending,
        );
      }
      if (selectedEscId !== undefined) {
        const rotorCount = deps.getRotorCount?.() ?? 4;
        ensureEscRecord(
          currentRoot, template, escTemplate, selectedEscId,
          rotorCount, deps.isCoaxial?.() === true, pending,
        );
      } else {
        removeRecord('esc');
      }
      if (selectedBatteryId !== undefined) {
        ensureBatteryRecord(
          currentRoot, template, batteryTemplate, selectedBatteryId,
          deps.isCoaxial?.() === true, pending,
        );
      } else {
        removeRecord('battery');
      }
      // De-duplicate records when both a replacement and an existing pending
      // item point at the same wrapper after rapid requests.
      const uniquePending = [...new Set(pending)];
      if (uniquePending.length === 0 && !cameraPending.camera) return;
      startSequence(
        currentController, uniquePending, cameraPending.camera, requestVersion,
      );
    }).catch((error: unknown) => {
      console.warn('VEGA internal electronics kit unavailable.', error);
    });
    return promise;
  };

  const restartRequest = (): Promise<void> => {
    const requestVersion = ++version;
    if (sequence) cancelSequence(true);
    const root = deps.getInternalsRoot();
    const frameController = deps.getVegaController();
    if (!root || !frameController || !deps.isVegaActive()) {
      ready = Promise.resolve();
      return ready;
    }
    ready = syncAndPlay(requestVersion);
    return ready;
  };

  const mountRequired = (): Promise<void> => {
    requiredRequested = true;
    return restartRequest();
  };

  const setSelectedEsc = (id?: string): Promise<void> => {
    selectedEscId = id;
    if (!id) {
      if (sequence) cancelSequence(true);
      removeRecord('esc');
      ready = Promise.resolve();
      notify();
      return ready;
    }
    return restartRequest();
  };

  const setSelectedBattery = (id?: string): Promise<void> => {
    selectedBatteryId = id;
    if (!id) {
      if (sequence) cancelSequence(true);
      removeRecord('battery');
      ready = Promise.resolve();
      notify();
      return ready;
    }
    return restartRequest();
  };

  const refreshLayout = (): Promise<void> => {
    const root = deps.getInternalsRoot();
    const frameController = deps.getVegaController();
    if (!root || !frameController || !deps.isVegaActive()) {
      ready = Promise.resolve();
      return ready;
    }
    const rotorCount = deps.getRotorCount?.() ?? 4;
    const coaxial = deps.isCoaxial?.() === true;
    const existingBattery = mounted.get('battery');
    if (existingBattery) {
      existingBattery.wrapper.userData.coaxialConcept = coaxial;
      if (coaxial) existingBattery.wrapper.userData.quantitySemantics = 'conceptual-coaxial-unavailable';
      else delete existingBattery.wrapper.userData.quantitySemantics;
    }
    const existing = mounted.get('esc');
    if (!existing || !selectedEscId
      || (existing.selectedId === selectedEscId
        && existing.escRotorCount === rotorCount
        && existing.escCoaxial === coaxial)) {
      ready = Promise.resolve();
      return ready;
    }
    const requestVersion = ++version;
    if (sequence) cancelSequence(true);
    const escId = selectedEscId;
    ready = Promise.all([
      loadKitTemplate(),
      Promise.resolve().then(() => loadVegaEscTemplate(escId)).catch((error: unknown) => {
        console.warn(`VEGA ESC model for "${escId}" unavailable; using internal bay fallback.`, error);
        return undefined;
      }),
    ]).then(([kitTemplate, escTemplate]) => {
      if (requestVersion !== version) return;
      const currentRoot = deps.getInternalsRoot();
      if (!currentRoot || currentRoot !== root || !deps.isVegaActive()) return;
      removeRecord('esc');
      const record = createEscRecord(
        currentRoot, kitTemplate, escTemplate, escId, rotorCount, coaxial,
      );
      mounted.set('esc', record);
      settleRecord(record);
      notify();
    }).catch((error: unknown) => {
      console.warn('VEGA internal ESC layout refresh unavailable.', error);
    });
    return ready;
  };

  const restoreInspectionCamera = (): void => {
    if (!inspectSavedCamera) return;
    startCameraTween(inspectSavedCamera, cameraRestoreDuration, () => {
      inspectSavedCamera = undefined;
    });
  };

  const showInternals = (): boolean => {
    const frameController = deps.getVegaController();
    const root = deps.getInternalsRoot();
    if (!frameController || !root || !deps.isVegaActive()) return false;
    if (sequence) cancelSequence(true);
    if (inspectTargetOpen
      && (frameController.isShellOpen() || frameController.isShellAnimating())) return true;
    inspectSavedCamera = captureCamera();
    inspectTargetOpen = true;
    frameController.openShell();
    startCameraTween(focusSnapshot(), VEGA_SHELL_TIMING.focusSeconds);
    notify();
    return true;
  };

  const closeInternals = (): boolean => {
    const frameController = deps.getVegaController();
    if (!frameController) return false;
    if (sequence) cancelSequence(true);
    if (!inspectTargetOpen && !frameController.isShellOpen()
      && !frameController.isShellAnimating() && frameController.getShellOpenAmount() <= 0.001) {
      return false;
    }
    inspectTargetOpen = false;
    frameController.closeShell();
    restoreInspectionCamera();
    notify();
    return true;
  };

  const toggleInternals = (): boolean => {
    const frameController = deps.getVegaController();
    if (!frameController) return false;
    if (sequence) {
      // While an automatic/selection sequence is running the button reads
      // "Close Cover": cancelling finalizes the pending modules, restores the
      // previous camera and seats the shell closed.
      cancelSequence(true);
      notify();
      return false;
    }
    if (inspectTargetOpen || frameController.isShellOpen()
      || frameController.getShellOpenAmount() > 0.01) {
      closeInternals();
      return false;
    }
    return showInternals();
  };

  const raiseCover = (): boolean => {
    const frameController = deps.getVegaController();
    const root = deps.getInternalsRoot();
    if (!frameController || !root || !deps.isVegaActive()) return false;
    if (sequence) cancelSequence(true);
    if (inspectTargetOpen) return true;
    frameController.openShell();
    notify();
    return true;
  };

  const lowerCover = (): boolean => {
    const frameController = deps.getVegaController();
    if (!frameController) return false;
    if (sequence) cancelSequence(true);
    if (!inspectTargetOpen && !frameController.isShellOpen()
      && !frameController.isShellAnimating() && frameController.getShellOpenAmount() <= 0.001) {
      return false;
    }
    inspectTargetOpen = false;
    frameController.closeShell();
    restoreInspectionCamera();
    notify();
    return true;
  };

  const toggleCover = (): boolean => {
    const frameController = deps.getVegaController();
    if (!frameController) return false;
    if (inspectTargetOpen || frameController.isShellOpen()
      || frameController.isShellAnimating() || frameController.getShellOpenAmount() > 0.01) {
      lowerCover();
      return false;
    }
    return raiseCover();
  };

  const cancelAnimation = (): void => {
    if (sequence) cancelSequence(true);
    if (inspectTargetOpen || cameraTween) {
      restoreCameraImmediate(inspectSavedCamera);
      inspectSavedCamera = undefined;
      inspectTargetOpen = false;
      const frameController = deps.getVegaController();
      if (frameController && (frameController.isShellOpen() || frameController.isShellAnimating())) {
        frameController.restoreShell();
      }
    }
    notify();
  };

  const clear = (): void => {
    ++version;
    if (sequence) cancelSequence(true);
    restoreCameraImmediate(inspectSavedCamera);
    inspectSavedCamera = undefined;
    inspectTargetOpen = false;
    cameraTween = undefined;
    const frameController = deps.getVegaController();
    if (frameController && (frameController.isShellOpen() || frameController.isShellAnimating())) {
      frameController.restoreShell();
    }
    for (const record of mounted.values()) record.wrapper.removeFromParent();
    mounted.clear();
    removeFrontCamera();
    requiredRequested = false;
    ready = Promise.resolve();
    notify();
  };

  const updateSequence = (deltaSeconds: number): void => {
    if (!sequence) return;
    const active = sequence;
    const frameController = deps.getVegaController();
    if (!frameController || !deps.isVegaActive() || active.version !== version) {
      cancelSequence(true);
      return;
    }
    if (active.phase === 'opening') {
      if (frameController.isShellOpen() && !frameController.isShellAnimating()
        && frameController.getShellOpenAmount() >= 0.999) {
        active.phase = 'installing';
        active.installElapsed = 0;
      }
      return;
    }
    if (active.phase === 'installing') {
      active.installElapsed += Math.max(0, deltaSeconds);
      const stagger = VEGA_SHELL_TIMING.componentStagger;
      active.pending.forEach((record, index) => {
        const local = active.installElapsed - index * stagger;
        if (local <= 0) {
          record.wrapper.visible = false;
          return;
        }
        const progress = clamp01(local / record.spec.durationSeconds);
        const eased = easeOutCubic(progress);
        const [x, y, z] = record.spec.slot;
        record.wrapper.visible = true;
        record.wrapper.position.set(
          x,
          y + record.spec.dropHeight * (1 - eased),
          z,
        );
        record.wrapper.scale.setScalar(0.94 + 0.06 * eased);
      });
      if (active.installElapsed >= active.totalInstall) {
        finishPending(active.pending);
        frameController.closeShell();
        if (active.pendingCamera) {
          const camera = active.pendingCamera;
          applyFrontCameraPose(camera, 0);
          camera.wrapper.visible = true;
          active.phase = 'camera-focus';
          active.cameraElapsed = 0;
          startCameraTween(
            focusFrontCameraSnapshot(),
            VEGA_FRONT_CAMERA_TIMING.focusSeconds,
          );
        } else {
          active.phase = 'closing';
          if (active.savedCamera && !active.cameraRestoreStarted) {
            active.cameraRestoreStarted = true;
            startCameraTween(active.savedCamera, cameraRestoreDuration);
          }
        }
        notify();
      }
      return;
    }
    if (active.phase === 'camera-focus') {
      active.cameraElapsed += Math.max(0, deltaSeconds);
      if (active.cameraElapsed >= VEGA_FRONT_CAMERA_TIMING.focusSeconds) {
        active.phase = 'camera-installing';
        active.cameraElapsed = 0;
        notify();
      }
      return;
    }
    if (active.phase === 'camera-installing') {
      const camera = active.pendingCamera;
      active.cameraElapsed += Math.max(0, deltaSeconds);
      const progress = clamp01(
        active.cameraElapsed / Math.max(0.001, VEGA_FRONT_CAMERA_TIMING.installSeconds),
      );
      if (camera) {
        camera.wrapper.visible = true;
        applyFrontCameraPose(camera, progress);
      }
      if (progress >= 1) {
        if (camera) settleFrontCamera(camera);
        active.phase = 'camera-restoring';
        active.cameraElapsed = 0;
        if (active.savedCamera && !active.cameraRestoreStarted) {
          active.cameraRestoreStarted = true;
          startCameraTween(
            active.savedCamera,
            VEGA_FRONT_CAMERA_TIMING.restoreSeconds,
          );
        }
        notify();
      }
      return;
    }
    if (active.phase === 'camera-restoring' || active.phase === 'closing') {
      const shellClosed = !frameController.isShellOpen()
        && !frameController.isShellAnimating()
        && frameController.getShellOpenAmount() <= 0.001;
      if (shellClosed && !cameraTween) {
        finishSequence();
        notify();
      }
    }
  };

  const update = (deltaSeconds: number): void => {
    updateFrontCameraTilt(deltaSeconds);
    updateCameraTween(deltaSeconds);
    updateSequence(deltaSeconds);
  };

  return {
    mountRequired,
    setSelectedEsc,
    setSelectedBattery,
    refreshLayout,
    showInternals,
    closeInternals,
    toggleInternals,
    raiseCover,
    lowerCover,
    toggleCover,
    cancelAnimation,
    clear,
    update,
    isActive: () => sequence !== undefined,
    isAvailable: () => Boolean(deps.getInternalsRoot() && deps.getVegaController()),
    isOpen: () => {
      const frameController = deps.getVegaController();
      return inspectTargetOpen
        || Boolean(frameController?.isShellOpen())
        || (frameController?.getShellOpenAmount() ?? 0) > 0.01;
    },
    isShellAnimating: () => Boolean(deps.getVegaController()?.isShellAnimating()),
    hasComponent: (key) => mounted.has(key),
    hasFrontCamera: () => Boolean(frontCameraRecord),
    getFrontCameraRoot: () => frontCameraRecord?.wrapper,
    getFrontCameraTiltPivot: () => frontCameraRecord?.tiltPivot,
    getFrontCameraLensAnchor: () => frontCameraRecord?.wrapper.getObjectByName(
      VEGA_RGB_CAMERA_LENS_ANCHOR,
    ),
    setFrontCameraTilt,
    nudgeFrontCameraTilt,
    setFrontCameraTiltSweep,
    getFrontCameraTilt: () => frontCameraTiltCurrent,
    getFrontCameraTiltTarget: () => frontCameraTiltTarget,
    isFrontCameraTiltSweepEnabled: () => frontCameraTiltSweep,
    getMountedEscId: () => mounted.get('esc')?.selectedId,
    getMountedEscModuleCount: () => mounted.get('esc')?.escModuleCount ?? 0,
    getMountedBatteryId: () => mounted.get('battery')?.selectedId,
    get ready() { return ready; },
  };
}
