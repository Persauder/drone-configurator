import * as THREE from 'three';
import type { VegaAgriculturalEnvironment } from '../vegaAgriculturalEnvironment';
import type { VegaFieldPresentationSample } from './vegaFieldPresentationAnimation';
import type { VegaFieldCinematicCamera } from './vegaFieldCinematicCamera';
import type { VegaPropellerVisualEffects } from './vegaPropellerVisualEffects';
import {
  createMultispectralOverlay,
  type MultispectralOverlay,
} from './multispectralOverlay';
import {
  applyVegaFieldSessionSample,
  captureVegaFieldSessionAtmosphere,
  createVegaFieldDemoSession,
  getBaseVegaFrameDemoAvailability,
  restoreVegaFieldDemoSession,
  type VegaFieldAvailability,
  type VegaFieldDemoDependencies,
  type VegaFieldDemoSession,
} from './vegaFieldDemoSession';
import {
  VEGA_FIELD_CAMERA_TILT_DEGREES,
  type VegaFieldStageId,
} from './vegaFieldDemoData';
import {
  MULTISPECTRAL_DEMO_DURATION,
  getMultispectralAnimationTime,
  getMultispectralBoundaryReveal,
  getMultispectralCameraTime,
  getMultispectralProblemReveal,
  getMultispectralRouteReveal,
  getMultispectralScanProgress,
  getMultispectralStage,
  type MultispectralCameraMode,
  type MultispectralStageId,
} from './multispectralDemoData';
import {
  createVegetationAnalysisReport,
  type VegetationAnalysisReport,
} from './vegetationAnalysisReport';

export interface MultispectralDemoDependencies extends VegaFieldDemoDependencies {
  isMultispectralSelected(): boolean;
}

export interface MultispectralDemoState {
  active: boolean;
  paused: boolean;
  completed: boolean;
  elapsed: number;
  duration: number;
  stage: MultispectralStageId;
  stageIndex: number;
  stageLabel: string;
  stageDescription: string;
  stageStatus: string;
  stageProgress: number;
  boundaryReveal: number;
  routeReveal: number;
  scanProgress: number;
  scanProgressPercent: number;
  cameraMode: MultispectralCameraMode;
  modeMix: number;
  problemReveal: number;
  previewOpen: boolean;
  previewExpanded: boolean;
  droneFieldPosition: readonly [number, number, number];
  droneHeading: number;
  dronePitch: number;
  droneRoll: number;
  landingComplete: boolean;
  cameraDistance: number;
  transitionFlash: number;
  inTransition: boolean;
  segmentIndex: number;
  analysisReport: VegetationAnalysisReport;
  simulated: true;
  label: string;
  canExit: boolean;
}

export interface MultispectralDemoController {
  getAvailability(): VegaFieldAvailability;
  start(): boolean;
  restart(): void;
  cancel(): void;
  pause(): void;
  resume(): void;
  togglePause(): void;
  seek(seconds: number): void;
  togglePreviewExpanded(): boolean;
  setCameraMode(mode: MultispectralCameraMode): void;
  toggleCameraMode(): MultispectralCameraMode;
  projectFieldPoint(x: number, z: number): { x: number; y: number; visible: boolean } | undefined;
  update(delta: number): void;
  onStateChange(listener: (state: MultispectralDemoState) => void): () => void;
  readonly state: MultispectralDemoState;
  readonly active: boolean;
  readonly completed: boolean;
  readonly root: THREE.Group | undefined;
  readonly environment: VegaAgriculturalEnvironment | undefined;
  readonly presentation: { sample(elapsed: number): VegaFieldPresentationSample } | undefined;
  readonly cinematicCamera: VegaFieldCinematicCamera | undefined;
  readonly propellerEffects: VegaPropellerVisualEffects | undefined;
  readonly overlay: MultispectralOverlay | undefined;
}

