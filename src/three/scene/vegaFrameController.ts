import * as THREE from 'three';
import { VEGA_FRAME_TIMING } from '../animationTimings';
import { createVegaAvionicsDetails } from './vegaAvionics';
import { createVegaStabilizerArm } from './vegaStabilizers';
import { createVegaShellController } from './vegaShellController';
import { createVegaFrontCameraBracket } from './vegaFrontCameraBracket';
import { VEGA_FRONT_CAMERA_SLOT, VEGA_SHELL_TIMING } from '../vegaInternalModels';
import { prepareVegaMotorMountAnchor } from '../vegaMountAnchors';

export type VegaFrameState = 'core' | 'quad' | 'hexa';

export function vegaStateForRotorCount(rotorCount?: number): VegaFrameState {
  if (rotorCount === 4) return 'quad';
  if (rotorCount === 6) return 'hexa';
  return 'core';
}

export interface VegaFrameTemplates {
  /** Approved neutral state GLB scene/template (provides shared base + neutral shell). */
  core: THREE.Object3D;
  /** Approved Quad state GLB scene/template (provides Quad shell + four arm/mount units). */
  quad: THREE.Object3D;
  /** Approved Hexa state GLB scene/template (provides Hexa shell + six arm/mount units). */
  hexa: THREE.Object3D;
}

export interface VegaFrameController {
  readonly root: THREE.Group;
  readonly internalElectronicsRoot: THREE.Group;
  /** Persistent front-nose mount on the shared chassis (not the moving shell). */
  readonly frontCameraMount: THREE.Group;
  readonly target: VegaFrameState;
  readonly isAnimating: boolean;
  readonly duration: number;
  readonly time: number;
  setTarget(state: VegaFrameState, options?: { animate?: boolean }): void;
  update(deltaSeconds: number): boolean;
  seek(seconds: number): boolean;
  finish(): void;
  cancel(): void;
  getVisibleShell(): VegaFrameState | undefined;
  getVisibleArmCount(): number;
  /** Independent removable white-shell controls. */
  openShell(): void;
  closeShell(): void;
  cancelShell(): void;
  restoreShell(): void;
  isShellOpen(): boolean;
  isShellAnimating(): boolean;
  getShellOpenAmount(): number;
  readonly shellDuration: number;
}

interface ShellEntry {
  state: VegaFrameState;
  group: THREE.Group;
}

interface RotorUnit {
  layout: 'quad' | 'hexa';
  index: number;
  wrapper: THREE.Group;
  radial: THREE.Vector3;
  armName: string;
  mountName: string;
  clampLatch?: THREE.Object3D;
  clampLatchBaseY: number;
}

/** Clamp latch opens outward before arm removal and closes after seating. */
const VEGA_ARM_LATCH_OPEN_ANGLE = -Math.PI * 0.38;

interface ArmTiming {
  unit: RotorUnit;
  start: number;
  duration: number;
}

interface ShellTiming {
  entry: ShellEntry;
  start: number;
  duration: number;
}

interface TransitionPlan {
  from: VegaFrameState;
  to: VegaFrameState;
  duration: number;
  shellOut: ShellTiming;
  shellIn: ShellTiming;
  armsOut: ArmTiming[];
  armsIn: ArmTiming[];
}

interface MotionState {
  plan: TransitionPlan;
  time: number;
}

const ARM_COUNTS: Readonly<Record<VegaFrameState, number>> = {
  core: 0, quad: 4, hexa: 6,
};

const SHELL_VARIANTS: Readonly<Record<VegaFrameState, string>> = {
  core: 'Neutral', quad: 'Quad', hexa: 'Hexa',
};

function templateRoot(template: THREE.Object3D): THREE.Object3D {
  return template.getObjectByName('Vega_Root') ?? template;
}

function shellNodeNames(variant: string): (name: string) => boolean {
  const base = `VegaShell_${variant}`;
  return (name) => name === base || name.startsWith(`${base}_`);
}

