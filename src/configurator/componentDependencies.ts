import type {
  AgriculturalModule, DroneConfiguration, ElectronicComponent, Frame, MissionType,
  PropulsionArchitecture,
} from './types';
import {
  getMissionProfile, isFrameAvailableForMission, isImplementedFrame,
  isOptionalElectronicsAvailableForMission, unavailableFrameReason,
} from './missionProfiles';
import { isMotorSupportedByFrame } from './motorCompatibility';
import { isPropellerSupportedByFrame } from './propellerCompatibility';
import { isEscSupportedByFrame } from './escCompatibility';
import { isBatterySupportedByFrame } from './batteryCompatibility';
import { getPropulsionArchitecture, VEGA_FRAME_ID } from './propulsionArchitecture';
import {
  resolveFrameArmCounts,
  resolveFrameLayoutProfileForConfiguration,
} from './frameLayoutProfiles';
import {
  MULTISPECTRAL_CAMERA_ID,
  getMultispectralCameraUnavailableReason,
} from './multispectralCamera';
import { electronics as electronicsCatalog } from '../data/electronics';
import { agriculturalModules } from '../data/agriculturalModules';
import {
  AGRICULTURAL_MODULES_CATEGORY_ID,
  getAgriculturalModuleOptionAvailability,
  getAgriculturalModulesCategoryAvailability,
  getAgriculturalModuleIncompatibilityReason,
  isLiquidTankModule,
} from './agriculturalModules';

export type ComponentState = 'installed' | 'available' | 'locked' | 'unavailable';

export interface MissingPrerequisite {
  id: string;
  label: string;
}

export interface ComponentDependencyNode {
  id: string;
  name: string;
  requires: readonly string[];
  implemented: boolean;
  optional?: boolean;
  slot?: string;
  exclusive?: boolean;
  missionIds?: readonly MissionType[];
}

export interface DependencyContext {
  mission?: MissionType;
  frame?: Frame;
  rotorCount?: number;
  /** Normalized propulsion architecture for the selected frame. */
  propulsionArchitecture?: PropulsionArchitecture;
  motor?: DroneConfiguration['motor'];
  propeller?: DroneConfiguration['propeller'];
  esc?: DroneConfiguration['esc'];
  battery?: DroneConfiguration['battery'];
  electronics: readonly ElectronicComponent[];
  agriculturalModule?: AgriculturalModule;
  payloadKg?: number;
}

export interface ComponentAvailability {
  category: string;
  optionId?: string;
  state: ComponentState;
  installed: boolean;
  selectable: boolean;
  implemented: boolean;
  installedId?: string;
  missing: MissingPrerequisite[];
  reason?: string;
}

export interface RemovedDependent {
  field: 'frame' | 'rotorCount' | 'motor' | 'propeller' | 'esc' | 'battery'
    | 'electronics' | 'agriculturalModule';
  id: string;
  name: string;
  reason: string;
}

export interface ReconcileResult {
  configuration: DroneConfiguration;
  removed: RemovedDependent[];
}

const OPTIONAL_ELECTRONICS_IDS = [
  'electronics-camera',
  'electronics-multispectral-camera',
  'electronics-thermal-camera',
  'electronics-gimbal',
  'electronics-lidar',
] as const;

export const VEGA_REQUIRED_ELECTRONICS_IDS = ['electronics-camera'] as const;

/**
 * VEGA-specific electronics policy. The shared `electronics-camera` record is
 * required only in the VEGA frame context, while Aster keeps its optional
 * camera/gimbal/thermal/LiDAR behavior. These rules are presentation/config
 * policy only; no new mass or power specifications are introduced.
 */
export function isVegaFrame(frameId: string | undefined): boolean {
  return frameId === VEGA_FRAME_ID;
}

export function isElectronicsRequiredForFrame(
  electronicsId: string,
  frameId: string | undefined,
): boolean {
  return isVegaFrame(frameId)
    && (VEGA_REQUIRED_ELECTRONICS_IDS as readonly string[]).includes(electronicsId);
}

