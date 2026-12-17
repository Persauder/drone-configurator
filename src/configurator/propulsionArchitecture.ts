import type { DroneConfiguration, PropulsionArchitecture } from './types';

export const VEGA_FRAME_ID = 'frame-aster-680';

/**
 * Coaxial arrangement is determined by the selected motor type. Selecting an
 * ordinary motor keeps standard single-propeller behavior; selecting one of
 * the conceptual VEGA coaxial motor modules enables the paired propeller
 * mounts automatically. There is no separate architecture modification step.
 */
export function getPropulsionArchitecture(
  configuration: Readonly<DroneConfiguration>,
): PropulsionArchitecture {
  return configuration.motor?.coaxial === true ? 'coaxial' : 'standard';
}

export function isCoaxialConcept(configuration: Readonly<DroneConfiguration>): boolean {
  return getPropulsionArchitecture(configuration) === 'coaxial';
}

/** Arm/layout count: VEGA uses rotorCount 4 or 6 for active arms. */
export function getArmCount(configuration: Readonly<DroneConfiguration>): number | undefined {
  const count = configuration.rotorCount;
  return count !== undefined && Number.isInteger(count) && count > 0 ? count : undefined;
}

/** Total represented rotors: 4/6 standard, 8/12 for coaxial motors. */
export function getRepresentedRotorCount(
  configuration: Readonly<DroneConfiguration>,
): number | undefined {
  const arms = getArmCount(configuration);
  if (arms === undefined) return undefined;
  return isCoaxialConcept(configuration) ? arms * 2 : arms;
}

export function getPropulsionQuantities(
  configuration: Readonly<DroneConfiguration>,
): {
  armCount?: number;
  motorBlockCount?: number;
  motorCount?: number;
  propellerCount?: number;
  representedRotorCount?: number;
} {
  const armCount = getArmCount(configuration);
  const coaxial = isCoaxialConcept(configuration);
  const representedRotorCount = coaxial && armCount !== undefined ? armCount * 2 : armCount;
  return {
    armCount,
    motorBlockCount: armCount,
    motorCount: armCount,
    representedRotorCount,
    propellerCount: representedRotorCount,
  };
}

export function getPropulsionConfigurationLabel(
  configuration: Readonly<DroneConfiguration>,
): string {
  const arms = getArmCount(configuration);
  if (isCoaxialConcept(configuration)) {
    if (arms === 4) return 'Coaxial X8 concept — 4 arms / 4 motor blocks / 8 propellers';
    if (arms === 6) return 'Coaxial X12 concept — 6 arms / 6 motor blocks / 12 propellers';
    return 'Coaxial motor concept — select arm configuration';
  }
  if (arms === 4) return 'Standard Quad — 4 arms / 4 rotors';
  if (arms === 6) return 'Standard Hexa — 6 arms / 6 rotors';
  return 'Standard single-motor — select arm configuration';
}

export function getCoaxialConceptLabel(armCount?: number): string | undefined {
  if (armCount === 4) return 'Coaxial X8';
  if (armCount === 6) return 'Coaxial X12';
  return undefined;
}
