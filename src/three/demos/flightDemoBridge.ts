import * as THREE from 'three';
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { FlightDemoController } from '../flightDemos';
import type { FlightDemoContext, FlightDemoState, FlightDemoType, LiDARTelemetry } from '../flightDemos';
import { LIDAR_CATALOG_ID, THERMAL_CAMERA_CATALOG_ID } from '../flightDemos';
import { CAMERA_CATALOG_ID } from '../cameraModels';
import { GIMBAL_CATALOG_ID } from '../gimbalModels';
import { ASTER_PROPELLER_HANDEDNESS } from '../propellerModels';
import { previewModeForDemo, resolveOpticalAnchor } from './opticalAnchor';
import type { CameraPreviewController } from './cameraPreviewController';

export interface FlightDemoStateAccess {
  getFrame(): THREE.Group | undefined;
  isFrameAssembled(): boolean;
  isFallback(): boolean;
  getCurrentFrameId(): string | undefined;
  getCurrentRotorCount(): number | undefined;
  getLoadedFrameId(): string | undefined;
  getLoadedRotorCount(): number | undefined;
  getMountedMotorCount(): number;
  getMountedPropellers(): readonly THREE.Group[];
  isAssemblyActive(): boolean;
  isSelectionMotionActive(): boolean;
  getSelectedGimbalId(): string | undefined;
  getSelectedCameraId(): string | undefined;
  getSelectedThermalCameraId(): string | undefined;
  getSelectedLiDARId(): string | undefined;
  getMountedGimbal(): THREE.Group | undefined;
  getMountedGimbalCameraNode(): THREE.Object3D | undefined;
  getMountedCamera(): THREE.Group | undefined;
}

interface FlightDemoEnvironment {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  groundY: number;
  state: FlightDemoStateAccess;
  preview: CameraPreviewController;
}

export interface FlightDemoBridge {
  getAvailability(): Record<FlightDemoType, { available: boolean; reason?: string }>;
  start(type: FlightDemoType): boolean;
  cancel(): void;
  seek(seconds: number): void;
  pause(): void;
  resume(): void;
  update(delta: number): void;
  onStateChange(listener: (state: FlightDemoState) => void): void;
  readonly state: FlightDemoState;
  readonly isActive: boolean;
  readonly activeType: FlightDemoType | undefined;
  readonly activePhase: FlightDemoState['phase'];
  readonly activeRoot: THREE.Object3D | undefined;
  readonly environment: THREE.Object3D | undefined;
  readonly activeTargetCenter: THREE.Vector3 | undefined;
  readonly lidarTelemetry: LiDARTelemetry | undefined;
}

