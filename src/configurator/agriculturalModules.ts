import type {
  AgriculturalModule,
  DroneConfiguration,
  Frame,
  MissionType,
} from './types';
import {
  WATER_KG_PER_LITRE,
  agriculturalModules,
  getAgriculturalModule,
} from '../data/agriculturalModules';
import {
  resolveFrameLayoutProfileForConfiguration,
  type FrameLayoutProfileOptions,
} from './frameLayoutProfiles';

export const AGRICULTURAL_MODULES_CATEGORY_ID = 'agricultural-modules';
export const VEGA_AGRICULTURAL_FRAME_ID = 'frame-aster-680';
export const VEGA_ARM_COUNTS = [4, 6] as const;

export interface AgriculturalPrerequisite {
  id: string;
  label: string;
}

export interface AgriculturalCompatibilityContext {
  mission?: MissionType;
  frame?: Pick<Frame, 'id' | 'name' | 'allowedRotorCounts'>;
  /** Selection input representing the physical arm layout (4 or 6 arms). */
  rotorCount?: number;
  agriculturalModule?: AgriculturalModule;
}

export type AgriculturalAvailabilityState = 'available' | 'locked' | 'unavailable';

export interface AgriculturalAvailability {
  state: AgriculturalAvailabilityState;
  selectable: boolean;
  reason?: string;
  missing: AgriculturalPrerequisite[];
}

const MISSION_LABEL: Readonly<Record<MissionType, string>> = {
  agriculture: 'Agriculture',
  delivery: 'Delivery',
  professional: 'Inspection & Monitoring',
  custom: 'Custom Build',
};

function unavailable(reason: string): AgriculturalAvailability {
  return { state: 'unavailable', selectable: false, reason, missing: [] };
}

function locked(reason: string, missing: AgriculturalPrerequisite[] = []): AgriculturalAvailability {
  return { state: 'locked', selectable: false, reason, missing };
}

function available(): AgriculturalAvailability {
  return { state: 'available', selectable: true, missing: [] };
}

function isMissionAllowedForAgriculturalModules(mission: MissionType | undefined): boolean {
  return mission === 'agriculture' || mission === 'custom';
}

function hasSelectedArmLayout(armCount: number | undefined): armCount is 4 | 6 {
  return armCount === 4 || armCount === 6;
}

function resolveContextArmCount(
  context: AgriculturalCompatibilityContext,
  options?: FrameLayoutProfileOptions,
): number | undefined {
  if (!context.frame) return context.rotorCount;
  return resolveFrameLayoutProfileForConfiguration({
    frame: context.frame,
    rotorCount: context.rotorCount,
  }, options)?.armCount;
}

/**
 * Category-level availability for the Agricultural Modules catalogue area.
 * Simulator product-selection rules only; no real-world payload rating is
 * claimed.
 */
export function getAgriculturalModulesCategoryAvailability(
  context: AgriculturalCompatibilityContext,
  options?: FrameLayoutProfileOptions,
): AgriculturalAvailability {
  if (!context.mission) {
    return locked('Select a mission first.', [{ id: 'mission', label: 'Mission selection' }]);
  }
  if (context.frame && context.frame.id !== VEGA_AGRICULTURAL_FRAME_ID) {
    return unavailable('Agricultural Modules are available only for VEGA agricultural drones.');
  }
  if (!context.frame) {
    return locked('Install a VEGA frame first.', [{ id: 'frame', label: 'Frame' }]);
  }
  if (!isMissionAllowedForAgriculturalModules(context.mission)) {
    return unavailable(
      `Agricultural Modules are not available for the ${MISSION_LABEL[context.mission]} mission. `
      + 'Select Agriculture or Custom Build.',
    );
  }
  if (!hasSelectedArmLayout(resolveContextArmCount(context, options))) {
    return locked(
      'Select a VEGA Quad (4 arms) or Hexa (6 arms) configuration first.',
      [{ id: 'rotorCount', label: 'Rotor configuration' }],
    );
  }
  return available();
}

/**
 * Compatibility of a single agricultural module option. Compatibility is
 * strictly derived from the configured VEGA frame arm count (4 or 6), never
 * from individual motor or propeller counts; coaxial layouts share the same
 * arm-count limits.
 */
export function getAgriculturalModuleOptionAvailability(
  module: AgriculturalModule,
  context: AgriculturalCompatibilityContext,
  options?: FrameLayoutProfileOptions,
): AgriculturalAvailability {
  if (!context.mission) {
    return locked('Select a mission first.', [{ id: 'mission', label: 'Mission selection' }]);
  }
  if (context.frame && !module.compatibleFrameIds.includes(context.frame.id)) {
    return unavailable('Agricultural tanks are available only on VEGA agricultural drones.');
  }
  if (!context.frame) {
    return locked('Install a VEGA frame first.', [{ id: 'frame', label: 'Frame' }]);
  }
  if (!module.missionIds.includes(context.mission)) {
    return unavailable(
      `${module.name} is not available for the ${MISSION_LABEL[context.mission]} mission. `
      + 'Agricultural Modules are available only under Agriculture and Custom Build.',
    );
  }
  const armCount = resolveContextArmCount(context, options);
  if (!hasSelectedArmLayout(armCount)) {
    return locked(
      'Select a VEGA Quad (4 arms) or Hexa (6 arms) configuration first.',
      [{ id: 'rotorCount', label: 'Rotor configuration' }],
    );
  }
  if (!module.compatibleRotorCounts.includes(armCount)) {
    const arms = armCount;
    return unavailable(
      `${module.name} requires a VEGA Hexa (6-arm) configuration. `
      + `The selected VEGA ${arms === 4 ? 'Quad (4 arms)' : `${arms}-arm layout`} `
      + 'supports the Compact Tank (5 L) only.',
    );
  }
  return available();
}

