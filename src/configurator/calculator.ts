import { resolvePropellerGuard } from '../data/propellerGuards';
import {
  resolveFrameSpecificationForConfiguration,
  type FrameLayoutProfileOptions,
} from './frameLayoutProfiles';
import { resolvePropulsionProfile } from './propulsionArchitecture';
import { resolveFrameStructuralMassBreakdown } from './frameMass';
import type { DroneConfiguration, ElectronicComponent, ESC } from './types';

export interface MassAccountingStatus {
  /** True when every installed component contributing mass has a valid mass. */
  readonly complete: boolean;
  /** Names of installed components with unavailable/missing mass data. */
  readonly missing: readonly string[];
  /** Names of mass inputs that are documented estimates/assumptions. */
  readonly estimated: readonly string[];
}

function validMass(value: number | undefined): number {
  return value !== undefined && Number.isFinite(value) && value >= 0 ? value : 0;
}

/**
 * Reports whether mass accounting is complete. Missing catalog mass inputs are
 * excluded from numeric totals (never invented) and must be surfaced in UI.
 */
export function getMassAccountingStatus(
  configuration: DroneConfiguration,
  options?: FrameLayoutProfileOptions,
): MassAccountingStatus {
  const missing: string[] = [];
  const estimated: string[] = [];
  const propulsionProfile = resolvePropulsionProfile(configuration, options);
  const frameSpecification = resolveFrameSpecificationForConfiguration(configuration, options);
  const frameMassBreakdown = configuration.frame
    ? resolveFrameStructuralMassBreakdown(configuration, options)
    : undefined;
  const check = (
    label: string,
    value: number | undefined,
    isEstimated = false,
  ): void => {
    if (value === undefined || !Number.isFinite(value) || value < 0) {
      missing.push(label);
    } else if (isEstimated) {
      estimated.push(label);
    }
  };
  if (configuration.frame) {
    if (frameMassBreakdown) {
      if (frameMassBreakdown.complete) {
        check('Frame structure', frameMassBreakdown.totalMassKg, frameMassBreakdown.estimated);
      } else if (frameMassBreakdown.knownSubtotalKg !== undefined) {
        if (frameMassBreakdown.estimated) estimated.push('Frame structure (shared subtotal)');
        missing.push('Frame structure layout');
      } else {
        missing.push('Frame structure');
      }
    } else {
      check('Frame structure', frameSpecification?.frameMassKg);
    }
  }
  if (configuration.motor) check('Motor', configuration.motor.weightKg);
  if (configuration.propeller) check('Propeller', configuration.propeller.weightKg, configuration.propeller.estimated === true);
  if (configuration.esc) check('ESC', configuration.esc.weightKg);
  if (configuration.battery) check('Battery', configuration.battery.weightKg);
  for (const component of configuration.electronics) {
    check(component.name, component.weightKg);
  }
  if (configuration.agriculturalModule) {
    const module = configuration.agriculturalModule;
    check(
      module.family === 'liquid-tank' ? `${module.name} empty mass` : `${module.name} mass`,
      module.emptyMassKg,
      module.massEstimated === true,
    );
    if (module.averagePowerW !== undefined && isValidPowerInput(module.averagePowerW)
      && module.powerEstimated === true) {
      estimated.push(`${module.name} power`);
    }
  }
  if (propulsionProfile.armCount === undefined && configuration.motor) {
    // Motor count is unknown without a resolved arm/rotor layout; mass is incomplete.
    if (!missing.includes('Motor count')) missing.push('Motor count');
  }
  return { complete: missing.length === 0, missing, estimated };
}

export const BATTERY_RESERVE_RATIO = 0.20;

export interface VoltageRange {
  minVoltage: number;
  maxVoltage: number;
}

export interface CurrentPowerCalculations {
  motorAverageCurrent?: number;
  motorMaxCurrent?: number;
  electronicsPowerW?: number;
  electronicsCurrent?: number;
  /** Optional average power draw of a future powered agricultural module. */
  agriculturalModulePowerW?: number;
  /** Combined electronics + agricultural-module average power draw. */
  auxiliaryPowerW?: number;
  /** Combined auxiliary current at nominal battery voltage. */
  auxiliaryCurrent?: number;
  totalAverageCurrent?: number;
  totalMaxCurrent?: number;
  averagePowerW?: number;
}

