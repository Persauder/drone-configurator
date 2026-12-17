import * as THREE from 'three';
import {
  VEGA_FIELD_DEMO_DURATION,
  VEGA_FIELD_FLIGHT_SEGMENTS,
  VEGA_FIELD_LANDING_POINT,
  VEGA_FIELD_LANDING_TOUCHDOWN_TIME,
  VEGA_FIELD_OBSERVATION_POINT,
  VEGA_FIELD_OVERVIEW_ENTRY_SECONDS,
  VEGA_FIELD_SEGMENT_TRANSITION_SECONDS,
  getVegaFieldStage,
} from './vegaFieldDemoData';

/**
 * Pre-authored cinematic presentation animation for the VEGA agricultural demo.
 * This is artistic keyframe/curve choreography, not an aerodynamic solver,
 * flight controller or operational navigation system.
 *
 * The enlarged 85 m square field is presented through representative
 * low-speed cinematic flight passes joined by brief transition fades, so
 * normal flight speed is not multiplied by the sixfold field enlargement.
 */
export interface VegaFieldPresentationOptions {
  groundY: number;
  /** Configured VEGA body centre at its initial resting position. */
  startCenter: THREE.Vector3;
}

export interface VegaFieldPresentationSample {
  position: THREE.Vector3;
  yaw: number;
  pitch: number;
  roll: number;
  speed: number;
  routeProgress: number;
  coverageProgress: number;
  landed: boolean;
  touchdownTime: number;
  /** 0..1 brief cinematic fade between flight segments. */
  transitionFlash: number;
  inTransition: boolean;
  segmentIndex: number;
}

interface SegmentPath {
  curve: THREE.CatmullRomCurve3;
  duration: number;
}

interface TimelinePhase {
  kind: 'transition' | 'segment';
  start: number;
  end: number;
  segmentIndex?: number;
  fromSegment?: number;
  toSegment?: number;
  fromObservation?: boolean;
}

const STAGE_TAKEOFF_END = 4.2;
const STAGE_ROUTE_END = 13.5;
const SEGMENT_RAMP = 0.14;
const ROUTE_ALTITUDE = 5.05;

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
}

