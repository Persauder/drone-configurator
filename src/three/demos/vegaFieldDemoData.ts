import { CatmullRomCurve3, Vector3 } from 'three';

/**
 * Pre-authored data for the educational VEGA agricultural RGB field demo.
 *
 * All field boundaries, coverage routes, flight segments and presentation
 * paths are illustrative project-authored geometry. The demo does not perform
 * real computer-vision inference, autonomous navigation or flight planning.
 */

/** Original openly licensed aerial photo used as source for derived field textures. */
export const VEGA_FIELD_AERIAL_TEXTURE =
  '/models/demos/agriculture/vega_field_aerial.jpg';
/** Unique 4096x4096 crop-row texture mapped 1:1 over the 85 x 85 m selected field. */
export const VEGA_FIELD_CROP_ROW_TEXTURE =
  '/models/demos/agriculture/textures/vega_field_crop_rows_4k.jpg';
/** Compact repeatable crop-row tile for neighboring agricultural parcels. */
export const VEGA_FIELD_NEIGHBOR_CROP_TEXTURE =
  '/models/demos/agriculture/textures/vega_neighbor_crop_rows_1k.jpg';

/**
 * Enlarged square selected field: 85 m x 85 m (about 6x the previous 14.2 m
 * bounding longest side), surrounded by expanded terrain, neighboring fields,
 * distant vegetation and a 1900 m terrain / sky horizon.
 */
export const VEGA_FIELD_ENVIRONMENT_LAYOUT = Object.freeze({
  fieldMinX: -42,
  fieldMaxX: 43,
  fieldMinZ: 6.4,
  fieldMaxZ: 91.4,
  fieldSide: 85,
  /** Expanded rolling terrain footprint in metres. */
  width: 1900,
  depth: 1900,
  centerZ: 48.9,
  /** Scene ground plane height used by the configurator workshop. */
  groundY: -0.51,
});

/** Selected VEGA field polygon (square, 1:1) in environment/world XZ metres. */
export const VEGA_FIELD_BOUNDARY: readonly (readonly [number, number])[] = Object.freeze([
  [-42, 6.4],
  [43, 6.4],
  [43, 91.4],
  [-42, 91.4],
]);

export type VegaFieldNeighborKind = 'crop' | 'meadow' | 'stubble';

export interface VegaFieldNeighborField {
  readonly id: string;
  readonly bounds: readonly [number, number, number, number];
  readonly kind: VegaFieldNeighborKind;
  /** Rotate crop rows 90 degrees relative to the selected field rows. */
  readonly rotateRows: boolean;
  readonly tint: number;
}

/** Neighboring agricultural areas arranged around the enlarged square field. */
export const VEGA_FIELD_NEIGHBOR_FIELDS: readonly VegaFieldNeighborField[] = Object.freeze([
  { id: 'west-crop', bounds: [-145, -52, 10, 49], kind: 'crop', rotateRows: false, tint: 0xeaf1df },
  { id: 'west-meadow', bounds: [-152, -52, 53, 90], kind: 'meadow', rotateRows: false, tint: 0xa8c47e },
  { id: 'west-stubble', bounds: [-148, -52, -60, -2], kind: 'stubble', rotateRows: true, tint: 0xd7c79a },
  { id: 'east-stubble', bounds: [52, 150, 10, 54], kind: 'stubble', rotateRows: false, tint: 0xd2c193 },
  { id: 'east-crop', bounds: [52, 145, 58, 91], kind: 'crop', rotateRows: true, tint: 0xd8e7cb },
  { id: 'east-meadow', bounds: [52, 148, -55, -2], kind: 'meadow', rotateRows: false, tint: 0x9fbe78 },
  { id: 'north-crop', bounds: [-38, 40, 101, 182], kind: 'crop', rotateRows: true, tint: 0xeef4e6 },
  { id: 'north-meadow', bounds: [-140, -46, 100, 180], kind: 'meadow', rotateRows: false, tint: 0xaac882 },
  { id: 'north-stubble', bounds: [46, 140, 100, 178], kind: 'stubble', rotateRows: true, tint: 0xdccfa5 },
  { id: 'south-meadow', bounds: [-140, -46, -75, -3], kind: 'meadow', rotateRows: false, tint: 0xa4c27c },
  { id: 'south-crop', bounds: [-38, 40, -70, -3], kind: 'crop', rotateRows: false, tint: 0xdfead2 },
  { id: 'south-stubble', bounds: [46, 140, -55, -2], kind: 'stubble', rotateRows: true, tint: 0xd9caa0 },
  { id: 'far-west-crop', bounds: [-360, -170, -40, 140], kind: 'crop', rotateRows: true, tint: 0xdbe8ce },
  { id: 'far-east-crop', bounds: [170, 370, -30, 150], kind: 'crop', rotateRows: false, tint: 0xecf3e4 },
  { id: 'far-north-meadow', bounds: [-180, 180, 200, 350], kind: 'meadow', rotateRows: false, tint: 0xa9c682 },
  { id: 'far-south-stubble', bounds: [-200, 180, -240, -110], kind: 'stubble', rotateRows: false, tint: 0xd6c79b },
]);