export function getRequiredElectronicsForFrame(
  frameId: string | undefined,
  list: readonly ElectronicComponent[] = electronicsCatalog,
): ElectronicComponent[] {
  const required = list.filter((component) => component.required);
  if (!isVegaFrame(frameId)) return required;
  for (const id of VEGA_REQUIRED_ELECTRONICS_IDS) {
    if (required.some((component) => component.id === id)) continue;
    const component = list.find((item) => item.id === id);
    if (component) required.push(component);
  }
  return required;
}

/** Returns the VEGA frame policy reason when an electronics module is not
 * available on VEGA (gimbal, thermal camera, reserved LiDAR). */
export function getVegaElectronicsUnavailableReason(
  electronicsId: string,
  frameId: string | undefined,
): string | undefined {
  if (!isVegaFrame(frameId)) return undefined;
  if (electronicsId === 'electronics-gimbal') {
    return 'Gimbal is unavailable on the VEGA integrated front camera platform.';
  }
  if (electronicsId === 'electronics-thermal-camera') {
    return 'Thermal Camera is unavailable on VEGA.';
  }
  if (electronicsId === 'electronics-lidar') {
    return 'LiDAR is reserved for the next VEGA development phase.';
  }
  return undefined;
}

const CATEGORY_LABELS: Readonly<Record<string, string>> = {
  mission: 'Mission selection',
  frame: 'Frame',
  rotorCount: 'Rotor configuration',
  motor: 'Motors',
  propeller: 'Propellers',
  esc: 'ESCs',
  battery: 'Battery',
  'electronics-camera': 'Camera',
  'electronics-multispectral-camera': 'Multispectral Camera',
  'electronics-thermal-camera': 'Thermal Camera',
  'electronics-gimbal': 'Gimbal',
  'electronics-lidar': 'LiDAR',
  [AGRICULTURAL_MODULES_CATEGORY_ID]: 'Agricultural Modules',
  'tank-vega-5l': 'Compact Tank',
  'tank-vega-10l': 'Standard Tank',
  'tank-vega-15l': 'Extended Tank',
};

/**
 * Future optional payload modules are registered so dependency and locked-state
 * logic is reusable, but they remain explicitly unimplemented and unavailable.
 */
export const FUTURE_MODULE_DEFINITIONS: readonly ComponentDependencyNode[] = [
  {
    id: 'future-sprayer',
    name: 'Agricultural Spray System',
    requires: ['future-liquid-tank'],
    implemented: false,
    optional: true,
    slot: 'underbody-payload',
    exclusive: true,
    missionIds: ['agriculture'],
  },
  {
    id: 'future-granule-spreader',
    name: 'Granule Spreader',
    requires: ['frame'],
    implemented: false,
    optional: true,
    slot: 'underbody-payload',
    exclusive: true,
    missionIds: ['agriculture'],
  },
  {
    id: 'future-seed-dispenser',
    name: 'Seed Dispenser',
    requires: ['frame'],
    implemented: false,
    optional: true,
    slot: 'underbody-payload',
    exclusive: true,
    missionIds: ['agriculture'],
  },
] as const;

const BASE_NODES: Readonly<Record<string, ComponentDependencyNode>> = {
  mission: { id: 'mission', name: 'Mission selection', requires: [], implemented: true },
  frame: { id: 'frame', name: 'Frame', requires: ['mission'], implemented: true },
  rotorCount: { id: 'rotorCount', name: 'Rotor configuration', requires: ['frame'], implemented: true },
  motor: { id: 'motor', name: 'Motors', requires: ['rotorCount'], implemented: true },
  propeller: { id: 'propeller', name: 'Propellers', requires: ['motor'], implemented: true },
  esc: { id: 'esc', name: 'ESCs', requires: ['motor', 'rotorCount'], implemented: true },
  battery: { id: 'battery', name: 'Battery', requires: ['motor', 'esc'], implemented: true },
  'electronics-camera': {
    id: 'electronics-camera', name: 'Camera', requires: [], implemented: true, optional: true,
  },
  'electronics-multispectral-camera': {
    id: 'electronics-multispectral-camera', name: 'Multispectral Camera',
    requires: ['electronics-camera'], implemented: true, optional: true,
  },
  'electronics-thermal-camera': {
    id: 'electronics-thermal-camera', name: 'Thermal Camera', requires: [], implemented: true, optional: true,
  },
  'electronics-gimbal': {
    id: 'electronics-gimbal', name: 'Gimbal', requires: ['electronics-camera'],
    implemented: true, optional: true,
  },
  'electronics-lidar': {
    id: 'electronics-lidar', name: 'LiDAR', requires: [], implemented: true, optional: true,
  },
};

