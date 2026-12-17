import type { DroneConfiguration, MissionType } from './types';
import { batteries } from '../data/batteries';
import { escs } from '../data/escs';
import { electronics } from '../data/electronics';
import { frames } from '../data/frames';
import { motors } from '../data/motors';
import { propellers } from '../data/propellers';
import { resolveRotorCount } from './frameSelection';
import { resolveFrameArmCounts } from './frameLayoutProfiles';
import { getMissionProfile, isImplementedFrame } from './missionProfiles';
import { getAgriculturalModule } from '../data/agriculturalModules';
import {
  AGRICULTURAL_MODULES_CATEGORY_ID,
  clampLiquidVolumeL,
  isLiquidTankModule,
} from './agriculturalModules';
import {
  type MissingPrerequisite,
  type RemovedDependent,
  describeRemovedDependents,
  getOptionAvailability,
  isElectronicsRequiredForFrame,
  reconcileConfiguration,
  contextFromConfiguration,
} from './componentDependencies';

export type ConfirmRemoval = (message: string, removed: readonly RemovedDependent[]) => boolean;

export interface ConfigurationActionOk {
  ok: true;
  changed: string[];
  removed: RemovedDependent[];
  /** Optional user-facing transition notice (for example tank volume limits). */
  notice?: string;
}

export interface ConfigurationActionFailed {
  ok: false;
  cancelled?: boolean;
  reason?: string;
  missing?: MissingPrerequisite[];
  removed?: RemovedDependent[];
  changed?: string[];
}

export type ConfigurationActionResult = ConfigurationActionOk | ConfigurationActionFailed;

export interface ConfigurationChange {
  type: string;
  changed: string[];
  removed: RemovedDependent[];
}

export type ConfigurationListener = (change: ConfigurationChange) => void;

export interface ConfigurationStoreOptions {
  missionSelected?: boolean;
  confirm?: ConfirmRemoval;
  onConfigurationMutated?: () => void;
}

export interface ConfigurationStore {
  readonly configuration: DroneConfiguration;
  isMissionSelected(): boolean;
  subscribe(listener: ConfigurationListener): () => void;
  setConfirmHandler(confirm: ConfirmRemoval): void;
  selectMission(missionId: MissionType): ConfigurationActionResult;
  ensureMissionSelected(): ConfigurationActionResult;
  setFrame(frameId?: string): ConfigurationActionResult;
  setRotorCount(rotorCount?: number): ConfigurationActionResult;
  setMotor(motorId?: string): ConfigurationActionResult;
  setPropeller(propellerId?: string): ConfigurationActionResult;
  setEsc(escId?: string): ConfigurationActionResult;
  setBattery(batteryId?: string): ConfigurationActionResult;
  setElectronicsSelected(electronicsId: string, selected: boolean): ConfigurationActionResult;
  setAgriculturalModule(moduleId?: string): ConfigurationActionResult;
  setPayloadKg(payloadKg: number): ConfigurationActionResult;
  getContext(): ReturnType<typeof contextFromConfiguration>;
}

function defaultConfirm(message: string): boolean {
  if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
    return window.confirm(message);
  }
  return true;
}

function assignConfiguration(
  target: DroneConfiguration,
  source: Readonly<DroneConfiguration>,
): void {
  target.mission = source.mission;
  target.frame = source.frame;
  target.rotorCount = source.rotorCount;
  target.motor = source.motor;
  target.propeller = source.propeller;
  target.esc = source.esc;
  target.electronics = source.electronics;
  target.battery = source.battery;
  target.agriculturalModule = source.agriculturalModule;
  target.savedPayloadKg = source.savedPayloadKg;
  target.payloadKg = source.payloadKg;
}