function buildShell(
  template: THREE.Object3D,
  state: VegaFrameState,
): THREE.Group {
  const variant = SHELL_VARIANTS[state];
  const root = templateRoot(template);
  const nodes = root.children.filter((child) => shellNodeNames(variant)(child.name));
  if (!nodes.some((node) => node.name === `VegaShell_${variant}`)) {
    throw new Error(`VEGA template is missing shell VegaShell_${variant}.`);
  }
  const group = new THREE.Group();
  group.name = `VegaShellGroup_${variant}`;
  for (const node of nodes) group.add(node.clone(true));
  return group;
}

function buildSharedBase(coreTemplate: THREE.Object3D): THREE.Group {
  const root = templateRoot(coreTemplate);
  const nodes = root.children.filter((child) =>
    child.name.startsWith('VegaCore_') || child.name.startsWith('VegaLanding_'));
  if (!nodes.some((node) => node.name === 'VegaCore_LowerChassis')) {
    throw new Error('VEGA core template is missing VegaCore_LowerChassis.');
  }
  const group = new THREE.Group();
  group.name = 'VegaSharedBase';
  for (const node of nodes) group.add(node.clone(true));
  return group;
}

function parseRotorPartNames(
  template: THREE.Object3D,
  layout: 'quad' | 'hexa',
  expectedCount: number,
): { arms: Map<number, THREE.Object3D>; mounts: Map<number, THREE.Object3D> } {
  const root = templateRoot(template);
  const arms = new Map<number, THREE.Object3D>();
  const mounts = new Map<number, THREE.Object3D>();
  for (const child of root.children) {
    const armMatch = /^VegaArm_(\d+)$/.exec(child.name);
    if (armMatch) {
      arms.set(Number(armMatch[1]), child);
      continue;
    }
    const mountMatch = /^VegaMotorMount_(\d+)$/.exec(child.name);
    if (mountMatch) mounts.set(Number(mountMatch[1]), child);
  }
  if (arms.size !== expectedCount || mounts.size !== expectedCount) {
    throw new Error(
      `VEGA ${layout} template requires ${expectedCount} arms and mounts; `
      + `found ${arms.size} arms and ${mounts.size} mounts.`,
    );
  }
  for (let index = 1; index <= expectedCount; index++) {
    if (!arms.has(index) || !mounts.has(index)) {
      throw new Error(`VEGA ${layout} template is missing rotor position ${index}.`);
    }
  }
  return { arms, mounts };
}