const AGRICULTURAL_CATEGORY_NODE: ComponentDependencyNode = {
  id: AGRICULTURAL_MODULES_CATEGORY_ID,
  name: 'Agricultural Modules',
  requires: ['frame', 'rotorCount'],
  implemented: true,
  optional: true,
  slot: 'underbody-payload',
  exclusive: true,
  missionIds: ['agriculture', 'custom'],
};

/** Each catalog tank is a dependency node in the shared underbody slot. */
export const AGRICULTURAL_MODULE_NODES: readonly ComponentDependencyNode[] =
  agriculturalModules.map((module) => ({
    id: module.id,
    name: module.name,
    requires: ['frame', 'rotorCount'],
    implemented: true,
    optional: true,
    slot: module.slot,
    exclusive: module.exclusive ?? true,
    missionIds: module.missionIds,
  }));

const ALL_NODES: Readonly<Record<string, ComponentDependencyNode>> = {
  ...BASE_NODES,
  [AGRICULTURAL_CATEGORY_NODE.id]: AGRICULTURAL_CATEGORY_NODE,
  ...Object.fromEntries(AGRICULTURAL_MODULE_NODES.map((node) => [node.id, node])),
  ...Object.fromEntries(FUTURE_MODULE_DEFINITIONS.map((node) => [node.id, node])),
};

export function getDependencyNode(id: string): ComponentDependencyNode | undefined {
  return ALL_NODES[id];
}

export function getCategoryLabel(category: string): string {
  return CATEGORY_LABELS[category] ?? getDependencyNode(category)?.name ?? category;
}

export function isOptionalElectronicsCategory(category: string): boolean {
  return (OPTIONAL_ELECTRONICS_IDS as readonly string[]).includes(category);
}

export function contextFromConfiguration(
  configuration: Readonly<DroneConfiguration>,
  options?: { missionSelected?: boolean },
): DependencyContext {
  const missionSelected = options?.missionSelected ?? true;
  return {
    mission: missionSelected ? configuration.mission : undefined,
    frame: configuration.frame,
    rotorCount: configuration.rotorCount,
    propulsionArchitecture: getPropulsionArchitecture(configuration),
    motor: configuration.motor,
    propeller: configuration.propeller,
    esc: configuration.esc,
    battery: configuration.battery,
    electronics: configuration.electronics,
    agriculturalModule: configuration.agriculturalModule,
    payloadKg: configuration.payloadKg,
  };
}

function hasResolvedArmLayout(
  frame: DependencyContext['frame'],
  armCount: number | undefined,
): boolean {
  return Boolean(frame && resolveFrameLayoutProfileForConfiguration({
    frame,
    rotorCount: armCount,
  }) !== undefined);
}

function isNodeInstalled(nodeId: string, context: DependencyContext): boolean {
  switch (nodeId) {
    case 'mission': return context.mission !== undefined;
    case 'frame': return context.frame !== undefined;
    case 'rotorCount': return hasResolvedArmLayout(context.frame, context.rotorCount);
    case 'motor': return context.motor !== undefined;
    case 'propeller': return context.propeller !== undefined;
    case 'esc': return context.esc !== undefined;
    case 'battery': return context.battery !== undefined;
    case AGRICULTURAL_MODULES_CATEGORY_ID: return context.agriculturalModule !== undefined;
    default:
      if (agriculturalModules.some((module) => module.id === nodeId)) {
        return context.agriculturalModule?.id === nodeId;
      }
      return context.electronics.some((component) => component.id === nodeId);
  }
}

