import * as THREE from 'three';
import { createThermalHumanInstance } from './thermalHuman';
import type { ThermalHumanInstance } from './thermalHuman';
import { createCivilianEnvironment } from './demos/civilianEnvironment';
import type { CameraPreviewController } from './demos/cameraPreviewController';
import type { CameraPreviewMode } from './demos/opticalAnchor';

export const LIDAR_CATALOG_ID = 'electronics-lidar';
export const THERMAL_CAMERA_CATALOG_ID = 'electronics-thermal-camera';

export type FlightDemoType = 'gimbal' | 'thermal' | 'camera' | 'lidar' | 'lidar-course';
export type FlightDemoPhase =
  | 'idle' | 'takeoff' | 'approach' | 'hover' | 'scan' | 'result' | 'return' | 'cleanup';

export interface FlightDemoState {
  active: boolean;
  type?: FlightDemoType;
  phase: FlightDemoPhase;
  elapsed: number;
  duration: number;
  label?: string;
  canExit: boolean;
}

export interface LiDARCourseEvent {
  obstacle: string;
  label: string;
  detectedAt: number;
  avoidedAt: number;
  axis: 'lateral' | 'vertical';
  direction: 'left' | 'right' | 'up';
  minClearance: number;
}

export interface LiDARCourseTelemetry {
  obstacles: number;
  events: LiDARCourseEvent[];
  minClearance: number;
  obstacleClearances: Record<string, number>;
  reachedFinish: boolean;
  finishTime: number;
  duration: number;
  safetyRadius: number;
  detectionRange: number;
  nominalSpeed: number;
  rayCount: number;
  courseLength: number;
  trajectory: Array<{ t: number; x: number; h: number; z: number }>;
}

export interface LiDARTelemetry {
  mode: 'quick' | 'course';
  scanStart?: number;
  detectedAt?: number;
  detectionDuration?: number;
  course?: LiDARCourseTelemetry;
}

export interface FlightDemoPropeller {
  object: THREE.Object3D;
  sign: number;
  baseRotationZ: number;
}

export interface FlightDemoControls {
  target: THREE.Vector3;
  enabled: boolean;
  minDistance: number;
  maxDistance: number;
  update: () => void;
}

export interface FlightDemoContext {
  frame: THREE.Group;
  propellers: FlightDemoPropeller[];
  camera: THREE.PerspectiveCamera;
  controls: FlightDemoControls;
  gimbal?: {
    yaw: THREE.Object3D;
    camera: THREE.Object3D;
  };
  thermalSource?: THREE.Object3D;
  preview: CameraPreviewController;
  previewMode?: CameraPreviewMode;
  opticalAnchor?: THREE.Object3D;
  forward: THREE.Vector3;
  groundY: number;
}

interface LiDARObstacleBox {
  id: string;
  logicalId: string;
  mesh: THREE.Mesh;
  min: THREE.Vector3;
  max: THREE.Vector3;
}

interface LiDARLogicalObstacle {
  id: string;
  label: string;
  boxes: LiDARObstacleBox[];
  event?: {
    axis: 'lateral' | 'vertical';
    direction: 'left' | 'right' | 'up';
    reactionS: number;
  };
  outline?: THREE.Group;
  detected: boolean;
}

interface LiDARCourseSample {
  t: number;
  x: number;
  h: number;
  z: number;
  pitch: number;
  roll: number;
  yaw: number;
  vx: number;
  vh: number;
  vz: number;
}

interface LiDARCourseRuntime {
  root: THREE.Group;
  obstacles: LiDARObstacleBox[];
  logical: LiDARLogicalObstacle[];
  samples: LiDARCourseSample[];
  duration: number;
  finishForward: number;
  nominalSpeed: number;
  detectionRange: number;
  safetyRadius: number;
  telemetry: LiDARTelemetry;
  points: THREE.Points;
  pointPositions: Float32Array;
  pointColors: Float32Array;
  pointBaseColors: Float32Array;
  pointBirth: Float32Array;
  pointCount: number;
  pointCapacity: number;
  fan: THREE.LineSegments;
  fanPositions: Float32Array;
  prediction: THREE.Line;
  predictionPositions: Float32Array;
  announcedAt: Map<string, number>;
  secondAnnounce: Set<string>;
  baseLocalY: number;
}

interface ActiveFlightDemo {
  type: FlightDemoType;
  context: FlightDemoContext;
  root: THREE.Group;
  environment: THREE.Group;
  elapsed: number;
  duration: number;
  phase: FlightDemoPhase;
  paused: boolean;
  savedFrame: {
    parent: THREE.Object3D | null;
    position: THREE.Vector3;
    quaternion: THREE.Quaternion;
    scale: THREE.Vector3;
  };
  startWorld: THREE.Vector3;
  savedCamera: {
    position: THREE.Vector3;
    quaternion: THREE.Quaternion;
    fov: number;
  };
  savedControls: {
    target: THREE.Vector3;
    enabled: boolean;
    minDistance: number;
    maxDistance: number;
  };
  gimbalBase?: {
    yawQuaternion: THREE.Quaternion;
    cameraQuaternion: THREE.Quaternion;
  };
  targetCenter: THREE.Vector3;
  course?: LiDARCourseRuntime;
  update: (elapsed: number, duration: number, droneWorld: THREE.Vector3) => void;
  dispose: () => void;
}

const UP = new THREE.Vector3(0, 1, 0);
const CYAN = new THREE.Color(0x27e6ff);
const GREEN = new THREE.Color(0x57ff9a);

function smooth(value: number, min = 0, max = 1): number {
  return THREE.MathUtils.smoothstep(value, min, max);
}

function ease(t: number): number {
  return t * t * (3 - 2 * t);
}

function disposeObject(root: THREE.Object3D): void {
  root.traverse((part) => {
    if (!(part instanceof THREE.Mesh) && !(part instanceof THREE.Line)
      && !(part instanceof THREE.Points)) return;
    part.geometry?.dispose();
    const materials = Array.isArray(part.material) ? part.material : [part.material];
    materials.forEach((material) => material?.dispose());
  });
  root.removeFromParent();
}

function demoLabel(type: FlightDemoType): string {
  if (type === 'gimbal') return 'Gimbal stabilization demo';
  if (type === 'thermal') return 'Thermal inspection demo';
  if (type === 'camera') return 'RGB camera inspection demo';
  if (type === 'lidar') return 'LiDAR quick scan demo';
  return 'LiDAR obstacle course';
}

// ---------------------------------------------------------------------------
// LiDAR quick-scan / perception helpers
// ---------------------------------------------------------------------------

const LIDAR_SCAN_START = 3.35;
const LIDAR_SCAN_DURATION = 0.55;

const LIDAR_COURSE_RANGE = 2.8;
const LIDAR_COURSE_NOMINAL_SPEED = 1.55;
const LIDAR_COURSE_FINISH = 12.0;
const LIDAR_COURSE_DURATION = 11.0;
const LIDAR_COURSE_DT = 1 / 60;
const LIDAR_COURSE_CLEARANCE = 0.25;
const LIDAR_POINT_CAPACITY = 480;

interface CoursePathNode {
  s: number;
  x: number;
  dh: number;
}

// Lateral offset (x) and altitude offset (dh) relative to the hover height.
// The drone only starts deviating after an obstacle has entered sensor range.
const LIDAR_COURSE_PATH: readonly CoursePathNode[] = [
  { s: 0.0, x: 0.0, dh: 0.0 },
  { s: 1.2, x: 0.0, dh: 0.0 },
  { s: 2.0, x: -0.68, dh: 0.02 },
  { s: 3.0, x: -1.12, dh: 0.05 },
  { s: 3.8, x: -0.90, dh: 0.25 },
  { s: 5.0, x: -0.50, dh: 0.65 },
  { s: 5.2, x: -0.20, dh: 0.45 },
  { s: 7.2, x: 0.55, dh: 0.18 },
  { s: 8.2, x: -0.05, dh: 0.08 },
  { s: 9.0, x: -0.40, dh: 0.03 },
  { s: 9.1, x: -0.40, dh: 0.02 },
  { s: 9.5, x: 0.12, dh: 0.01 },
  { s: 10.0, x: 0.50, dh: 0.00 },
  { s: 10.6, x: 0.68, dh: -0.02 },
  { s: 11.3, x: 0.15, dh: -0.06 },
  { s: 12.0, x: 0.00, dh: -0.08 },
];

interface CourseBoxSpec {
  id: string;
  logicalId: string;
  label: string;
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  event?: {
    axis: 'lateral' | 'vertical';
    direction: 'left' | 'right' | 'up';
    reactionS: number;
  };
}

