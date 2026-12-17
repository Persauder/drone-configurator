import * as THREE from 'three';
import type { VegaFieldStageId } from './vegaFieldDemoData';

/**
 * Cinematic third-person presentation camera for the VEGA agricultural demo.
 *
 * The camera keeps the configured drone and all of its propellers inside a
 * safe rear three-quarter framing, adapts its fit distance to the current
 * frame bounds and viewport aspect, and smoothly follows the scripted flight.
 * Pointer drag orbits and wheel zooms are supported directly on the viewer
 * canvas while OrbitControls remains disabled for the demo session.
 */
export interface VegaFieldCinematicCameraOptions {
  camera: THREE.PerspectiveCamera;
  groundY: number;
  fieldCenter: THREE.Vector3;
  /** World-space bounding box of the configured frame at the demo origin. */
  droneBounds: THREE.Box3;
  /** Viewer camera position before the demo started (for a smooth intro). */
  savedCameraPosition?: THREE.Vector3;
  domElement?: HTMLElement | null;
}

export interface VegaFieldCinematicCameraFrame {
  elapsed: number;
  dronePosition: THREE.Vector3;
  droneYaw: number;
  stage: VegaFieldStageId;
  stageProgress: number;
  completed: boolean;
  delta: number;
  /** Optional 0..1 fade transition between scripted presentation passes. */
  transitionFlash?: number;
  snap?: boolean;
}

export interface VegaFieldCinematicCameraState {
  position: THREE.Vector3;
  target: THREE.Vector3;
  distance: number;
  fitDistance: number;
  azimuth: number;
  elevation: number;
  userAzimuth: number;
  userElevation: number;
  userZoom: number;
}

export interface VegaFieldCinematicCamera {
  update(frame: VegaFieldCinematicCameraFrame): void;
  getState(): VegaFieldCinematicCameraState;
  orbitBy(azimuthDelta: number, elevationDelta: number): void;
  zoomBy(factor: number): void;
  resetUserView(): void;
  dispose(): void;
}

interface CameraProfileKeyframe {
  time: number;
  fitScale: number;
  minDistance: number;
  azimuth: number;
  elevation: number;
  targetBlend: number;
}

const CAMERA_FOV = 48;
const CAMERA_NEAR = 0.1;
const CAMERA_FAR = 1200;
const MIN_DRONE_RADIUS = 0.35;

// Rear three-quarter framing profiles. Normal-flight follow distances stay in
// the original object-scale range (adaptive fit of the configured drone); only
// the initial establishing shot and final completion overview open out far
// enough to reveal the entire 85 m square field.
const PROFILE_KEYFRAMES: readonly CameraProfileKeyframe[] = Object.freeze([
  { time: 0, fitScale: 1.18, minDistance: 102, azimuth: 0.50, elevation: 0.50, targetBlend: 0.32 },
  { time: 1.1, fitScale: 1.18, minDistance: 102, azimuth: 0.50, elevation: 0.50, targetBlend: 0.32 },
  { time: 3.6, fitScale: 1.18, minDistance: 0, azimuth: 0.56, elevation: 0.40, targetBlend: 0 },
  { time: 4.2, fitScale: 1.22, minDistance: 0, azimuth: 0.60, elevation: 0.43, targetBlend: 0 },
  { time: 10.5, fitScale: 1.30, minDistance: 0, azimuth: 0.66, elevation: 0.46, targetBlend: 0 },
  { time: 13.5, fitScale: 1.38, minDistance: 0, azimuth: 0.70, elevation: 0.48, targetBlend: 0 },
  { time: 30, fitScale: 1.44, minDistance: 0, azimuth: 0.68, elevation: 0.50, targetBlend: 0 },
  { time: 31.2, fitScale: 1.70, minDistance: 30, azimuth: 0.78, elevation: 0.48, targetBlend: 0.30 },
  { time: 32.6, fitScale: 2.00, minDistance: 72, azimuth: 0.90, elevation: 0.46, targetBlend: 0.46 },
  { time: 34.0, fitScale: 2.12, minDistance: 112, azimuth: 1.00, elevation: 0.445, targetBlend: 0.54 },
  { time: 35.2, fitScale: 2.15, minDistance: 132, azimuth: 1.05, elevation: 0.44, targetBlend: 0.58 },
  { time: 36, fitScale: 2.15, minDistance: 138, azimuth: 1.05, elevation: 0.44, targetBlend: 0.58 },
]);

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function wrapAngle(angle: number): number {
  let value = angle;
  while (value > Math.PI) value -= Math.PI * 2;
  while (value < -Math.PI) value += Math.PI * 2;
  return value;
}

function damp(current: number, target: number, lambda: number, delta: number): number {
  if (!Number.isFinite(delta) || delta <= 0) return current;
  const alpha = 1 - Math.exp(-lambda * delta);
  return current + (target - current) * alpha;
}