export const VEGA_FIELD_NEIGHBOR_PARCELS: readonly (readonly (readonly [number, number])[])[] =
  Object.freeze(VEGA_FIELD_NEIGHBOR_FIELDS.map((field) => {
    const [x0, x1, z0, z1] = field.bounds;
    return Object.freeze([
      Object.freeze([x0, z0] as const),
      Object.freeze([x1, z0] as const),
      Object.freeze([x1, z1] as const),
      Object.freeze([x0, z1] as const),
    ]);
  }));

const COVERAGE_LANE_XS = [-36.9, -28.7, -20.5, -12.3, -4.1, 4.1, 12.3, 20.5, 28.7, 36.9] as const;
const COVERAGE_LANE_Z_LOW = 16;
const COVERAGE_LANE_Z_HIGH = 82;

function buildCoverageRoute(): [number, number][] {
  const points: [number, number][] = [];
  COVERAGE_LANE_XS.forEach((x, laneIndex) => {
    const northbound = laneIndex % 2 === 0;
    const zStart = northbound ? COVERAGE_LANE_Z_LOW : COVERAGE_LANE_Z_HIGH;
    const zEnd = northbound ? COVERAGE_LANE_Z_HIGH : COVERAGE_LANE_Z_LOW;
    points.push([x, zStart]);
    points.push([x, (zStart + zEnd) * 0.5]);
    points.push([x, zEnd]);
    if (laneIndex < COVERAGE_LANE_XS.length - 1) {
      const nextX = COVERAGE_LANE_XS[laneIndex + 1];
      const centerX = (x + nextX) * 0.5;
      const radius = (nextX - x) * 0.5;
      const turnZ = northbound ? COVERAGE_LANE_Z_HIGH : COVERAGE_LANE_Z_LOW;
      const direction = northbound ? 1 : -1;
      for (let step = 1; step <= 4; step++) {
        const theta = Math.PI * (1 - step / 5);
        points.push([
          centerX + radius * Math.cos(theta),
          turnZ + direction * radius * Math.sin(theta),
        ]);
      }
    }
  });
  return points;
}

/** Pre-authored serpentine coverage route across the enlarged square field. */
export const VEGA_FIELD_COVERAGE_ROUTE: readonly (readonly [number, number])[] =
  Object.freeze(buildCoverageRoute().map(([x, z]) => Object.freeze([x, z] as const)));

export const VEGA_FIELD_COVERAGE_WIDTH = 8.6;
/** Cinematic transition used between pre-authored flight passes. */
export const VEGA_FIELD_SEGMENT_TRANSITION_SECONDS = 0.6;
export const VEGA_FIELD_OVERVIEW_ENTRY_SECONDS = 0.7;
/** Landing point beside the north edge of the enlarged field. */
export const VEGA_FIELD_LANDING_POINT = Object.freeze({ x: 12.3, z: 95.8 });
export const VEGA_FIELD_LANDING_TOUCHDOWN_TIME = 34.8;

export interface VegaFieldFlightSegment {
  readonly id: string;
  readonly waypoints: readonly (readonly [number, number])[];
  readonly duration: number;
}

/**
 * Representative cinematic flight passes inside the enlarged field. Each pass
 * is flown at approximately the previous demonstration's drone speed; short
 * fade transitions connect passes instead of multiplying visual speed by the
 * sixfold field enlargement.
 */
export const VEGA_FIELD_FLIGHT_SEGMENTS: readonly VegaFieldFlightSegment[] = Object.freeze([
  Object.freeze({
    id: 'south-pass',
    waypoints: Object.freeze([[-4.1, 14], [-4.3, 19], [-3.4, 24], [-4.0, 29], [-4.1, 34]] as const),
    duration: 5.0,
  }),
  Object.freeze({
    id: 'east-pass',
    waypoints: Object.freeze([[13.8, 36], [14.2, 41], [13.0, 46], [13.4, 51], [12.3, 56]] as const),
    duration: 5.0,
  }),
  Object.freeze({
    id: 'north-pass',
    waypoints: Object.freeze([[19.0, 64], [18.4, 69], [17.0, 74], [15.0, 79], [12.3, 84]] as const),
    duration: 4.6,
  }),
]);