export function createFlightDemoBridge(environment: FlightDemoEnvironment): FlightDemoBridge {
  const listeners = new Set<(state: FlightDemoState) => void>();
  const controller = new FlightDemoController(
    environment.scene,
    environment.groundY,
    (state) => {
      for (const listener of [...listeners]) listener(state);
    },
  );

  const baseReady = (): boolean => {
    const state = environment.state;
    return Boolean(
      state.getFrame() && state.isFrameAssembled() && !state.isFallback()
      && state.getCurrentFrameId() === 'frame-aster-450' && state.getCurrentRotorCount() === 4
      && state.getLoadedFrameId() === state.getCurrentFrameId()
      && state.getLoadedRotorCount() === state.getCurrentRotorCount()
      && state.getMountedMotorCount() === 4 && state.getMountedPropellers().length === 4
      && !state.isAssemblyActive() && !state.isSelectionMotionActive(),
    );
  };

  const getAvailability = (): Record<FlightDemoType, { available: boolean; reason?: string }> => {
    const state = environment.state;
    const base = baseReady();
    const baseReason = !state.getFrame()
      ? 'Install an Aster 450 frame first.'
      : state.getCurrentFrameId() !== 'frame-aster-450' || state.getCurrentRotorCount() !== 4
        ? 'Demos require Aster 450 with 4 rotors; VEGA is not supported.'
        : state.getMountedMotorCount() !== 4 || state.getMountedPropellers().length !== 4
          ? 'Install 4 motors and 4 propellers first.'
          : state.isAssemblyActive()
            ? 'Exit the assembly presentation before flying a demo.'
            : state.isSelectionMotionActive()
              ? 'Wait for the installation animation to finish.'
              : 'The configured drone is not ready for flight.';
    const hasCamera = state.getSelectedCameraId() === CAMERA_CATALOG_ID;
    const hasGimbal = state.getSelectedGimbalId() === GIMBAL_CATALOG_ID;
    const hasThermal = state.getSelectedThermalCameraId() === THERMAL_CAMERA_CATALOG_ID;
    const hasLidar = state.getSelectedLiDARId() === LIDAR_CATALOG_ID;
    return {
      gimbal: {
        available: base && hasGimbal && Boolean(
          state.getMountedGimbal() && state.getMountedGimbalCameraNode(),
        ),
        reason: !base ? baseReason
          : !hasGimbal
            ? hasCamera ? 'Install the Gimbal first.' : 'Install RGB Camera and Gimbal first.'
            : !state.getMountedGimbal() || !state.getMountedGimbalCameraNode()
              ? 'Wait for the Gimbal installation to finish.'
              : undefined,
      },
      thermal: {
        available: base && hasThermal,
        reason: !base ? baseReason
          : !hasThermal
            ? 'Install the Thermal Camera first.'
            : undefined,
      },
      camera: {
        available: base && hasCamera
          && Boolean(state.getMountedCamera() || state.getMountedGimbalCameraNode()),
        reason: !base ? baseReason
          : !hasCamera
            ? 'Install the RGB Camera first.'
            : !state.getMountedCamera() && !state.getMountedGimbalCameraNode()
              ? 'Wait for the Camera installation to finish.'
              : undefined,
      },
      lidar: {
        available: base && hasLidar,
        reason: !base ? baseReason
          : !hasLidar
            ? 'Install the LiDAR module first.'
            : undefined,
      },
      'lidar-course': {
        available: base && hasLidar,
        reason: !base ? baseReason
          : !hasLidar
            ? 'Install the LiDAR module first.'
            : undefined,
      },
    };
  };

  const buildContext = (type: FlightDemoType): FlightDemoContext | undefined => {
    const state = environment.state;
    const frame = state.getFrame();
    if (!frame) return undefined;
    const cameraMount = frame.getObjectByName('SmallQuad_CameraMount');
    const forward = new THREE.Vector3(0, 0, 1);
    if (cameraMount) {
      forward.applyQuaternion(cameraMount.getWorldQuaternion(new THREE.Quaternion()));
    } else {
      forward.applyQuaternion(frame.getWorldQuaternion(new THREE.Quaternion()));
    }
    forward.y = 0;
    if (forward.lengthSq() < 1e-6) forward.set(0, 0, 1);
    forward.normalize();
    const mountedGimbal = state.getMountedGimbal();
    const mountedGimbalCameraNode = state.getMountedGimbalCameraNode();
    const mountedCamera = state.getMountedCamera();
    const gimbalYaw = mountedGimbal?.getObjectByName('SmallQuad_GimbalYaw');
    const gimbal = gimbalYaw && mountedGimbalCameraNode
      ? { yaw: gimbalYaw, camera: mountedGimbalCameraNode }
      : undefined;
    const thermalSource = mountedGimbalCameraNode ?? mountedCamera ?? cameraMount ?? undefined;
    if (!cameraMount && !mountedGimbalCameraNode && !mountedCamera) return undefined;
    const previewMode = previewModeForDemo(type);
    const opticalAnchor = previewMode
      ? resolveOpticalAnchor(frame, mountedCamera, mountedGimbalCameraNode, previewMode)
      : undefined;
    return {
      frame,
      propellers: state.getMountedPropellers().map((object, index) => ({
        object,
        sign: ASTER_PROPELLER_HANDEDNESS[index] === 'cw' ? 1 : -1,
        baseRotationZ: object.rotation.z,
      })),
      camera: environment.camera,
      controls: environment.controls,
      gimbal,
      thermalSource,
      preview: environment.preview,
      previewMode,
      opticalAnchor,
      forward,
      groundY: environment.groundY,
    };
  };

  const start = (type: FlightDemoType): boolean => {
    // Finish the previous flight first so the forward vector and saved state
    // are read from the restored configurator drone, not a tilted demo root.
    if (controller.isFlightDemoActive) controller.cancelFlightDemo();
    const availability = getAvailability()[type];
    if (!availability.available) {
      console.warn(`Flight demo unavailable: ${availability.reason ?? type}`);
      return false;
    }
    const context = buildContext(type);
    if (!context) return false;
    if (type === 'gimbal') return controller.startGimbalFlightDemo(context);
    if (type === 'thermal') return controller.startThermalFlightDemo(context);
    if (type === 'camera') return controller.startCameraFlightDemo(context);
    if (type === 'lidar-course') return controller.startLiDARObstacleCourseDemo(context);
    return controller.startLiDARFlightDemo(context);
  };

  return {
    getAvailability,
    start,
    cancel: () => controller.cancelFlightDemo(),
    seek: (seconds) => controller.seekFlightDemo(seconds),
    pause: () => controller.pauseFlightDemo(),
    resume: () => controller.resumeFlightDemo(),
    update: (delta) => controller.update(delta),
    onStateChange(nextListener) {
      listeners.add(nextListener);
      nextListener(controller.state);
    },
    get state() { return controller.state; },
    get isActive() { return controller.isFlightDemoActive; },
    get activeType() { return controller.activeType; },
    get activePhase() { return controller.activePhase; },
    get activeRoot() { return controller.activeRoot; },
    get environment() { return controller.environment; },
    get activeTargetCenter() { return controller.activeTargetCenter; },
    get lidarTelemetry() { return controller.lidarTelemetry; },
  };
}