export interface BasicPerformanceSummary {
  totalMassKg?: number;
  requiredVoltageMin?: number;
  requiredVoltageMax?: number;
  averageCurrentA?: number;
  maximumCurrentA?: number;
  averagePowerW?: number;
  batteryEnergyWh?: number;
  usableBatteryEnergyWh?: number;
  estimatedFlightTimeMinutes?: number;
  totalThrustKg?: number;
  thrustToWeight?: number;
}

function validNonNegative(value: number | undefined): number {
  return value !== undefined && Number.isFinite(value) && value >= 0 ? value : 0;
}

export function calculateEscQuantity(esc: ESC | undefined, rotorCount: number | undefined): number {
  if (!esc) return 0;
  if (esc.topology === '4in1') return 1;
  return rotorCount !== undefined && Number.isInteger(rotorCount) && rotorCount > 0 ? rotorCount : 0;
}

export function isValidMassInput(value: number | undefined): value is number {
  return value !== undefined && Number.isFinite(value) && value >= 0;
}

export function isValidPowerInput(value: number | undefined): value is number {
  return value !== undefined && Number.isFinite(value) && value >= 0;
}

export function calculateElectronicsMassKg(
  electronics: readonly ElectronicComponent[],
): number {
  return electronics.reduce(
    (total, component) => total + validNonNegative(component.weightKg),
    0,
  );
}

export function calculateKnownElectronicsPowerW(
  electronics: readonly ElectronicComponent[],
): number {
  return electronics.reduce(
    (total, component) => total + (isValidPowerInput(component.averagePowerW)
      ? component.averagePowerW
      : 0),
    0,
  );
}

/**
 * Known agricultural-module mass (0 when no module is installed; undefined
 * when a module is installed with missing/invalid mass data). Reusable for
 * future agricultural equipment as well as existing liquid tanks.
 */
export function calculateAgriculturalModuleMassKg(
  configuration: DroneConfiguration,
): number | undefined {
  const module = configuration.agriculturalModule;
  if (!module) return 0;
  return isValidMassInput(module.emptyMassKg) ? module.emptyMassKg : undefined;
}

/**
 * Average power draw for an agricultural module. Existing passive liquid tanks
 * omit averagePowerW and retain their prior 0 W auxiliary-power behaviour.
 * Future powered equipment must provide a valid non-negative averagePowerW;
 * missing or invalid equipment power returns undefined rather than inventing 0.
 */
export function calculateAgriculturalModulePowerW(
  configuration: DroneConfiguration,
): number | undefined {
  const module = configuration.agriculturalModule;
  if (!module) return 0;
  if (module.averagePowerW !== undefined) {
    return isValidPowerInput(module.averagePowerW) ? module.averagePowerW : undefined;
  }
  return module.family === 'liquid-tank' ? 0 : undefined;
}

function missingElectronicsPowerComponents(configuration: DroneConfiguration): string[] {
  return configuration.electronics.filter(({ averagePowerW: watts }) =>
    !isValidPowerInput(watts)).map(item => item.name);
}

export function missingPowerComponents(configuration: DroneConfiguration): string[] {
  const missing = missingElectronicsPowerComponents(configuration);
  const module = configuration.agriculturalModule;
  if (module && calculateAgriculturalModulePowerW(configuration) === undefined) {
    missing.push(module.name);
  }
  return missing;
}

export function calculateElectronicsPowerW(
  configuration: DroneConfiguration,
): number | undefined {
  if (missingElectronicsPowerComponents(configuration).length) return undefined;
  const watts = calculateKnownElectronicsPowerW(configuration.electronics);
  return Number.isFinite(watts) ? watts : undefined;
}

/**
 * Combined non-propulsion auxiliary power (electronics + optional agricultural
 * equipment). Undefined when either required power input is missing/invalid.
 */