function collectMissing(
  nodeId: string,
  context: DependencyContext,
  seen = new Set<string>(),
): MissingPrerequisite[] {
  if (seen.has(nodeId)) return [];
  seen.add(nodeId);
  const node = getDependencyNode(nodeId);
  if (!node || !node.implemented) return [];
  const missing: MissingPrerequisite[] = [];
  for (const prerequisite of node.requires) {
    if (isNodeInstalled(prerequisite, context)) continue;
    missing.push(...collectMissing(prerequisite, context, seen));
    if (!missing.some((item) => item.id === prerequisite)) {
      missing.push({ id: prerequisite, label: getCategoryLabel(prerequisite) });
    }
  }
  return missing;
}

function isCategoryMissionAvailable(category: string, context: DependencyContext): boolean {
  const node = getDependencyNode(category);
  if (!node) return false;
  if (!context.mission) return false;
  if (node.missionIds && !node.missionIds.includes(context.mission)) return false;
  if (isOptionalElectronicsCategory(category)) {
    return isOptionalElectronicsAvailableForMission(context.mission, category);
  }
  return true;
}

function installedIdForCategory(category: string, context: DependencyContext): string | undefined {
  switch (category) {
    case 'frame': return context.frame?.id;
    case 'rotorCount': return hasResolvedArmLayout(context.frame, context.rotorCount)
      ? String(context.rotorCount) : undefined;
    case 'motor': return context.motor?.id;
    case 'propeller': return context.propeller?.id;
    case 'esc': return context.esc?.id;
    case 'battery': return context.battery?.id;
    case AGRICULTURAL_MODULES_CATEGORY_ID: return context.agriculturalModule?.id;
    default:
      return context.electronics.some((component) => component.id === category) ? category : undefined;
  }
}

function prerequisiteAvailability(category: string, context: DependencyContext): ComponentAvailability {
  const node = getDependencyNode(category);
  if (!node) {
    return {
      category, state: 'unavailable', installed: false, selectable: false,
      implemented: false, missing: [], reason: `Unknown component category "${category}".`,
    };
  }
  if (!node.implemented) {
    return {
      category, state: 'unavailable', installed: false, selectable: false,
      implemented: false, missing: [], reason: `${node.name} is not implemented yet.`,
    };
  }
  if (!context.mission) {
    return {
      category, state: 'locked', installed: false, selectable: false,
      implemented: true, missing: [{ id: 'mission', label: getCategoryLabel('mission') }],
      reason: 'Select a mission first.',
    };
  }
  if (node.missionIds && !node.missionIds.includes(context.mission)) {
    return {
      category, state: 'locked', installed: false, selectable: false,
      implemented: true, missing: [],
      reason: `Not available for the ${getMissionProfile(context.mission).name} mission.`,
    };
  }
  if (category === AGRICULTURAL_MODULES_CATEGORY_ID
    || agriculturalModules.some((module) => module.id === category)) {
    const agriculturalContext = {
      mission: context.mission,
      frame: context.frame,
      rotorCount: context.rotorCount,
      agriculturalModule: context.agriculturalModule,
    };
    const categoryResult = getAgriculturalModulesCategoryAvailability(agriculturalContext);
    if (categoryResult.state !== 'available') {
      return {
        category,
        state: categoryResult.state,
        installed: false,
        selectable: false,
        implemented: true,
        missing: [...categoryResult.missing],
        reason: categoryResult.reason,
      };
    }
    return {
      category,
      state: 'available',
      installed: false,
      selectable: true,
      implemented: true,
      missing: [],
    };
  }
  const vegaUnavailableReason = getVegaElectronicsUnavailableReason(
    category, context.frame?.id,
  );
  if (vegaUnavailableReason) {
    return {
      category, state: 'unavailable', installed: false, selectable: false,
      implemented: true, missing: [],
      reason: vegaUnavailableReason,
    };
  }
  if (category === MULTISPECTRAL_CAMERA_ID) {
    const multispectral = getMultispectralCameraUnavailableReason(
      context.frame?.id, context.rotorCount,
    );
    if (multispectral) {
      return {
        category, state: multispectral.state, installed: false, selectable: false,
        implemented: true,
        missing: multispectral.state === 'locked'
          ? [{ id: 'rotorCount', label: getCategoryLabel('rotorCount') }]
          : [],
        reason: multispectral.reason,
      };
    }
  }
  if (isOptionalElectronicsCategory(category)
    && !isOptionalElectronicsAvailableForMission(context.mission, category)) {
    return {
      category, state: 'locked', installed: false, selectable: false,
      implemented: true, missing: [],
      reason: `Not available for the ${getMissionProfile(context.mission).name} mission.`,
    };
  }
  const missing = collectMissing(category, context);
  if (missing.length > 0) {
    const labels = missing.map((item) => item.label).join(', ');
    return {
      category, state: 'locked', installed: false, selectable: false,
      implemented: true, missing,
      reason: `Requires ${labels}.`,
    };
  }
  return {
    category, state: 'available', installed: false, selectable: true,
    implemented: true, missing: [],
  };
}

