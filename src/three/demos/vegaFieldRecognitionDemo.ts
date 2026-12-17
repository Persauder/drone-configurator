import * as THREE from 'three';
import type { VegaAgriculturalEnvironment } from '../vegaAgriculturalEnvironment';
import type { VegaFieldPresentationSample } from './vegaFieldPresentationAnimation';
import type { VegaFieldCinematicCamera } from './vegaFieldCinematicCamera';
import type { VegaPropellerVisualEffects } from './vegaPropellerVisualEffects';
import {
  VEGA_FIELD_CAMERA_TILT_DEGREES,
  VEGA_FIELD_DEMO_DURATION,
  getVegaFieldStage,
  type VegaFieldStageId,
} from './vegaFieldDemoData';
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

export type { VegaFieldAvailability, VegaFieldDemoDependencies } from './vegaFieldDemoSession';
export type VegaFieldDemoAvailability = VegaFieldAvailability;

export interface VegaFieldDemoState {
  active: boolean;
  paused: boolean;
  completed: boolean;
  elapsed: number;
  duration: number;
  stage: VegaFieldStageId;
  stageIndex: number;
  stageLabel: string;
  stageDescription: string;
  stageProgress: number;
  boundaryReveal: number;
  routeReveal: number;
  coverageProgress: number;
  previewOpen: boolean;
  previewExpanded: boolean;
  /** Drone position in environment-local XZ and altitude above ground. */
  droneFieldPosition: readonly [number, number, number];
  droneHeading: number;
  dronePitch: number;
  droneRoll: number;
  landingComplete: boolean;
  cameraDistance: number;
  /** Brief cinematic fade between scripted flight passes (0..1). */
  transitionFlash: number;
  inTransition: boolean;
  segmentIndex: number;
  simulated: true;
  label: string;
  canExit: boolean;
}

export interface VegaFieldDemoController {
  getAvailability(): VegaFieldAvailability;
  start(): boolean;
  restart(): void;
  cancel(): void;
  pause(): void;
  resume(): void;
  togglePause(): void;
  seek(seconds: number): void;
  togglePreviewExpanded(): boolean;
  update(delta: number): void;
  onStateChange(listener: (state: VegaFieldDemoState) => void): () => void;
  readonly state: VegaFieldDemoState;
  readonly active: boolean;
  readonly completed: boolean;
  readonly root: THREE.Group | undefined;
  readonly environment: VegaAgriculturalEnvironment | undefined;
  readonly presentation: { sample(elapsed: number): VegaFieldPresentationSample } | undefined;
  readonly cinematicCamera: VegaFieldCinematicCamera | undefined;
  readonly propellerEffects: VegaPropellerVisualEffects | undefined;
}

interface ActiveSession {
  session: VegaFieldDemoSession;
  elapsed: number;
  paused: boolean;
  completed: boolean;
  stage: VegaFieldStageId;
  stageIndex: number;
  stageLabel: string;
  stageDescription: string;
  stageProgress: number;
  boundaryReveal: number;
  routeReveal: number;
  coverageProgress: number;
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

const FIELD_LABEL = 'VEGA Agricultural RGB Field Recognition (simulated)';

const IDLE_STATE: VegaFieldDemoState = {
  active: false,
  paused: false,
  completed: false,
  elapsed: 0,
  duration: VEGA_FIELD_DEMO_DURATION,
  stage: 'idle',
  stageIndex: 0,
  stageLabel: 'Field demo idle',
  stageDescription: 'Start the VEGA agricultural field demonstration from the workshop panel.',
  stageProgress: 0,
  boundaryReveal: 0,
  routeReveal: 0,
  coverageProgress: 0,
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
  simulated: true,
  label: FIELD_LABEL,
  canExit: false,
};

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
}

function copyState(state: VegaFieldDemoState): VegaFieldDemoState {
  return {
    ...state,
    droneFieldPosition: [...state.droneFieldPosition] as [number, number, number],
  };
}

