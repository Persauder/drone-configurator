import * as THREE from 'three';
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { CameraPreviewController } from './cameraPreviewController';
import type { CameraPreviewMode } from './opticalAnchor';
import {
  createVegaAgriculturalEnvironment,
  type VegaAgriculturalEnvironment,
} from '../vegaAgriculturalEnvironment';
import { createVegaFieldOverlays, type VegaFieldOverlays } from './vegaFieldOverlays';
import {
  createVegaFieldPresentationAnimation,
  type VegaFieldPresentationSample,
  type VegaFieldPresentationOptions,
} from './vegaFieldPresentationAnimation';
import {
  createVegaFieldCinematicCamera,
  type VegaFieldCinematicCamera,
  type VegaFieldCinematicCameraState,
} from './vegaFieldCinematicCamera';
import {
  createVegaPropellerVisualEffects,
  type VegaPropellerVisualEffects,
} from './vegaPropellerVisualEffects';
import {
  VEGA_FIELD_CAMERA_TILT_DEGREES,
  VEGA_FIELD_ENVIRONMENT_LAYOUT,
  type VegaFieldStageId,
} from './vegaFieldDemoData';

export const VEGA_FIELD_FRAME_ID = 'frame-aster-680';

export interface VegaFieldAvailability {
  available: boolean;
  reason?: string;
}

export interface VegaFieldDemoDependencies {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  controls: Pick<
    OrbitControls,
    'target' | 'enabled' | 'minDistance' | 'maxDistance' | 'update'
  >;
  groundY: number;
  grid?: THREE.GridHelper;
  renderer?: THREE.WebGLRenderer;
  preview: CameraPreviewController;
  getFrame(): THREE.Group | undefined;
  getCurrentFrameId(): string | undefined;
  getLoadedFrameId?(): string | undefined;
  getCurrentRotorCount(): number | undefined;
  isFrameAssembled(): boolean;
  isFallback(): boolean;
  isAssemblyActive(): boolean;
  isSelectionMotionActive(): boolean;
  getCameraAnchor(): THREE.Object3D | undefined;
  getCameraTilt?(): number;
  setCameraTilt?(degrees: number, options?: { immediate?: boolean }): boolean;
  getCameraTiltSweep?(): boolean;
  setCameraTiltSweep?(enabled: boolean): boolean | void;
}

export interface PreviewSnapshot {
  open: boolean;
  mode: CameraPreviewMode;
  anchor: THREE.Object3D | undefined;
  expanded: boolean;
  minimized: boolean;
}

export interface VegaFieldDemoSession {
  readonly env: VegaAgriculturalEnvironment;
  readonly overlays: VegaFieldOverlays;
  readonly frame: THREE.Group;
  readonly pivotRoot: THREE.Group;
  readonly presentation: ReturnType<typeof createVegaFieldPresentationAnimation>;
  readonly cinematicCamera: VegaFieldCinematicCamera;
  readonly propellerEffects: VegaPropellerVisualEffects;
  readonly savedFrame: {
    parent: THREE.Object3D | null;
    position: THREE.Vector3;
    quaternion: THREE.Quaternion;
    scale: THREE.Vector3;
  };
  readonly savedCamera: {
    position: THREE.Vector3;
    quaternion: THREE.Quaternion;
    fov: number;
    near: number;
    far: number;
  };
  readonly savedControls: {
    target: THREE.Vector3;
    enabled: boolean;
    minDistance: number;
    maxDistance: number;
  };
  readonly savedPreview: PreviewSnapshot;
  readonly savedTilt: number;
  readonly savedTiltSweep: boolean;
  tiltOverridden: boolean;
  lastPreviewExpanded: boolean;
  restoreAtmosphere: () => void;
}

export interface CreateVegaFieldDemoSessionOptions {
  /** Open the existing preview pipeline immediately in this mode. */
  openPreviewMode?: CameraPreviewMode;
  /** Override camera tilt immediately on launch. */
  initialTilt?: number | null;
  /** Optional hook after the environment and overlays are attached. */
  onSessionCreated?: (session: {
    env: VegaAgriculturalEnvironment;
    overlays: VegaFieldOverlays;
    presentation: ReturnType<typeof createVegaFieldPresentationAnimation>;
  }) => void;
}