function buildRotorUnits(
  template: THREE.Object3D,
  layout: 'quad' | 'hexa',
  root: THREE.Group,
): RotorUnit[] {
  const label = layout === 'quad' ? 'Quad' : 'Hexa';
  const expectedCount = ARM_COUNTS[layout];
  const { arms, mounts } = parseRotorPartNames(template, layout, expectedCount);
  const units: RotorUnit[] = [];
  for (let index = 1; index <= expectedCount; index++) {
    const suffix = String(index).padStart(2, '0');
    const arm = arms.get(index)!;
    const mount = mounts.get(index)!;
    const armClone = arm.clone(true);
    armClone.name = `VegaArm_${label}_${suffix}`;
    let clampLatch: THREE.Object3D | undefined;
    armClone.traverse((part) => {
      if (!clampLatch && /_ClampLatch$/.test(part.name)) clampLatch = part;
    });
    if (clampLatch) {
      // Keep clamp-latch names distinct from the /^VegaArm_/ arm-root count.
      clampLatch.name = `VegaClampLatch_${label}_${suffix}`;
      clampLatch.userData.vegaArmLatch = true;
    }
    const mountClone = prepareVegaMotorMountAnchor(
      mount.clone(true),
      `VegaMotorMount_${label}_${suffix}`,
    );
    const wrapper = new THREE.Group();
    wrapper.name = `VegaRotorUnit_${label}_${suffix}`;
    wrapper.add(armClone, mountClone);
    const radial = new THREE.Vector3(arm.position.x, 0, arm.position.z);
    if (radial.lengthSq() < 1e-8) radial.set(1, 0, 0);
    radial.normalize();
    wrapper.add(createVegaStabilizerArm(layout, index, mount.position, radial));
    root.add(wrapper);
    units.push({
      layout,
      index,
      wrapper,
      radial,
      armName: armClone.name,
      mountName: mountClone.name,
      clampLatch,
      clampLatchBaseY: clampLatch?.rotation.y ?? 0,
    });
  }
  return units;
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function easeInOutCubic(value: number): number {
  const t = clamp01(value);
  return t < 0.5 ? 4 * t * t * t : 1 - ((-2 * t + 2) ** 3) / 2;
}

function easeOutCubic(value: number): number {
  const t = clamp01(value);
  return 1 - (1 - t) ** 3;
}

export function createVegaFrameController(
  templates: VegaFrameTemplates,
  initial: VegaFrameState = 'core',
): VegaFrameController {
  const root = new THREE.Group();
  root.name = 'Vega_Root';

  const baseGroup = buildSharedBase(templates.core);
  root.add(baseGroup);
  root.add(createVegaAvionicsDetails());
  // Persistent, separate modular electronics container. The shell animation
  // never moves this root, the shared base or the arms.
  const internalElectronicsRoot = new THREE.Group();
  internalElectronicsRoot.name = 'VegaInternalElectronics';
  root.add(internalElectronicsRoot);
  // The integrated front RGB camera attaches to the shared chassis
  // nose and therefore remains stationary when the removable white shell opens
  // or the Quad/Hexa layout transitions run.
  const frontCameraMount = new THREE.Group();
  frontCameraMount.name = 'VegaFrontCameraMount';
  frontCameraMount.position.set(...VEGA_FRONT_CAMERA_SLOT);
  frontCameraMount.userData.vegaFrontCameraMount = true;
  frontCameraMount.add(createVegaFrontCameraBracket());
  baseGroup.add(frontCameraMount);

  const shellEntries: ShellEntry[] = [
    { state: 'core', group: buildShell(templates.core, 'core') },
    { state: 'quad', group: buildShell(templates.quad, 'quad') },
    { state: 'hexa', group: buildShell(templates.hexa, 'hexa') },
  ];
  for (const entry of shellEntries) root.add(entry.group);

  const unitsByLayout: Readonly<Record<'quad' | 'hexa', RotorUnit[]>> = {
    quad: buildRotorUnits(templates.quad, 'quad', root),
    hexa: buildRotorUnits(templates.hexa, 'hexa', root),
  };
  const allUnits = [...unitsByLayout.quad, ...unitsByLayout.hexa];

  root.traverse((part) => {
    if ((part as THREE.Mesh).isMesh) {
      const mesh = part as THREE.Mesh;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    }
  });

  const shellByState = new Map(shellEntries.map((entry) => [entry.state, entry]));

  const applyShellOpenPose = (): void => {
    const amount = shellController.amount;
    for (const entry of shellEntries) {
      if (entry.group.visible) {
        entry.group.position.set(
          0,
          VEGA_SHELL_TIMING.liftHeight * amount,
          -VEGA_SHELL_TIMING.slideBack * amount,
        );
      } else {
        entry.group.position.set(0, 0, 0);
      }
    }
  };

  const shellController = createVegaShellController({
    apply: () => applyShellOpenPose(),
    openSeconds: VEGA_SHELL_TIMING.openSeconds,
    closeSeconds: VEGA_SHELL_TIMING.closeSeconds,
  });

  const applyClampLatch = (unit: RotorUnit, openAmount: number): void => {
    if (!unit.clampLatch) return;
    unit.clampLatch.rotation.y = unit.clampLatchBaseY
      + VEGA_ARM_LATCH_OPEN_ANGLE * clamp01(openAmount);
  };

  const applyState = (state: VegaFrameState): void => {
    for (const entry of shellEntries) {
      entry.group.visible = entry.state === state;
      entry.group.position.set(0, 0, 0);
    }
    for (const unit of allUnits) {
      unit.wrapper.visible = unit.layout === state;
      unit.wrapper.position.set(0, 0, 0);
      applyClampLatch(unit, 0);
    }
    applyShellOpenPose();
  };

  const createPlan = (from: VegaFrameState, to: VegaFrameState): TransitionPlan => {
    const timing = VEGA_FRAME_TIMING;
    const countOut = ARM_COUNTS[from];
    const countIn = ARM_COUNTS[to];
    const armsOut: ArmTiming[] = [];
    if (from !== 'core') {
      for (let index = 0; index < countOut; index++) {
        armsOut.push({
          unit: unitsByLayout[from][index],
          start: index * timing.armStagger,
          duration: timing.armRemove,
        });
      }
    }
    const armsOutEnd = armsOut.length > 0
      ? timing.armRemove + (armsOut.length - 1) * timing.armStagger
      : 0;
    const shellOutStart = from === 'core' ? 0 : armsOutEnd;
    const shellInStart = shellOutStart + timing.shellLift;

    const armsIn: ArmTiming[] = [];
    if (to !== 'core') {
      const overlap = from === 'core' ? timing.coreArmOverlap : timing.layoutArmOverlap;
      const armsInStart = shellInStart + overlap;
      for (let index = 0; index < countIn; index++) {
        armsIn.push({
          unit: unitsByLayout[to][index],
          start: armsInStart + index * timing.armStagger,
          duration: timing.armInstall,
        });
      }
    }
    const shellInEnd = shellInStart + timing.shellSeat;
    const lastArmInEnd = armsIn.length > 0
      ? armsIn[armsIn.length - 1].start + timing.armInstall
      : 0;
    const duration = Math.max(shellInEnd, lastArmInEnd);
    return {
      from,
      to,
      duration,
      shellOut: {
        entry: shellByState.get(from)!,
        start: shellOutStart,
        duration: timing.shellLift,
      },
      shellIn: {
        entry: shellByState.get(to)!,
        start: shellInStart,
        duration: timing.shellSeat,
      },
      armsOut,
      armsIn,
    };
  };

  const applyArmOffset = (unit: RotorUnit, amount: number): void => {
    unit.wrapper.position.copy(unit.radial).multiplyScalar(
      VEGA_FRAME_TIMING.armRadialOffset * amount,
    );
    unit.wrapper.position.y = -VEGA_FRAME_TIMING.armVerticalOffset * amount;
  };

  const applyTransition = (plan: TransitionPlan, time: number): void => {
    const timing = VEGA_FRAME_TIMING;
    for (const entry of shellEntries) {
      entry.group.visible = false;
      entry.group.position.set(0, 0, 0);
    }
    for (const unit of allUnits) {
      unit.wrapper.visible = false;
      unit.wrapper.position.set(0, 0, 0);
      applyClampLatch(unit, 0);
    }

    // Outgoing shell lifts clear before it disappears.
    const out = plan.shellOut;
    if (time < out.start + out.duration) {
      out.entry.group.visible = true;
      const lifted = easeInOutCubic((time - out.start) / out.duration);
      out.entry.group.position.y = timing.shellLiftHeight * lifted;
    }

    // Incoming shell appears only after the outgoing shell is gone.
    const incoming = plan.shellIn;
    if (time >= incoming.start) {
      incoming.entry.group.visible = true;
      const seated = easeInOutCubic((time - incoming.start) / incoming.duration);
      incoming.entry.group.position.y = timing.shellSeatHeight * (1 - seated);
    }

    for (const timingOut of plan.armsOut) {
      if (time < timingOut.start) {
        timingOut.unit.wrapper.visible = true;
        applyArmOffset(timingOut.unit, 0);
        applyClampLatch(timingOut.unit, 0);
      } else if (time < timingOut.start + timingOut.duration) {
        timingOut.unit.wrapper.visible = true;
        const progress = clamp01((time - timingOut.start) / timingOut.duration);
        // Release the clamp latch first, then slide the arm clear of its base.
        const latchOpen = easeOutCubic(clamp01(progress / 0.32));
        const travel = easeInOutCubic(clamp01((progress - 0.14) / 0.86));
        applyArmOffset(timingOut.unit, travel);
        applyClampLatch(timingOut.unit, latchOpen);
      }
    }

    for (const timingIn of plan.armsIn) {
      if (time < timingIn.start) continue;
      timingIn.unit.wrapper.visible = true;
      if (time < timingIn.start + timingIn.duration) {
        const progress = clamp01((time - timingIn.start) / timingIn.duration);
        // Slide the arm into its base, then close and lock the clamp latch.
        const travel = 1 - easeOutCubic(clamp01(progress / 0.72));
        const latchOpen = 1 - easeInOutCubic(clamp01((progress - 0.68) / 0.32));
        applyArmOffset(timingIn.unit, travel);
        applyClampLatch(timingIn.unit, latchOpen);
      } else {
        applyArmOffset(timingIn.unit, 0);
        applyClampLatch(timingIn.unit, 0);
      }
    }
  };

  let targetState: VegaFrameState = initial;
  let motion: MotionState | undefined;
  let lastDuration = 0;

  const finishMotion = (): void => {
    if (!motion) return;
    applyState(targetState);
    motion = undefined;
  };

  applyState(initial);

  const setTarget = (
    next: VegaFrameState,
    options?: { animate?: boolean },
  ): void => {
    const animate = options?.animate ?? true;
    if (next === targetState) {
      if (!animate && motion) finishMotion();
      else if (!motion) applyState(targetState);
      return;
    }
    if (motion) {
      // Safely cancel an obsolete transition at its own final state, then
      // start the new transition from that settled configuration.
      applyState(targetState);
      motion = undefined;
    }
    // Layout exchange owns the shell lift briefly; seat a removed cover first
    // so no stale open/close animation can fight the frame transition.
    shellController.restore();
    const from = targetState;
    targetState = next;
    if (!animate) {
      lastDuration = 0;
      applyState(targetState);
      return;
    }
    const plan = createPlan(from, targetState);
    motion = { plan, time: 0 };
    lastDuration = plan.duration;
    applyTransition(plan, 0);
  };

  const update = (deltaSeconds: number): boolean => {
    let changed = false;
    if (motion) {
      const plan = motion.plan;
      motion.time = Math.min(plan.duration, motion.time + Math.max(0, deltaSeconds));
      applyTransition(plan, motion.time);
      if (motion.time >= plan.duration) {
        applyState(targetState);
        motion = undefined;
      }
      changed = true;
    }
    if (shellController.update(deltaSeconds)) changed = true;
    return changed;
  };

  const seek = (seconds: number): boolean => {
    if (!motion) return false;
    const plan = motion.plan;
    motion.time = Math.max(0, Math.min(plan.duration, seconds));
    applyTransition(plan, motion.time);
    if (motion.time >= plan.duration) {
      applyState(targetState);
      motion = undefined;
    }
    return true;
  };

  const openShell = (): void => {
    if (motion) finishMotion();
    shellController.open();
    applyShellOpenPose();
  };
  const closeShell = (): void => {
    shellController.close();
    applyShellOpenPose();
  };
  const cancelShell = (): void => {
    shellController.cancel();
    applyShellOpenPose();
  };
  const restoreShell = (): void => {
    shellController.restore();
    applyShellOpenPose();
  };

  return {
    root,
    internalElectronicsRoot,
    frontCameraMount,
    get target() { return targetState; },
    get isAnimating() { return motion !== undefined; },
    get duration() { return lastDuration; },
    get time() { return motion?.time ?? 0; },
    setTarget,
    update,
    seek,
    finish: finishMotion,
    cancel: () => {
      finishMotion();
      shellController.cancel();
      applyShellOpenPose();
    },
    getVisibleShell() {
      const visible = shellEntries.filter((entry) => entry.group.visible);
      return visible.length === 1 ? visible[0].state : undefined;
    },
    getVisibleArmCount() {
      return allUnits.reduce((count, unit) => count + (unit.wrapper.visible ? 1 : 0), 0);
    },
    openShell,
    closeShell,
    cancelShell,
    restoreShell,
    isShellOpen: () => shellController.targetOpen,
    isShellAnimating: () => shellController.isAnimating,
    getShellOpenAmount: () => shellController.amount,
    get shellDuration() { return shellController.duration; },
  };
}