export function calculateAuxiliaryPowerW(
  configuration: DroneConfiguration,
): number | undefined {
  const electronicsPowerW = calculateElectronicsPowerW(configuration);
  const modulePowerW = calculateAgriculturalModulePowerW(configuration);
  if (electronicsPowerW === undefined || modulePowerW === undefined) return undefined;
  const total = electronicsPowerW + modulePowerW;
  return Number.isFinite(total) ? total : undefined;
}

export function calculateTotalMass(
  configuration: DroneConfiguration,
  options?: FrameLayoutProfileOptions,
): number | undefined {
  const propulsionProfile = resolvePropulsionProfile(configuration, options);
  if (!propulsionProfile.validatedPerformanceDataAvailable) return undefined;
  const frameSpecification = resolveFrameSpecificationForConfiguration(configuration, options);
  const frameMassBreakdown = configuration.frame
    ? resolveFrameStructuralMassBreakdown(configuration, options)
    : undefined;
  const armCount = propulsionProfile.armCount ?? 0;
  const propellerCount = propulsionProfile.propellerCount ?? 0;

  const electronicsMass = calculateElectronicsMassKg(configuration.electronics);
  const propellerGuard = resolvePropellerGuard(configuration.propeller?.guardId);
  const frameMassKg = configuration.frame
    ? (frameMassBreakdown?.knownSubtotalKg ?? frameSpecification?.frameMassKg)
    : 0;

  const totalMass = validNonNegative(frameMassKg)
    + validNonNegative(configuration.motor?.weightKg) * armCount
    + validNonNegative(configuration.propeller?.weightKg) * propellerCount
    + validNonNegative(propellerGuard?.weightKg) * propellerCount
    + validNonNegative(configuration.esc?.weightKg) * calculateEscQuantity(
      configuration.esc,
      propulsionProfile.armCount,
    )
    + electronicsMass
    + validNonNegative(configuration.battery?.weightKg)
    + validMass(calculateAgriculturalModuleMassKg(configuration))
    + validNonNegative(configuration.payloadKg);

  return Number.isFinite(totalMass) ? totalMass : 0;
}

export function calculateTotalThrustKg(
  configuration: DroneConfiguration,
  options?: FrameLayoutProfileOptions,
): number | undefined {
  const propulsionProfile = resolvePropulsionProfile(configuration, options);
  if (!propulsionProfile.validatedPerformanceDataAvailable) return undefined;
  const motor = configuration.motor;
  const rotorCount = propulsionProfile.representedRotorCount;
  const maxThrustKg = motor?.maxThrustKg;

  if (!motor
    || rotorCount === undefined
    || maxThrustKg === undefined
    || !Number.isFinite(maxThrustKg)
    || maxThrustKg <= 0) {
    return undefined;
  }

  const totalThrustKg = maxThrustKg * rotorCount;
  return Number.isFinite(totalThrustKg) && totalThrustKg > 0
    ? totalThrustKg
    : undefined;
}

export function calculateThrustToWeight(
  configuration: DroneConfiguration,
  options?: FrameLayoutProfileOptions,
): number | undefined {
  const totalThrustKg = calculateTotalThrustKg(configuration, options);
  const totalMassKg = calculateTotalMass(configuration, options);

  if (!getMassAccountingStatus(configuration, options).complete
    || totalThrustKg === undefined || totalMassKg === undefined || totalMassKg <= 0) {
    return undefined;
  }

  const thrustToWeight = totalThrustKg / totalMassKg;
  return Number.isFinite(thrustToWeight) && thrustToWeight >= 0
    ? thrustToWeight
    : undefined;
}

export function calculateRequiredVoltageRange(
  configuration: DroneConfiguration,
  options?: FrameLayoutProfileOptions,
): VoltageRange | undefined {
  if (!resolvePropulsionProfile(configuration, options).validatedPerformanceDataAvailable) {
    return undefined;
  }
  const { motor, esc } = configuration;

  if (!motor || !esc
    || motor.minVoltage === undefined || motor.maxVoltage === undefined) {
    return undefined;
  }

  return {
    minVoltage: Math.max(motor.minVoltage, esc.minVoltage),
    maxVoltage: Math.min(motor.maxVoltage, esc.maxVoltage),
  };
}