const LIDAR_COURSE_BOXES: readonly CourseBoxSpec[] = [
  {
    id: 'column-a', logicalId: 'column-a', label: 'Column A',
    x: 0.05, y: 1.1, z: 3.0, w: 0.34, h: 2.2, d: 0.34,
    event: { axis: 'lateral', direction: 'left', reactionS: 1.2 },
  },
  {
    id: 'low-wall', logicalId: 'low-wall', label: 'Low wall',
    x: -0.5, y: 0.45, z: 5.0, w: 1.6, h: 0.9, d: 0.26,
    event: { axis: 'vertical', direction: 'up', reactionS: 3.8 },
  },
  {
    id: 'column-b', logicalId: 'column-b', label: 'Column B',
    x: -0.55, y: 1.2, z: 7.2, w: 0.36, h: 2.4, d: 0.36,
    event: { axis: 'lateral', direction: 'right', reactionS: 5.2 },
  },
  {
    id: 'gate-left', logicalId: 'gate', label: 'Gate',
    x: -1.45, y: 1.1, z: 9.0, w: 0.18, h: 2.2, d: 0.18,
    event: { axis: 'lateral', direction: 'left', reactionS: 7.2 },
  },
  {
    id: 'gate-right', logicalId: 'gate', label: 'Gate',
    x: 0.65, y: 1.1, z: 9.0, w: 0.18, h: 2.2, d: 0.18,
  },
  {
    id: 'gate-beam', logicalId: 'gate', label: 'Gate',
    x: -0.4, y: 2.11, z: 9.0, w: 2.1, h: 0.12, d: 0.18,
  },
  {
    id: 'column-c', logicalId: 'column-c', label: 'Column C',
    x: -0.55, y: 1.15, z: 10.6, w: 0.36, h: 2.3, d: 0.36,
    event: { axis: 'lateral', direction: 'right', reactionS: 9.1 },
  },
  {
    id: 'rail-left', logicalId: 'rail-left', label: 'Side rail',
    x: -2.3, y: 0.25, z: 8.0, w: 0.18, h: 0.5, d: 6.0,
  },
  {
    id: 'rail-right', logicalId: 'rail-right', label: 'Side rail',
    x: 2.3, y: 0.25, z: 8.0, w: 0.18, h: 0.5, d: 6.0,
  },
];

const LIDAR_RAY_HORIZONTAL = [-32, -16, 0, 16, 32];
const LIDAR_RAY_ELEVATION = [0, 12, -12];
const LIDAR_RAY_COUNT = 5 + 3 + 3;

function lidarRayDirections(): THREE.Vector3[] {
  const dirs: THREE.Vector3[] = [];
  const deg = THREE.MathUtils.degToRad;
  for (const elevation of LIDAR_RAY_ELEVATION) {
    const angles = elevation === 0
      ? LIDAR_RAY_HORIZONTAL
      : [-16, 0, 16];
    for (const angle of angles) {
      dirs.push(new THREE.Vector3(
        Math.tan(deg(angle)),
        Math.tan(deg(elevation)),
        1,
      ).normalize());
    }
  }
  return dirs;
}

const LIDAR_RAY_DIRECTIONS = lidarRayDirections();

function coursePathAt(s: number, baseH: number): { x: number; h: number } {
  const nodes = LIDAR_COURSE_PATH;
  if (s <= nodes[0].s) return { x: nodes[0].x, h: baseH + nodes[0].dh };
  for (let index = 0; index < nodes.length - 1; index++) {
    const a = nodes[index];
    const b = nodes[index + 1];
    if (s <= b.s) {
      const t = ease((s - a.s) / (b.s - a.s));
      return {
        x: THREE.MathUtils.lerp(a.x, b.x, t),
        h: baseH + THREE.MathUtils.lerp(a.dh, b.dh, t),
      };
    }
  }
  const last = nodes[nodes.length - 1];
  return { x: last.x, h: baseH + last.dh };
}

function clampLateral(value: number): number {
  return THREE.MathUtils.clamp(value, -0.35, 0.35);
}

function clampVertical(value: number): number {
  return THREE.MathUtils.clamp(value, -0.22, 0.42);
}

interface LiDARDetection {
  logical: LiDARLogicalObstacle;
  distance: number;
  closestPoint: THREE.Vector3;
  side: number;
  urgency: number;
  hits: THREE.Vector3[];
}

function distanceToBox(origin: THREE.Vector3, box: LiDARObstacleBox): number {
  return Math.sqrt(
    Math.max(box.min.x - origin.x, 0, origin.x - box.max.x) ** 2
    + Math.max(box.min.y - origin.y, 0, origin.y - box.max.y) ** 2
    + Math.max(box.min.z - origin.z, 0, origin.z - box.max.z) ** 2,
  );
}

function closestPointOnBox(origin: THREE.Vector3, box: LiDARObstacleBox): THREE.Vector3 {
  return new THREE.Vector3(
    THREE.MathUtils.clamp(origin.x, box.min.x, box.max.x),
    THREE.MathUtils.clamp(origin.y, box.min.y, box.max.y),
    THREE.MathUtils.clamp(origin.z, box.min.z, box.max.z),
  );
}

function intersectRayBox(
  origin: THREE.Vector3,
  dir: THREE.Vector3,
  box: LiDARObstacleBox,
  maxDistance: number,
): THREE.Vector3 | undefined {
  let tmin = 0;
  let tmax = maxDistance;
  for (const axis of ['x', 'y', 'z'] as const) {
    const o = origin[axis];
    const d = dir[axis];
    const min = box.min[axis];
    const max = box.max[axis];
    if (Math.abs(d) < 1e-8) {
      if (o < min || o > max) return undefined;
      continue;
    }
    let t1 = (min - o) / d;
    let t2 = (max - o) / d;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return undefined;
  }
  const t = tmin >= 0 ? tmin : tmax;
  if (t < 0 || t > maxDistance) return undefined;
  return origin.clone().addScaledVector(dir, t);
}

function detectNearbyObstacles(
  origin: THREE.Vector3,
  logicals: readonly LiDARLogicalObstacle[],
  range: number,
  safetyRadius: number,
): LiDARDetection[] {
  const hitsByLogical = new Map<string, THREE.Vector3[]>();
  for (const dir of LIDAR_RAY_DIRECTIONS) {
    let nearest: { point: THREE.Vector3; distance: number; box: LiDARObstacleBox } | undefined;
    for (const logical of logicals) {
      for (const box of logical.boxes) {
        const point = intersectRayBox(origin, dir, box, range);
        if (!point) continue;
        const distance = point.distanceTo(origin);
        if (!nearest || distance < nearest.distance) {
          nearest = { point, distance, box };
        }
      }
    }
    if (nearest) {
      const list = hitsByLogical.get(nearest.box.logicalId) ?? [];
      list.push(nearest.point);
      hitsByLogical.set(nearest.box.logicalId, list);
    }
  }

  const detections: LiDARDetection[] = [];
  for (const logical of logicals) {
    let distance = Infinity;
    let closest = new THREE.Vector3();
    for (const box of logical.boxes) {
      const candidate = closestPointOnBox(origin, box);
      const candidateDistance = candidate.distanceTo(origin);
      if (candidateDistance < distance) {
        distance = candidateDistance;
        closest = candidate;
      }
    }
    const hits = hitsByLogical.get(logical.id) ?? [];
    const hitDistance = hits.length > 0
      ? Math.min(...hits.map((point) => point.distanceTo(origin)))
      : Infinity;
    if (distance > range && hitDistance > range) continue;
    if (closest.z - origin.z < -0.2 && hits.length === 0) continue;
    const effective = Math.min(distance, hitDistance);
    const side = closest.x - origin.x;
    const urgency = THREE.MathUtils.clamp(
      1 - (effective - safetyRadius) / Math.max(0.001, range - safetyRadius),
      0,
      1,
    );
    detections.push({ logical, distance: effective, closestPoint: closest, side, urgency, hits });
  }
  detections.sort((a, b) => a.distance - b.distance);
  return detections;
}

function computeAvoidanceVector(
  origin: THREE.Vector3,
  detections: readonly LiDARDetection[],
  range: number,
  safetyRadius: number,
): { lateral: number; vertical: number } {
  let lateral = 0;
  let vertical = 0;
  let leftBlocked = false;
  let rightBlocked = false;
  let overheadBlocked = false;
  for (const detection of detections) {
    const clearance = detection.distance - safetyRadius;
    const influence = THREE.MathUtils.clamp(
      1 - clearance / Math.max(0.001, range - safetyRadius),
      0,
      1,
    );
    const relY = detection.closestPoint.y - origin.y;
    if (Math.abs(detection.side) < 0.14) {
      // Directly ahead: deterministic left bias, then let the base path shape it.
      lateral -= 0.08 * influence;
    } else {
      lateral -= Math.sign(detection.side) * 0.16 * influence;
    }
    if (clearance < 0.5) vertical += 0.14 * influence;
    if (detection.side < -0.1 && clearance < 0.65) leftBlocked = true;
    if (detection.side > 0.1 && clearance < 0.65) rightBlocked = true;
    if (relY > 0.12 && clearance < 0.55) overheadBlocked = true;
  }
  if (leftBlocked && rightBlocked) vertical += 0.35;
  if (overheadBlocked) vertical = Math.min(vertical, 0.08);
  return { lateral: clampLateral(lateral), vertical: clampVertical(vertical) };
}

function clearanceColor(clearance: number): THREE.Color {
  if (clearance < LIDAR_COURSE_CLEARANCE) return new THREE.Color(0xff3b2f);
  if (clearance < 0.45) return new THREE.Color(0xff9a32);
  return new THREE.Color(0x57ff9a);
}


export class FlightDemoController {
  private readonly scene: THREE.Scene;
  private readonly groundY: number;
  private readonly onStateChange?: (state: FlightDemoState) => void;
  private active?: ActiveFlightDemo;
  private lidarTelemetryState?: LiDARTelemetry;