/** 3D drone presentation path waypoints (kept for compatibility/documentation). */
export const VEGA_FIELD_DRONE_PATH: readonly (readonly [number, number, number])[] = Object.freeze([
  [-4.1, 5.0, 14],
  [12.3, 5.05, 84],
]);

export const VEGA_FIELD_OBSERVATION_POINT = Object.freeze({
  x: 0,
  altitude: 5.0,
  z: 1.2,
});

export const VEGA_FIELD_CAMERA_TILT_DEGREES = -22;

export type VegaFieldStageId =
  | 'idle'
  | 'takeoff'
  | 'observation'
  | 'recognition'
  | 'route'
  | 'overview'
  | 'completion';

export interface VegaFieldStageDefinition {
  id: Exclude<VegaFieldStageId, 'idle'>;
  index: number;
  label: string;
  shortLabel: string;
  start: number;
  end: number;
  description: string;
}

export const VEGA_FIELD_DEMO_DURATION = 36;
export const VEGA_FIELD_COMPLETION_HOLD_START = 30;

export const VEGA_FIELD_STAGES: readonly VegaFieldStageDefinition[] = Object.freeze([
  {
    id: 'takeoff',
    index: 1,
    label: 'Stage 1 / 6 — Takeoff',
    shortLabel: 'Takeoff',
    start: 0,
    end: 4.2,
    description: 'Configured VEGA lifts off with spooling propellers while the establishing view reveals the full square field.',
  },
  {
    id: 'observation',
    index: 2,
    label: 'Stage 2 / 6 — Field observation',
    shortLabel: 'Observation',
    start: 4.2,
    end: 6.5,
    description: 'VEGA hovers while the separate virtual RGB camera preview activates on the expanded crop rows ahead.',
  },
  {
    id: 'recognition',
    index: 3,
    label: 'Stage 3 / 6 — Field recognition (simulated)',
    shortLabel: 'Recognition',
    start: 6.5,
    end: 10.5,
    description: 'A simulated thin green field boundary and subtle highlight gradually appear over the enlarged field.',
  },
  {
    id: 'route',
    index: 4,
    label: 'Stage 4 / 6 — Route visualization (illustrative)',
    shortLabel: 'Route',
    start: 10.5,
    end: 13.5,
    description: 'A pre-authored serpentine coverage pattern is revealed across the enlarged square field.',
  },
  {
    id: 'overview',
    index: 5,
    label: 'Stage 5 / 6 — Field overview',
    shortLabel: 'Overview',
    start: 13.5,
    end: 30,
    description: 'VEGA flies three cinematic low-speed passes with brief transitions while visited coverage gradually highlights.',
  },
  {
    id: 'completion',
    index: 6,
    label: 'Stage 6 / 6 — Completion (simulated map)',
    shortLabel: 'Complete',
    start: 30,
    end: 36,
    description: 'VEGA lands beside the field and the final cinematic overview reveals the drone with the completed illustrative map.',
  },
]);

/** Main-viewer camera keyframes: [x, altitude above ground, z]. */
export const VEGA_FIELD_CAMERA_KEYFRAMES: readonly {
  time: number;
  position: readonly [number, number, number];
  target: readonly [number, number, number];
}[] = Object.freeze([
  { time: 0, position: [40, 45, -55], target: [0.5, 0.5, 24] },
  { time: 3.5, position: [-3.0, 6.2, 0.0], target: [0.5, 1.7, 7.5] },
  { time: 5.5, position: [-2.8, 7.0, -1.0], target: [0.5, 1.3, 9.0] },
  { time: 9.5, position: [-2.6, 7.4, -0.2], target: [0.6, 1.3, 10.5] },
  { time: 12.5, position: [-2.4, 7.6, 0.4], target: [0.6, 1.1, 12.0] },
  { time: 19.0, position: [-5.0, 7.8, 8.0], target: [-4.1, 1.0, 24.0] },
  { time: 25.5, position: [10.5, 7.8, 36.0], target: [12.3, 1.0, 52.0] },
  { time: 30.0, position: [8.0, 9.0, 60.0], target: [12.3, 1.0, 78.0] },
  { time: 36.0, position: [100, 48, 24], target: [2.5, 0.4, 72.0] },
]);

export interface VegaFieldCameraRig {
  offset: readonly [number, number, number];
  targetBlend: number;
}

interface RouteSampleInternal {
  x: number;
  z: number;
  dx: number;
  dz: number;
  heading: number;
  distance: number;
}