/** Returns a removal/incompatibility reason, or undefined when compatible. */
export function getAgriculturalModuleIncompatibilityReason(
  module: AgriculturalModule,
  context: AgriculturalCompatibilityContext,
  options?: FrameLayoutProfileOptions,
): string | undefined {
  const availability = getAgriculturalModuleOptionAvailability(module, context, options);
  return availability.selectable ? undefined : (availability.reason ?? 'Incompatible configuration.');
}

export function canInstallAgriculturalModule(
  module: AgriculturalModule,
  configuration: Readonly<DroneConfiguration>,
  options?: FrameLayoutProfileOptions,
): boolean {
  return getAgriculturalModuleOptionAvailability(module, {
    mission: configuration.mission,
    frame: configuration.frame,
    rotorCount: configuration.rotorCount,
  }, options).selectable;
}

export function getCompatibleAgriculturalModules(
  context: AgriculturalCompatibilityContext,
  options?: FrameLayoutProfileOptions,
): AgriculturalModule[] {
  return agriculturalModules.filter((module) =>
    getAgriculturalModuleOptionAvailability(module, context, options).selectable);
}

export function isLiquidTankModule(
  module: AgriculturalModule | undefined,
): module is AgriculturalModule & { capacityL: number } {
  return Boolean(module && module.family === 'liquid-tank'
    && module.capacityL !== undefined && Number.isFinite(module.capacityL)
    && module.capacityL > 0);
}

export function getTankCapacityL(tank: AgriculturalModule | undefined): number | undefined {
  return isLiquidTankModule(tank) ? tank.capacityL : undefined;
}

/** Physical liquid volume represented by payloadKg (1 L water = 1 kg). */
export function getTankLiquidVolumeL(
  payloadKg: number,
  tank: AgriculturalModule | undefined,
): number {
  if (!tank || !isLiquidTankModule(tank)) return 0;
  const mass = Number.isFinite(payloadKg) && payloadKg > 0 ? payloadKg : 0;
  return Math.max(0, Math.min(tank.capacityL, mass / WATER_KG_PER_LITRE));
}

/** Tank fill percentage relative to the selected tank capacity (0..100). */
export function getTankFillPercent(
  payloadKg: number,
  tank: AgriculturalModule | undefined,
): number {
  if (!tank || !isLiquidTankModule(tank)) return 0;
  return (getTankLiquidVolumeL(payloadKg, tank) / tank.capacityL) * 100;
}

export function clampLiquidVolumeL(
  volumeL: number,
  tank: AgriculturalModule,
): { volumeL: number; clamped: boolean; previousVolumeL: number } {
  if (!isLiquidTankModule(tank)) {
    return { volumeL: 0, clamped: false, previousVolumeL: 0 };
  }
  const previousVolumeL = Number.isFinite(volumeL) && volumeL > 0
    ? volumeL / WATER_KG_PER_LITRE
    : 0;
  const clampedVolume = Math.max(0, Math.min(tank.capacityL, previousVolumeL));
  return {
    volumeL: clampedVolume,
    clamped: clampedVolume < previousVolumeL - 1e-9,
    previousVolumeL,
  };
}

/** Drone loading percentage against the resolved frame payload capacity. */
export function getFrameLoadPercent(
  payloadKg: number,
  frame: { readonly maxPayloadKg: number } | undefined,
): number | undefined {
  if (!frame || !Number.isFinite(frame.maxPayloadKg) || frame.maxPayloadKg <= 0) {
    return undefined;
  }
  const payload = Number.isFinite(payloadKg) && payloadKg > 0 ? payloadKg : 0;
  return (payload / frame.maxPayloadKg) * 100;
}

export type PayloadLoadBand = 'green' | 'yellow' | 'orange' | 'red' | 'none';

/** Visual-only loading indicator thresholds; validator rules stay authoritative. */
export function getPayloadLoadBand(percent: number | undefined): PayloadLoadBand {
  if (percent === undefined || !Number.isFinite(percent)) return 'none';
  if (percent <= 60) return 'green';
  if (percent <= 80) return 'yellow';
  if (percent <= 100) return 'orange';
  return 'red';
}

export function getRemainingPayloadKg(
  payloadKg: number,
  frame: { readonly maxPayloadKg: number } | undefined,
): number | undefined {
  if (!frame || !Number.isFinite(frame.maxPayloadKg)) return undefined;
  const payload = Number.isFinite(payloadKg) && payloadKg > 0 ? payloadKg : 0;
  return frame.maxPayloadKg - payload;
}

export { getAgriculturalModule };