  constructor(scene: THREE.Scene, groundY: number, onStateChange?: (state: FlightDemoState) => void) {
    this.scene = scene;
    this.groundY = groundY;
    this.onStateChange = onStateChange;
  }

  get isFlightDemoActive(): boolean { return this.active !== undefined; }

  get activeType(): FlightDemoType | undefined { return this.active?.type; }

  get activePhase(): FlightDemoPhase { return this.active?.phase ?? 'idle'; }

  get activeElapsed(): number { return this.active?.elapsed ?? 0; }

  get activeDuration(): number { return this.active?.duration ?? 0; }

  get activeRoot(): THREE.Object3D | undefined { return this.active?.root; }

  get environment(): THREE.Object3D | undefined { return this.active?.environment; }

  get activeTargetCenter(): THREE.Vector3 | undefined { return this.active?.targetCenter; }

  get lidarTelemetry(): LiDARTelemetry | undefined { return this.lidarTelemetryState; }

  get state(): FlightDemoState {
    if (!this.active) {
      return { active: false, phase: 'idle', elapsed: 0, duration: 0, canExit: false };
    }
    return {
      active: true,
      type: this.active.type,
      phase: this.active.phase,
      elapsed: this.active.elapsed,
      duration: this.active.duration,
      label: demoLabel(this.active.type),
      canExit: true,
    };
  }

  startGimbalFlightDemo(context: FlightDemoContext): boolean {
    return this.start('gimbal', context);
  }

  startThermalFlightDemo(context: FlightDemoContext): boolean {
    return this.start('thermal', context);
  }

  startCameraFlightDemo(context: FlightDemoContext): boolean {
    return this.start('camera', context);
  }

  startLiDARFlightDemo(context: FlightDemoContext): boolean {
    return this.start('lidar', context);
  }

  startLiDARObstacleCourseDemo(context: FlightDemoContext): boolean {
    return this.start('lidar-course', context);
  }

  pauseFlightDemo(): void {
    if (!this.active) return;
    this.active.paused = true;
    this.emitState();
  }

  resumeFlightDemo(): void {
    if (!this.active) return;
    this.active.paused = false;
    this.emitState();
  }

  seekFlightDemo(seconds: number): void {
    if (!this.active) return;
    this.active.elapsed = THREE.MathUtils.clamp(seconds, 0, this.active.duration);
    this.applyFlightState(true);
    if (this.active.elapsed >= this.active.duration) this.finish();
  }

  update(delta: number): void {
    if (!this.active || this.active.paused) return;
    this.active.elapsed += Math.max(0, delta);
    this.applyFlightState(false);
    if (this.active.elapsed >= this.active.duration) this.finish();
  }

  cancelFlightDemo(): void {
    this.finish();
  }

  private start(type: FlightDemoType, context: FlightDemoContext): boolean {
    this.finish();
    const frame = context.frame;
    const forward = context.forward.clone();
    forward.y = 0;
    if (forward.lengthSq() < 1e-6) forward.set(0, 0, 1);
    forward.normalize();
    const right = new THREE.Vector3().crossVectors(UP, forward).normalize();
    const startWorld = frame.getWorldPosition(new THREE.Vector3());
    const environment = new THREE.Group();
    environment.name = 'FlightDemoEnvironment';
    this.scene.add(environment);
    this.addGround(environment);

    const root = new THREE.Group();
    root.name = 'FlightDemoRoot';
    this.scene.add(root);
    const savedFrame = {
      parent: frame.parent,
      position: frame.position.clone(),
      quaternion: frame.quaternion.clone(),
      scale: frame.scale.clone(),
    };
    root.attach(frame);

    const bounds = new THREE.Box3().setFromObject(frame);
    const frameSize = bounds.getSize(new THREE.Vector3());
    const safetyRadius = Math.max(frameSize.x, frameSize.z) * 0.5 + 0.08;
    this.lidarTelemetryState = undefined;

    const targetCenter = new THREE.Vector3();
    let duration = 7.4;
    let course: LiDARCourseRuntime | undefined;
    let update: (elapsed: number, total: number, droneWorld: THREE.Vector3) => void;
    if (type === 'lidar-course') {
      const built = this.buildLiDARCourseDemo(
        environment, startWorld, forward, right, context, safetyRadius,
      );
      update = built.update;
      course = built.course;
      duration = course.duration;
    } else {
      update = this.buildDemo(type, environment, startWorld, forward, right, context, targetCenter);
    }
    const gimbalBase = context.gimbal ? {
      yawQuaternion: context.gimbal.yaw.quaternion.clone(),
      cameraQuaternion: context.gimbal.camera.quaternion.clone(),
    } : undefined;
    const camera = context.camera;
    const controls = context.controls;
    this.active = {
      type,
      context,
      root,
      environment,
      elapsed: 0,
      duration,
      phase: 'takeoff',
      paused: false,
      savedFrame,
      startWorld,
      savedCamera: {
        position: camera.position.clone(),
        quaternion: camera.quaternion.clone(),
        fov: camera.fov,
      },
      savedControls: {
        target: controls.target.clone(),
        enabled: controls.enabled,
        minDistance: controls.minDistance,
        maxDistance: controls.maxDistance,
      },
      gimbalBase,
      targetCenter,
      course,
      update: (elapsed, total, droneWorld) => update(elapsed, total, droneWorld),
      dispose: () => {
        const cleanup = environment.userData.disposeThermalHuman as (() => void) | undefined;
        cleanup?.();
        disposeObject(environment);
      },
    };
    if (context.previewMode && context.opticalAnchor) {
      context.preview.open(context.previewMode, context.opticalAnchor);
    }
    controls.enabled = false;
    camera.fov = type === 'gimbal' ? 48 : 52;
    camera.updateProjectionMatrix();
    this.applyFlightState(false);
    this.emitState();
    return true;
  }

  private addGround(environment: THREE.Group): void {
    // A large, subtle floor sits just below the configurator grid so the demo
    // area reads as a grounded test pad without showing a hard disc edge.
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(48, 48),
      new THREE.MeshStandardMaterial({
        color: 0x101a24,
        roughness: 1,
        metalness: 0.0,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
      }),
    );
    ground.name = 'FlightDemoGround';
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = this.groundY - 0.004;
    ground.receiveShadow = true;
    environment.add(ground);