export function createVegaFieldDemoController(
  deps: VegaFieldDemoDependencies,
): VegaFieldDemoController {
  const listeners = new Set<(state: VegaFieldDemoState) => void>();
  let activeSession: ActiveSession | undefined;
  let currentState: VegaFieldDemoState = copyState(IDLE_STATE);

  const getAvailability = (): VegaFieldAvailability => getBaseVegaFrameDemoAvailability(deps);

  const applyActiveState = (
    active: ActiveSession,
    delta = 0.016,
    snap = false,
  ): void => {
    const { elapsed } = active;
    const stageInfo = getVegaFieldStage(elapsed);
    const { stage, progress } = stageInfo;
    active.stage = stage.id;
    active.stageIndex = stage.index;
    active.stageLabel = stage.label;
    active.stageDescription = stage.description;
    active.stageProgress = progress;

    const sample = active.session.presentation.sample(elapsed);

    let boundaryReveal = 0;
    let routeReveal = 0;
    if (stage.id === 'recognition') boundaryReveal = progress;
    else if (stage.index > 3) boundaryReveal = 1;
    if (stage.id === 'route') routeReveal = progress;
    else if (stage.index > 4) routeReveal = 1;
    const coverageProgress = clamp01(sample.coverageProgress);
    active.boundaryReveal = boundaryReveal;
    active.routeReveal = routeReveal;
    active.coverageProgress = coverageProgress;

    if (stage.index >= 2) {
      const anchor = deps.getCameraAnchor();
      if (anchor) {
        if (!deps.preview.isOpen || deps.preview.mode !== 'rgb') {
          deps.preview.open('rgb', anchor);
        } else if (deps.preview.anchor !== anchor) {
          deps.preview.setAnchor(anchor);
        }
      }
      if (!active.session.tiltOverridden) {
        deps.setCameraTilt?.(VEGA_FIELD_CAMERA_TILT_DEGREES);
        active.session.tiltOverridden = true;
      }
    } else {
      if (deps.preview.isOpen) deps.preview.close();
      if (active.session.tiltOverridden) {
        deps.setCameraTilt?.(active.session.savedTilt, { immediate: true });
        active.session.tiltOverridden = false;
      }
    }

    const { position, cameraState } = applyVegaFieldSessionSample(active.session, deps, {
      sample,
      propellerElapsed: elapsed,
      cameraElapsed: elapsed,
      stage: stage.id,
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
      boundaryReveal,
      routeReveal,
      coverageProgress,
      elapsed,
    });
  };

  const buildState = (active: ActiveSession): VegaFieldDemoState => ({
    active: true,
    paused: active.paused,
    completed: active.completed,
    elapsed: active.elapsed,
    duration: VEGA_FIELD_DEMO_DURATION,
    stage: active.stage,
    stageIndex: active.stageIndex,
    stageLabel: active.stageLabel,
    stageDescription: active.stageDescription,
    stageProgress: active.stageProgress,
    boundaryReveal: active.boundaryReveal,
    routeReveal: active.routeReveal,
    coverageProgress: active.coverageProgress,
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
    simulated: true,
    label: FIELD_LABEL,
    canExit: true,
  });

  const emit = (): void => {
    if (activeSession) currentState = buildState(activeSession);
    else currentState = copyState(IDLE_STATE);
    const snapshot = copyState(currentState);
    for (const listener of [...listeners]) listener(snapshot);
  };

  const start = (): boolean => {
    if (activeSession) return true;
    const availability = getAvailability();
    if (!availability.available) {
      console.warn(`VEGA field demo unavailable: ${availability.reason ?? 'not ready'}`);
      return false;
    }
    if (!deps.getFrame() || !deps.getCameraAnchor()) return false;

    const session = createVegaFieldDemoSession(deps);
    const active: ActiveSession = {
      session,
      elapsed: 0,
      paused: false,
      completed: false,
      stage: 'takeoff',
      stageIndex: 1,
      stageLabel: '',
      stageDescription: '',
      stageProgress: 0,
      boundaryReveal: 0,
      routeReveal: 0,
      coverageProgress: 0,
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
    restoreVegaFieldDemoSession(active.session, deps);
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
    if (deps.preview.isOpen) deps.preview.close();
    if (active.session.tiltOverridden) {
      deps.setCameraTilt?.(active.session.savedTilt, { immediate: true });
      active.session.tiltOverridden = false;
    }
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
      Math.min(VEGA_FIELD_DEMO_DURATION, Number.isFinite(seconds) ? seconds : 0),
    );
    active.elapsed = clamped;
    active.completed = clamped >= VEGA_FIELD_DEMO_DURATION - 1e-6;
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

  const update = (delta: number): void => {
    const active = activeSession;
    if (!active) return;
    let changed = false;
    if (!active.paused && !active.completed) {
      active.elapsed = Math.min(
        VEGA_FIELD_DEMO_DURATION,
        active.elapsed + Math.max(0, delta),
      );
      if (active.elapsed >= VEGA_FIELD_DEMO_DURATION - 1e-6) {
        active.elapsed = VEGA_FIELD_DEMO_DURATION;
        active.completed = true;
      }
      changed = true;
    }
    applyActiveState(active, Math.max(0, delta), false);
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
  };
}