export function getBaseVegaFrameDemoAvailability(
  deps: VegaFieldDemoDependencies,
  unavailableReason?: () => string | undefined,
): VegaFieldAvailability {
  const frame = deps.getFrame();
  if (!frame) {
    return { available: false, reason: 'Install and configure a VEGA drone first.' };
  }
  if (deps.getCurrentFrameId() !== VEGA_FIELD_FRAME_ID) {
    return { available: false, reason: 'The agricultural field demo is only available for VEGA.' };
  }
  if (deps.getLoadedFrameId && deps.getLoadedFrameId() !== VEGA_FIELD_FRAME_ID) {
    return { available: false, reason: 'Wait for the VEGA frame model to finish loading.' };
  }
  if (deps.isFallback()) {
    return { available: false, reason: 'The VEGA frame model is unavailable.' };
  }
  if (deps.isAssemblyActive()) {
    return { available: false, reason: 'Exit the assembly presentation before starting the field demo.' };
  }
  const rotorCount = deps.getCurrentRotorCount();
  if (rotorCount !== 4 && rotorCount !== 6) {
    return { available: false, reason: 'Select VEGA Quad or Hexa configuration first.' };
  }
  if (!deps.isFrameAssembled()) {
    return { available: false, reason: 'Wait for the VEGA frame assembly to finish.' };
  }
  if (deps.isSelectionMotionActive()) {
    return { available: false, reason: 'Wait for the installation animation to finish.' };
  }
  if (!deps.getCameraAnchor()) {
    return { available: false, reason: 'Wait for the VEGA integrated RGB camera installation to finish.' };
  }
  const extra = unavailableReason?.();
  if (extra) return { available: false, reason: extra };
  return { available: true };
}

export function capturePreviewSnapshot(preview: CameraPreviewController): PreviewSnapshot {
  return {
    open: preview.isOpen,
    mode: preview.mode,
    anchor: preview.anchor,
    expanded: preview.isExpanded,
    minimized: preview.isMinimized,
  };
}

export function restorePreviewSnapshot(
  preview: CameraPreviewController,
  snapshot: PreviewSnapshot,
): void {
  preview.close();
  if (snapshot.open && snapshot.anchor) {
    preview.open(snapshot.mode, snapshot.anchor);
    preview.setMinimized(snapshot.minimized);
    preview.setExpanded(snapshot.expanded);
  }
}

export function createVegaFieldDemoSession(
  deps: VegaFieldDemoDependencies,
  options: CreateVegaFieldDemoSessionOptions = {},
): VegaFieldDemoSession {
  const frame = deps.getFrame();
  const previewAnchor = deps.getCameraAnchor();
  if (!frame || !previewAnchor) {
    throw new Error('VEGA frame and integrated camera anchor are required to start the field demo.');
  }
  const savedPreview = capturePreviewSnapshot(deps.preview);
  if (deps.preview.isOpen) deps.preview.close();
  deps.preview.setSmoothMotion?.(true);
  const savedTiltSweep = deps.getCameraTiltSweep?.() ?? false;
  if (savedTiltSweep) deps.setCameraTiltSweep?.(false);
  const savedTilt = deps.getCameraTilt?.() ?? VEGA_FIELD_CAMERA_TILT_DEGREES;

  frame.updateWorldMatrix(true, true);
  const bounds = new THREE.Box3().setFromObject(frame);
  const boundsSize = bounds.getSize(new THREE.Vector3());
  const startBodyCenter = bounds.getCenter(new THREE.Vector3());
  const savedFrame = {
    parent: frame.parent,
    position: frame.position.clone(),
    quaternion: frame.quaternion.clone(),
    scale: frame.scale.clone(),
  };
  const savedCamera = {
    position: deps.camera.position.clone(),
    quaternion: deps.camera.quaternion.clone(),
    fov: deps.camera.fov,
    near: deps.camera.near,
    far: deps.camera.far,
  };
  const savedControls = {
    target: deps.controls.target.clone(),
    enabled: deps.controls.enabled,
    minDistance: deps.controls.minDistance,
    maxDistance: deps.controls.maxDistance,
  };

  const env = createVegaAgriculturalEnvironment({
    groundY: deps.groundY,
    renderer: deps.renderer,
  });
  const overlays = createVegaFieldOverlays();
  env.root.add(overlays.root);
  deps.scene.add(env.root);

  const pivotRoot = new THREE.Group();
  pivotRoot.name = 'VegaFieldDemoRoot';
  pivotRoot.position.copy(startBodyCenter);
  deps.scene.add(pivotRoot);
  pivotRoot.updateWorldMatrix(true, true);
  pivotRoot.attach(frame);
  pivotRoot.updateMatrixWorld(true);

  const propellerEffects = createVegaPropellerVisualEffects(frame, {
    fallbackRotorRadius: Math.max(0.18, Math.max(boundsSize.x, boundsSize.z) * 0.22),
  });
  const presentationOptions: VegaFieldPresentationOptions = {
    groundY: deps.groundY,
    startCenter: startBodyCenter,
  };
  const presentation = createVegaFieldPresentationAnimation(presentationOptions);
  const layout = VEGA_FIELD_ENVIRONMENT_LAYOUT;
  const fieldCenter = new THREE.Vector3(
    (layout.fieldMinX + layout.fieldMaxX) * 0.5,
    deps.groundY,
    (layout.fieldMinZ + layout.fieldMaxZ) * 0.5,
  );
  const cinematicCamera = createVegaFieldCinematicCamera({
    camera: deps.camera,
    groundY: deps.groundY,
    fieldCenter,
    droneBounds: bounds.clone(),
    savedCameraPosition: savedCamera.position.clone(),
    domElement: deps.renderer?.domElement ?? null,
  });

  deps.controls.enabled = false;
  deps.controls.minDistance = 0.05;
  deps.controls.maxDistance = 120;

  const session: VegaFieldDemoSession = {
    env,
    overlays,
    frame,
    pivotRoot,
    presentation,
    cinematicCamera,
    propellerEffects,
    savedFrame,
    savedCamera,
    savedControls,
    savedPreview,
    savedTilt,
    savedTiltSweep,
    tiltOverridden: false,
    lastPreviewExpanded: false,
    restoreAtmosphere: () => undefined,
  };

  if (options.openPreviewMode) {
    deps.preview.open(options.openPreviewMode, previewAnchor);
  }
  if (options.initialTilt !== null && options.initialTilt !== undefined) {
    deps.setCameraTilt?.(options.initialTilt);
    session.tiltOverridden = true;
  }
  options.onSessionCreated?.({ env, overlays, presentation });
  return session;
}