function sampleProfile(elapsed: number): Omit<CameraProfileKeyframe, 'time'> {
  const frames = PROFILE_KEYFRAMES;
  const clamped = clamp(elapsed, frames[0].time, frames[frames.length - 1].time);
  if (clamped <= frames[0].time) return { ...frames[0] };
  if (clamped >= frames[frames.length - 1].time) {
    const last = frames[frames.length - 1];
    return {
      fitScale: last.fitScale,
      minDistance: last.minDistance,
      azimuth: last.azimuth,
      elevation: last.elevation,
      targetBlend: last.targetBlend,
    };
  }
  let index = 0;
  while (index < frames.length - 2 && clamped > frames[index + 1].time) index += 1;
  const a = frames[index];
  const b = frames[index + 1];
  const duration = Math.max(0.001, b.time - a.time);
  const u = clamp((clamped - a.time) / duration, 0, 1);
  // Smooth per-segment easing avoids profile overshoot while the camera's
  // damped distance/angle response keeps motion continuous.
  const eased = u * u * (3 - 2 * u);
  const interpolate = (key: 'fitScale' | 'minDistance' | 'azimuth' | 'elevation' | 'targetBlend'): number =>
    a[key] + (b[key] - a[key]) * eased;
  return {
    fitScale: Math.max(0.5, interpolate('fitScale')),
    minDistance: Math.max(0, interpolate('minDistance')),
    azimuth: interpolate('azimuth'),
    elevation: interpolate('elevation'),
    targetBlend: clamp(interpolate('targetBlend'), 0, 0.85),
  };
}

