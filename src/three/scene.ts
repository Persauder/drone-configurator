import * as THREE from 'three';
import { createDroneModel } from './droneModel';
import { loadDroneModel } from './modelLoader';
import { createSceneEnvironment } from './scene/createSceneEnvironment';
import { frameCameraToBounds } from './scene/cameraFraming';
import { createMotionAssets } from './scene/motionAssets';
import { disposeProceduralObject } from './utils/sceneObjects';
import { resolveFrameModel } from './frameModels';
import { resolveMotorAsset } from './motorModels';
import { LIDAR_CATALOG_ID, THERMAL_CAMERA_CATALOG_ID } from './flightDemos';
import {
  beginAssetLoad,
  clearAllAssetFailures,
  failAssetLoad,
  finishAssetLoad,
} from './assetStatus';
import type { FlightDemoState } from './flightDemos';
import { resolvePropeller } from '../data/propellers';
import { createFlightDemoBridge } from './demos/flightDemoBridge';
import { createCameraPreviewController } from './demos/cameraPreviewController';
import { resolveOpticalAnchor } from './demos/opticalAnchor';
import { createVegaFieldDemoController } from './demos/vegaFieldRecognitionDemo';
import type {
  VegaFieldDemoAvailability,
  VegaFieldDemoController,
  VegaFieldDemoState,
} from './demos/vegaFieldRecognitionDemo';
import { createMultispectralDemoController } from './demos/multispectralDemoController';
import type {
  MultispectralDemoController,
  MultispectralDemoState,
} from './demos/multispectralDemoController';
import {
  MULTISPECTRAL_CAMERA_ID,
  isMultispectralCameraId,
} from '../configurator/multispectralCamera';
import {
  createVegaMultispectralSensorExtension,
  type VegaMultispectralSensorExtension,
} from './vegaMultispectralSensor';
import type { MultispectralCameraMode } from './demos/multispectralDemoData';
import { createAssemblyController } from './scene/assemblyController';
import type { AssemblyController, AssemblyStatus } from './scene/assemblyController';
import { createRequiredElectronicsController } from './components/requiredElectronicsController';
import { createVegaInternalsController } from './components/vegaInternalsController';
import type { VegaInternalsController } from './components/vegaInternalsController';
import { createEscController } from './components/escController';
import type { EscController } from './components/escController';
import { createBatteryController } from './components/batteryController';
import type { BatteryController } from './components/batteryController';
import { createFrontPayloadController } from './components/frontPayloadController';
import type { FrontPayloadController } from './components/frontPayloadController';
import { createAgriculturalTankController } from './components/agriculturalTankController';
import type { AgriculturalTankController } from './components/agriculturalTankController';
import { getAgriculturalTankAsset } from './agriculturalModels';
import { createMotorController } from './components/motorController';
import type { MotorController } from './components/motorController';
import { createPropellerController } from './components/propellerController';
import type { PropellerController } from './components/propellerController';
import { createPropGuardController } from './components/propGuardController';
import type { PropGuardController } from './components/propGuardController';
import { prepareFrameAssembly } from './selectionAnimations';
import type { SelectionPlayback } from './selectionAnimations';
import {
  createVegaFrameController,
  vegaStateForRotorCount,
} from './scene/vegaFrameController';
import type { VegaFrameController } from './scene/vegaFrameController';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { PropulsionArchitecture } from '../configurator/types';

const VEGA_FRAME_ID = 'frame-aster-680';
const VEGA_MODEL_KEY = '__vega_modular_assembly__';

export type { AssemblyStatus } from './scene/assemblyController';