// Smooth centripetal spline through the pre-authored route waypoints. The
// dense arc-length samples keep the preview pan/turn and route lines smooth.
const COVERAGE_CURVE = new CatmullRomCurve3(
  VEGA_FIELD_COVERAGE_ROUTE.map(([x, z]) => new Vector3(x, 0, z)),
  false,
  'centripetal',
  0.5,
);
const SMOOTH_ROUTE_SAMPLES: readonly (readonly [number, number])[] = Object.freeze(
  COVERAGE_CURVE.getSpacedPoints(720).map((point) => Object.freeze([point.x, point.z] as const)),
);

export function getVegaFieldRouteSamples(): readonly (readonly [number, number])[] {
  return SMOOTH_ROUTE_SAMPLES;
}

const ROUTE_SEGMENTS = (() => {
  const lengths: number[] = [];
  let total = 0;
  for (let index = 1; index < SMOOTH_ROUTE_SAMPLES.length; index++) {
    const [x0, z0] = SMOOTH_ROUTE_SAMPLES[index - 1];
    const [x1, z1] = SMOOTH_ROUTE_SAMPLES[index];
    const length = Math.hypot(x1 - x0, z1 - z0);
    lengths.push(length);
    total += length;
  }
  return { lengths, total };
})();

export const VEGA_FIELD_ROUTE_LENGTH = ROUTE_SEGMENTS.total;

function routePointAtDistance(distance: number): readonly [number, number] {
  const targetDistance = Math.max(0, Math.min(ROUTE_SEGMENTS.total, distance));
  let travelled = 0;
  for (let index = 0; index < ROUTE_SEGMENTS.lengths.length; index++) {
    const length = ROUTE_SEGMENTS.lengths[index];
    if (index === ROUTE_SEGMENTS.lengths.length - 1
      || targetDistance <= travelled + length) {
      const a = SMOOTH_ROUTE_SAMPLES[index];
      const b = SMOOTH_ROUTE_SAMPLES[index + 1];
      const local = length > 1e-8 ? (targetDistance - travelled) / length : 0;
      return [
        a[0] + (b[0] - a[0]) * local,
        a[1] + (b[1] - a[1]) * local,
      ];
    }
    travelled += length;
  }
  return SMOOTH_ROUTE_SAMPLES[SMOOTH_ROUTE_SAMPLES.length - 1];
}

export function sampleVegaFieldRoute(progress: number): RouteSampleInternal {
  const clamped = Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0));
  const targetDistance = clamped * ROUTE_SEGMENTS.total;
  const [x, z] = routePointAtDistance(targetDistance);
  const window = 0.72;
  const behind = routePointAtDistance(Math.max(0, targetDistance - window));
  const ahead = routePointAtDistance(Math.min(ROUTE_SEGMENTS.total, targetDistance + window));
  let dx = ahead[0] - behind[0];
  let dz = ahead[1] - behind[1];
  const length = Math.hypot(dx, dz);
  if (length > 1e-8) {
    dx /= length;
    dz /= length;
  } else {
    dx = 0;
    dz = 1;
  }
  return {
    x,
    z,
    dx,
    dz,
    heading: Math.atan2(dx, dz),
    distance: targetDistance,
  };
}

export function getVegaFieldStage(elapsed: number): {
  stage: VegaFieldStageDefinition;
  elapsedLocal: number;
  progress: number;
} {
  const clamped = Math.max(0, Math.min(VEGA_FIELD_DEMO_DURATION, elapsed));
  const stage = VEGA_FIELD_STAGES.find((item) =>
    clamped >= item.start && (clamped < item.end || item.id === 'completion'))
    ?? VEGA_FIELD_STAGES[VEGA_FIELD_STAGES.length - 1];
  const duration = Math.max(0.001, stage.end - stage.start);
  return {
    stage,
    elapsedLocal: Math.max(0, clamped - stage.start),
    progress: Math.max(0, Math.min(1, (clamped - stage.start) / duration)),
  };
}

function smooth(value: number): number {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
}

export interface VegaFieldCameraPose {
  position: readonly [number, number, number];
  target: readonly [number, number, number];
}