function baseAvailability(category: string, context: DependencyContext): ComponentAvailability {
  const prerequisite = prerequisiteAvailability(category, context);
  if (prerequisite.state === 'unavailable' || !prerequisite.implemented) return prerequisite;
  if (isNodeInstalled(category, context)) {
    return {
      category, state: 'installed', installed: true, selectable: false,
      implemented: true, installedId: installedIdForCategory(category, context), missing: [],
    };
  }
  return prerequisite;
}

function optionCompatibility(
  category: string,
  optionId: string,
  context: DependencyContext,
): { compatible: boolean; reason?: string } {
  switch (category) {
    case 'frame': {
      if (!isImplementedFrame(optionId)) {
        return {
          compatible: false,
          reason: unavailableFrameReason(optionId) ?? 'Frame is not yet implemented.',
        };
      }
      if (!context.mission || !isFrameAvailableForMission(context.mission, optionId)) {
        return {
          compatible: false,
          reason: context.mission
            ? `Frame is not available for the ${getMissionProfile(context.mission).name} mission.`
            : 'Select a mission first.',
        };
      }
      return { compatible: true };
    }
    case 'rotorCount': {
      const count = Number(optionId);
      if (!context.frame || !Number.isInteger(count) || count <= 0
        || !resolveFrameArmCounts(context.frame).includes(count)) {
        return { compatible: false, reason: 'Rotor count is not supported by the selected frame.' };
      }
      return { compatible: true };
    }
    case 'motor':
      if (context.frame && !isMotorSupportedByFrame(context.frame.id, optionId)) {
        return { compatible: false, reason: 'Motor is not compatible with the selected frame.' };
      }
      return { compatible: true };
    case 'propeller':
      if (context.frame
        && !isPropellerSupportedByFrame(context.frame.id, optionId, context.rotorCount)) {
        return {
          compatible: false,
          reason: 'Propeller is not compatible with the selected frame or rotor configuration.',
        };
      }
      return { compatible: true };
    case 'esc':
      if (context.frame && !isEscSupportedByFrame(context.frame.id, optionId)) {
        return { compatible: false, reason: 'ESC is not compatible with the selected frame.' };
      }
      return { compatible: true };
    case 'battery':
      if (context.frame && !isBatterySupportedByFrame(context.frame.id, optionId)) {
        return { compatible: false, reason: 'Battery is not compatible with the selected frame.' };
      }
      return { compatible: true };
    default:
      if (category.startsWith('electronics-') && !isCategoryMissionAvailable(category, context)) {
        return {
          compatible: false,
          reason: context.mission
            ? `Not available for the ${getMissionProfile(context.mission).name} mission.`
            : 'Select a mission first.',
        };
      }
      return { compatible: true };
  }
}

export function getCategoryAvailability(
  category: string,
  context: DependencyContext,
): ComponentAvailability {
  return baseAvailability(category, context);
}