export function initializeScene(container: HTMLElement, initialRotorCount?: number, initialFrameId?: string) {
  const { scene, camera, renderer, controls, grid } = createSceneEnvironment(container);
  const cameraPreview = createCameraPreviewController(container, renderer, scene);

  let modelBounds: THREE.Box3 | undefined;
  let currentFrame: THREE.Group | undefined;
  let frameVisible = true;
  let autoFrameOnResize = true;
  let cameraBounds: THREE.Box3 | undefined;
  const frameUpdateListeners = new Set<(deltaSeconds: number) => void>();
  let currentIsFallback = false;
  let requestVersion = 0;
  let requestedModelPath: string | undefined;
  let modelReady: Promise<THREE.Group | undefined> = Promise.resolve(undefined);
  const modelCache = new Map<string, Promise<THREE.Group>>();
  const motorCache = new Map<string, Promise<THREE.Group>>();
  const escCache = new Map<string, Promise<THREE.Group>>();
  const batteryCache = new Map<string, Promise<THREE.Group>>();
  const propellerCache = new Map<string, Promise<THREE.Group>>();
  const propGuardCache = new Map<string, Promise<THREE.Group>>();
  const assemblyCache = new Map<string, Promise<GLTF>>();
  const batteryMotionCache = new Map<string, Promise<GLTF>>();
  const cameraCache = new Map<string, Promise<THREE.Group>>();
  const gimbalCache = new Map<string, Promise<THREE.Group>>();
  const tankCache = new Map<string, Promise<THREE.Group>>();
  let selectedLiDARId: string | undefined;
  let selectedThermalCameraId: string | undefined;
  let selectedMultispectralCameraId: string | undefined;
  let selectedAgriculturalModuleId: string | undefined;
  let currentFrameId: string | undefined;
  let currentRotorCount: number | undefined;
  let currentPropulsionArchitecture: PropulsionArchitecture = 'standard';
  let loadedFrameId: string | undefined;
  let loadedRotorCount: number | undefined;
  let loadedModelPath: string | undefined;
  let frameMotion: SelectionPlayback | undefined;
  let vegaController: VegaFrameController | undefined;
  let frameAssembled = true;
  let lastFrameMotionDuration = 0;
  let assembly: AssemblyController | undefined;
  let vegaInternals: VegaInternalsController | undefined;
  let vegaFieldDemo: VegaFieldDemoController | undefined;
  let vegaMultispectralDemo: MultispectralDemoController | undefined;
  let multispectralExtension: VegaMultispectralSensorExtension | undefined;
  let multispectralExtensionParent: THREE.Object3D | undefined;
  let escController: EscController | undefined;
  let tankController: AgriculturalTankController | undefined;
  let batteryController: BatteryController | undefined;
  let frontPayload: FrontPayloadController | undefined;
  let motorController: MotorController | undefined;
  let propellerController: PropellerController | undefined;
  let propGuardController: PropGuardController | undefined;
  let mountPropellersAfterGuards: () => void = () => {};
  let waitingForMotorForPropellers = false;

  const flightDemo = createFlightDemoBridge({
    scene,
    camera,
    controls,
    groundY: grid.position.y,
    preview: cameraPreview,
    state: {
      getFrame: () => currentFrame,
      isFrameAssembled: () => frameAssembled,
      isFallback: () => currentIsFallback,
      getCurrentFrameId: () => currentFrameId,
      getCurrentRotorCount: () => currentRotorCount,
      getLoadedFrameId: () => loadedFrameId,
      getLoadedRotorCount: () => loadedRotorCount,
      getMountedMotorCount: () => motorController?.getMotors().length ?? 0,
      getMountedPropellers: () => propellerController?.getPropellers() ?? [],
      isAssemblyActive: () => assembly?.isActive() ?? false,
      isSelectionMotionActive: () => Boolean(frameMotion || vegaController?.isAnimating
        || escController?.motion || batteryController?.motion
        || motorController?.isMotionActive()
        || propellerController?.isMotionActive() || propGuardController?.isMotionActive()
        || frontPayload?.isMotionActive()),
      getSelectedGimbalId: () => frontPayload?.selectedGimbalId,
      getSelectedCameraId: () => frontPayload?.selectedCameraId,
      getSelectedThermalCameraId: () => selectedThermalCameraId,
      getSelectedLiDARId: () => selectedLiDARId,
      getMountedGimbal: () => frontPayload?.mountedGimbal,
      getMountedGimbalCameraNode: () => frontPayload?.mountedGimbalCameraNode,
      getMountedCamera: () => frontPayload?.mountedCamera,
    },
  });

  const isAnyFieldDemoActive = (): boolean => Boolean(
    vegaFieldDemo?.active || vegaMultispectralDemo?.active,
  );

  const removeMultispectralExtension = (): void => {
    if (!multispectralExtension) return;
    multispectralExtension.dispose();
    multispectralExtension = undefined;
    multispectralExtensionParent = undefined;
  };

  const syncVegaMultispectralExtension = (): void => {
    const selected = currentFrameId === VEGA_FRAME_ID
      && selectedMultispectralCameraId === MULTISPECTRAL_CAMERA_ID
      && Boolean(vegaInternals?.hasFrontCamera());
    const parent = selected
      ? (vegaInternals?.getFrontCameraTiltPivot() ?? vegaInternals?.getFrontCameraRoot())
      : undefined;
    if (!parent) {
      removeMultispectralExtension();
      return;
    }
    if (multispectralExtension && multispectralExtensionParent === parent) return;
    removeMultispectralExtension();
    multispectralExtension = createVegaMultispectralSensorExtension();
    parent.add(multispectralExtension.root);
    multispectralExtensionParent = parent;
  };

  const cancelFlightDemo = (): void => {
    flightDemo.cancel();
    vegaFieldDemo?.cancel();
    vegaMultispectralDemo?.cancel();
  };

  const requiredElectronics = createRequiredElectronicsController({
    getFrame: () => currentFrame,
    isFrameAssembled: () => frameAssembled,
    isFallback: () => currentIsFallback,
    getCurrentFrameId: () => currentFrameId,
    getCurrentRotorCount: () => currentRotorCount,
  });

  vegaInternals = createVegaInternalsController({
    camera,
    controls,
    getInternalsRoot: () => vegaController?.internalElectronicsRoot,
    getVegaController: () => vegaController,
    isVegaActive: () => Boolean(
      currentFrameId === VEGA_FRAME_ID
      && loadedFrameId === VEGA_FRAME_ID
      && frameAssembled
      && !currentIsFallback
      && vegaController
      && currentFrame === vegaController.root
      && currentFrame?.parent === scene,
    ),
    getRotorCount: () => currentRotorCount,
    isCoaxial: () => currentPropulsionArchitecture === 'coaxial',
  });

  const {
    loadMotionAsset,
    loadBatteryMotionAsset,
    loadCameraMotionAsset,
    loadGimbalMotionAsset,
    loadGimbalCameraMotionAsset,
  } = createMotionAssets({ assemblyCache, batteryMotionCache });

  propellerController = createPropellerController({
    getFrame: () => currentFrame,
    isFrameAssembled: () => frameAssembled,
    isMotorAssembled: () => motorController?.isAssembled() ?? false,
    getMotors: () => motorController?.getMotors() ?? [],
    isFallback: () => currentIsFallback,
    getCurrentFrameId: () => currentFrameId,
    getCurrentRotorCount: () => currentRotorCount,
    getPropulsionArchitecture: () => currentPropulsionArchitecture,
    getLoadedFrameId: () => loadedFrameId,
    getLoadedRotorCount: () => loadedRotorCount,
    loadMotionAsset,
    afterRequired: (action) => requiredElectronics.after(action),
    isFlightDemoActive: () => flightDemo.isActive,
    cancelFlightDemo,
    propellerCache,
  });

  motorController = createMotorController({
    getFrame: () => currentFrame,
    isFrameAssembled: () => frameAssembled,
    isFallback: () => currentIsFallback,
    getCurrentFrameId: () => currentFrameId,
    getCurrentRotorCount: () => currentRotorCount,
    getLoadedFrameId: () => loadedFrameId,
    getLoadedRotorCount: () => loadedRotorCount,
    loadMotionAsset,
    afterRequired: (action) => requiredElectronics.after(action),
    isFlightDemoActive: () => flightDemo.isActive,
    cancelFlightDemo,
    clearPropellers: () => propellerController!.clear(),
    mountPropellers: () => mountPropellersAfterGuards(),
    motorCache,
  });

  propGuardController = createPropGuardController({
    getFrame: () => currentFrame,
    isFrameAssembled: () => frameAssembled,
    isMotorAssembled: () => motorController?.isAssembled() ?? false,
    getMotorCount: () => motorController?.getMotors().length ?? 0,
    isFallback: () => currentIsFallback,
    getCurrentFrameId: () => currentFrameId,
    getCurrentRotorCount: () => currentRotorCount,
    getLoadedFrameId: () => loadedFrameId,
    getLoadedRotorCount: () => loadedRotorCount,
    isFlightDemoActive: () => flightDemo.isActive,
    cancelFlightDemo,
    afterRequired: (action) => requiredElectronics.after(action),
    onSeated: () => {
      void propellerController!.mountSelected();
    },
    propGuardCache,
  });

  mountPropellersAfterGuards = () => {
    const selectedPropeller = propellerController!.getSelectedId();
    const guardId = resolvePropeller(selectedPropeller)?.guardId;
    if (!guardId) {
      if (propGuardController!.hasSelected()) {
        void propGuardController!.setSelected(undefined);
      }
      void propellerController!.mountSelected();
      return;
    }
    if (propGuardController!.getSelectedId() !== guardId) {
      // A frame replacement resets guards while the guarded propeller selection
      // can remain valid. Re-derive the guard stage before mounting blades.
      propellerController!.clear();
      void propGuardController!.setSelected(guardId);
      return;
    }
    if (propGuardController!.isMotionActive()) return;
    if (!propGuardController!.isSeated()) {
      void propGuardController!.mount();
      return;
    }
    if (!motorController!.isAssembled()) {
      // A mixed rapid change can seat the guards before the replacement motors
      // finish. Retry the propeller stage once the motor animation is complete.
      if (waitingForMotorForPropellers) return;
      waitingForMotorForPropellers = true;
      let attempts = 0;
      const retry = (): void => {
        if (!motorController || !currentFrame || loadedFrameId !== currentFrameId
          || ++attempts > 80) {
          waitingForMotorForPropellers = false;
          return;
        }
        if (!motorController.isAssembled()) {
          window.setTimeout(retry, 25);
          return;
        }
        waitingForMotorForPropellers = false;
        mountPropellersAfterGuards();
      };
      window.setTimeout(retry, 25);
      return;
    }
    void propellerController!.mountSelected();
  };

  /**
   * A guarded propeller variant is a complete configuration: the guard stage
   * runs first, then the propeller stage. Plain variants skip the guard stage.
   * Guard state is derived from the selected propeller, never toggled directly.
   */
  const setSelectedPropeller = (id?: string): Promise<void> => {
    if (flightDemo.isActive || isAnyFieldDemoActive()) cancelFlightDemo();
    propellerController!.select(id);
    const guardId = resolvePropeller(id)?.guardId;
    const currentGuardId = propGuardController!.getSelectedId();

    if (guardId === currentGuardId) {
      if (!guardId || propGuardController!.isSeated()) {
        return propellerController!.mountSelected();
      }
      if (propGuardController!.isMotionActive()) return propGuardController!.ready;
      return propGuardController!.setSelected(guardId);
    }

    propellerController!.clear();
    if (!guardId) {
      propGuardController!.setSelected(undefined);
      return propellerController!.mountSelected();
    }
    return propGuardController!.setSelected(guardId);
  };

  const {
    getAvailability: getFlightDemoAvailability,
    start: startFlightDemo,
    seek: seekFlightDemo,
    pause: pauseFlightDemo,
    resume: resumeFlightDemo,
  } = flightDemo;

  /**
   * Selecting a coaxial motor automatically switches the propeller controller
   * to the paired arrangement. The motor controller performs the race-safe
   * motor/propeller replacement and stand visibility update.
   */
  const setSelectedMotor = (id?: string): Promise<void> => {
    if (flightDemo.isActive || isAnyFieldDemoActive()) cancelFlightDemo();
    const nextArchitecture: PropulsionArchitecture = resolveMotorAsset(id)?.coaxial
      ? 'coaxial'
      : 'standard';
    if (nextArchitecture !== currentPropulsionArchitecture) {
      currentPropulsionArchitecture = nextArchitecture;
      propellerController!.clear();
      void vegaInternals?.refreshLayout();
    }
    return motorController!.setSelected(id);
  };

  const setSelectedEsc = (id?: string): Promise<void> => {
    if (flightDemo.isActive || isAnyFieldDemoActive()) cancelFlightDemo();
    void vegaInternals?.setSelectedEsc(id);
    return escController!.setSelected(id);
  };

  const setSelectedBattery = (id?: string): Promise<void> => {
    if (isAnyFieldDemoActive()) cancelFlightDemo();
    void vegaInternals?.setSelectedBattery(id);
    return batteryController!.setSelected(id);
  };

  const showInternals = (): boolean => vegaInternals?.showInternals() ?? false;
  const closeInternals = (): boolean => vegaInternals?.closeInternals() ?? false;
  const toggleInternals = (): boolean => vegaInternals?.toggleInternals() ?? false;
  const raiseCover = (): boolean => vegaInternals?.raiseCover() ?? false;
  const lowerCover = (): boolean => vegaInternals?.lowerCover() ?? false;
  const toggleCover = (): boolean => vegaInternals?.toggleCover() ?? false;

  const getVegaFrontCameraAnchor = (): THREE.Object3D | undefined => {
    if (currentFrameId !== VEGA_FRAME_ID || !vegaController) return undefined;
    const mounted = vegaInternals?.getFrontCameraRoot();
    const lensAnchor = vegaInternals?.getFrontCameraLensAnchor();
    if (!mounted || !lensAnchor) return undefined;
    return resolveOpticalAnchor(vegaController.root, mounted, undefined, 'rgb') ?? lensAnchor;
  };

  const isVegaPreviewAvailable = (): boolean => Boolean(getVegaFrontCameraAnchor());

  const openVegaRgbPreview = (): boolean => {
    const anchor = getVegaFrontCameraAnchor();
    if (!anchor) return false;
    if (isAnyFieldDemoActive()) return false;
    if (flightDemo.isActive) cancelFlightDemo();
    cameraPreview.open('rgb', anchor);
    return true;
  };

  const closeVegaRgbPreview = (): void => {
    if (cameraPreview.isOpen && cameraPreview.mode === 'rgb'
      && currentFrameId === VEGA_FRAME_ID) {
      cameraPreview.close();
    }
  };

  const toggleVegaRgbPreview = (): boolean => {
    if (currentFrameId === VEGA_FRAME_ID && cameraPreview.isOpen
      && cameraPreview.mode === 'rgb') {
      cameraPreview.close();
      return false;
    }
    return openVegaRgbPreview();
  };

  const isVegaCameraTiltAvailable = (): boolean => (
    currentFrameId === VEGA_FRAME_ID && Boolean(vegaInternals?.hasFrontCamera())
  );

  const setVegaCameraTilt = (
    degrees: number,
    options?: { immediate?: boolean },
  ): boolean => {
    if (!isVegaCameraTiltAvailable() || !vegaInternals) return false;
    vegaInternals.setFrontCameraTilt(degrees, options);
    return true;
  };

  const nudgeVegaCameraTilt = (deltaDegrees: number): boolean => {
    if (!isVegaCameraTiltAvailable() || !vegaInternals) return false;
    vegaInternals.nudgeFrontCameraTilt(deltaDegrees);
    return true;
  };

  const setVegaCameraTiltSweep = (enabled: boolean): boolean => {
    if (!isVegaCameraTiltAvailable() || !vegaInternals) return false;
    vegaInternals.setFrontCameraTiltSweep(enabled);
    return enabled;
  };

  const toggleVegaCameraTiltSweep = (): boolean => {
    if (!isVegaCameraTiltAvailable() || !vegaInternals) return false;
    const next = !vegaInternals.isFrontCameraTiltSweepEnabled();
    vegaInternals.setFrontCameraTiltSweep(next);
    return next;
  };
  const cancelShellAnimation = (): void => {
    if (vegaInternals?.isOpen() || vegaInternals?.isActive()) {
      vegaInternals.cancelAnimation();
      return;
    }
    vegaController?.cancelShell();
  };

  const setSelectedThermalCamera = (componentId?: string): Promise<void> => {
    selectedThermalCameraId = componentId === THERMAL_CAMERA_CATALOG_ID ? componentId : undefined;
    if (flightDemo.isActive || isAnyFieldDemoActive()) cancelFlightDemo();
    return Promise.resolve();
  };

  const setSelectedLiDAR = (componentId?: string): Promise<void> => {
    selectedLiDARId = componentId === LIDAR_CATALOG_ID ? componentId : undefined;
    if (flightDemo.isActive || isAnyFieldDemoActive()) cancelFlightDemo();
    return Promise.resolve();
  };

  const setSelectedMultispectralCamera = (componentId?: string): Promise<void> => {
    const next = isMultispectralCameraId(componentId) ? componentId : undefined;
    const changed = next !== selectedMultispectralCameraId;
    selectedMultispectralCameraId = next;
    if (changed) {
      if (isAnyFieldDemoActive()) cancelFlightDemo();
      syncVegaMultispectralExtension();
    }
    return Promise.resolve();
  };

  batteryController = createBatteryController({
    camera,
    controls,
    getFrame: () => currentFrame,
    isFrameAssembled: () => frameAssembled,
    isFallback: () => currentIsFallback,
    getCurrentFrameId: () => currentFrameId,
    getCurrentRotorCount: () => currentRotorCount,
    getLoadedFrameId: () => loadedFrameId,
    getLoadedRotorCount: () => loadedRotorCount,
    loadMotionAsset: loadBatteryMotionAsset,
    afterRequired: (action) => requiredElectronics.after(action),
    isFlightDemoActive: () => flightDemo.isActive,
    cancelFlightDemo,
    isEscStageActive: () => escController?.isStageActive() ?? false,
    continueToMotors: () => { void motorController?.mount(); },
    batteryCache,
  });

  frontPayload = createFrontPayloadController({
    getFrame: () => currentFrame,
    isFrameAssembled: () => frameAssembled,
    isFallback: () => currentIsFallback,
    getCurrentFrameId: () => currentFrameId,
    getCurrentRotorCount: () => currentRotorCount,
    getLoadedFrameId: () => loadedFrameId,
    getLoadedRotorCount: () => loadedRotorCount,
    isFlightDemoActive: () => flightDemo.isActive,
    cancelFlightDemo,
    isRequiredElectronicsActive: () => requiredElectronics.isActive(),
    loadCameraMotionAsset,
    loadGimbalMotionAsset,
    loadGimbalCameraMotionAsset,
    cameraCache,
    gimbalCache,
  });

  escController = createEscController({
    camera,
    controls,
    getFrame: () => currentFrame,
    isFrameAssembled: () => frameAssembled,
    isFallback: () => currentIsFallback,
    getCurrentFrameId: () => currentFrameId,
    getCurrentRotorCount: () => currentRotorCount,
    getLoadedFrameId: () => loadedFrameId,
    getLoadedRotorCount: () => loadedRotorCount,
    loadMotionAsset,
    afterRequired: (action) => requiredElectronics.after(action),
    cancelFlightDemo,
    continueToBattery: () => { void batteryController?.mount(true); },
    hasSelectedBattery: () => batteryController?.hasSelected() ?? false,
    getMountedBatteryCount: () => batteryController?.getMountedCount() ?? 0,
    mountBattery: () => { void batteryController?.mount(); },
    escCache,
  });

  const setDemoCameraTilt = (
    degrees: number,
    options?: { immediate?: boolean },
  ): boolean => {
    if (!vegaInternals?.hasFrontCamera()) return false;
    vegaInternals.setFrontCameraTilt(degrees, options);
    return true;
  };

  const setDemoCameraTiltSweep = (enabled: boolean): boolean => {
    if (!vegaInternals?.hasFrontCamera()) return false;
    vegaInternals.setFrontCameraTiltSweep(enabled);
    return true;
  };

  tankController = createAgriculturalTankController({
    camera,
    controls,
    getFrame: () => currentFrame,
    getCurrentFrameId: () => currentFrameId,
    getCurrentRotorCount: () => currentRotorCount,
    isFrameAssembled: () => frameAssembled,
    isFallback: () => currentIsFallback,
    waitForFrameReady: () => modelReady,
    isFlightDemoActive: () => flightDemo.isActive || isAnyFieldDemoActive(),
    cancelFlightDemo,
    tankCache,
  });

  const setSelectedAgriculturalModule = (componentId?: string): Promise<void> => {
    const nextId = getAgriculturalTankAsset(componentId) ? componentId : undefined;
    const changed = nextId !== selectedAgriculturalModuleId;
    selectedAgriculturalModuleId = nextId;
    if (changed) {
      if (isAnyFieldDemoActive()) cancelFlightDemo();
      return tankController!.setSelected(nextId);
    }
    return tankController!.ready;
  };

  const setTankLiquidMass = (payloadKg: number): void => {
    tankController?.setLiquidMass(payloadKg);
  };

  vegaFieldDemo = createVegaFieldDemoController({
    scene,
    camera,
    controls,
    groundY: grid.position.y,
    grid,
    renderer,
    preview: cameraPreview,
    getFrame: () => currentFrame,
    getCurrentFrameId: () => currentFrameId,
    getLoadedFrameId: () => loadedFrameId,
    getCurrentRotorCount: () => currentRotorCount,
    isFrameAssembled: () => frameAssembled,
    isFallback: () => currentIsFallback,
    isAssemblyActive: () => assembly?.isActive() ?? false,
    isSelectionMotionActive: () => Boolean(
      frameMotion || vegaController?.isAnimating || vegaInternals?.isActive()
      || escController?.motion || batteryController?.motion
      || motorController?.isMotionActive() || propellerController?.isMotionActive()
      || propGuardController?.isMotionActive() || frontPayload?.isMotionActive(),
    ),
    getCameraAnchor: () => getVegaFrontCameraAnchor(),
    getCameraTilt: () => vegaInternals?.getFrontCameraTilt() ?? 0,
    setCameraTilt: setDemoCameraTilt,
    getCameraTiltSweep: () => Boolean(vegaInternals?.isFrontCameraTiltSweepEnabled()),
    setCameraTiltSweep: setDemoCameraTiltSweep,
  });

  vegaMultispectralDemo = createMultispectralDemoController({
    scene,
    camera,
    controls,
    groundY: grid.position.y,
    grid,
    renderer,
    preview: cameraPreview,
    getFrame: () => currentFrame,
    getCurrentFrameId: () => currentFrameId,
    getLoadedFrameId: () => loadedFrameId,
    getCurrentRotorCount: () => currentRotorCount,
    isFrameAssembled: () => frameAssembled,
    isFallback: () => currentIsFallback,
    isAssemblyActive: () => assembly?.isActive() ?? false,
    isSelectionMotionActive: () => Boolean(
      frameMotion || vegaController?.isAnimating || vegaInternals?.isActive()
      || escController?.motion || batteryController?.motion
      || motorController?.isMotionActive() || propellerController?.isMotionActive()
      || propGuardController?.isMotionActive() || frontPayload?.isMotionActive(),
    ),
    getCameraAnchor: () => getVegaFrontCameraAnchor(),
    getCameraTilt: () => vegaInternals?.getFrontCameraTilt() ?? 0,
    setCameraTilt: setDemoCameraTilt,
    getCameraTiltSweep: () => Boolean(vegaInternals?.isFrontCameraTiltSweepEnabled()),
    setCameraTiltSweep: setDemoCameraTiltSweep,
    isMultispectralSelected: () =>
      selectedMultispectralCameraId === MULTISPECTRAL_CAMERA_ID,
  });

  const startVegaFieldDemo = (): boolean => {
    if (flightDemo.isActive) flightDemo.cancel();
    if (assembly?.isActive() || assembly?.status === 'loading') return false;
    if (vegaMultispectralDemo?.active) vegaMultispectralDemo.cancel();
    return vegaFieldDemo?.start() ?? false;
  };

  const startVegaMultispectralDemo = (): boolean => {
    if (flightDemo.isActive) flightDemo.cancel();
    if (assembly?.isActive() || assembly?.status === 'loading') return false;
    if (vegaFieldDemo?.active) vegaFieldDemo.cancel();
    return vegaMultispectralDemo?.start() ?? false;
  };
  const cancelVegaMultispectralDemo = (): void => vegaMultispectralDemo?.cancel();
  const pauseVegaMultispectralDemo = (): void => vegaMultispectralDemo?.pause();
  const resumeVegaMultispectralDemo = (): void => vegaMultispectralDemo?.resume();
  const restartVegaMultispectralDemo = (): void => vegaMultispectralDemo?.restart();
  const toggleVegaMultispectralPreviewExpanded = (): boolean =>
    vegaMultispectralDemo?.togglePreviewExpanded() ?? false;
  const setVegaMultispectralCameraMode = (mode: MultispectralCameraMode): void =>
    vegaMultispectralDemo?.setCameraMode(mode);
  const toggleVegaMultispectralCameraMode = (): MultispectralCameraMode =>
    vegaMultispectralDemo?.toggleCameraMode() ?? 'rgb';
  const seekVegaMultispectralDemo = (seconds: number): void =>
    vegaMultispectralDemo?.seek(seconds);
  const getVegaMultispectralDemoAvailability = (): VegaFieldDemoAvailability =>
    vegaMultispectralDemo?.getAvailability()
      ?? { available: false, reason: 'Multispectral demo unavailable.' };
  const projectVegaFieldPoint = (x: number, z: number): {
    x: number; y: number; visible: boolean;
  } => {
    const projected = vegaMultispectralDemo?.projectFieldPoint(x, z);
    if (projected) return projected;
    const point = new THREE.Vector3(x, grid.position.y + 0.35, z).project(camera);
    return {
      x: (point.x * 0.5 + 0.5) * 100,
      y: (-point.y * 0.5 + 0.5) * 100,
      visible: point.z > -1 && point.z < 1
        && Math.abs(point.x) <= 1.02 && Math.abs(point.y) <= 1.02,
    };
  };
  const cancelVegaFieldDemo = (): void => vegaFieldDemo?.cancel();
  const pauseVegaFieldDemo = (): void => vegaFieldDemo?.pause();
  const resumeVegaFieldDemo = (): void => vegaFieldDemo?.resume();
  const restartVegaFieldDemo = (): void => vegaFieldDemo?.restart();
  const toggleVegaFieldDemoPreviewExpanded = (): boolean =>
    vegaFieldDemo?.togglePreviewExpanded() ?? false;
  const seekVegaFieldDemo = (seconds: number): void => vegaFieldDemo?.seek(seconds);
  const getVegaFieldDemoAvailability = (): VegaFieldDemoAvailability =>
    vegaFieldDemo?.getAvailability() ?? { available: false, reason: 'Field demo unavailable.' };

  const startRequiredThenEsc = async (): Promise<void> => {
    const frame = currentFrame;
    const isLoading = (): boolean => assembly?.status === 'loading';
    await requiredElectronics.mount();
    if (frame !== currentFrame || !frameAssembled || assembly?.isActive() || isLoading()) return;
    if (frontPayload!.selectedCameraId) {
      await frontPayload!.mount();
      if (frame !== currentFrame || !frameAssembled || assembly?.isActive() || isLoading()) return;
      if (frontPayload!.stage !== 'idle') await frontPayload!.done;
      if (frame !== currentFrame || !frameAssembled || assembly?.isActive() || isLoading()) return;
    }
    void escController!.mount(true);
  };

  const frameModel = (resetView = false): void => {
    if (!modelBounds) return;
    frameCameraToBounds(camera, controls, modelBounds, resetView);
  };

  const setFrameVisible = (visible: boolean): void => {
    frameVisible = visible;
    if (currentFrame) currentFrame.visible = visible;
  };

  const replaceFrame = (model: THREE.Group, isFallback: boolean,
    frameId?: string, rotorCount?: number, motion?: GLTF): THREE.Group => {
    if (vegaController && vegaController.root !== model) {
      vegaController.cancel();
      vegaController = undefined;
    }
    // Preserve the exported metric scale and materials; only translate the root.
    const bounds = new THREE.Box3().setFromObject(model);
    const center = bounds.getCenter(new THREE.Vector3());
    model.position.x -= center.x;
    model.position.z -= center.z;
    model.position.y += grid.position.y + 0.01 - bounds.min.y;
    model.traverse((part) => {
      if (part instanceof THREE.Mesh) {
        part.castShadow = true;
        part.receiveShadow = true;
      }
    });
    let preparedFrame: SelectionPlayback | undefined;
    if (!isFallback && frameId === 'frame-aster-450' && rotorCount === 4 && motion) {
      model.visible = false;
      try {
        const prepared = prepareFrameAssembly(model, motion.animations);
        preparedFrame = prepared.playback;
        lastFrameMotionDuration = prepared.window.duration;
      } catch (error) {
        console.warn('Aster 450 frame clips could not bind; displaying the assembled static frame.', error);
      }
    }
    if (currentFrame) {
      frameMotion?.cancel();
      frameMotion = undefined;
      motorController!.clear();
      escController!.clear();
      batteryController!.clear();
      frontPayload!.clear();
      propGuardController?.reset();
      cancelFlightDemo();
      if (cameraPreview.isOpen) cameraPreview.close();
      requiredElectronics.clear();
      vegaInternals?.clear();
      tankController?.clear();
      scene.remove(currentFrame);
      // Cached GLB clones share geometry/materials. Dispose only procedural resources.
      if (currentIsFallback) disposeProceduralObject(currentFrame);
    }
    currentFrame = model;
    currentIsFallback = isFallback;
    frameMotion = preparedFrame;
    frameAssembled = !preparedFrame;
    loadedFrameId = frameId;
    loadedRotorCount = rotorCount;
    scene.add(model);
    model.visible = frameVisible;
    modelBounds = new THREE.Box3().setFromObject(model);
    frameModel(true);
    if (frameAssembled) void startRequiredThenEsc();
    return model;
  };

  const completeFrameSelection = (): void => {
    if (!frameMotion) return;
    frameMotion.finish();
    frameMotion = undefined;
    frameAssembled = true;
    void startRequiredThenEsc();
  };

  const seekSelectionAnimation = (seconds: number): void => {
    if (frameMotion) {
      frameMotion.seek(seconds);
      if (frameMotion.time >= frameMotion.duration) completeFrameSelection();
    } else if (vegaController?.seek(seconds)) {
    } else if (escController!.seek(seconds)) {
    } else if (batteryController!.seek(seconds)) {
    } else if (motorController!.seek(seconds)) {
    } else if (propGuardController!.seek(seconds)) {
    } else if (propellerController!.seek(seconds)) {
    } else {
      frontPayload!.seek(seconds);
    }
  };

  /**
   * Play Assembly temporarily removes the modular required electronics so the
   * presentation asset can supply its own internal parts. Exiting restores the
   * selected configuration's lower-bay electronics and front payload; the
   * frame, motors, propellers, ESC and battery remain mounted throughout.
   */
  const restoreConfiguratorAfterAssembly = (): void => {
    const frame = currentFrame;
    if (!frame || !frameAssembled) return;
    void (async () => {
      await requiredElectronics.mount();
      if (frame !== currentFrame || !frameAssembled) return;
      if (currentFrameId === VEGA_FRAME_ID) {
        await vegaInternals!.mountRequired();
        if (frame !== currentFrame || !frameAssembled) return;
      }
      if (frontPayload!.selectedCameraId) {
        await frontPayload!.mount();
        if (frontPayload!.stage !== 'idle') await frontPayload!.done;
      }
    })();
  };

  const assemblyController = createAssemblyController({
    scene,
    camera,
    controls,
    getGroundY: () => grid.position.y,
    getCurrentFrame: () => currentFrame,
    getCurrentFrameId: () => currentFrameId,
    getCurrentRotorCount: () => currentRotorCount,
    getSelectedCameraId: () => frontPayload!.selectedCameraId,
    getSelectedGimbalId: () => frontPayload!.selectedGimbalId,
    setModelBounds: (bounds) => { modelBounds = bounds; },
    frameModel,
    cancelFlightDemo,
    completeFrameSelection,
    clearRequiredElectronics: requiredElectronics.clear,
    restoreConfiguration: restoreConfiguratorAfterAssembly,
    completeEscSelection: () => escController!.completeSelection(),
    completeBatterySelection: () => batteryController!.completeSelection(),
    completeMotorSelection: () => motorController!.completeSelection(),
    completePropellerSelection: () => propellerController!.completeSelection(),
    completeFrontPayloadSelection: () => frontPayload!.completeSelection(),
    getEscReady: () => escController!.ready,
    getBatteryReady: () => batteryController!.ready,
    getMotorReady: () => motorController!.ready,
    getPropellerReady: () => propellerController!.ready,
    assemblyCache,
    cameraCache,
    gimbalCache,
    loadCameraMotionAsset,
    loadGimbalMotionAsset,
    loadGimbalCameraMotionAsset,
    setCameraSelectionDuration: (value) => { frontPayload!.recordCameraDuration(value); },
    setGimbalSelectionDuration: (value) => { frontPayload!.recordGimbalDuration(value); },
    setGimbalCameraSelectionDuration: (value) => { frontPayload!.recordGimbalCameraDuration(value); },
  });
  assembly = assemblyController;

  const loadFrameTemplate = (path: string): Promise<THREE.Group> => {
    let templateReady = modelCache.get(path);
    if (!templateReady) {
      templateReady = loadDroneModel(path).catch((error: unknown) => {
        modelCache.delete(path);
        throw error;
      });
      modelCache.set(path, templateReady);
    }
    return templateReady;
  };

  const setDroneFrame = (rotorCount: number | undefined, frameId?: string): Promise<THREE.Group | undefined> => {
    const model = resolveFrameModel(frameId, rotorCount);
    const { path } = model;
    const count = model.rotorCount ?? 4;
    if (assemblyController.isActiveOrLoading()) assemblyController.exit(false);
    currentFrameId = frameId;
    currentRotorCount = model.rotorCount;
    // Only the VEGA frame supports the conceptual coaxial architecture.
    if (frameId !== VEGA_FRAME_ID) currentPropulsionArchitecture = 'standard';

    if (frameId === VEGA_FRAME_ID) {
      // VEGA never uses the Aster front-payload/gimbal controller.
      frontPayload!.resetSelection();
      const target = vegaStateForRotorCount(model.rotorCount);
      const isActiveVega = Boolean(
        vegaController
        && currentFrame === vegaController.root
        && currentFrame.parent === scene,
      );
      if (isActiveVega && vegaController) {
        // Rotor-count changes reuse the persistent VEGA frame: shared chassis,
        // landing gear and payload cradle stay stationary while shell/arms animate.
        ++requestVersion;
        requestedModelPath = VEGA_MODEL_KEY;
        clearAllAssetFailures();
        motorController!.invalidate();
        frameMotion?.cancel();
        frameMotion = undefined;
        frameAssembled = true;
        motorController!.clear();
        escController!.clear();
        batteryController!.clear();
        frontPayload!.clear();
        cancelFlightDemo();
        requiredElectronics.clear();
        vegaInternals?.cancelAnimation();
        if (vegaController.target !== target) {
          vegaController.setTarget(target);
          lastFrameMotionDuration = vegaController.duration;
        }
        loadedFrameId = frameId;
        loadedRotorCount = model.rotorCount;
        loadedModelPath = VEGA_MODEL_KEY;
        // Re-install the selected motor family on the new active arm layout
        // (quad = 4, hexa = 6; core = none) without rebuilding the VEGA frame.
        void vegaInternals?.refreshLayout();
        void motorController!.remount();
        modelReady = Promise.resolve(vegaController.root);
        return modelReady;
      }

      if (vegaController) {
        vegaController.cancel();
        vegaController = undefined;
      }
      requestedModelPath = VEGA_MODEL_KEY;
      const version = ++requestVersion;
      clearAllAssetFailures();
      motorController!.invalidate();
      frameMotion?.cancel();
      frameMotion = undefined;
      frameAssembled = true;
      motorController!.clear();
      escController!.clear();
      batteryController!.clear();
      frontPayload!.clear();
      cancelFlightDemo();
      requiredElectronics.clear();
      vegaInternals?.clear();
      tankController?.clear();
      const label = 'the selected frame model';
      const token = beginAssetLoad('frame', label);
      const vegaCorePath = resolveFrameModel(VEGA_FRAME_ID, undefined).path;
      const vegaQuadPath = resolveFrameModel(VEGA_FRAME_ID, 4).path;
      const vegaHexaPath = resolveFrameModel(VEGA_FRAME_ID, 6).path;
      modelReady = Promise.all([
        loadFrameTemplate(vegaCorePath),
        loadFrameTemplate(vegaQuadPath),
        loadFrameTemplate(vegaHexaPath),
      ]).then(([coreTemplate, quadTemplate, hexaTemplate]) => {
        if (version !== requestVersion) {
          finishAssetLoad('frame', token);
          return undefined;
        }
        let controller: VegaFrameController;
        try {
          controller = createVegaFrameController(
            { core: coreTemplate, quad: quadTemplate, hexa: hexaTemplate },
            target,
          );
        } catch (error) {
          failAssetLoad('frame', token, label, error, () => {
            void setDroneFrame(currentRotorCount, currentFrameId);
          });
          console.warn('VEGA component assembly unavailable; using the procedural fallback.', error);
          requestedModelPath = undefined;
          const replaced = replaceFrame(
            createDroneModel(count), true, currentFrameId, currentRotorCount,
          );
          loadedModelPath = path;
          return replaced;
        }
        finishAssetLoad('frame', token);
        vegaController = controller;
        lastFrameMotionDuration = 0;
        const replaced = replaceFrame(
          controller.root, false, currentFrameId, currentRotorCount,
        );
        loadedModelPath = VEGA_MODEL_KEY;
        void vegaInternals!.mountRequired();
        void motorController!.remount();
        return replaced;
      }, (error: unknown) => {
        if (version !== requestVersion) {
          finishAssetLoad('frame', token);
          return undefined;
        }
        failAssetLoad('frame', token, label, error, () => {
          void setDroneFrame(currentRotorCount, currentFrameId);
        });
        console.warn(`Frame GLB "${path}" unavailable; using the ${count}-rotor procedural fallback.`, error);
        requestedModelPath = undefined;
        if (vegaController) {
          vegaController.cancel();
          vegaController = undefined;
        }
        const replaced = replaceFrame(
          createDroneModel(count), true, currentFrameId, currentRotorCount,
        );
        loadedModelPath = path;
        return replaced;
      });
      return modelReady;
    }

    // Leaving VEGA cancels any running modular transition before loading the
    // replacement frame. The old VEGA group is removed by replaceFrame.
    if (vegaController) {
      vegaController.cancel();
      vegaController = undefined;
    }
    if (requestedModelPath === path) {
      // Reuse the same asset (for example VEGA preview -> Quad layout) and keep
      // the logical frame/layout metadata current once it is displayed.
      if (loadedModelPath === path && currentFrame) {
        loadedFrameId = frameId;
        loadedRotorCount = model.rotorCount;
      }
      return modelReady;
    }

    requestedModelPath = path;
    const version = ++requestVersion;
    clearAllAssetFailures();
    motorController!.invalidate();
    frameMotion?.cancel();
    frameMotion = undefined;
    frameAssembled = true;
    motorController!.clear();
    escController!.clear();
    batteryController!.clear();
    frontPayload!.clear();
    cancelFlightDemo();
    requiredElectronics.clear();
    vegaInternals?.clear();
    tankController?.clear();
    let templateReady = modelCache.get(path);
    const label = 'the selected frame model';
    const token = beginAssetLoad('frame', label);
    if (!templateReady) {
      templateReady = loadDroneModel(path).then((template) => {
        const missing = model.anchors?.filter((name) => !template.getObjectByName(name)) ?? [];
        if (missing.length > 0) {
          console.warn(`Frame GLB "${path}" is missing attachment anchors: ${missing.join(', ')}.`);
        }
        return template;
      }).catch((error: unknown) => {
        // A failed request must not poison the cache; a later selection can retry.
        modelCache.delete(path);
        throw error;
      });
      modelCache.set(path, templateReady);
    }

    modelReady = templateReady.then(async (template) => {
      if (version !== requestVersion) {
        finishAssetLoad('frame', token);
        return undefined;
      }
      finishAssetLoad('frame', token);
      let motion: GLTF | undefined;
      if (frameId === 'frame-aster-450' && model.rotorCount === 4) {
        try {
          motion = await loadMotionAsset();
        } catch (error) {
          console.warn('Aster 450 assembly motion unavailable; displaying the static frame.', error);
        }
      }
      if (version !== requestVersion) return undefined;
      // Transform the instance, keeping the cached Blender template untouched.
      const replaced = replaceFrame(
        template.clone(true), false, currentFrameId, currentRotorCount, motion,
      );
      loadedModelPath = path;
      return replaced;
    }, (error: unknown) => {
      if (version !== requestVersion) {
        finishAssetLoad('frame', token);
        return undefined;
      }
      failAssetLoad('frame', token, label, error, () => {
        void setDroneFrame(currentRotorCount, currentFrameId);
      });
      console.warn(`Frame GLB "${path}" unavailable; using the ${count}-rotor procedural fallback.`, error);
      requestedModelPath = undefined;
      const replaced = replaceFrame(createDroneModel(count), true, currentFrameId, currentRotorCount);
      loadedModelPath = path;
      return replaced;
    });
    return modelReady;
  };

  setDroneFrame(initialRotorCount, initialFrameId);

  const resizeScene = (): void => {
    const width = container.clientWidth;
    const height = container.clientHeight;

    if (width === 0 || height === 0) return;

    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    cameraPreview.resize();
    if (!flightDemo.isActive && !isAnyFieldDemoActive() && autoFrameOnResize) frameModel();
  };

  const resizeObserver = new ResizeObserver(resizeScene);
  resizeObserver.observe(container);
  resizeScene();

  const clock = new THREE.Clock();
  const animate = (): void => {
    const delta = Math.min(clock.getDelta(), 0.1);
    requiredElectronics.update(delta);
    flightDemo.update(delta);
    vegaFieldDemo?.update(delta);
    vegaMultispectralDemo?.update(delta);
    syncVegaMultispectralExtension();
    if (!assemblyController.update(delta) && !assemblyController.isActive()
      && assemblyController.status !== 'loading') {
      if (frameMotion && frameMotion.update(delta)) completeFrameSelection();
      vegaController?.update(delta);
      vegaInternals?.update(delta);
      escController!.update(delta);
      batteryController!.update(delta);
      motorController!.update(delta);
      propGuardController!.update(delta);
      propellerController!.update(delta);
      frontPayload!.update(delta);
      tankController?.update(delta);
    }
    for (const listener of [...frameUpdateListeners]) listener(delta);
    controls.update();
    if (cameraBounds && !isAnyFieldDemoActive()) {
      const clampedX = THREE.MathUtils.clamp(camera.position.x, cameraBounds.min.x, cameraBounds.max.x);
      const clampedY = THREE.MathUtils.clamp(camera.position.y, cameraBounds.min.y, cameraBounds.max.y);
      const clampedZ = THREE.MathUtils.clamp(camera.position.z, cameraBounds.min.z, cameraBounds.max.z);
      if (clampedX !== camera.position.x || clampedY !== camera.position.y || clampedZ !== camera.position.z) {
        camera.position.set(clampedX, clampedY, clampedZ);
        camera.lookAt(controls.target);
      }
    }
    if (!cameraPreview.isExpanded) renderer.render(scene, camera);
    cameraPreview.render(renderer, scene);
  };

  renderer.setAnimationLoop(animate);

  const schedulePreviewWarmup = (): void => {
    if (!frontPayload?.selectedCameraId) return;
    const run = (): void => { void cameraPreview.warmup(renderer, scene); };
    const idle = (window as unknown as {
      requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => void;
    }).requestIdleCallback;
    if (idle) idle(run, { timeout: 2000 });
    else window.setTimeout(run, 250);
  };

  const setFrontPayloadWithWarmup = async (
    cameraId?: string,
    gimbalId?: string,
  ): Promise<void> => {
    if (currentFrameId === VEGA_FRAME_ID) {
      // VEGA owns its integrated front RGB camera through the required
      // electronics sequence; it must never be routed through the Aster
      // front-payload/gimbal controller.
      frontPayload!.resetSelection();
      return;
    }
    const result = await frontPayload!.set(cameraId, gimbalId);
    if (!cameraId) return result;
    await frontPayload!.done;
    // A payload selected while required electronics are still mounting is
    // queued by the frame chain. Wait for that mount before compiling the
    // preview so the camera/gimbal materials are part of the warm-up.
    for (let attempt = 0; attempt < 60; attempt++) {
      if (frontPayload!.selectedCameraId !== cameraId
        || frontPayload!.cameraAssembled
        || frontPayload!.gimbalAssembled) break;
      await new Promise<void>((resolve) => window.setTimeout(resolve, 50));
    }
    if (frontPayload!.selectedCameraId === cameraId) schedulePreviewWarmup();
    return result;
  };

  return {
    scene, camera, renderer, controls, grid, cameraPreview, setDroneFrame, setFrameVisible,
    getCurrentFrame: () => currentFrame,
    resetFrameView: () => frameModel(true),
    setAutoFrameOnResize: (enabled: boolean) => { autoFrameOnResize = enabled; },
    setCameraBounds: (bounds?: THREE.Box3) => { cameraBounds = bounds?.clone(); },
    addUpdateListener(listener: (deltaSeconds: number) => void) {
      frameUpdateListeners.add(listener);
      return () => { frameUpdateListeners.delete(listener); };
    },
    setSelectedEsc, setSelectedBattery, setSelectedMotor,
    setSelectedPropeller,
    showInternals, closeInternals, toggleInternals,
    raiseCover, lowerCover, toggleCover, cancelShellAnimation,
    openVegaRgbPreview, closeVegaRgbPreview, toggleVegaRgbPreview,
    openRgbPreview: openVegaRgbPreview,
    closeRgbPreview: closeVegaRgbPreview,
    toggleRgbPreview: toggleVegaRgbPreview,
    setVegaCameraTilt, nudgeVegaCameraTilt, setVegaCameraTiltSweep, toggleVegaCameraTiltSweep,
    setRgbCameraTilt: setVegaCameraTilt,
    setRgbCameraTiltSweep: setVegaCameraTiltSweep,
    toggleRgbCameraTiltSweep: toggleVegaCameraTiltSweep,
    get vegaPreviewAvailable() { return isVegaPreviewAvailable(); },
    get vegaPreviewOpen() {
      return currentFrameId === VEGA_FRAME_ID && cameraPreview.isOpen;
    },
    get vegaCameraTiltAvailable() { return isVegaCameraTiltAvailable(); },
    get vegaCameraTilt() { return vegaInternals?.getFrontCameraTilt() ?? 0; },
    get vegaCameraTiltTarget() { return vegaInternals?.getFrontCameraTiltTarget() ?? 0; },
    get vegaCameraTiltSweep() {
      return isVegaCameraTiltAvailable()
        && (vegaInternals?.isFrontCameraTiltSweepEnabled() ?? false);
    },
    get rgbPreviewAvailable() { return isVegaPreviewAvailable(); },
    get rgbPreviewOpen() {
      return currentFrameId === VEGA_FRAME_ID && cameraPreview.isOpen;
    },
    get rgbCameraTiltAvailable() { return isVegaCameraTiltAvailable(); },
    get rgbCameraTilt() { return vegaInternals?.getFrontCameraTiltTarget() ?? 0; },
    get rgbCameraTiltSweep() {
      return isVegaCameraTiltAvailable()
        && (vegaInternals?.isFrontCameraTiltSweepEnabled() ?? false);
    },
    get vegaFrontCameraRoot() { return vegaInternals?.getFrontCameraRoot(); },
    get vegaFrontCameraLensAnchor() { return vegaInternals?.getFrontCameraLensAnchor(); },
    get internalsAvailable() {
      return currentFrameId === VEGA_FRAME_ID;
    },
    get internalsOpen() { return vegaInternals?.isOpen() ?? false; },
    get coverOpen() { return vegaInternals?.isOpen() ?? false; },
    get internalsActive() { return vegaInternals?.isActive() ?? false; },
    get shellAnimating() { return vegaInternals?.isShellAnimating() ?? false; },
    get vegaInternalsReady() { return vegaInternals?.ready ?? Promise.resolve(); },
    setSelectedCamera: (cameraId?: string) => setFrontPayloadWithWarmup(
      cameraId, frontPayload!.selectedGimbalId,
    ),
    setSelectedGimbal: (gimbalId?: string) => setFrontPayloadWithWarmup(
      frontPayload!.selectedCameraId, gimbalId,
    ),
    setFrontPayload: setFrontPayloadWithWarmup, setSelectedLiDAR, setSelectedThermalCamera,
    setSelectedMultispectralCamera,
    setSelectedAgriculturalModule, setTankLiquidMass,
    enterAssembly: assemblyController.enter, pauseAssembly: assemblyController.pause,
    resumeAssembly: assemblyController.resume, restartAssembly: assemblyController.restart,
    seekAssembly: assemblyController.seek, exitAssembly: assemblyController.exit,
    seekSelectionAnimation, resize: resizeScene,
    startFlightDemo, cancelFlightDemo, pauseFlightDemo, resumeFlightDemo, seekFlightDemo,
    getFlightDemoAvailability,
    stepFlightDemo: flightDemo.update,
    onFlightDemoStateChange(listener: (state: FlightDemoState) => void) {
      flightDemo.onStateChange(listener);
    },
    startVegaFieldDemo, cancelVegaFieldDemo, pauseVegaFieldDemo, resumeVegaFieldDemo,
    restartVegaFieldDemo, seekVegaFieldDemo, toggleVegaFieldDemoPreviewExpanded,
    getVegaFieldDemoAvailability,
    onVegaFieldDemoStateChange(listener: (state: VegaFieldDemoState) => void) {
      return vegaFieldDemo?.onStateChange(listener) ?? (() => undefined);
    },
    get vegaFieldDemoState(): VegaFieldDemoState | undefined {
      return vegaFieldDemo?.state;
    },
    get vegaFieldDemoActive() { return vegaFieldDemo?.active ?? false; },
    get vegaFieldDemoCompleted() { return vegaFieldDemo?.completed ?? false; },
    get vegaFieldDemoRoot() { return vegaFieldDemo?.root; },
    startVegaMultispectralDemo, cancelVegaMultispectralDemo, pauseVegaMultispectralDemo,
    resumeVegaMultispectralDemo, restartVegaMultispectralDemo, seekVegaMultispectralDemo,
    toggleVegaMultispectralPreviewExpanded, setVegaMultispectralCameraMode,
    toggleVegaMultispectralCameraMode, getVegaMultispectralDemoAvailability,
    projectVegaFieldPoint,
    onVegaMultispectralDemoStateChange(listener: (state: MultispectralDemoState) => void) {
      return vegaMultispectralDemo?.onStateChange(listener) ?? (() => undefined);
    },
    get vegaMultispectralDemoState(): MultispectralDemoState | undefined {
      return vegaMultispectralDemo?.state;
    },
    get vegaMultispectralDemoActive() { return vegaMultispectralDemo?.active ?? false; },
    get vegaMultispectralDemoCompleted() { return vegaMultispectralDemo?.completed ?? false; },
    get vegaMultispectralDemoRoot() { return vegaMultispectralDemo?.root; },
    get vegaMultispectralExtensionRoot() { return multispectralExtension?.root; },
    get vegaTankRoot() { return tankController?.root; },
    get vegaTankMountedId() { return tankController?.mountedId; },
    get vegaTankAnimating() { return tankController?.isAnimating ?? false; },
    get vegaTankDuration() { return tankController?.duration ?? 0; },
    get vegaTankAnimationCount() { return tankController?.animationCount ?? 0; },
    get vegaTankLiquidFillFraction() { return tankController?.liquidFillFraction ?? 0; },
    get vegaTankLiquidSurfaceY() { return tankController?.liquidSurfaceY; },
    get vegaTankLiquidVisible() { return tankController?.liquidVisible ?? false; },
    get vegaTankReady() { return tankController?.ready ?? Promise.resolve(); },
    onAssemblyStatusChange(listener: (status: AssemblyStatus) => void) {
      assemblyController.onStatusChange(listener);
    },
    get assemblyStatus() { return assemblyController.status; },
    get assemblyDuration() { return assemblyController.duration; },
    get assemblyTime() { return assemblyController.time; },
    get assemblyBaseDuration() { return assemblyController.baseDuration; },
    get assemblyPayloadStart() { return assemblyController.payloadStart; },
    get assemblyPayloadMode() { return assemblyController.payloadMode; },
    get assemblyPayloadStage() { return assemblyController.payloadStage; },
    get assemblyPayloadActive() { return assemblyController.payloadActive; },
    get modelReady() { return modelReady; },
    get motorReady() { return motorController!.ready; },
    get escReady() { return escController!.ready; },
    get batteryReady() { return batteryController!.ready; },
    get propellerReady() { return propellerController!.ready; },
    get propGuardReady() { return propGuardController!.ready; },
    get propGuardActive() { return propGuardController!.hasSelected(); },
    get cameraReady() { return frontPayload!.ready; },
    get gimbalReady() { return frontPayload!.ready; },
    get flightDemoState() { return flightDemo.state; },
    get flightDemoActive() { return flightDemo.isActive; },
    get flightDemoType() { return flightDemo.activeType; },
    get flightDemoPhase() { return flightDemo.activePhase; },
    get flightDemoRoot() { return flightDemo.activeRoot; },
    get flightDemoEnvironment() { return flightDemo.environment; },
    get flightDemoTargetCenter() { return flightDemo.activeTargetCenter; },
    get lidarTelemetry() { return flightDemo.lidarTelemetry; },
    get cameraAssembled() { return frontPayload!.cameraAssembled; },
    get gimbalAssembled() { return frontPayload!.gimbalAssembled; },
    get frontPayloadMode() { return frontPayload!.mode; },
    get requiredElectronicsReady() { return requiredElectronics.ready; },
    get requiredElectronicsActive() { return requiredElectronics.isActive(); },
    get requiredElectronicsStage() { return requiredElectronics.stage; },
    get selectionAnimationPhase() { return frameMotion || vegaController?.isAnimating ? 'frame' : escController?.motion ? 'esc' : batteryController?.motion ? 'battery' : motorController?.motion ? 'motor' : propGuardController?.motion ? 'prop-guard' : propellerController?.motion ? 'propeller' : frontPayload?.gimbalMotion ? 'gimbal' : frontPayload?.gimbalCameraMotion ? 'gimbal-camera' : frontPayload?.cameraMotion ? 'camera' : 'idle'; },
    get selectionAnimationTime() { return frameMotion?.time ?? vegaController?.time ?? escController?.motion?.time ?? batteryController?.motion?.time ?? motorController?.motion?.time ?? propGuardController?.motion?.time ?? propellerController?.motion?.time ?? frontPayload?.gimbalMotion?.time ?? frontPayload?.gimbalCameraMotion?.time ?? frontPayload?.cameraMotion?.time ?? 0; },
    get frameSelectionDuration() { return lastFrameMotionDuration; },
    get vegaFrameState() { return vegaController?.target; },
    get vegaVisibleArmCount() { return vegaController?.getVisibleArmCount() ?? 0; },
    get motorSelectionDuration() { return motorController!.duration; },
    get escSelectionDuration() { return escController!.duration; },
    get batterySelectionDuration() { return batteryController!.duration; },
    get propellerSelectionDuration() { return propellerController!.duration; },
    get propGuardSelectionDuration() { return propGuardController!.duration; },
    get cameraSelectionDuration() { return frontPayload!.cameraDuration; },
    get gimbalSelectionDuration() { return frontPayload!.gimbalDuration; },
    get gimbalCameraSelectionDuration() { return frontPayload!.gimbalCameraDuration; },
  };
}