export function calculateCurrentAndPower(
  configuration: DroneConfiguration,
  options?: FrameLayoutProfileOptions,
): CurrentPowerCalculations {
  const propulsionProfile = resolvePropulsionProfile(configuration, options);
  if (!propulsionProfile.validatedPerformanceDataAvailable) {
    return {
      motorAverageCurrent: undefined,
      motorMaxCurrent: undefined,
      electronicsPowerW: undefined,
      electronicsCurrent: undefined,
      agriculturalModulePowerW: undefined,
      auxiliaryPowerW: undefined,
      auxiliaryCurrent: undefined,
      totalAverageCurrent: undefined,
      totalMaxCurrent: undefined,
      averagePowerW: undefined,
    };
  }
  const rotorCount = propulsionProfile.armCount;
  const motor = configuration.motor;
  const battery = configuration.battery;
  const electronicsPowerW = calculateElectronicsPowerW(configuration);
  const agriculturalModulePowerW = calculateAgriculturalModulePowerW(configuration);
  const auxiliaryPowerW = calculateAuxiliaryPowerW(configuration);

  const motorAverageCurrent = motor && rotorCount
    ? validNonNegative(motor.averageCurrent) * rotorCount
    : undefined;
  const motorMaxCurrent = motor && rotorCount
    ? validNonNegative(motor.maxCurrent) * rotorCount
    : undefined;
  const hasValidBatteryVoltage = battery
    && Number.isFinite(battery.voltage)
    && battery.voltage > 0;
  const electronicsCurrent = hasValidBatteryVoltage && electronicsPowerW !== undefined
    ? electronicsPowerW / battery.voltage
    : undefined;
  const auxiliaryCurrent = hasValidBatteryVoltage && auxiliaryPowerW !== undefined
    ? auxiliaryPowerW / battery.voltage
    : undefined;
  const totalAverageCurrent = motorAverageCurrent !== undefined
    && auxiliaryCurrent !== undefined
    ? motorAverageCurrent + auxiliaryCurrent
    : undefined;
  const totalMaxCurrent = motorMaxCurrent !== undefined
    && auxiliaryCurrent !== undefined
    ? motorMaxCurrent + auxiliaryCurrent
    : undefined;
  const averagePowerW = totalAverageCurrent !== undefined && hasValidBatteryVoltage
    ? battery.voltage * totalAverageCurrent
    : undefined;

  return {
    motorAverageCurrent,
    motorMaxCurrent,
    electronicsPowerW,
    electronicsCurrent,
    agriculturalModulePowerW,
    auxiliaryPowerW,
    auxiliaryCurrent,
    totalAverageCurrent,
    totalMaxCurrent,
    averagePowerW,
  };
}
export function calculateEstimatedHoverPowerW(
  configuration: DroneConfiguration,
  options?: FrameLayoutProfileOptions,
): number | undefined {
  const propulsionProfile = resolvePropulsionProfile(configuration, options);
  if (!propulsionProfile.validatedPerformanceDataAvailable) return undefined;
  const battery = configuration.battery;
  const motor = configuration.motor;
  const rotorCount = propulsionProfile.armCount;
  const totalMassKg = calculateTotalMass(configuration, options);
  const totalThrustKg = calculateTotalThrustKg(configuration, options);

  const maxCurrent = motor?.maxCurrent;
  if (!battery
    || !motor
    || rotorCount === undefined
    || totalMassKg === undefined
    || !Number.isFinite(totalMassKg)
    || totalMassKg <= 0
    || totalThrustKg === undefined
    || !Number.isFinite(totalThrustKg)
    || totalThrustKg <= 0
    || !Number.isFinite(battery.voltage)
    || battery.voltage <= 0
    || maxCurrent === undefined
    || !Number.isFinite(maxCurrent)
    || maxCurrent <= 0
    || !getMassAccountingStatus(configuration, options).complete) {
    return undefined;
  }

  const hoverThrustFraction = totalMassKg / totalThrustKg;

  if (hoverThrustFraction >= 1) {
    return undefined;
  }

  const maxPropulsionPowerW = battery.voltage * maxCurrent * rotorCount;

  if (!Number.isFinite(maxPropulsionPowerW) || maxPropulsionPowerW <= 0) {
    return undefined;
  }

  // Approximate rotorcraft model, not a motor/propeller simulation.
  const propulsionPowerFraction = Math.pow(hoverThrustFraction, 1.5);
  const estimatedPropulsionPowerW = maxPropulsionPowerW * propulsionPowerFraction;
  const auxiliaryPowerW = calculateAuxiliaryPowerW(configuration);
  if (auxiliaryPowerW === undefined) return undefined;
  const estimatedHoverPowerW = estimatedPropulsionPowerW + auxiliaryPowerW;

  return Number.isFinite(estimatedHoverPowerW) && estimatedHoverPowerW > 0
    ? estimatedHoverPowerW
    : undefined;
}