function smootherStep(value: number): number {
  const t = clamp01(value);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function easeOutCubic(value: number): number {
  return 1 - (1 - clamp01(value)) ** 3;
}

/** Smooth trapezoidal velocity profile with acceleration, cruise and deceleration. */
function trapezoidProgress(time: number, duration: number, rampFraction = 0.16): number {
  const u = clamp01(time / Math.max(0.001, duration));
  const f = Math.max(0.02, Math.min(0.45, rampFraction));
  if (u < f) return (0.5 * u * u) / (f * (1 - f));
  if (u > 1 - f) return 1 - (0.5 * (1 - u) * (1 - u)) / (f * (1 - f));
  return (u - 0.5 * f) / (1 - f);
}

function wrapAngle(angle: number): number {
  let value = angle;
  while (value > Math.PI) value -= Math.PI * 2;
  while (value < -Math.PI) value += Math.PI * 2;
  return value;
}

function lerpAngle(a: number, b: number, t: number): number {
  return a + wrapAngle(b - a) * t;
}

export function createVegaFieldPresentationAnimation(
  options: VegaFieldPresentationOptions,
): { sample(elapsed: number): VegaFieldPresentationSample } {
  const { groundY, startCenter } = options;
  const observation = new THREE.Vector3(
    startCenter.x + VEGA_FIELD_OBSERVATION_POINT.x,
    groundY + VEGA_FIELD_OBSERVATION_POINT.altitude,
    startCenter.z + VEGA_FIELD_OBSERVATION_POINT.z,
  );
  const routeAltitude = groundY + ROUTE_ALTITUDE;
  const segmentPaths: SegmentPath[] = VEGA_FIELD_FLIGHT_SEGMENTS.map((segment) => ({
    curve: new THREE.CatmullRomCurve3(
      segment.waypoints.map(([x, z]) => new THREE.Vector3(x, 0, z)),
      false,
      'centripetal',
      0.5,
    ),
    duration: segment.duration,
  }));

  const phases: TimelinePhase[] = [];
  let cursor = STAGE_ROUTE_END;
  phases.push({
    kind: 'transition',
    start: cursor,
    end: cursor + VEGA_FIELD_OVERVIEW_ENTRY_SECONDS,
    fromObservation: true,
    toSegment: 0,
  });
  cursor += VEGA_FIELD_OVERVIEW_ENTRY_SECONDS;
  segmentPaths.forEach((segment, index) => {
    phases.push({
      kind: 'segment',
      start: cursor,
      end: cursor + segment.duration,
      segmentIndex: index,
    });
    cursor += segment.duration;
    if (index < segmentPaths.length - 1) {
      phases.push({
        kind: 'transition',
        start: cursor,
        end: cursor + VEGA_FIELD_SEGMENT_TRANSITION_SECONDS,
        fromSegment: index,
        toSegment: index + 1,
      });
      cursor += VEGA_FIELD_SEGMENT_TRANSITION_SECONDS;
    }
  });
  const transitionBoundaries: number[] = [];
  phases.forEach((phase) => {
    if (phase.kind === 'transition') {
      transitionBoundaries.push(phase.start, phase.end);
    }
  });
  const transitionProximityMask = (elapsed: number): number => {
    let nearest = Infinity;
    for (const boundary of transitionBoundaries) {
      nearest = Math.min(nearest, Math.abs(elapsed - boundary));
    }
    return smootherStep(clamp01(nearest / 0.16));
  };
  const overviewEnd = cursor;
  const landingStart = overviewEnd;
  const landingDuration = VEGA_FIELD_LANDING_TOUCHDOWN_TIME - landingStart;
  const overviewDuration = overviewEnd - STAGE_ROUTE_END;

  const landingX = startCenter.x + VEGA_FIELD_LANDING_POINT.x;
  const landingZ = startCenter.z + VEGA_FIELD_LANDING_POINT.z;
  const landingRestY = startCenter.y;
  const landingPoint = new THREE.Vector3(landingX, landingRestY, landingZ);
  const lastSegmentIndex = segmentPaths.length - 1;
  const lastPath = segmentPaths[lastSegmentIndex];
  const lastEnd = lastPath.curve.getPointAt(1);
  const lastTangent = lastPath.curve.getTangentAt(1);
  const lastEndHeading = Math.atan2(lastTangent.x, lastTangent.z);
  const landingHeading = 0;
  const lastEndPosition = new THREE.Vector3(lastEnd.x, routeAltitude, lastEnd.z);
  const landingHorizontal = Math.hypot(landingX - lastEnd.x, landingZ - lastEnd.z);
  const lastForward = new THREE.Vector3(lastTangent.x, 0, lastTangent.z).normalize();
  const landingCurve = new THREE.CubicBezierCurve3(
    lastEndPosition.clone(),
    lastEndPosition.clone()
      .addScaledVector(lastForward, landingHorizontal * 0.26)
      .add(new THREE.Vector3(0, 0.18, 0)),
    landingPoint.clone()
      .add(new THREE.Vector3(0, 2.05, -landingHorizontal * 0.36)),
    landingPoint.clone(),
  );

  const segmentPosition = (index: number, progress: number): THREE.Vector3 => {
    const path = segmentPaths[index];
    const point = path.curve.getPointAt(clamp01(progress));
    return new THREE.Vector3(point.x, routeAltitude, point.z);
  };

  const segmentYaw = (index: number, progress: number): number => {
    const tangent = segmentPaths[index].curve.getTangentAt(clamp01(progress));
    if (Math.hypot(tangent.x, tangent.z) < 1e-5) return 0;
    return Math.atan2(tangent.x, tangent.z);
  };

  const findPhase = (elapsed: number): TimelinePhase | undefined => {
    if (elapsed < STAGE_ROUTE_END || elapsed >= overviewEnd) return undefined;
    return phases.find((phase) => elapsed >= phase.start && elapsed < phase.end)
      ?? phases[phases.length - 1];
  };

  const transitionStateAt = (
    elapsed: number,
  ): { flash: number; inTransition: boolean } => {
    const phase = findPhase(elapsed);
    if (!phase || phase.kind !== 'transition') {
      return { flash: 0, inTransition: false };
    }
    const local = clamp01((elapsed - phase.start) / Math.max(0.001, phase.end - phase.start));
    const flash = Math.pow(Math.sin(Math.PI * local), 1.15);
    return { flash, inTransition: true };
  };

  const positionAt = (elapsedInput: number): THREE.Vector3 => {
    const elapsed = Math.max(0, Math.min(VEGA_FIELD_DEMO_DURATION, elapsedInput));
    if (elapsed < STAGE_TAKEOFF_END) {
      const t = elapsed / STAGE_TAKEOFF_END;
      const lift = easeOutCubic(t);
      const horizontal = smootherStep(t);
      return new THREE.Vector3(
        THREE.MathUtils.lerp(startCenter.x, observation.x, horizontal),
        THREE.MathUtils.lerp(startCenter.y, observation.y, lift),
        THREE.MathUtils.lerp(startCenter.z, observation.z, horizontal),
      );
    }
    if (elapsed < STAGE_ROUTE_END) {
      const local = elapsed - STAGE_TAKEOFF_END;
      return new THREE.Vector3(
        observation.x,
        observation.y + Math.sin(local * 1.7) * 0.022,
        observation.z,
      );
    }
    if (elapsed < overviewEnd) {
      const phase = findPhase(elapsed);
      if (phase) {
        if (phase.kind === 'segment' && phase.segmentIndex !== undefined) {
          const progress = trapezoidProgress(
            elapsed - phase.start,
            phase.end - phase.start,
            SEGMENT_RAMP,
          );
          const base = segmentPosition(phase.segmentIndex, progress);
          base.y += Math.sin(elapsed * 1.2) * 0.018;
          return base;
        }
        const local = clamp01((elapsed - phase.start) / Math.max(0.001, phase.end - phase.start));
        const eased = smootherStep(local);
        const from = phase.fromObservation
          ? observation.clone()
          : segmentPosition(phase.fromSegment ?? 0, 1);
        const to = segmentPosition(phase.toSegment ?? 0, 0);
        return from.lerp(to, eased);
      }
    }
    if (elapsed < VEGA_FIELD_LANDING_TOUCHDOWN_TIME) {
      const u = smootherStep((elapsed - landingStart) / landingDuration);
      return landingCurve.getPoint(u);
    }
    return landingPoint.clone();
  };

  const yawAt = (elapsedInput: number): number => {
    const elapsed = Math.max(0, Math.min(VEGA_FIELD_DEMO_DURATION, elapsedInput));
    if (elapsed <= STAGE_ROUTE_END) return 0;
    if (elapsed < overviewEnd) {
      const phase = findPhase(elapsed);
      if (phase) {
        if (phase.kind === 'segment' && phase.segmentIndex !== undefined) {
          const progress = trapezoidProgress(
            elapsed - phase.start,
            phase.end - phase.start,
            SEGMENT_RAMP,
          );
          return segmentYaw(phase.segmentIndex, progress);
        }
        const local = clamp01((elapsed - phase.start) / Math.max(0.001, phase.end - phase.start));
        const eased = smootherStep(local);
        const from = phase.fromObservation ? 0 : segmentYaw(phase.fromSegment ?? 0, 1);
        const to = segmentYaw(phase.toSegment ?? 0, 0);
        return lerpAngle(from, to, eased);
      }
    }
    if (elapsed < VEGA_FIELD_LANDING_TOUCHDOWN_TIME) {
      const u = smootherStep((elapsed - landingStart) / landingDuration);
      return lerpAngle(lastEndHeading, landingHeading, u);
    }
    return landingHeading;
  };

  const coverageProgressAt = (elapsed: number): number => {
    if (elapsed <= STAGE_ROUTE_END) return 0;
    if (elapsed >= overviewEnd) return 1;
    return trapezoidProgress(elapsed - STAGE_ROUTE_END, overviewDuration, 0.12);
  };

  const sample = (elapsedInput: number): VegaFieldPresentationSample => {
    const elapsed = Math.max(0, Math.min(VEGA_FIELD_DEMO_DURATION, elapsedInput));
    const position = positionAt(elapsed);
    const yaw = yawAt(elapsed);
    const transition = transitionStateAt(elapsed);
    const h = 0.035;
    const before = positionAt(Math.max(0, elapsed - h));
    const after = positionAt(Math.min(VEGA_FIELD_DEMO_DURATION, elapsed + h));
    const span = Math.max(1e-4, Math.min(VEGA_FIELD_DEMO_DURATION, elapsed + h)
      - Math.max(0, elapsed - h));
    const velocity = after.clone().sub(before).divideScalar(span);
    const secondBefore = positionAt(Math.max(0, elapsed - h * 2));
    const secondAfter = positionAt(Math.min(VEGA_FIELD_DEMO_DURATION, elapsed + h * 2));
    const acceleration = secondAfter.clone().add(secondBefore)
      .sub(position.clone().multiplyScalar(2))
      .divideScalar(Math.max(1e-4, h * h * 2));
    const previousYaw = yawAt(Math.max(0, elapsed - h));
    const nextYaw = yawAt(Math.min(VEGA_FIELD_DEMO_DURATION, elapsed + h));
    const yawRate = wrapAngle(nextYaw - previousYaw) / span;
    const forward = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    const horizontalSpeed = Math.hypot(velocity.x, velocity.z);
    const accelerationForward = acceleration.dot(forward);
    const motionEnvelope = smootherStep(elapsed / 0.35)
      * (1 - smootherStep((elapsed - (VEGA_FIELD_DEMO_DURATION - 0.25)) / 0.25));
    const airborne = 1 - smootherStep((elapsed - (VEGA_FIELD_LANDING_TOUCHDOWN_TIME - 0.45)) / 0.45);
    const breathing = elapsed < STAGE_ROUTE_END ? 0.007 : 0.0025;
    const attitudeScale = motionEnvelope
      * airborne
      * (1 - transition.flash)
      * transitionProximityMask(elapsed);
    let pitch = THREE.MathUtils.clamp(
      accelerationForward * 0.052 + horizontalSpeed * 0.024,
      -0.2,
      0.22,
    );
    pitch += Math.sin(elapsed * 1.25) * breathing;
    let roll = THREE.MathUtils.clamp(
      -yawRate * 0.34 * Math.min(1, horizontalSpeed / 2.2),
      -0.28,
      0.28,
    );
    roll += Math.sin(elapsed * 0.9 + 0.7) * breathing * 0.8;
    pitch *= attitudeScale;
    roll *= attitudeScale;
    const phase = findPhase(elapsed);
    const stage = getVegaFieldStage(elapsed).stage;
    const coverageProgress = stage.id === 'completion'
      ? 1
      : stage.id === 'overview'
        ? coverageProgressAt(elapsed)
        : 0;
    return {
      position,
      yaw,
      pitch,
      roll,
      speed: Math.hypot(velocity.x, velocity.y, velocity.z),
      routeProgress: coverageProgressAt(elapsed),
      coverageProgress,
      landed: elapsed >= VEGA_FIELD_LANDING_TOUCHDOWN_TIME,
      touchdownTime: VEGA_FIELD_LANDING_TOUCHDOWN_TIME,
      transitionFlash: transition.flash,
      inTransition: transition.inTransition,
      segmentIndex: phase?.kind === 'segment' && phase.segmentIndex !== undefined
        ? phase.segmentIndex
        : (elapsed >= overviewEnd ? lastSegmentIndex : -1),
    };
  };

  return { sample };
}