export function getOptionAvailability(
  category: string,
  optionId: string | number,
  context: DependencyContext,
): ComponentAvailability {
  const id = String(optionId);
  if (category === AGRICULTURAL_MODULES_CATEGORY_ID
    || agriculturalModules.some((module) => module.id === category)) {
    const module = agriculturalModules.find((item) => item.id === id);
    if (!module) {
      return {
        category,
        optionId: id,
        state: 'unavailable',
        installed: false,
        selectable: false,
        implemented: true,
        missing: [],
        reason: 'Unknown agricultural module.',
      };
    }
    if (context.agriculturalModule?.id === id) {
      return {
        category: AGRICULTURAL_MODULES_CATEGORY_ID,
        optionId: id,
        state: 'installed',
        installed: true,
        selectable: false,
        implemented: true,
        installedId: id,
        missing: [],
      };
    }
    const agriculturalContext = {
      mission: context.mission,
      frame: context.frame,
      rotorCount: context.rotorCount,
      agriculturalModule: context.agriculturalModule,
    };
    const result = getAgriculturalModuleOptionAvailability(module, agriculturalContext);
    return {
      category: AGRICULTURAL_MODULES_CATEGORY_ID,
      optionId: id,
      state: result.state,
      installed: false,
      selectable: result.selectable,
      implemented: true,
      missing: [...result.missing],
      reason: result.reason,
    };
  }
  const node = getDependencyNode(category);
  if (!node) return baseAvailability(category, context);
  if (!node.implemented) {
    return {
      category, optionId: id, state: 'unavailable', installed: false, selectable: false,
      implemented: false, missing: [], reason: `${node.name} is not implemented yet.`,
    };
  }
  const vegaUnavailableReason = getVegaElectronicsUnavailableReason(id, context.frame?.id);
  if (vegaUnavailableReason) {
    return {
      category, optionId: id, state: 'unavailable', installed: false, selectable: false,
      implemented: true, missing: [], reason: vegaUnavailableReason,
    };
  }
  if (id === MULTISPECTRAL_CAMERA_ID) {
    const multispectral = getMultispectralCameraUnavailableReason(
      context.frame?.id, context.rotorCount,
    );
    if (multispectral) {
      return {
        category, optionId: id, state: multispectral.state, installed: false, selectable: false,
        implemented: true,
        missing: multispectral.state === 'locked'
          ? [{ id: 'rotorCount', label: getCategoryLabel('rotorCount') }]
          : [],
        reason: multispectral.reason,
      };
    }
  }
  const installedId = installedIdForCategory(category, context);
  if (installedId === id) {
    return {
      category, optionId: id, state: 'installed', installed: true, selectable: false,
      implemented: true, installedId, missing: [],
    };
  }
  if (isElectronicsRequiredForFrame(id, context.frame?.id)) {
    return {
      category, optionId: id, state: 'available', installed: false, selectable: false,
      implemented: true, missing: [],
      reason: 'Required on VEGA and installed automatically with required electronics.',
    };
  }
  const prerequisite = prerequisiteAvailability(category, context);
  if (prerequisite.state !== 'available') {
    return { ...prerequisite, optionId: id };
  }
  const compatibility = optionCompatibility(category, id, context);
  if (!compatibility.compatible) {
    return {
      category, optionId: id, state: 'locked', installed: false, selectable: false,
      implemented: true, missing: [], reason: compatibility.reason,
    };
  }
  return {
    category, optionId: id, state: 'available', installed: false, selectable: true,
    implemented: true, missing: [],
  };
}

export function getElectronicsAvailability(
  electronicsId: string,
  context: DependencyContext,
): ComponentAvailability {
  return getOptionAvailability(electronicsId, electronicsId, context);
}

export function getFutureModuleAvailability(
  moduleId: string,
  context: DependencyContext,
): ComponentAvailability {
  const node = getDependencyNode(moduleId);
  if (!node) {
    return {
      category: moduleId, optionId: moduleId, state: 'unavailable', installed: false,
      selectable: false, implemented: false, missing: [], reason: 'Unknown future module.',
    };
  }
  if (!node.implemented) {
    return {
      category: moduleId, optionId: moduleId, state: 'unavailable', installed: false,
      selectable: false, implemented: false, missing: [], reason: `${node.name} is not implemented yet.`,
    };
  }
  return getOptionAvailability(moduleId, moduleId, context);
}

/**
 * Reusable slot-exclusivity check for optional payload modules. Items sharing
 * an exclusive slot cannot both be installed.
 */