interface ActiveSession {
  session: VegaFieldDemoSession;
  overlay: MultispectralOverlay;
  cropTextureBound: boolean;
  elapsed: number;
  paused: boolean;
  completed: boolean;
  stage: MultispectralStageId;
  stageIndex: number;
  stageLabel: string;
  stageDescription: string;
  stageStatus: string;
  stageProgress: number;
  boundaryReveal: number;
  routeReveal: number;
  scanProgress: number;
  cameraMode: MultispectralCameraMode;
  modeOverride?: MultispectralCameraMode;
  modeMix: number;
  problemReveal: number;
  droneFieldPosition: readonly [number, number, number];
  droneHeading: number;
  dronePitch: number;
  droneRoll: number;
  landingComplete: boolean;
  cameraDistance: number;
  transitionFlash: number;
  inTransition: boolean;
  segmentIndex: number;
}

const LABEL = 'VEGA Multispectral Vegetation Analysis (simulated)';

function cameraStageFor(stage: MultispectralStageId): VegaFieldStageId {
  switch (stage) {
    case 'takeoff': return 'takeoff';
    case 'identification': return 'observation';
    case 'activation': return 'recognition';
    case 'scanning': return 'route';
    case 'problems': return 'overview';
    case 'completion': return 'completion';
    default: return 'idle';
  }
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
}

function copyState(state: MultispectralDemoState): MultispectralDemoState {
  return {
    ...state,
    droneFieldPosition: [...state.droneFieldPosition] as [number, number, number],
  };
}