export function captureVegaFieldSessionAtmosphere(
  session: VegaFieldDemoSession,
  deps: VegaFieldDemoDependencies,
): void {
  session.restoreAtmosphere = session.env.applySceneAtmosphere(deps.scene, deps.grid);
}

export interface VegaFieldSessionSampleFrame {
  sample: VegaFieldPresentationSample;
  propellerElapsed: number;
  cameraElapsed: number;
  stage: VegaFieldStageId;
  stageProgress: number;
  delta: number;
  snap: boolean;
  completed: boolean;
}

export function applyVegaFieldSessionSample(
  session: VegaFieldDemoSession,
  deps: VegaFieldDemoDependencies,
  frame: VegaFieldSessionSampleFrame,
): {
  position: THREE.Vector3;
  cameraState: VegaFieldCinematicCameraState;
} {
  const { sample } = frame;
  const position = sample.position;
  session.pivotRoot.position.copy(position);
  session.pivotRoot.rotation.set(sample.pitch, sample.yaw, sample.roll, 'XYZ');
  session.pivotRoot.updateMatrixWorld(true);
  session.propellerEffects.update(frame.propellerElapsed);
  session.cinematicCamera.update({
    elapsed: frame.cameraElapsed,
    dronePosition: position,
    droneYaw: sample.yaw,
    stage: frame.stage,
    stageProgress: frame.stageProgress,
    completed: frame.completed,
    transitionFlash: sample.transitionFlash,
    delta: frame.delta,
    snap: frame.snap,
  });
  const cameraState = session.cinematicCamera.getState();
  deps.controls.target.copy(cameraState.target);
  if (frame.snap) deps.controls.update();
  session.lastPreviewExpanded = deps.preview.isExpanded;
  return { position, cameraState };
}

export function restoreVegaFieldDemoSession(
  session: VegaFieldDemoSession,
  deps: VegaFieldDemoDependencies,
  onDispose?: () => void,
): void {
  deps.preview.setSmoothMotion?.(false);
  session.restoreAtmosphere();
  restorePreviewSnapshot(deps.preview, session.savedPreview);
  session.cinematicCamera.dispose();
  session.propellerEffects.dispose();

  deps.camera.position.copy(session.savedCamera.position);
  deps.camera.quaternion.copy(session.savedCamera.quaternion);
  deps.camera.fov = session.savedCamera.fov;
  deps.camera.near = session.savedCamera.near;
  deps.camera.far = session.savedCamera.far;
  deps.camera.updateProjectionMatrix();
  deps.controls.target.copy(session.savedControls.target);
  deps.controls.enabled = session.savedControls.enabled;
  deps.controls.minDistance = session.savedControls.minDistance;
  deps.controls.maxDistance = session.savedControls.maxDistance;
  deps.controls.update();

  const originalParent = session.savedFrame.parent ?? deps.scene;
  originalParent.attach(session.frame);
  session.frame.position.copy(session.savedFrame.position);
  session.frame.quaternion.copy(session.savedFrame.quaternion);
  session.frame.scale.copy(session.savedFrame.scale);
  session.frame.updateMatrixWorld(true);
  session.pivotRoot.removeFromParent();
  deps.setCameraTilt?.(session.savedTilt, { immediate: true });
  if (session.savedTiltSweep) deps.setCameraTiltSweep?.(true);

  onDispose?.();
  session.overlays.dispose();
  session.env.dispose();
}