export function findSlotConflict(
  selectedIds: readonly string[],
  definitions: readonly ComponentDependencyNode[] = Object.values(ALL_NODES),
): { slot: string; ids: string[] } | undefined {
  const bySlot = new Map<string, string[]>();
  for (const id of selectedIds) {
    const node = definitions.find((candidate) => candidate.id === id);
    if (!node?.slot) continue;
    const list = bySlot.get(node.slot) ?? [];
    list.push(id);
    bySlot.set(node.slot, list);
  }
  for (const [slot, ids] of bySlot) {
    const exclusive = ids.length > 1 && ids.some((id) =>
      definitions.find((candidate) => candidate.id === id)?.exclusive);
    if (exclusive) return { slot, ids };
  }
  return undefined;
}

function selectionOf(configuration: Readonly<DroneConfiguration>) {
  return {
    frameId: configuration.frame?.id,
    rotorCount: configuration.rotorCount,
    motorId: configuration.motor?.id,
    propellerId: configuration.propeller?.id,
    escId: configuration.esc?.id,
    batteryId: configuration.battery?.id,
    electronicsIds: configuration.electronics.map((item) => item.id).sort(),
    agriculturalModuleId: configuration.agriculturalModule?.id,
  };
}

export function reconcileConfiguration(
  configuration: Readonly<DroneConfiguration>,
  options?: { missionSelected?: boolean },
): ReconcileResult {
  const missionSelected = options?.missionSelected ?? true;
  const next: DroneConfiguration = {
    ...configuration,
    electronics: [...configuration.electronics],
  };
  if (isVegaFrame(next.frame?.id)) {
    const camera = electronicsCatalog.find((item) => item.id === 'electronics-camera');
    if (camera && !next.electronics.some((item) => item.id === camera.id)) {
      next.electronics.push(camera);
    }
  }
  const removed: RemovedDependent[] = [];
  let changed = true;
  while (changed) {
    changed = false;
    if (next.frame) {
      if (!missionSelected) {
        removed.push({
          field: 'frame', id: next.frame.id, name: next.frame.name,
          reason: 'Frame requires a mission selection.',
        });
        next.frame = undefined;
        changed = true;
      } else if (!isImplementedFrame(next.frame.id)) {
        removed.push({
          field: 'frame', id: next.frame.id, name: next.frame.name,
          reason: unavailableFrameReason(next.frame.id) ?? 'Frame is not implemented.',
        });
        next.frame = undefined;
        changed = true;
      } else if (!isFrameAvailableForMission(next.mission, next.frame.id)) {
        removed.push({
          field: 'frame', id: next.frame.id, name: next.frame.name,
          reason: `Frame is not available for the ${getMissionProfile(next.mission).name} mission.`,
        });
        next.frame = undefined;
        changed = true;
      }
    }
    if (next.rotorCount !== undefined) {
      const valid = hasResolvedArmLayout(next.frame, next.rotorCount);
      if (!valid) {
        const count = next.rotorCount;
        removed.push({
          field: 'rotorCount', id: String(count), name: `${count}-rotor configuration`,
          reason: next.frame
            ? `Frame ${next.frame.name} does not support ${count} rotors.`
            : 'Rotor configuration requires a frame.',
        });
        next.rotorCount = undefined;
        changed = true;
        continue;
      }
    }
    if (next.motor) {
      const valid = Boolean(next.frame
        && hasResolvedArmLayout(next.frame, next.rotorCount)
        && isMotorSupportedByFrame(next.frame.id, next.motor.id));
      if (!valid) {
        removed.push({
          field: 'motor', id: next.motor.id, name: next.motor.name,
          reason: next.frame
            ? 'Motor is incompatible with the selected frame or missing rotor configuration.'
            : 'Motors require a frame and rotor configuration.',
        });
        next.motor = undefined;
        changed = true;
        continue;
      }
    }
    if (next.propeller) {
      const valid = Boolean(next.motor && next.frame
        && isPropellerSupportedByFrame(next.frame.id, next.propeller.id, next.rotorCount));
      if (!valid) {
        removed.push({
          field: 'propeller', id: next.propeller.id, name: next.propeller.name,
          reason: next.motor
            ? 'Propeller is incompatible with the selected frame or rotor configuration.'
            : 'Propellers require installed motors.',
        });
        next.propeller = undefined;
        changed = true;
        continue;
      }
    }
    if (next.esc) {
      const valid = Boolean(next.motor && next.frame
        && hasResolvedArmLayout(next.frame, next.rotorCount)
        && isEscSupportedByFrame(next.frame.id, next.esc.id));
      if (!valid) {
        removed.push({
          field: 'esc', id: next.esc.id, name: next.esc.name,
          reason: 'ESCs require motors, rotor configuration and a compatible frame.',
        });
        next.esc = undefined;
        changed = true;
        continue;
      }
    }
    if (next.battery) {
      const valid = Boolean(next.motor && next.esc && next.frame
        && isBatterySupportedByFrame(next.frame.id, next.battery.id));
      if (!valid) {
        removed.push({
          field: 'battery', id: next.battery.id, name: next.battery.name,
          reason: 'Battery requires motors, ESC and a compatible frame.',
        });
        next.battery = undefined;
        changed = true;
        continue;
      }
    }

    const keptElectronics: ElectronicComponent[] = [];
    const hasCamera = next.electronics.some((item) => item.id === 'electronics-camera');
    for (const component of next.electronics) {
      if (component.required
        || isElectronicsRequiredForFrame(component.id, next.frame?.id)) {
        keptElectronics.push(component);
        continue;
      }
      if (!missionSelected) {
        removed.push({
          field: 'electronics', id: component.id, name: component.name,
          reason: 'Optional electronics require a mission selection.',
        });
        changed = true;
        continue;
      }
      const vegaUnavailableReason = getVegaElectronicsUnavailableReason(
        component.id, next.frame?.id,
      );
      if (vegaUnavailableReason) {
        removed.push({
          field: 'electronics', id: component.id, name: component.name,
          reason: vegaUnavailableReason,
        });
        changed = true;
        continue;
      }
      if (component.id === MULTISPECTRAL_CAMERA_ID) {
        const multispectral = getMultispectralCameraUnavailableReason(
          next.frame?.id, next.rotorCount,
        );
        if (multispectral) {
          removed.push({
            field: 'electronics', id: component.id, name: component.name,
            reason: multispectral.reason,
          });
          changed = true;
          continue;
        }
      }
      if (isOptionalElectronicsCategory(component.id)
        && !isOptionalElectronicsAvailableForMission(next.mission, component.id)) {
        removed.push({
          field: 'electronics', id: component.id, name: component.name,
          reason: `Not available for the ${getMissionProfile(next.mission).name} mission.`,
        });
        changed = true;
        continue;
      }
      if (component.id === 'electronics-gimbal' && !hasCamera) {
        removed.push({
          field: 'electronics', id: component.id, name: component.name,
          reason: 'Gimbal requires a compatible Camera.',
        });
        changed = true;
        continue;
      }
      keptElectronics.push(component);
    }
    if (changed) next.electronics = keptElectronics;
  }

  if (next.agriculturalModule) {
    const tank = next.agriculturalModule;
    const reason = getAgriculturalModuleIncompatibilityReason(tank, {
      mission: missionSelected ? next.mission : undefined,
      frame: next.frame,
      rotorCount: next.rotorCount,
    });
    if (reason) {
      removed.push({
        field: 'agriculturalModule',
        id: tank.id,
        name: tank.name,
        reason,
      });
      next.agriculturalModule = undefined;
      next.payloadKg = Number.isFinite(next.savedPayloadKg) && (next.savedPayloadKg ?? 0) >= 0
        ? (next.savedPayloadKg as number)
        : 0;
      next.savedPayloadKg = undefined;
    } else if (isLiquidTankModule(tank) && next.payloadKg > tank.capacityL) {
      // Physical tank capacity can never be exceeded.
      next.payloadKg = tank.capacityL;
    }
  } else if (next.savedPayloadKg !== undefined) {
    next.savedPayloadKg = undefined;
  }
  return { configuration: next, removed };
}

export function describeRemovedDependents(removed: readonly RemovedDependent[]): string {
  if (removed.length === 0) return '';
  return removed.map((item) => `${item.name} (${item.reason})`).join('; ');
}

export { selectionOf as configurationSelectionSnapshot };