    // Temporary fill light keeps the dark airframe and demo targets readable.
    const fill = new THREE.DirectionalLight(0xd8ecff, 1.35);
    fill.position.set(3.5, 5.5, -4);
    environment.add(fill);
  }

  private buildDemo(
    type: FlightDemoType,
    environment: THREE.Group,
    startWorld: THREE.Vector3,
    forward: THREE.Vector3,
    right: THREE.Vector3,
    context: FlightDemoContext,
    targetCenter: THREE.Vector3,
  ): (elapsed: number, duration: number, droneWorld: THREE.Vector3) => void {
    if (type === 'gimbal') {
      return this.buildGimbalDemo(environment, startWorld, forward, right, context, targetCenter);
    }
    if (type === 'thermal' || type === 'camera') {
      return this.buildCivilianDemo(type, environment, startWorld, forward, context, targetCenter);
    }
    return this.buildLiDARDemo(environment, startWorld, forward, right, context, targetCenter);
  }

  private buildGimbalDemo(
    environment: THREE.Group,
    startWorld: THREE.Vector3,
    forward: THREE.Vector3,
    _right: THREE.Vector3,
    context: FlightDemoContext,
    targetCenter: THREE.Vector3,
  ): (elapsed: number, duration: number, droneWorld: THREE.Vector3) => void {
    const targetX = startWorld.x + forward.x * 4.2;
    const targetZ = startWorld.z + forward.z * 4.2;
    const target = new THREE.Group();
    target.name = 'Gimbal_DemoTarget';
    target.position.set(targetX, this.groundY, targetZ);
    target.rotation.y = Math.atan2(startWorld.x - targetX, startWorld.z - targetZ);

    const post = new THREE.Mesh(
      new THREE.CylinderGeometry(0.035, 0.045, 1.15, 12),
      new THREE.MeshStandardMaterial({ color: 0x3c4650, roughness: 0.62, metalness: 0.3 }),
    );
    post.position.y = 0.575;
    post.castShadow = true;
    post.receiveShadow = true;
    target.add(post);

    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(1.22, 0.97, 0.07),
      new THREE.MeshStandardMaterial({ color: 0x252d35, roughness: 0.7, metalness: 0.18 }),
    );
    frame.position.set(0, 1.26, -0.012);
    frame.castShadow = true;
    frame.receiveShadow = true;
    target.add(frame);

    const board = new THREE.Mesh(
      new THREE.BoxGeometry(1.08, 0.83, 0.045),
      new THREE.MeshStandardMaterial({ color: 0xd8dde0, roughness: 0.82, metalness: 0.02 }),
    );
    board.position.set(0, 1.26, 0.036);
    board.castShadow = true;
    board.receiveShadow = true;
    target.add(board);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.255, 0.018, 8, 36),
      new THREE.MeshStandardMaterial({
        color: 0xf07a1c,
        emissive: 0xd64a0c,
        emissiveIntensity: 0.35,
        roughness: 0.5,
        metalness: 0.08,
      }),
    );
    ring.name = 'Gimbal_TargetRing';
    ring.position.set(0, 1.26, 0.064);
    target.add(ring);

    const crossMaterial = new THREE.MeshStandardMaterial({ color: 0x3d464f, roughness: 0.7 });
    const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.025, 0.006), crossMaterial);
    crossH.position.set(0, 1.26, 0.064);
    target.add(crossH);
    const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.34, 0.006), crossMaterial);
    crossV.position.set(0, 1.26, 0.065);
    target.add(crossV);

    environment.add(target);
    targetCenter.set(targetX, this.groundY + 1.26, targetZ);

    // A small calibration bay makes the dark airframe and the gimbal readable
    // against a light pad/backdrop while the preview shows the target board.
    const bay = new THREE.Group();
    bay.name = 'Gimbal_CalibrationBay';
    bay.position.copy(startWorld);
    bay.rotation.y = Math.atan2(forward.x, forward.z);
    const bayPad = new THREE.Mesh(
      new THREE.PlaneGeometry(6, 7),
      new THREE.MeshStandardMaterial({ color: 0x707980, roughness: 0.92, metalness: 0.02 }),
    );
    bayPad.name = 'Gimbal_BayPad';
    bayPad.rotation.x = -Math.PI / 2;
    bayPad.position.set(0, 0.004, 2.2);
    bayPad.receiveShadow = true;
    bay.add(bayPad);
    const bayWall = new THREE.Mesh(
      new THREE.BoxGeometry(5.2, 2.5, 0.12),
      new THREE.MeshStandardMaterial({ color: 0x7d858c, roughness: 0.9, metalness: 0.02 }),
    );
    bayWall.name = 'Gimbal_BayWall';
    bayWall.position.set(0, 1.25, 5.25);
    bayWall.castShadow = true;
    bayWall.receiveShadow = true;
    bay.add(bayWall);
    const bayWallCap = new THREE.Mesh(
      new THREE.BoxGeometry(5.32, 0.08, 0.2),
      new THREE.MeshStandardMaterial({ color: 0x9aa1a7, roughness: 0.84 }),
    );
    bayWallCap.name = 'Gimbal_BayWallCap';
    bayWallCap.position.set(0, 2.54, 5.25);
    bay.add(bayWallCap);
    const bayKey = new THREE.DirectionalLight(0xffe1c4, 2.4);
    bayKey.name = 'Gimbal_BayKey';
    bayKey.position.set(-3.2, 5.2, -1.4);
    bayKey.target.position.set(0, 0.9, 2.2);
    bayKey.castShadow = true;
    bayKey.shadow.mapSize.set(1024, 1024);
    bayKey.shadow.camera.left = -6;
    bayKey.shadow.camera.right = 6;
    bayKey.shadow.camera.top = 6;
    bayKey.shadow.camera.bottom = -6;
    bayKey.shadow.camera.near = 0.5;
    bayKey.shadow.camera.far = 18;
    bayKey.shadow.bias = -0.0005;
    bay.add(bayKey);
    bay.add(bayKey.target);
    const bayFill = new THREE.DirectionalLight(0xbfd8ff, 0.95);
    bayFill.name = 'Gimbal_BayFill';
    bayFill.position.set(3.8, 3.2, 1.2);
    bayFill.target.position.set(0, 1.0, 3.2);
    bay.add(bayFill);
    bay.add(bayFill.target);
    environment.add(bay);

    return (elapsed) => {
      if (context.gimbal) {
        context.frame.updateMatrixWorld(true);
        context.gimbal.camera.lookAt(targetCenter);
        context.gimbal.camera.updateMatrixWorld(true);
      }
      ring.material.emissiveIntensity = 0.32 + 0.12 * Math.sin(elapsed * 1.7);
    };
  }

  private buildCivilianDemo(
    type: 'thermal' | 'camera',
    environment: THREE.Group,
    startWorld: THREE.Vector3,
    forward: THREE.Vector3,
    context: FlightDemoContext,
    targetCenter: THREE.Vector3,
  ): (elapsed: number, duration: number, droneWorld: THREE.Vector3) => void {
    const targetX = startWorld.x + forward.x * 4.0;
    const targetZ = startWorld.z + forward.z * 4.0;
    const facing = Math.atan2(startWorld.x - targetX, startWorld.z - targetZ);
    const civilian = createCivilianEnvironment({
      groundY: this.groundY,
      targetX,
      targetZ,
      facing,
    });
    environment.add(civilian.root);
    targetCenter.copy(civilian.targetCenter);

    let human: ThermalHumanInstance | undefined;
    let humanDisposed = false;
    const disposeHuman = (): void => {
      humanDisposed = true;
      human?.dispose();
      human = undefined;
    };
    environment.userData.disposeThermalHuman = disposeHuman;

    void createThermalHumanInstance().then((instance) => {
      if (humanDisposed) {
        instance.dispose();
        return;
      }
      human = instance;
      civilian.humanAnchor.add(instance.root);
    }).catch((error: unknown) => {
      console.warn('Thermal human asset unavailable; continuing without subject.', error);
    });

    return (elapsed) => {
      human?.update(elapsed);
      if (context.gimbal) {
        context.frame.updateMatrixWorld(true);
        context.gimbal.camera.lookAt(targetCenter);
        context.gimbal.camera.updateMatrixWorld(true);
      }
      if (type === 'thermal') {
        const gain = 1.04
          + 0.18 * smooth(elapsed, 2.7, 4.3)
          + 0.012 * Math.sin(elapsed * 1.8);
        context.preview.setThermalGain(gain);
      }
    };
  }

  private buildLiDARDemo(
    environment: THREE.Group,
    startWorld: THREE.Vector3,
    forward: THREE.Vector3,
    _right: THREE.Vector3,
    context: FlightDemoContext,
    targetCenter: THREE.Vector3,
  ): (elapsed: number, duration: number, droneWorld: THREE.Vector3) => void {
    this.lidarTelemetryState = { mode: 'quick', scanStart: LIDAR_SCAN_START };
    const targetX = startWorld.x + forward.x * 4.2;
    const targetZ = startWorld.z + forward.z * 4.2;
    const columnHeight = 2.2;
    const columnWidth = 0.40;
    const columnDepth = 0.36;
    const root = new THREE.Group();
    root.name = 'LiDARDemoRoot';
    root.position.set(targetX, this.groundY, targetZ);
    environment.add(root);

    const column = new THREE.Mesh(
      new THREE.BoxGeometry(columnWidth, columnHeight, columnDepth),
      new THREE.MeshStandardMaterial({ color: 0x4a5562, roughness: 0.82, metalness: 0.10 }),
    );
    column.name = 'LiDAR_DemoColumn';
    column.position.y = columnHeight / 2;
    column.castShadow = true;
    root.add(column);
    const plinth = new THREE.Mesh(
      new THREE.BoxGeometry(0.62, 0.10, 0.58),
      new THREE.MeshStandardMaterial({ color: 0x2a323d, roughness: 0.8, metalness: 0.12 }),
    );
    plinth.position.y = 0.05;
    plinth.castShadow = true;
    root.add(plinth);
    targetCenter.set(targetX, this.groundY + 1.15, targetZ);

    const scanMaterial = new THREE.MeshBasicMaterial({
      color: CYAN,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const scanPlane = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.012, 0.95), scanMaterial);
    scanPlane.name = 'LiDAR_ScanPlane';
    root.add(scanPlane);

    const beamMaterial = new THREE.LineBasicMaterial({
      color: CYAN, transparent: true, opacity: 0.35, depthWrite: false,
    });
    const beamGeometry = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(), new THREE.Vector3(),
    ]);
    const beam = new THREE.Line(beamGeometry, beamMaterial);
    beam.name = 'LiDAR_ScanBeam';
    beam.frustumCulled = false;
    environment.add(beam);

    const rows = 12;
    const perRow = 20;
    const positions: number[] = [];
    for (let row = 0; row < rows; row++) {
      const y = this.groundY + 0.06 + (row + 0.5) / rows * (columnHeight - 0.12);
      for (let index = 0; index < perRow; index++) {
        let x = targetX;
        let z = targetZ;
        const band = index % 10;
        if (index < 10) {
          x = targetX - columnWidth * 0.44 + (band + 0.5) / 10 * columnWidth * 0.88;
          z = targetZ - columnDepth * 0.5 - 0.003;
        } else if (index < 15) {
          x = targetX - columnWidth * 0.5 - 0.003;
          z = targetZ - columnDepth * 0.35 + (index - 10 + 0.5) / 5 * columnDepth * 0.7;
        } else {
          x = targetX + columnWidth * 0.5 + 0.003;
          z = targetZ - columnDepth * 0.35 + (index - 15 + 0.5) / 5 * columnDepth * 0.7;
        }
        positions.push(x, y, z);
      }
    }
    const pointGeometry = new THREE.BufferGeometry();
    pointGeometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    pointGeometry.setDrawRange(0, 0);
    const pointMaterial = new THREE.PointsMaterial({
      color: CYAN, size: 0.026, transparent: true, opacity: 0.95,
      sizeAttenuation: true, depthWrite: false,
    });
    const pointCloud = new THREE.Points(pointGeometry, pointMaterial);
    pointCloud.name = 'LiDAR_PointCloud';
    environment.add(pointCloud);

    const outlineMaterial = new THREE.LineBasicMaterial({
      color: GREEN, transparent: true, opacity: 0, depthWrite: false,
    });
    const outline = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(columnWidth + 0.02, columnHeight + 0.02, columnDepth + 0.02)),
      outlineMaterial,
    );
    outline.name = 'LiDAR_DetectedOutline';
    outline.position.y = columnHeight / 2;
    root.add(outline);

    const totalPoints = rows * perRow;
    const scanOrigin = new THREE.Vector3();
    const batches = [0.2, 0.5, 0.8, 1.0];
    return (elapsed, _duration) => {
      const progress = THREE.MathUtils.clamp(
        (elapsed - LIDAR_SCAN_START) / LIDAR_SCAN_DURATION,
        0,
        1,
      );
      const scanLocalY = 0.08 + progress * (columnHeight - 0.16);
      scanPlane.position.set(0, scanLocalY, 0);
      scanPlane.visible = progress > 0.01 && progress < 0.995;
      scanMaterial.opacity = scanPlane.visible
        ? 0.22 * smooth(progress, 0.02, 0.16) * (1 - smooth(progress, 0.82, 1))
        : 0;
      let reveal = 0;
      for (const batch of batches) {
        if (progress >= batch) reveal = batch;
      }
      pointGeometry.setDrawRange(0, Math.floor(totalPoints * reveal));
      outlineMaterial.opacity = smooth(progress, 0.82, 1.0)
        * (1 - smooth(elapsed, 6.1, 6.7)) * 0.92;
      const telemetry = this.lidarTelemetryState;
      if (progress >= 1 && telemetry && telemetry.detectedAt === undefined) {
        telemetry.detectedAt = LIDAR_SCAN_START + LIDAR_SCAN_DURATION;
        telemetry.detectionDuration = LIDAR_SCAN_DURATION;
      }
      const mount = context.frame.getObjectByName('SmallQuad_CameraMount');
      if (mount) mount.getWorldPosition(scanOrigin);
      else scanOrigin.set(startWorld.x, this.groundY + 1.2, startWorld.z);
      beamGeometry.setFromPoints([
        scanOrigin,
        new THREE.Vector3(targetX, this.groundY + scanLocalY, targetZ),
      ]);
      beamMaterial.opacity = scanPlane.visible ? 0.32 : 0;
    };
  }

  private buildLiDARCourseDemo(
    environment: THREE.Group,
    startWorld: THREE.Vector3,
    forward: THREE.Vector3,
    _right: THREE.Vector3,
    _context: FlightDemoContext,
    safetyRadius: number,
  ): {
    update: (elapsed: number, duration: number, droneWorld: THREE.Vector3) => void;
    course: LiDARCourseRuntime;
  } {
    const root = new THREE.Group();
    root.name = 'LiDAR_ObstacleCourseRoot';
    root.position.set(startWorld.x, this.groundY, startWorld.z);
    root.rotation.y = Math.atan2(forward.x, forward.z);
    environment.add(root);

    const concrete = new THREE.MeshStandardMaterial({
      color: 0x46505c, roughness: 0.86, metalness: 0.08,
    });
    const logicalMap = new Map<string, LiDARLogicalObstacle>();
    const boxes: LiDARObstacleBox[] = [];
    for (const spec of LIDAR_COURSE_BOXES) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(spec.w, spec.h, spec.d), concrete);
      mesh.name = `LiDAR_Course_${spec.id}`;
      mesh.position.set(spec.x, spec.y, spec.z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      root.add(mesh);
      const box: LiDARObstacleBox = {
        id: spec.id,
        logicalId: spec.logicalId,
        mesh,
        min: new THREE.Vector3(spec.x - spec.w / 2, spec.y - spec.h / 2, spec.z - spec.d / 2),
        max: new THREE.Vector3(spec.x + spec.w / 2, spec.y + spec.h / 2, spec.z + spec.d / 2),
      };
      boxes.push(box);
      let logical = logicalMap.get(spec.logicalId);
      if (!logical) {
        logical = { id: spec.logicalId, label: spec.label, boxes: [], detected: false };
        logicalMap.set(spec.logicalId, logical);
      }
      if (spec.event) logical.event = spec.event;
      logical.boxes.push(box);
    }
    const logical = [...logicalMap.values()];

    for (const item of logical) {
      const group = new THREE.Group();
      group.name = `LiDAR_DetectedOutline_${item.id}`;
      for (const box of item.boxes) {
        const material = new THREE.LineBasicMaterial({
          color: GREEN, transparent: true, opacity: 0, depthWrite: false,
        });
        const outline = new THREE.LineSegments(
          new THREE.EdgesGeometry(new THREE.BoxGeometry(
            box.max.x - box.min.x + 0.02,
            box.max.y - box.min.y + 0.02,
            box.max.z - box.min.z + 0.02,
          )),
          material,
        );
        outline.name = `LiDAR_DetectedOutline_${box.id}`;
        outline.position.set(
          (box.min.x + box.max.x) / 2,
          (box.min.y + box.max.y) / 2,
          (box.min.z + box.max.z) / 2,
        );
        group.add(outline);
      }
      root.add(group);
      item.outline = group;
    }

    const finishMarker = new THREE.Mesh(
      new THREE.TorusGeometry(0.44, 0.012, 8, 44),
      new THREE.MeshBasicMaterial({
        color: CYAN, transparent: true, opacity: 0.32, depthWrite: false,
      }),
    );
    finishMarker.name = 'LiDAR_FinishMarker';
    finishMarker.rotation.x = -Math.PI / 2;
    finishMarker.position.set(0, 0.015, LIDAR_COURSE_FINISH);
    root.add(finishMarker);

    const pointPositions = new Float32Array(LIDAR_POINT_CAPACITY * 3);
    const pointColors = new Float32Array(LIDAR_POINT_CAPACITY * 3);
    const pointBaseColors = new Float32Array(LIDAR_POINT_CAPACITY * 3);
    const pointBirth = new Float32Array(LIDAR_POINT_CAPACITY);
    const pointGeometry = new THREE.BufferGeometry();
    pointGeometry.setAttribute('position', new THREE.BufferAttribute(pointPositions, 3));
    pointGeometry.setAttribute('color', new THREE.BufferAttribute(pointColors, 3));
    pointGeometry.setDrawRange(0, 0);
    const points = new THREE.Points(pointGeometry, new THREE.PointsMaterial({
      size: 0.03, vertexColors: true, transparent: true, opacity: 0.95,
      sizeAttenuation: true, depthWrite: false,
    }));
    points.name = 'LiDAR_CoursePointCloud';
    points.frustumCulled = false;
    root.add(points);

    const fanPositions = new Float32Array(LIDAR_RAY_COUNT * 2 * 3);
    const fanGeometry = new THREE.BufferGeometry();
    fanGeometry.setAttribute('position', new THREE.BufferAttribute(fanPositions, 3));
    const fan = new THREE.LineSegments(fanGeometry, new THREE.LineBasicMaterial({
      color: CYAN, transparent: true, opacity: 0, depthWrite: false,
      blending: THREE.AdditiveBlending,
    }));
    fan.name = 'LiDAR_ScanFan';
    fan.frustumCulled = false;
    root.add(fan);

    const predictionPositions = new Float32Array(16 * 3);
    const predictionGeometry = new THREE.BufferGeometry();
    predictionGeometry.setAttribute('position', new THREE.BufferAttribute(predictionPositions, 3));
    const prediction = new THREE.Line(predictionGeometry, new THREE.LineBasicMaterial({
      color: 0x6fffe0, transparent: true, opacity: 0.34, depthWrite: false,
    }));
    prediction.name = 'LiDAR_PredictedPath';
    prediction.frustumCulled = false;
    root.add(prediction);

    const { samples, telemetry } = this.simulateLiDARCourse(
      logical, boxes, startWorld.y - this.groundY, safetyRadius,
    );
    const course: LiDARCourseRuntime = {
      root,
      obstacles: boxes,
      logical,
      samples,
      duration: LIDAR_COURSE_DURATION,
      finishForward: LIDAR_COURSE_FINISH,
      nominalSpeed: LIDAR_COURSE_NOMINAL_SPEED,
      detectionRange: LIDAR_COURSE_RANGE,
      safetyRadius,
      telemetry,
      points,
      pointPositions,
      pointColors,
      pointBaseColors,
      pointBirth,
      pointCount: 0,
      pointCapacity: LIDAR_POINT_CAPACITY,
      fan,
      fanPositions,
      prediction,
      predictionPositions,
      announcedAt: new Map(),
      secondAnnounce: new Set(),
      baseLocalY: startWorld.y - this.groundY,
    };
    this.lidarTelemetryState = telemetry;
    return {
      course,
      update: (elapsed) => this.updateLiDARCourseVisuals(course, elapsed),
    };
  }

  private simulateLiDARCourse(
    logical: readonly LiDARLogicalObstacle[],
    boxes: readonly LiDARObstacleBox[],
    baseLocalY: number,
    safetyRadius: number,
  ): { samples: LiDARCourseSample[]; telemetry: LiDARTelemetry } {
    const baseH = baseLocalY + 1.25;
    const samples: LiDARCourseSample[] = [];
    const eventState = new Map<string, {
      detectedAt?: number;
      avoidedAt?: number;
      minClearance: number;
    }>();
    const eventLogical = logical.filter((item) => item.event);
    for (const item of eventLogical) {
      eventState.set(item.id, { minClearance: Infinity });
    }
    let x = 0;
    let h = baseLocalY;
    let s = 0;
    let vx = 0;
    let vh = 0;
    let vz = 0;
    let previousVz = 0;
    let minClearance = Infinity;
    let reachedFinish = false;
    let finishTime = LIDAR_COURSE_DURATION;
    const steps = Math.ceil(LIDAR_COURSE_DURATION / LIDAR_COURSE_DT);

    for (let step = 0; step <= steps; step++) {
      const t = Math.min(LIDAR_COURSE_DURATION, step * LIDAR_COURSE_DT);
      let pitch = 0;
      let roll = 0;
      let yaw = 0;

      if (t < 1.0) {
        h = baseLocalY + 1.25 * ease(t / 1.0);
        samples.push({ t, x: 0, h, z: 0, pitch, roll, yaw, vx: 0, vh: 0, vz: 0 });
        continue;
      }

      const targetSpeed = t < 1.7
        ? LIDAR_COURSE_NOMINAL_SPEED * smooth(t, 1.0, 1.7)
        : t < 8.6
          ? LIDAR_COURSE_NOMINAL_SPEED
          : LIDAR_COURSE_NOMINAL_SPEED * (1 - smooth(t, 8.6, 9.6));
      vz += THREE.MathUtils.clamp(targetSpeed - vz, -3.2 * LIDAR_COURSE_DT, 3.2 * LIDAR_COURSE_DT);
      s = Math.min(LIDAR_COURSE_FINISH, s + vz * LIDAR_COURSE_DT);
      if (s >= LIDAR_COURSE_FINISH) vz = 0;
      if (!reachedFinish && s >= LIDAR_COURSE_FINISH - 0.2) {
        reachedFinish = true;
        finishTime = t;
      }

      const origin = new THREE.Vector3(x, h, s);
      const detections = detectNearbyObstacles(origin, logical, LIDAR_COURSE_RANGE, safetyRadius);
      const avoidance = computeAvoidanceVector(
        origin, detections, LIDAR_COURSE_RANGE, safetyRadius,
      );
      const target = coursePathAt(s, baseH);
      const targetAhead = coursePathAt(s + 0.12, baseH);
      const targetX = target.x + avoidance.lateral;
      const targetH = target.h + avoidance.vertical;
      const feedX = (targetAhead.x - target.x) / 0.12 * vz;
      const feedH = (targetAhead.h - target.h) / 0.12 * vz;
      vx += (14.0 * (targetX - x) + feedX - 5.0 * vx) * LIDAR_COURSE_DT;
      vh += (14.0 * (targetH - h) + feedH - 5.0 * vh) * LIDAR_COURSE_DT;
      vx = THREE.MathUtils.clamp(vx, -1.35, 1.35);
      vh = THREE.MathUtils.clamp(vh, -0.85, 0.85);
      x += vx * LIDAR_COURSE_DT;
      h += vh * LIDAR_COURSE_DT;
      h = Math.max(h, baseLocalY + 0.32);

      // Final collision safety: keep the rotor safety volume outside every box.
      for (let pass = 0; pass < 2; pass++) {
        let pushed = false;
        const position = new THREE.Vector3(x, h, s);
        for (const box of boxes) {
          const clearance = distanceToBox(position, box) - safetyRadius;
          if (clearance >= LIDAR_COURSE_CLEARANCE) continue;
          const closest = closestPointOnBox(position, box);
          const away = position.clone().sub(closest);
          if (away.lengthSq() < 1e-8) away.set(0, 0, -1);
          away.normalize();
          const need = LIDAR_COURSE_CLEARANCE - clearance;
          x += away.x * need;
          h += away.y * need;
          pushed = true;
        }
        if (!pushed) break;
      }

      const finalPosition = new THREE.Vector3(x, h, s);
      for (const box of boxes) {
        const clearance = distanceToBox(finalPosition, box) - safetyRadius;
        minClearance = Math.min(minClearance, clearance);
        const state = eventState.get(box.logicalId);
        if (state) state.minClearance = Math.min(state.minClearance, clearance);
      }

      for (const detection of detections) {
        const state = eventState.get(detection.logical.id);
        if (!state) continue;
        if (state.detectedAt === undefined) state.detectedAt = t;
        const reactionS = detection.logical.event?.reactionS;
        if (reactionS !== undefined && state.avoidedAt === undefined
          && s >= reactionS && t > (state.detectedAt ?? 0) + 0.05) {
          state.avoidedAt = t;
        }
      }

      const accelForward = (vz - previousVz) / LIDAR_COURSE_DT;
      roll = THREE.MathUtils.clamp(-vx * 0.16,
        -THREE.MathUtils.degToRad(15), THREE.MathUtils.degToRad(15));
      pitch = THREE.MathUtils.clamp(
        accelForward * 0.008 - vh * 0.18,
        -THREE.MathUtils.degToRad(12), THREE.MathUtils.degToRad(12),
      );
      yaw = THREE.MathUtils.clamp(
        Math.atan2(vx, Math.max(vz, 0.2)) * 0.55,
        -THREE.MathUtils.degToRad(12), THREE.MathUtils.degToRad(12),
      );
      previousVz = vz;
      samples.push({ t, x, h, z: s, pitch, roll, yaw, vx, vh, vz });
    }

    const events: LiDARCourseEvent[] = [];
    for (const item of eventLogical) {
      const state = eventState.get(item.id);
      if (!state || !item.event) continue;
      events.push({
        obstacle: item.id,
        label: item.label,
        detectedAt: state.detectedAt ?? 0,
        avoidedAt: state.avoidedAt ?? state.detectedAt ?? 0,
        axis: item.event.axis,
        direction: item.event.direction,
        minClearance: Number.isFinite(state.minClearance) ? state.minClearance : minClearance,
      });
    }
    const obstacleClearances: Record<string, number> = {};
    for (const item of logical) {
      obstacleClearances[item.id] = Number.POSITIVE_INFINITY;
    }
    for (const sample of samples) {
      const position = new THREE.Vector3(sample.x, sample.h, sample.z);
      for (const box of boxes) {
        obstacleClearances[box.logicalId] = Math.min(
          obstacleClearances[box.logicalId],
          distanceToBox(position, box) - safetyRadius,
        );
      }
    }
    const telemetry: LiDARTelemetry = {
      mode: 'course',
      course: {
        obstacles: logical.length,
        events,
        minClearance: Number.isFinite(minClearance) ? minClearance : 0,
        obstacleClearances,
        reachedFinish,
        finishTime,
        duration: LIDAR_COURSE_DURATION,
        safetyRadius,
        detectionRange: LIDAR_COURSE_RANGE,
        nominalSpeed: LIDAR_COURSE_NOMINAL_SPEED,
        rayCount: LIDAR_RAY_COUNT,
        courseLength: LIDAR_COURSE_FINISH,
        trajectory: samples
          .filter((_sample, index) => index % 10 === 0)
          .map((sample) => ({
            t: Number(sample.t.toFixed(3)),
            x: Number(sample.x.toFixed(3)),
            h: Number(sample.h.toFixed(3)),
            z: Number(sample.z.toFixed(3)),
          })),
      },
    };
    return { samples, telemetry };
  }

  private updateLiDARCourseVisuals(course: LiDARCourseRuntime, elapsed: number): void {
    const sample = this.sampleLiDARCourse(course, elapsed);
    const origin = new THREE.Vector3(sample.x, sample.h, sample.z);
    const detections = detectNearbyObstacles(
      origin, course.logical, course.detectionRange, course.safetyRadius,
    );
    const detectionByLogical = new Map(detections.map((item) => [item.logical.id, item]));

    for (const item of course.logical) {
      const detection = detectionByLogical.get(item.id);
      item.detected = detection !== undefined;
      if (!item.outline) continue;
      const clearance = detection ? detection.distance - course.safetyRadius : Infinity;
      const color = clearanceColor(clearance);
      for (const child of item.outline.children) {
        if (!(child instanceof THREE.LineSegments)) continue;
        const material = child.material as THREE.LineBasicMaterial;
        material.color.copy(color);
        material.opacity = detection ? 0.88 : 0;
      }
      if (detection && !course.announcedAt.has(item.id)) {
        course.announcedAt.set(item.id, elapsed);
        this.appendCoursePoints(course, item, origin, elapsed, color);
      } else if (detection && !course.secondAnnounce.has(item.id)
        && elapsed - (course.announcedAt.get(item.id) ?? elapsed) > 0.22) {
        course.secondAnnounce.add(item.id);
        this.appendCoursePoints(course, item, origin, elapsed, color);
      }
    }

    // Fade older local-map points while keeping the recent surface samples bright.
    const colorAttribute = course.points.geometry.getAttribute('color') as THREE.BufferAttribute;
    for (let index = 0; index < course.pointCount; index++) {
      const fade = 1 - 0.72 * THREE.MathUtils.clamp(
        (elapsed - course.pointBirth[index]) / 3.5, 0, 1,
      );
      course.pointColors[index * 3] = course.pointBaseColors[index * 3] * fade;
      course.pointColors[index * 3 + 1] = course.pointBaseColors[index * 3 + 1] * fade;
      course.pointColors[index * 3 + 2] = course.pointBaseColors[index * 3 + 2] * fade;
    }
    colorAttribute.needsUpdate = true;
    (course.points.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    course.points.geometry.setDrawRange(0, course.pointCount);

    // Short-lived scan fan whenever a new obstacle is detected.
    let fanFade = 0;
    for (const announced of course.announcedAt.values()) {
      fanFade = Math.max(fanFade, 1 - THREE.MathUtils.clamp((elapsed - announced) / 0.28, 0, 1));
    }
    const fanMaterial = course.fan.material as THREE.LineBasicMaterial;
    fanMaterial.opacity = 0.52 * fanFade;
    const positionAttribute = course.fan.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let ray = 0; ray < LIDAR_RAY_DIRECTIONS.length; ray++) {
      const dir = LIDAR_RAY_DIRECTIONS[ray];
      let nearestHit = Infinity;
      for (const box of course.obstacles) {
        const hit = intersectRayBox(origin, dir, box, course.detectionRange);
        if (!hit) continue;
        nearestHit = Math.min(nearestHit, hit.distanceTo(origin));
      }
      const length = Number.isFinite(nearestHit) ? nearestHit : 0.65;
      positionAttribute.setXYZ(ray * 2, origin.x, origin.y, origin.z);
      positionAttribute.setXYZ(
        ray * 2 + 1,
        origin.x + dir.x * length,
        origin.y + dir.y * length,
        origin.z + dir.z * length,
      );
    }
    positionAttribute.needsUpdate = true;

    const avoidance = computeAvoidanceVector(
      origin, detections, course.detectionRange, course.safetyRadius,
    );
    const predictionAttribute = course.prediction.geometry.getAttribute('position') as THREE.BufferAttribute;
    const lookAhead = 1.7;
    for (let index = 0; index < 16; index++) {
      const blend = index / 15;
      const ahead = sample.z + 0.12 + lookAhead * blend;
      const target = coursePathAt(ahead, course.baseLocalY + 1.25);
      const px = THREE.MathUtils.lerp(sample.x, target.x, blend)
        + avoidance.lateral * blend * 0.45;
      const ph = THREE.MathUtils.lerp(sample.h, target.h, blend)
        + avoidance.vertical * blend * 0.45;
      predictionAttribute.setXYZ(index, px, ph, ahead);
    }
    predictionAttribute.needsUpdate = true;
    (course.prediction.material as THREE.LineBasicMaterial).opacity = elapsed > 1.0
      ? 0.34 * (1 - smooth(elapsed, 9.0, 9.8))
      : 0;
    course.prediction.visible = elapsed > 1.0 && elapsed < 9.9;
  }

  private sampleLiDARCourse(course: LiDARCourseRuntime, elapsed: number): LiDARCourseSample {
    const samples = course.samples;
    const clamped = THREE.MathUtils.clamp(elapsed, 0, course.duration);
    const raw = clamped / LIDAR_COURSE_DT;
    const index = THREE.MathUtils.clamp(Math.floor(raw), 0, samples.length - 1);
    const next = Math.min(samples.length - 1, index + 1);
    const a = samples[index];
    const b = samples[next];
    if (a === b) return a;
    const span = b.t - a.t;
    const t = span > 1e-6 ? (clamped - a.t) / span : 0;
    return {
      t: clamped,
      x: THREE.MathUtils.lerp(a.x, b.x, t),
      h: THREE.MathUtils.lerp(a.h, b.h, t),
      z: THREE.MathUtils.lerp(a.z, b.z, t),
      pitch: THREE.MathUtils.lerp(a.pitch, b.pitch, t),
      roll: THREE.MathUtils.lerp(a.roll, b.roll, t),
      yaw: THREE.MathUtils.lerp(a.yaw, b.yaw, t),
      vx: THREE.MathUtils.lerp(a.vx, b.vx, t),
      vh: THREE.MathUtils.lerp(a.vh, b.vh, t),
      vz: THREE.MathUtils.lerp(a.vz, b.vz, t),
    };
  }

  private appendCoursePoints(
    course: LiDARCourseRuntime,
    logical: LiDARLogicalObstacle,
    origin: THREE.Vector3,
    now: number,
    color: THREE.Color,
  ): void {
    for (const box of logical.boxes) {
      const samples = this.sampleBoxSurface(box, origin, 18);
      for (const point of samples) {
        const index = course.pointCount % course.pointCapacity;
        course.pointPositions[index * 3] = point.x;
        course.pointPositions[index * 3 + 1] = point.y;
        course.pointPositions[index * 3 + 2] = point.z;
        course.pointBaseColors[index * 3] = color.r;
        course.pointBaseColors[index * 3 + 1] = color.g;
        course.pointBaseColors[index * 3 + 2] = color.b;
        course.pointColors[index * 3] = color.r;
        course.pointColors[index * 3 + 1] = color.g;
        course.pointColors[index * 3 + 2] = color.b;
        course.pointBirth[index] = now;
        if (course.pointCount < course.pointCapacity) course.pointCount++;
      }
    }
  }

  private sampleBoxSurface(
    box: LiDARObstacleBox,
    origin: THREE.Vector3,
    limit: number,
  ): THREE.Vector3[] {
    const points: THREE.Vector3[] = [];
    const center = new THREE.Vector3(
      (box.min.x + box.max.x) / 2,
      (box.min.y + box.max.y) / 2,
      (box.min.z + box.max.z) / 2,
    );
    const faces: Array<{ axis: 'x' | 'y' | 'z'; sign: number }> = [
      { axis: 'x', sign: -1 }, { axis: 'x', sign: 1 },
      { axis: 'y', sign: -1 }, { axis: 'y', sign: 1 },
      { axis: 'z', sign: -1 }, { axis: 'z', sign: 1 },
    ];
    const grid = 4;
    for (const face of faces) {
      const normal = new THREE.Vector3(
        face.axis === 'x' ? face.sign : 0,
        face.axis === 'y' ? face.sign : 0,
        face.axis === 'z' ? face.sign : 0,
      );
      const tangentA = face.axis === 'x' ? 'y' : 'x';
      const tangentB = face.axis === 'z' ? 'y' : 'z';
      const faceCenter = center.clone();
      faceCenter[face.axis] = face.sign < 0 ? box.min[face.axis] : box.max[face.axis];
      if (faceCenter.clone().sub(origin).dot(normal) >= 0) continue;
      for (let i = 0; i < grid; i++) {
        for (let j = 0; j < grid; j++) {
          const point = faceCenter.clone();
          point[tangentA] = THREE.MathUtils.lerp(
            box.min[tangentA], box.max[tangentA], (i + 0.5) / grid,
          );
          point[tangentB] = THREE.MathUtils.lerp(
            box.min[tangentB], box.max[tangentB], (j + 0.5) / grid,
          );
          point[face.axis] += face.sign * 0.008;
          points.push(point);
        }
      }
    }
    if (points.length <= limit) return points;
    const stride = points.length / limit;
    return Array.from({ length: limit }, (_value, index) => points[Math.floor(index * stride)]);
  }

  private applyLiDARCourseState(active: ActiveFlightDemo, snapCamera: boolean): void {
    const course = active.course;
    if (!course) return;
    course.root.updateMatrixWorld(true);
    const sample = this.sampleLiDARCourse(course, active.elapsed);
    const world = course.root.localToWorld(new THREE.Vector3(sample.x, sample.h, sample.z));
    active.root.position.copy(world).sub(active.startWorld);
    active.root.rotation.set(sample.pitch, sample.yaw, sample.roll, 'XYZ');
    active.root.updateMatrixWorld(true);
    this.applyPropSpin(active);
    const forward = active.context.forward.clone().normalize();
    const right = new THREE.Vector3().crossVectors(UP, forward).normalize();
    this.updateCourseCamera(active.context, world, forward, right, active.elapsed, snapCamera, course);
    active.update(active.elapsed, active.duration, world);
    this.setPhase(active, this.coursePhaseAt(active.elapsed));
  }

  private updateCourseCamera(
    context: FlightDemoContext,
    droneWorld: THREE.Vector3,
    forward: THREE.Vector3,
    right: THREE.Vector3,
    elapsed: number,
    snap: boolean,
    course?: LiDARCourseRuntime,
  ): void {
    const camera = context.camera;
    let desired = droneWorld.clone()
      .addScaledVector(forward, -1.8)
      .addScaledVector(right, 0.75)
      .add(new THREE.Vector3(0, 0.85, 0));
    if (course) {
      // Keep the tracking camera above course geometry rather than clipping it.
      const local = course.root.worldToLocal(desired.clone());
      for (const box of course.obstacles) {
        if (local.x > box.min.x - 0.12 && local.x < box.max.x + 0.12
          && local.z > box.min.z - 0.12 && local.z < box.max.z + 0.12
          && local.y < box.max.y + 0.22) {
          local.y = box.max.y + 0.3;
        }
      }
      desired = course.root.localToWorld(local);
    }
    if (snap) camera.position.copy(desired);
    else camera.position.lerp(desired, 0.18);
    const lookTarget = droneWorld.clone()
      .addScaledVector(forward, 0.75)
      .add(new THREE.Vector3(0, 0.12, 0));
    camera.lookAt(lookTarget);
    camera.updateMatrixWorld(true);
    context.controls.target.copy(lookTarget);
    context.controls.update();
    void elapsed;
  }

  private applyPropSpin(active: ActiveFlightDemo): void {
    const angle = this.propsAngle(active.elapsed, active.duration);
    for (const prop of active.context.propellers) {
      prop.object.rotation.z = prop.baseRotationZ + prop.sign * angle;
    }
  }

  private setPhase(active: ActiveFlightDemo, phase: FlightDemoPhase): void {
    if (phase === active.phase) return;
    active.phase = phase;
    this.emitState();
  }

  private coursePhaseAt(elapsed: number): FlightDemoPhase {
    if (elapsed < 1.0) return 'takeoff';
    if (elapsed < 2.0) return 'approach';
    if (elapsed < 9.6) return 'scan';
    if (elapsed < 10.3) return 'result';
    return 'return';
  }

  private propsAngle(elapsed: number, duration: number): number {
    const spin = smooth(elapsed, 0, 0.8) * (1 - smooth(elapsed, duration - 0.8, duration));
    return elapsed * 34 * spin;
  }

  private applyFlightState(snapCamera = false): void {
    const active = this.active;
    if (!active) return;
    if (active.course) {
      this.applyLiDARCourseState(active, snapCamera);
      return;
    }
    const { type, context, root, elapsed, duration, targetCenter } = active;
    const forward = context.forward.clone();
    forward.y = 0;
    if (forward.lengthSq() < 1e-6) forward.set(0, 0, 1);
    forward.normalize();
    const right = new THREE.Vector3().crossVectors(UP, forward).normalize();
    const startWorld = active.startWorld.clone();
    const hoverAltitude = this.groundY + (type === 'thermal' || type === 'camera' ? 2.0 : type === 'lidar' ? 1.45 : 1.6);
    const hoverY = Math.max(startWorld.y + 0.9, hoverAltitude);
    const hoverOffset = new THREE.Vector3(
      forward.x * (type === 'thermal' || type === 'camera' ? 1.2 : type === 'lidar' ? 1.55 : 1.0),
      hoverY - startWorld.y,
      forward.z * (type === 'thermal' || type === 'camera' ? 1.2 : type === 'lidar' ? 1.55 : 1.0),
    );
    const takeoffEnd = 1.2;
    const approachEnd = 2.7;
    const hoverEnd = 3.25;
    const scanEnd = 5.4;
    const resultEnd = 6.4;
    const returnEnd = 7.4;
    let offset = new THREE.Vector3();
    let pitch = 0;
    let roll = 0;
    let yaw = 0;
    if (elapsed < takeoffEnd) {
      const t = ease(elapsed / takeoffEnd);
      offset = new THREE.Vector3(0, (hoverY - startWorld.y) * 0.62 * t, 0);
      pitch = THREE.MathUtils.degToRad(4) * Math.sin(t * Math.PI);
    } else if (elapsed < approachEnd) {
      const t = ease((elapsed - takeoffEnd) / (approachEnd - takeoffEnd));
      offset = new THREE.Vector3(0, (hoverY - startWorld.y) * 0.62, 0)
        .lerp(hoverOffset, t);
      pitch = THREE.MathUtils.degToRad(5) * Math.sin(t * Math.PI);
    } else if (elapsed < scanEnd) {
      offset.copy(hoverOffset);
      if (type === 'lidar') {
        const scanT = THREE.MathUtils.clamp((elapsed - hoverEnd) / (scanEnd - hoverEnd), 0, 1);
        const side = Math.sin(scanT * Math.PI) * 0.65;
        offset.addScaledVector(right, side);
        yaw = -Math.atan2(side, 2.8) * 0.45;
      } else if (type === 'gimbal') {
        const local = elapsed - hoverEnd;
        const env = Math.sin(Math.PI * THREE.MathUtils.clamp(local / Math.max(0.001, scanEnd - hoverEnd), 0, 1));
        roll = Math.sin(local * Math.PI * 1.45) * THREE.MathUtils.degToRad(8) * env;
        pitch = Math.sin(local * Math.PI * 1.05 + 0.4) * THREE.MathUtils.degToRad(6) * env;
      } else {
        const local = elapsed - hoverEnd;
        roll = Math.sin(local * Math.PI * 1.2) * THREE.MathUtils.degToRad(2.2);
        pitch = Math.sin(local * Math.PI * 0.8 + 0.3) * THREE.MathUtils.degToRad(2.0);
        offset.y += Math.sin(local * Math.PI * 1.6) * 0.045;
        if (!context.gimbal) {
          // Without a gimbal the fixed front camera must be aimed by the
          // airframe, so the drone noses down slightly toward the human.
          const inspect = smooth(elapsed, 2.75, 3.6) * (1 - smooth(elapsed, 5.5, 6.3));
          pitch += THREE.MathUtils.degToRad(10) * inspect;
        }
      }
    } else if (elapsed < resultEnd) {
      offset.copy(hoverOffset);
    } else {
      const t = ease(THREE.MathUtils.clamp((elapsed - resultEnd) / (returnEnd - resultEnd), 0, 1));
      offset.copy(hoverOffset).multiplyScalar(1 - t);
      pitch = -THREE.MathUtils.degToRad(3) * Math.sin(t * Math.PI);
    }
    root.position.copy(offset);
    root.rotation.set(pitch, yaw, roll, 'XYZ');
    root.updateMatrixWorld(true);
    const droneWorld = startWorld.clone().add(offset);
    this.applyPropSpin(active);
    this.updateCamera(context, droneWorld, targetCenter, forward, right, type, elapsed, snapCamera);
    active.update(elapsed, duration, droneWorld);
    this.setPhase(active, this.phaseAt(elapsed));
  }

  private updateCamera(
    context: FlightDemoContext,
    droneWorld: THREE.Vector3,
    targetCenter: THREE.Vector3,
    forward: THREE.Vector3,
    right: THREE.Vector3,
    type: FlightDemoType,
    elapsed: number,
    snap: boolean,
  ): void {
    const camera = context.camera;
    if (type === 'gimbal') {
      // Keep the airframe, the physical gimbal and the target in one readable
      // composition; the preview panel shows what the gimbal camera sees.
      const desired = droneWorld.clone()
        .addScaledVector(forward, -2.4)
        .addScaledVector(right, -1.25)
        .add(new THREE.Vector3(0, 1.25, 0));
      if (snap) camera.position.copy(desired);
      else camera.position.lerp(desired, 0.2);
      const lookTarget = droneWorld.clone()
        .addScaledVector(forward, 1.55)
        .add(new THREE.Vector3(0, 0.32, 0));
      camera.lookAt(lookTarget);
      camera.updateMatrixWorld(true);
      context.controls.target.copy(lookTarget);
      context.controls.update();
      return;
    }
    const closer = smooth(elapsed, 5.0, 5.8) * (1 - smooth(elapsed, 6.4, 7.0));
    const civilian = type === 'thermal' || type === 'camera';
    const behind = (civilian ? 1.7 : 2.0) - closer * (civilian ? 0.2 : 0.3);
    const side = (civilian ? 0.95 : type === 'lidar' ? 1.05 : 0.9) - closer * 0.1;
    const desired = droneWorld.clone()
      .addScaledVector(forward, -behind)
      .addScaledVector(right, side)
      .add(new THREE.Vector3(0, civilian ? 1.05 : 1.15, 0));
    if (snap) camera.position.copy(desired);
    else camera.position.lerp(desired, 0.22);
    camera.lookAt(targetCenter);
    camera.updateMatrixWorld(true);
    context.controls.target.copy(targetCenter);
    context.controls.update();
  }

  private phaseAt(elapsed: number): FlightDemoPhase {
    if (elapsed < 1.2) return 'takeoff';
    if (elapsed < 2.7) return 'approach';
    if (elapsed < 3.25) return 'hover';
    if (elapsed < 5.4) return 'scan';
    if (elapsed < 6.4) return 'result';
    return 'return';
  }

  private finish(): void {
    const active = this.active;
    if (!active) return;
    this.active = undefined;
    this.onStateChange?.({ active: false, phase: 'cleanup', elapsed: 0, duration: 0, canExit: false });
    const { context, savedFrame, savedCamera, savedControls } = active;
    context.preview.close();
    const frame = context.frame;
    const originalParent = savedFrame.parent ?? this.scene;
    originalParent.attach(frame);
    frame.position.copy(savedFrame.position);
    frame.quaternion.copy(savedFrame.quaternion);
    frame.scale.copy(savedFrame.scale);
    context.camera.position.copy(savedCamera.position);
    context.camera.quaternion.copy(savedCamera.quaternion);
    context.camera.fov = savedCamera.fov;
    context.camera.updateProjectionMatrix();
    context.controls.target.copy(savedControls.target);
    context.controls.enabled = savedControls.enabled;
    context.controls.minDistance = savedControls.minDistance;
    context.controls.maxDistance = savedControls.maxDistance;
    context.controls.update();
    for (const prop of context.propellers) prop.object.rotation.z = prop.baseRotationZ;
    if (active.gimbalBase && context.gimbal) {
      context.gimbal.yaw.quaternion.copy(active.gimbalBase.yawQuaternion);
      context.gimbal.camera.quaternion.copy(active.gimbalBase.cameraQuaternion);
    }
    active.dispose();
    active.root.removeFromParent();
    active.environment.removeFromParent();
  }

  private emitState(): void {
    this.onStateChange?.(this.state);
  }
}