export function createConfigurationStore(
  configuration: DroneConfiguration,
  options: ConfigurationStoreOptions = {},
): ConfigurationStore {
  let missionSelected = options.missionSelected ?? true;
  let confirmHandler: ConfirmRemoval = options.confirm ?? ((message) => defaultConfirm(message));
  const listeners = new Set<ConfigurationListener>();

  const emit = (type: string, changed: string[], removed: RemovedDependent[] = []): void => {
    const change: ConfigurationChange = { type, changed, removed };
    for (const listener of [...listeners]) listener(change);
  };

  const applyProposed = (
    proposed: DroneConfiguration,
    type: string,
    changed: string[],
    optionsForReconcile?: { missionSelected?: boolean; forceMissionSelected?: boolean },
  ): ConfigurationActionResult => {
    const selected = optionsForReconcile?.missionSelected ?? missionSelected;
    const { configuration: reconciled, removed } = reconcileConfiguration(proposed, {
      missionSelected: selected,
    });
    if (removed.length > 0) {
      const message = `Changing this selection will remove incompatible dependent components:\n`
        + `${describeRemovedDependents(removed)}\n\nContinue?`;
      if (!confirmHandler(message, removed)) {
        return { ok: false, cancelled: true, removed, reason: 'Change cancelled.' };
      }
    }
    if (optionsForReconcile?.forceMissionSelected) missionSelected = true;
    assignConfiguration(configuration, reconciled);
    options.onConfigurationMutated?.();
    emit(type, changed, removed);
    return { ok: true, changed, removed };
  };

  const context = () => contextFromConfiguration(configuration, { missionSelected });

  const selectMission = (missionId: MissionType): ConfigurationActionResult => {
    if (!getMissionProfile(missionId)) {
      return { ok: false, reason: 'Unknown mission profile.' };
    }
    const proposed: DroneConfiguration = { ...configuration, mission: missionId };
    const result = applyProposed(proposed, 'mission', ['mission'], {
      missionSelected: true,
      forceMissionSelected: true,
    });
    return result;
  };

  const ensureMissionSelected = (): ConfigurationActionResult => {
    if (missionSelected) return { ok: true, changed: [], removed: [] };
    const proposed: DroneConfiguration = { ...configuration };
    const result = applyProposed(proposed, 'mission', [], {
      missionSelected: true,
      forceMissionSelected: true,
    });
    return result;
  };

  const setFrame = (frameId?: string): ConfigurationActionResult => {
    if (!frameId) {
      const proposed: DroneConfiguration = { ...configuration, frame: undefined, rotorCount: undefined };
      return applyProposed(proposed, 'frame', ['frame', 'rotorCount']);
    }
    const frame = frames.find((item) => item.id === frameId);
    if (!frame) return { ok: false, reason: 'Unknown frame.' };
    if (configuration.frame?.id === frameId) {
      return { ok: true, changed: [], removed: [] };
    }
    const availability = getOptionAvailability('frame', frameId, context());
    if (!availability.selectable && !availability.installed) {
      return {
        ok: false,
        reason: availability.reason ?? 'Frame is locked.',
        missing: availability.missing,
      };
    }
    if (!isImplementedFrame(frameId)) {
      return { ok: false, reason: 'Frame is not implemented yet.' };
    }
    const preservedRotorCount = configuration.rotorCount !== undefined
      && resolveFrameArmCounts(frame).includes(configuration.rotorCount)
      ? configuration.rotorCount
      : resolveRotorCount(frame, undefined);
    const proposed: DroneConfiguration = {
      ...configuration,
      frame,
      rotorCount: preservedRotorCount,
    };
    return applyProposed(proposed, 'frame', ['frame', 'rotorCount']);
  };

  const setRotorCount = (rotorCount?: number): ConfigurationActionResult => {
    const frame = configuration.frame;
    if (!frame) {
      if (rotorCount === undefined) return { ok: true, changed: [], removed: [] };
      return {
        ok: false,
        reason: 'Rotor configuration requires a frame.',
        missing: [{ id: 'frame', label: 'Frame' }],
      };
    }
    if (rotorCount === undefined) {
      if (configuration.rotorCount === undefined) return { ok: true, changed: [], removed: [] };
      const proposed: DroneConfiguration = { ...configuration, rotorCount: undefined };
      return applyProposed(proposed, 'rotorCount', ['rotorCount']);
    }
    if (configuration.rotorCount === rotorCount) return { ok: true, changed: [], removed: [] };
    const availability = getOptionAvailability('rotorCount', String(rotorCount), context());
    if (!availability.selectable && !availability.installed) {
      return {
        ok: false,
        reason: availability.reason ?? 'Rotor configuration is locked.',
        missing: availability.missing,
      };
    }
    return applyProposed(
      { ...configuration, rotorCount },
      'rotorCount',
      ['rotorCount'],
    );
  };

  const setMotor = (motorId?: string): ConfigurationActionResult => {
    if (!motorId) {
      if (!configuration.motor) return { ok: true, changed: [], removed: [] };
      return applyProposed({ ...configuration, motor: undefined }, 'motor', ['motor']);
    }
    if (configuration.motor?.id === motorId) return { ok: true, changed: [], removed: [] };
    const motor = motors.find((item) => item.id === motorId);
    if (!motor) return { ok: false, reason: 'Unknown motor.' };
    const availability = getOptionAvailability('motor', motorId, context());
    if (!availability.selectable && !availability.installed) {
      return {
        ok: false,
        reason: availability.reason ?? 'Motor is locked.',
        missing: availability.missing,
      };
    }
    return applyProposed({ ...configuration, motor }, 'motor', ['motor']);
  };

  const setPropeller = (propellerId?: string): ConfigurationActionResult => {
    if (!propellerId) {
      if (!configuration.propeller) return { ok: true, changed: [], removed: [] };
      return applyProposed({ ...configuration, propeller: undefined }, 'propeller', ['propeller']);
    }
    if (configuration.propeller?.id === propellerId) return { ok: true, changed: [], removed: [] };
    const propeller = propellers.find((item) => item.id === propellerId);
    if (!propeller) return { ok: false, reason: 'Unknown propeller.' };
    const availability = getOptionAvailability('propeller', propellerId, context());
    if (!availability.selectable && !availability.installed) {
      return {
        ok: false,
        reason: availability.reason ?? 'Propeller is locked.',
        missing: availability.missing,
      };
    }
    return applyProposed({ ...configuration, propeller }, 'propeller', ['propeller']);
  };

  const setEsc = (escId?: string): ConfigurationActionResult => {
    if (!escId) {
      if (!configuration.esc) return { ok: true, changed: [], removed: [] };
      return applyProposed({ ...configuration, esc: undefined }, 'esc', ['esc']);
    }
    if (configuration.esc?.id === escId) return { ok: true, changed: [], removed: [] };
    const esc = escs.find((item) => item.id === escId);
    if (!esc) return { ok: false, reason: 'Unknown ESC.' };
    const availability = getOptionAvailability('esc', escId, context());
    if (!availability.selectable && !availability.installed) {
      return {
        ok: false,
        reason: availability.reason ?? 'ESC is locked.',
        missing: availability.missing,
      };
    }
    return applyProposed({ ...configuration, esc }, 'esc', ['esc']);
  };

  const setBattery = (batteryId?: string): ConfigurationActionResult => {
    if (!batteryId) {
      if (!configuration.battery) return { ok: true, changed: [], removed: [] };
      return applyProposed({ ...configuration, battery: undefined }, 'battery', ['battery']);
    }
    if (configuration.battery?.id === batteryId) return { ok: true, changed: [], removed: [] };
    const battery = batteries.find((item) => item.id === batteryId);
    if (!battery) return { ok: false, reason: 'Unknown battery.' };
    const availability = getOptionAvailability('battery', batteryId, context());
    if (!availability.selectable && !availability.installed) {
      return {
        ok: false,
        reason: availability.reason ?? 'Battery is locked.',
        missing: availability.missing,
      };
    }
    return applyProposed({ ...configuration, battery }, 'battery', ['battery']);
  };

  const setElectronicsSelected = (
    electronicsId: string,
    selected: boolean,
  ): ConfigurationActionResult => {
    const component = electronics.find((item) => item.id === electronicsId);
    if (!component) return { ok: false, reason: 'Unknown electronics component.' };
    if (component.required) {
      return { ok: false, reason: 'Required electronics are always installed.' };
    }
    const present = configuration.electronics.some((item) => item.id === electronicsId);
    if (isElectronicsRequiredForFrame(electronicsId, configuration.frame?.id)) {
      if (!selected) {
        return {
          ok: false,
          reason: `${component.name} is required on VEGA and cannot be removed.`,
        };
      }
      if (present) return { ok: true, changed: [], removed: [] };
      return applyProposed(
        { ...configuration, electronics: [...configuration.electronics, component] },
        'electronics',
        [electronicsId],
      );
    }
    if (selected === present) return { ok: true, changed: [], removed: [] };
    if (selected) {
      const availability = getOptionAvailability(electronicsId, electronicsId, context());
      if (!availability.selectable) {
        return {
          ok: false,
          reason: availability.reason ?? `${component.name} is locked.`,
          missing: availability.missing,
        };
      }
      return applyProposed(
        { ...configuration, electronics: [...configuration.electronics, component] },
        'electronics',
        [electronicsId],
      );
    }
    return applyProposed(
      {
        ...configuration,
        electronics: configuration.electronics.filter((item) => item.id !== electronicsId),
      },
      'electronics',
      [electronicsId],
    );
  };

  const setAgriculturalModule = (moduleId?: string): ConfigurationActionResult => {
    const current = configuration.agriculturalModule;
    if (!moduleId) {
      if (!current) return { ok: true, changed: [], removed: [] };
      const restoredPayload = Number.isFinite(configuration.savedPayloadKg)
        && (configuration.savedPayloadKg ?? 0) >= 0
        ? (configuration.savedPayloadKg as number)
        : 0;
      return applyProposed(
        {
          ...configuration,
          agriculturalModule: undefined,
          savedPayloadKg: undefined,
          payloadKg: restoredPayload,
        },
        'agriculturalModule',
        ['agriculturalModule', 'payloadKg'],
      );
    }
    const module = getAgriculturalModule(moduleId);
    if (!module) return { ok: false, reason: 'Unknown agricultural module.' };
    if (current?.id === moduleId) return { ok: true, changed: [], removed: [] };
    const availability = getOptionAvailability(
      AGRICULTURAL_MODULES_CATEGORY_ID,
      moduleId,
      context(),
    );
    if (!availability.selectable && !availability.installed) {
      return {
        ok: false,
        reason: availability.reason ?? `${module.name} is unavailable.`,
        missing: availability.missing,
      };
    }
    const firstInstall = !current;
    const previousPayloadKg = configuration.payloadKg;
    let nextPayloadKg = firstInstall ? 0 : previousPayloadKg;
    let notice: string | undefined;
    if (!firstInstall && isLiquidTankModule(module)) {
      const clamped = clampLiquidVolumeL(previousPayloadKg, module);
      nextPayloadKg = clamped.volumeL;
      if (clamped.clamped) {
        notice = `Liquid volume limited from ${clamped.previousVolumeL.toFixed(1)} L to `
          + `${clamped.volumeL.toFixed(1)} L to fit ${module.name} (${module.capacityL} L).`;
      }
    }
    const proposed: DroneConfiguration = {
      ...configuration,
      agriculturalModule: module,
      // Preserve the user's prior custom payload separately on first install;
      // replacements keep the original saved custom payload.
      savedPayloadKg: firstInstall ? previousPayloadKg : configuration.savedPayloadKg,
      payloadKg: nextPayloadKg,
    };
    const result = applyProposed(
      proposed,
      'agriculturalModule',
      firstInstall ? ['agriculturalModule', 'savedPayloadKg', 'payloadKg'] : ['agriculturalModule', 'payloadKg'],
    );
    if (result.ok && notice) (result as ConfigurationActionOk).notice = notice;
    return result;
  };

  const setPayloadKg = (payloadKg: number): ConfigurationActionResult => {
    if (!Number.isFinite(payloadKg) || payloadKg < 0) {
      return { ok: false, reason: 'Payload must be a non-negative number.' };
    }
    const tank = configuration.agriculturalModule;
    if (tank && isLiquidTankModule(tank) && payloadKg > tank.capacityL + 1e-9) {
      return {
        ok: false,
        reason: `Liquid volume cannot exceed the selected tank capacity (${tank.capacityL} L).`,
      };
    }
    if (configuration.payloadKg === payloadKg) return { ok: true, changed: [], removed: [] };
    configuration.payloadKg = payloadKg;
    options.onConfigurationMutated?.();
    emit('payload', ['payloadKg']);
    return { ok: true, changed: ['payloadKg'], removed: [] };
  };

  return {
    configuration,
    isMissionSelected: () => missionSelected,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    setConfirmHandler(confirm) { confirmHandler = confirm; },
    selectMission,
    ensureMissionSelected,
    setFrame,
    setRotorCount,
    setMotor,
    setPropeller,
    setEsc,
    setBattery,
    setElectronicsSelected,
    setAgriculturalModule,
    setPayloadKg,
    getContext: context,
  };
}

export { describeRemovedDependents };