export function createMultispectralDemoController(
  deps: MultispectralDemoDependencies,
): MultispectralDemoController {
  const listeners = new Set<(state: MultispectralDemoState) => void>();
  let activeSession: ActiveSession | undefined;
  let cachedReport: VegetationAnalysisReport | undefined;
  let cachedReportCoverage = -1;
  const idleReport = createVegetationAnalysisReport({ scanProgress: 0 });
  const idleState: MultispectralDemoState = {
    active: false,
    paused: false,
    completed: false,
    elapsed: 0,
    duration: MULTISPECTRAL_DEMO_DURATION,
    stage: 'idle',
    stageIndex: 0,
    stageLabel: 'Multispectral demo idle',
    stageDescription: 'Select the optional Multispectral Camera for VEGA and start the simulated vegetation analysis demo.',
    stageStatus: 'Idle',
    stageProgress: 0,
    boundaryReveal: 0,
    routeReveal: 0,
    scanProgress: 0,
    scanProgressPercent: 0,
    cameraMode: 'rgb',
    modeMix: 0,
    problemReveal: 0,
    previewOpen: false,
    previewExpanded: false,
    droneFieldPosition: [0, 0, 0],
    droneHeading: 0,
    dronePitch: 0,
    droneRoll: 0,
    landingComplete: false,
    cameraDistance: 0,
    transitionFlash: 0,
    inTransition: false,
    segmentIndex: -1,
    analysisReport: idleReport,
    simulated: true,
    label: LABEL,
    canExit: false,
  };
  let currentState: MultispectralDemoState = copyState(idleState);

  const getReport = (scanProgress: number): VegetationAnalysisReport => {
    const coverage = Math.round(clamp01(scanProgress) * 100);
    if (!cachedReport || cachedReportCoverage !== coverage) {
      cachedReport = createVegetationAnalysisReport({ scanProgress });
      cachedReportCoverage = coverage;
    }
    return cachedReport;
  };

  const getAvailability = (): VegaFieldAvailability => getBaseVegaFrameDemoAvailability(
    deps,
    () => (deps.isMultispectralSelected()
      ? undefined
      : 'Select the optional Multispectral Camera for VEGA first.'),
  );

  const setPreviewCameraMode = (mode: MultispectralCameraMode): void => {
    if (!deps.preview.isOpen) return;
    if (deps.preview.mode === mode) return;
    if (deps.preview.setMode) {
      deps.preview.setMode(mode);
    } else {
      const anchor = deps.getCameraAnchor();
      if (anchor) {
        const expanded = deps.preview.isExpanded;
        const minimized = deps.preview.isMinimized;
        deps.preview.open(mode, anchor);
        deps.preview.setMinimized(minimized);
        deps.preview.setExpanded(expanded);
      }
    }
  };

  const applyActiveState = (
    active: ActiveSession,
    delta = 0.016,
    snap = false,
  ): void => {
    const { elapsed } = active;
    const stageInfo = getMultispectralStage(elapsed);
    const { stage, progress } = stageInfo;
    active.stage = stage.id;
    active.stageIndex = stage.index;
    active.stageLabel = stage.label;
    active.stageDescription = stage.description;
    active.stageStatus = stage.status;
    active.stageProgress = progress;

    active.boundaryReveal = getMultispectralBoundaryReveal(elapsed);
    active.routeReveal = getMultispectralRouteReveal(elapsed);
    active.scanProgress = getMultispectralScanProgress(elapsed);
    active.problemReveal = getMultispectralProblemReveal(elapsed);
    const targetMode: MultispectralCameraMode = active.modeOverride
      ?? (stage.index >= 3 ? 'multispectral' : 'rgb');
    active.cameraMode = targetMode;
    setPreviewCameraMode(targetMode);
    const targetMix = targetMode === 'multispectral' ? 1 : 0;
    if (snap) {
      active.modeMix = targetMix;
    } else if (delta > 0) {
      active.modeMix += (targetMix - active.modeMix) * (1 - Math.exp(-3.2 * Math.min(0.25, delta)));
      if (Math.abs(targetMix - active.modeMix) < 0.002) active.modeMix = targetMix;
    }

    const anchor = deps.getCameraAnchor();
    if (anchor && deps.preview.isOpen && deps.preview.anchor !== anchor) {
      deps.preview.setAnchor(anchor);
    }
    if (!active.cropTextureBound) {
      const texture = active.session.env.getFieldCropTexture();
      if (texture) {
        active.overlay.setFieldCropTexture(texture);
        active.cropTextureBound = true;
      }
    }

    const animationTime = getMultispectralAnimationTime(elapsed);
    const cameraTime = getMultispectralCameraTime(elapsed);
    const sample = active.session.presentation.sample(animationTime);
    const { position, cameraState } = applyVegaFieldSessionSample(active.session, deps, {
      sample,
      propellerElapsed: elapsed,
      cameraElapsed: cameraTime,
      stage: cameraStageFor(stage.id),
      stageProgress: progress,
      delta,
      snap,
      completed: active.completed || stage.id === 'completion',
    });
    active.cameraDistance = cameraState.distance;
    active.droneFieldPosition = [
      position.x,
      position.y - deps.groundY,
      position.z,
    ];
    active.droneHeading = sample.yaw;
    active.dronePitch = sample.pitch;
    active.droneRoll = sample.roll;
    active.landingComplete = sample.landed;
    active.transitionFlash = sample.transitionFlash;
    active.inTransition = sample.inTransition;
    active.segmentIndex = sample.segmentIndex;

    active.session.overlays.setState({
      boundaryReveal: active.boundaryReveal,
      routeReveal: active.routeReveal,
      coverageProgress: 0,
      elapsed,
    });
    active.overlay.update({
      modeMix: active.modeMix,
      scanProgress: active.scanProgress,
      problemReveal: active.problemReveal,
    });
  };

  const buildState = (active: ActiveSession): MultispectralDemoState => ({
    active: true,
    paused: active.paused,
    completed: active.completed,
    elapsed: active.elapsed,
    duration: MULTISPECTRAL_DEMO_DURATION,
    stage: active.stage,
    stageIndex: active.stageIndex,
    stageLabel: active.stageLabel,
    stageDescription: active.stageDescription,
    stageStatus: active.stageStatus,
    stageProgress: active.stageProgress,
    boundaryReveal: active.boundaryReveal,
    routeReveal: active.routeReveal,
    scanProgress: active.scanProgress,
    scanProgressPercent: Math.round(active.scanProgress * 100),
    cameraMode: active.cameraMode,
    modeMix: active.modeMix,
    problemReveal: active.problemReveal,
    previewOpen: deps.preview.isOpen,
    previewExpanded: deps.preview.isExpanded,
    droneFieldPosition: [...active.droneFieldPosition] as [number, number, number],
    droneHeading: active.droneHeading,
    dronePitch: active.dronePitch,
    droneRoll: active.droneRoll,
    landingComplete: active.landingComplete,
    cameraDistance: active.cameraDistance,
    transitionFlash: active.transitionFlash,
    inTransition: active.inTransition,
    segmentIndex: active.segmentIndex,
    analysisReport: getReport(active.scanProgress),
    simulated: true,
    label: LABEL,
    canExit: true,
  });

  const emit = (): void => {
    if (activeSession) currentState = buildState(activeSession);
    else currentState = copyState(idleState);
    const snapshot = copyState(currentState);
    for (const listener of [...listeners]) listener(snapshot);
  };

  const start = (): boolean => {
    if (activeSession) return true;
    const availability = getAvailability();
    if (!availability.available) {
      console.warn(`Multispectral demo unavailable: ${availability.reason ?? 'not ready'}`);
      return false;
    }
    if (!deps.getFrame() || !deps.getCameraAnchor()) return false;

    const session = createVegaFieldDemoSession(deps, {
      openPreviewMode: 'rgb',
      initialTilt: VEGA_FIELD_CAMERA_TILT_DEGREES,
    });
    const overlay = createMultispectralOverlay();
    session.env.root.add(overlay.root);
    const active: ActiveSession = {
      session,
      overlay,
      cropTextureBound: false,
      elapsed: 0,
      paused: false,
      completed: false,
      stage: 'takeoff',
      stageIndex: 1,
      stageLabel: '',
      stageDescription: '',
      stageStatus: '',
      stageProgress: 0,
      boundaryReveal: 0,
      routeReveal: 0,
      scanProgress: 0,
      cameraMode: 'rgb',
      modeMix: 0,
      problemReveal: 0,
      droneFieldPosition: [0, 0, 0],
      droneHeading: 0,
      dronePitch: 0,
      droneRoll: 0,
      landingComplete: false,
      cameraDistance: 0,
      transitionFlash: 0,
      inTransition: false,
      segmentIndex: -1,
    };
    activeSession = active;
    applyActiveState(active, 0.016, true);
    emit();
    captureVegaFieldSessionAtmosphere(session, deps);
    return true;
  };

  const cancel = (): void => {
    const active = activeSession;
    if (!active) return;
    activeSession = undefined;
    restoreVegaFieldDemoSession(active.session, deps, () => {
      active.overlay.dispose();
    });
    emit();
  };

  const restart = (): void => {
    const active = activeSession;
    if (!active) {
      start();
      return;
    }
    active.elapsed = 0;
    active.paused = false;
    active.completed = false;
    active.modeOverride = undefined;
    active.cameraMode = 'rgb';
    active.modeMix = 0;
    active.scanProgress = 0;
    active.problemReveal = 0;
    active.boundaryReveal = 0;
    active.routeReveal = 0;
    active.cropTextureBound = false;
    const anchor = deps.getCameraAnchor();
    if (!deps.preview.isOpen && anchor) {
      deps.preview.open('rgb', anchor);
    } else {
      setPreviewCameraMode('rgb');
    }
    deps.preview.setSmoothMotion?.(true);
    deps.setCameraTilt?.(VEGA_FIELD_CAMERA_TILT_DEGREES);
    active.session.tiltOverridden = true;
    active.session.propellerEffects.update(0);
    active.session.cinematicCamera.resetUserView();
    applyActiveState(active, 0.016, true);
    emit();
  };

  const pause = (): void => {
    const active = activeSession;
    if (!active || active.completed || active.paused) return;
    active.paused = true;
    emit();
  };

  const resume = (): void => {
    const active = activeSession;
    if (!active || active.completed || !active.paused) return;
    active.paused = false;
    emit();
  };

  const togglePause = (): void => {
    const active = activeSession;
    if (!active || active.completed) return;
    if (active.paused) resume();
    else pause();
  };

  const seek = (seconds: number): void => {
    const active = activeSession;
    if (!active) return;
    const clamped = Math.max(
      0,
      Math.min(MULTISPECTRAL_DEMO_DURATION, Number.isFinite(seconds) ? seconds : 0),
    );
    active.elapsed = clamped;
    active.completed = clamped >= MULTISPECTRAL_DEMO_DURATION - 1e-6;
    applyActiveState(active, 0.016, true);
    emit();
  };

  const togglePreviewExpanded = (): boolean => {
    const active = activeSession;
    if (!active || !deps.preview.isOpen) return false;
    const expanded = deps.preview.toggleExpanded();
    active.session.lastPreviewExpanded = expanded;
    emit();
    return expanded;
  };

  const setCameraMode = (mode: MultispectralCameraMode): void => {
    const active = activeSession;
    if (!active) return;
    if (mode !== 'rgb' && mode !== 'multispectral') return;
    active.modeOverride = mode;
    active.cameraMode = mode;
    setPreviewCameraMode(mode);
    emit();
  };

  const toggleCameraMode = (): MultispectralCameraMode => {
    const active = activeSession;
    if (!active) return 'rgb';
    const next: MultispectralCameraMode = active.cameraMode === 'multispectral'
      ? 'rgb' : 'multispectral';
    setCameraMode(next);
    return next;
  };

  const projectFieldPoint = (
    x: number,
    z: number,
  ): { x: number; y: number; visible: boolean } | undefined => {
    const active = activeSession;
    if (!active) return undefined;
    const projected = new THREE.Vector3(x, deps.groundY + 0.35, z).project(deps.camera);
    const visible = projected.z > -1 && projected.z < 1
      && Math.abs(projected.x) <= 1.02 && Math.abs(projected.y) <= 1.02;
    return {
      x: (projected.x * 0.5 + 0.5) * 100,
      y: (-projected.y * 0.5 + 0.5) * 100,
      visible,
    };
  };

  const update = (delta: number): void => {
    const active = activeSession;
    if (!active) return;
    let changed = false;
    const safeDelta = Math.max(0, delta);
    if (!active.paused && !active.completed) {
      active.elapsed = Math.min(MULTISPECTRAL_DEMO_DURATION, active.elapsed + safeDelta);
      if (active.elapsed >= MULTISPECTRAL_DEMO_DURATION - 1e-6) {
        active.elapsed = MULTISPECTRAL_DEMO_DURATION;
        active.completed = true;
      }
      changed = true;
    }
    const previousModeMix = active.modeMix;
    applyActiveState(active, safeDelta, false);
    if (Math.abs(active.modeMix - previousModeMix) > 1e-6) changed = true;
    if (deps.preview.isExpanded !== active.session.lastPreviewExpanded) {
      active.session.lastPreviewExpanded = deps.preview.isExpanded;
      changed = true;
    }
    if (changed) emit();
  };

  return {
    getAvailability,
    start,
    restart,
    cancel,
    pause,
    resume,
    togglePause,
    seek,
    togglePreviewExpanded,
    setCameraMode,
    toggleCameraMode,
    projectFieldPoint,
    update,
    onStateChange(listener) {
      listeners.add(listener);
      listener(copyState(currentState));
      return () => listeners.delete(listener);
    },
    get state() { return copyState(currentState); },
    get active() { return activeSession !== undefined; },
    get completed() { return activeSession?.completed ?? false; },
    get root() { return activeSession?.session.env.root; },
    get environment() { return activeSession?.session.env; },
    get presentation() { return activeSession?.session.presentation; },
    get cinematicCamera() { return activeSession?.session.cinematicCamera; },
    get propellerEffects() { return activeSession?.session.propellerEffects; },
    get overlay() { return activeSession?.overlay; },
  };
}