export function sampleVegaFieldCameraPose(elapsed: number): VegaFieldCameraPose {
  const frames = VEGA_FIELD_CAMERA_KEYFRAMES;
  const clamped = Math.max(0, Math.min(VEGA_FIELD_DEMO_DURATION, elapsed));
  if (frames.length === 0) {
    return { position: [-4.0, 6.5, 0.0], target: [0.5, 0.9, 8.0] };
  }
  if (clamped <= frames[0].time) {
    return { position: [...frames[0].position], target: [...frames[0].target] };
  }
  for (let index = 0; index < frames.length - 1; index++) {
    const a = frames[index];
    const b = frames[index + 1];
    if (clamped <= b.time) {
      const t = smooth((clamped - a.time) / Math.max(0.001, b.time - a.time));
      const lerp = (left: readonly [number, number, number],
        right: readonly [number, number, number]): [number, number, number] => [
        left[0] + (right[0] - left[0]) * t,
        left[1] + (right[1] - left[1]) * t,
        left[2] + (right[2] - left[2]) * t,
      ];
      return {
        position: lerp(a.position, b.position),
        target: lerp(a.target, b.target),
      };
    }
  }
  const last = frames[frames.length - 1];
  return { position: [...last.position], target: [...last.target] };
}

interface CameraRigKeyframe {
  time: number;
  offset: readonly [number, number, number];
  targetBlend: number;
}

/** Smooth tracking-camera rig relative to the configured VEGA body centre. */
export const VEGA_FIELD_CAMERA_RIG_KEYFRAMES: readonly CameraRigKeyframe[] = Object.freeze([
  { time: 0, offset: [-1.4, 3.8, -2.8], targetBlend: 0.12 },
  { time: 3.5, offset: [-1.6, 4.2, -3.0], targetBlend: 0.18 },
  { time: 5.5, offset: [-1.8, 4.4, -3.2], targetBlend: 0.22 },
  { time: 9.5, offset: [-2.0, 4.8, -3.4], targetBlend: 0.36 },
  { time: 12.5, offset: [-2.0, 4.8, -3.4], targetBlend: 0.34 },
  { time: 19.0, offset: [-1.6, 4.4, -2.8], targetBlend: 0.22 },
  { time: 25.5, offset: [-1.6, 4.4, -2.8], targetBlend: 0.22 },
  { time: 30.0, offset: [-2.4, 5.6, -4.2], targetBlend: 0.36 },
  { time: 36.0, offset: [-3.0, 7.0, -5.0], targetBlend: 0.36 },
]);

function sampleRigValues(frame: CameraRigKeyframe): [number, number, number, number] {
  return [frame.offset[0], frame.offset[1], frame.offset[2], frame.targetBlend];
}

/** C1-continuous Hermite interpolation prevents stop-start camera keyframes. */
export function sampleVegaFieldCameraRig(elapsed: number): VegaFieldCameraRig {
  const frames = VEGA_FIELD_CAMERA_RIG_KEYFRAMES;
  const clamped = Math.max(0, Math.min(VEGA_FIELD_DEMO_DURATION, elapsed));
  if (clamped <= frames[0].time) {
    return {
      offset: [...frames[0].offset],
      targetBlend: frames[0].targetBlend,
    };
  }
  for (let index = 0; index < frames.length - 1; index++) {
    const a = frames[index];
    const b = frames[index + 1];
    if (clamped > b.time) continue;
    const dt = Math.max(0.001, b.time - a.time);
    const u = Math.max(0, Math.min(1, (clamped - a.time) / dt));
    const prevIndex = Math.max(0, index - 1);
    const nextIndex = Math.min(frames.length - 1, index + 2);
    const prev = frames[prevIndex];
    const next = frames[nextIndex];
    const p0 = sampleRigValues(a);
    const p1 = sampleRigValues(b);
    const pPrev = sampleRigValues(prev);
    const pNext = sampleRigValues(next);
    const span0 = Math.max(0.001, b.time - prev.time);
    const span1 = Math.max(0.001, next.time - a.time);
    const u2 = u * u;
    const u3 = u2 * u;
    const h00 = 2 * u3 - 3 * u2 + 1;
    const h10 = u3 - 2 * u2 + u;
    const h01 = -2 * u3 + 3 * u2;
    const h11 = u3 - u2;
    const values = p0.map((value, component) => {
      const m0 = (p1[component] - pPrev[component]) / span0 * dt;
      const m1 = (pNext[component] - p0[component]) / span1 * dt;
      return h00 * value + h10 * m0 + h01 * p1[component] + h11 * m1;
    });
    return {
      offset: [values[0], values[1], values[2]],
      targetBlend: values[3],
    };
  }
  const last = frames[frames.length - 1];
  return { offset: [...last.offset], targetBlend: last.targetBlend };
}

export function isPointInsideVegaField(x: number, z: number): boolean {
  const polygon = VEGA_FIELD_BOUNDARY;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, zi] = polygon[i];
    const [xj, zj] = polygon[j];
    const intersects = ((zi > z) !== (zj > z))
      && (x < ((xj - xi) * (z - zi)) / ((zj - zi) || 1e-12) + xi);
    if (intersects) inside = !inside;
  }
  return inside;
}