export function createVegaFieldCinematicCamera(
  options: VegaFieldCinematicCameraOptions,
): VegaFieldCinematicCamera {
  const { camera, groundY, fieldCenter, droneBounds } = options;
  const boxSize = droneBounds.getSize(new THREE.Vector3());
  const boundingRadius = 0.5 * Math.hypot(boxSize.x, boxSize.y, boxSize.z);
  const droneRadius = Math.max(MIN_DRONE_RADIUS, boundingRadius);

  camera.fov = CAMERA_FOV;
  camera.near = CAMERA_NEAR;
  camera.far = CAMERA_FAR;
  camera.updateProjectionMatrix();

  let userAzimuth = 0;
  let userElevation = 0;
  let userZoom = 1;

  const initialDroneCenter = droneBounds.getCenter(new THREE.Vector3());
  const initialProfile = sampleProfile(0);
  let fitDistance = computeFitDistance();
  let currentTarget = initialDroneCenter.clone();
  let currentDistance = Math.max(fitDistance * initialProfile.fitScale, initialProfile.minDistance);
  let currentTheta = Math.PI - initialProfile.azimuth;
  let currentElevation = initialProfile.elevation;

  function computeFitDistance(): number {
    const aspect = Math.max(0.2, camera.aspect || 1);
    const verticalFov = THREE.MathUtils.degToRad(camera.fov);
    const horizontalFov = 2 * Math.atan(Math.tan(verticalFov / 2) * aspect);
    const limitingFov = Math.min(verticalFov, horizontalFov);
    return (droneRadius / Math.max(0.05, Math.sin(limitingFov / 2))) * 1.12;
  }

  function applySavedCameraIntro(): void {
    if (!options.savedCameraPosition) return;
    const offset = options.savedCameraPosition.clone().sub(initialDroneCenter);
    const length = offset.length();
    if (!Number.isFinite(length) || length < 1e-4) return;
    const horizontal = Math.hypot(offset.x, offset.z);
    const theta = horizontal > 1e-4 ? Math.atan2(offset.x, offset.z) : currentTheta;
    const elevation = clamp(Math.asin(clamp(offset.y / length, -1, 1)), 0.12, 1.15);
    currentTheta = theta;
    currentElevation = elevation;
    currentDistance = clamp(length, fitDistance * 1.05, Math.max(160, fitDistance * 4));
    currentTarget.copy(initialDroneCenter);
  }

  applySavedCameraIntro();

  const pointerState = {
    dragging: false,
    pointerId: -1,
    lastX: 0,
    lastY: 0,
  };
  const domElement = options.domElement ?? null;
  const previousTouchAction = domElement?.style.touchAction;

  const onPointerDown = (event: PointerEvent): void => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    pointerState.dragging = true;
    pointerState.pointerId = event.pointerId;
    pointerState.lastX = event.clientX;
    pointerState.lastY = event.clientY;
    try {
      domElement?.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture may be unavailable in embedded/synthetic contexts.
    }
  };
  const onPointerMove = (event: PointerEvent): void => {
    if (!pointerState.dragging || event.pointerId !== pointerState.pointerId) return;
    const dx = event.clientX - pointerState.lastX;
    const dy = event.clientY - pointerState.lastY;
    pointerState.lastX = event.clientX;
    pointerState.lastY = event.clientY;
    orbitBy(-dx * 0.006, -dy * 0.004);
    event.preventDefault();
  };
  const endPointer = (event: PointerEvent): void => {
    if (event.pointerId !== pointerState.pointerId) return;
    pointerState.dragging = false;
    pointerState.pointerId = -1;
    try {
      domElement?.releasePointerCapture(event.pointerId);
    } catch {
      // Ignore if capture was never acquired.
    }
  };
  const onWheel = (event: WheelEvent): void => {
    zoomBy(Math.exp(clamp(event.deltaY, -320, 320) * 0.001));
    event.preventDefault();
  };

  if (domElement) {
    domElement.style.touchAction = 'none';
    domElement.addEventListener('pointerdown', onPointerDown);
    domElement.addEventListener('pointermove', onPointerMove);
    domElement.addEventListener('pointerup', endPointer);
    domElement.addEventListener('pointercancel', endPointer);
    domElement.addEventListener('wheel', onWheel, { passive: false });
  }

  function orbitBy(azimuthDelta: number, elevationDelta: number): void {
    if (!Number.isFinite(azimuthDelta) || !Number.isFinite(elevationDelta)) return;
    userAzimuth = wrapAngle(userAzimuth + azimuthDelta);
    userElevation = clamp(userElevation + elevationDelta, -0.28, 0.68);
  }

  function zoomBy(factor: number): void {
    if (!Number.isFinite(factor) || factor <= 0) return;
    userZoom = clamp(userZoom * factor, 0.84, 2.35);
  }

  function resetUserView(): void {
    userAzimuth = 0;
    userElevation = 0;
    userZoom = 1;
    pointerState.dragging = false;
  }

  const update = (frame: VegaFieldCinematicCameraFrame): void => {
    fitDistance = computeFitDistance();
    const profile = sampleProfile(frame.elapsed);
    const target = frame.dronePosition.clone().lerp(fieldCenter, profile.targetBlend);
    const targetOffset = frame.dronePosition.distanceTo(target);
    const oddFov = THREE.MathUtils.degToRad(camera.fov);
    const aspect = Math.max(0.2, camera.aspect || 1);
    const horizontalFov = 2 * Math.atan(Math.tan(oddFov / 2) * aspect);
    const limitingHalfFov = Math.min(oddFov, horizontalFov) / 2;
    const framingDistance = Math.max(
      Math.max(profile.fitScale * fitDistance, profile.minDistance),
      fitDistance + (targetOffset / Math.max(0.08, Math.tan(limitingHalfFov))) * 0.8,
    );
    const desiredTheta = frame.droneYaw + Math.PI - profile.azimuth;
    const desiredElevation = profile.elevation;

    if (frame.snap) {
      currentTarget.copy(target);
      currentDistance = framingDistance;
      currentTheta = desiredTheta;
      currentElevation = desiredElevation;
    } else {
      const delta = Math.max(0, Math.min(0.25, frame.delta));
      currentTarget.lerp(target, 1 - Math.exp(-3.0 * delta));
      currentDistance = damp(currentDistance, framingDistance, 1.85, delta);
      const thetaDelta = wrapAngle(desiredTheta - currentTheta);
      currentTheta = wrapAngle(currentTheta + thetaDelta * (1 - Math.exp(-2.15 * delta)));
      currentElevation = damp(currentElevation, desiredElevation, 2.2, delta);
    }

    if (!Number.isFinite(currentDistance)) currentDistance = framingDistance;
    // Never move closer than the fitted full-drone framing; prevents clipping
    // through drone geometry even while zooming or during fast stage changes.
    const safeMinimum = fitDistance * 1.04;
    const safeMaximum = Math.max(32, framingDistance * 1.9);
    const distance = clamp(currentDistance * userZoom, safeMinimum, safeMaximum);

    const theta = currentTheta + userAzimuth;
    const elevation = clamp(currentElevation + userElevation, 0.12, 1.25);
    const horizontalScale = Math.cos(elevation);
    const direction = new THREE.Vector3(
      Math.sin(theta) * horizontalScale,
      Math.sin(elevation),
      Math.cos(theta) * horizontalScale,
    );
    const position = target.clone().addScaledVector(direction, distance);
    const minimumCameraY = groundY + 0.35;
    if (position.y < minimumCameraY) position.y = minimumCameraY;

    camera.position.copy(position);
    camera.lookAt(target);
    camera.updateMatrixWorld(true);
    currentTarget.copy(target);
  };

  const getState = (): VegaFieldCinematicCameraState => ({
    position: camera.position.clone(),
    target: currentTarget.clone(),
    distance: camera.position.distanceTo(currentTarget),
    fitDistance: computeFitDistance(),
    azimuth: currentTheta + userAzimuth,
    elevation: clamp(currentElevation + userElevation, 0.12, 1.25),
    userAzimuth,
    userElevation,
    userZoom,
  });

  const dispose = (): void => {
    if (domElement) {
      domElement.removeEventListener('pointerdown', onPointerDown);
      domElement.removeEventListener('pointermove', onPointerMove);
      domElement.removeEventListener('pointerup', endPointer);
      domElement.removeEventListener('pointercancel', endPointer);
      domElement.removeEventListener('wheel', onWheel);
      if (previousTouchAction !== undefined) {
        domElement.style.touchAction = previousTouchAction;
      }
    }
    pointerState.dragging = false;
  };

  return {
    update,
    getState,
    orbitBy,
    zoomBy,
    resetUserView,
    dispose,
  };
}