export function calculateBatteryEnergyWh(
  configuration: DroneConfiguration,
): number | undefined {
  const battery = configuration.battery;

  if (!battery
    || !Number.isFinite(battery.voltage)
    || battery.voltage <= 0
    || !Number.isFinite(battery.capacityAh)
    || battery.capacityAh <= 0) {
    return undefined;
  }

  const batteryEnergyWh = battery.voltage * battery.capacityAh;
  return Number.isFinite(batteryEnergyWh) && batteryEnergyWh > 0
    ? batteryEnergyWh
    : undefined;
}
export function calculateUsableBatteryEnergyWh(
  configuration: DroneConfiguration,
): number | undefined {
  const batteryEnergyWh = calculateBatteryEnergyWh(configuration);

  if (batteryEnergyWh === undefined || batteryEnergyWh <= 0) {
    return undefined;
  }

  const usableEnergyWh = batteryEnergyWh * (1 - BATTERY_RESERVE_RATIO);
  return Number.isFinite(usableEnergyWh) && usableEnergyWh > 0
    ? usableEnergyWh
    : undefined;
}

export function calculateEstimatedFlightTimeMinutes(
  configuration: DroneConfiguration,
  options?: FrameLayoutProfileOptions,
): number | undefined {
  if (!resolvePropulsionProfile(configuration, options).validatedPerformanceDataAvailable) {
    return undefined;
  }
  const usableEnergyWh = calculateUsableBatteryEnergyWh(configuration);
  const estimatedHoverPowerW = calculateEstimatedHoverPowerW(configuration, options);

  if (usableEnergyWh === undefined
    || estimatedHoverPowerW === undefined
    || usableEnergyWh <= 0
    || estimatedHoverPowerW <= 0) {
    return undefined;
  }

  const flightTimeMinutes = (usableEnergyWh / estimatedHoverPowerW) * 60;
  return Number.isFinite(flightTimeMinutes) && flightTimeMinutes > 0
    ? flightTimeMinutes
    : undefined;
}

export function calculateBasicSummary(
  configuration: DroneConfiguration,
  options?: FrameLayoutProfileOptions,
): BasicPerformanceSummary {
  const voltageRange = calculateRequiredVoltageRange(configuration, options);
  const currentAndPower = calculateCurrentAndPower(configuration, options);

  return {
    totalMassKg: calculateTotalMass(configuration, options),
    requiredVoltageMin: voltageRange?.minVoltage,
    requiredVoltageMax: voltageRange?.maxVoltage,
    averageCurrentA: currentAndPower.totalAverageCurrent,
    maximumCurrentA: currentAndPower.totalMaxCurrent,
    averagePowerW: calculateEstimatedHoverPowerW(configuration, options),
    batteryEnergyWh: calculateBatteryEnergyWh(configuration),
    usableBatteryEnergyWh: calculateUsableBatteryEnergyWh(configuration),
    estimatedFlightTimeMinutes: calculateEstimatedFlightTimeMinutes(configuration, options),
    totalThrustKg: calculateTotalThrustKg(configuration, options),
    thrustToWeight: calculateThrustToWeight(configuration, options),
  };
}
