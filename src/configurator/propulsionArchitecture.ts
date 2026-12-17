import type { DroneConfiguration, PropulsionArchitecture } from './types';
import {
  resolveFrameLayoutProfileForConfiguration,
  type FrameLayoutProfile,
  type FrameLayoutProfileOptions,
  type FrameLayoutSelection,
} from './frameLayoutProfiles';

export const VEGA_FRAME_ID = 'frame-aster-680';

export type PropulsionSelection = FrameLayoutSelection & {
  readonly motor?: DroneConfiguration['motor'];
};

/**
 * Resolved propulsion configuration profile.
 *
 * Physical arm count, motor-block count and represented rotor/propeller count
 * are kept distinct. Coaxial motors automatically select the coaxial
 * architecture but do not acquire fabricated mass or performance coefficients;
 * validated performance data is explicitly reported as unavailable.
 */
export interface PropulsionProfile {
  readonly frameLayout?: FrameLayoutProfile;
  readonly architecture: PropulsionArchitecture;
  readonly armCount?: number;
  readonly motorBlockCount?: number;
  readonly motorCount?: number;
  readonly representedRotorCount?: number;
  readonly propellerCount?: number;
  readonly validatedPerformanceDataAvailable: boolean;
}

/**
 * Coaxial arrangement is determined by the selected motor type. Selecting an
 * ordinary motor keeps standard single-propeller behavior; selecting one of
 * the conceptual VEGA coaxial motor modules enables the paired propeller
 * mounts automatically. There is no separate architecture modification step.
 */
export function getPropulsionArchitecture(
  configuration: Readonly<Pick<DroneConfiguration, 'motor'>>,
): PropulsionArchitecture {
  return configuration.motor?.coaxial === true ? 'coaxial' : 'standard';
}

export function isCoaxialConcept(
  configuration: Readonly<Pick<DroneConfiguration, 'motor'>>,
): boolean {
  return getPropulsionArchitecture(configuration) === 'coaxial';
}

function validArmCount(value: number | undefined): number | undefined {
  return value !== undefined && Number.isInteger(value) && value > 0 ? value : undefined;
}

/**
 * Resolve the combined frame-layout and propulsion profile for a configuration.
 *
 * With a selected frame, the physical arm layout must resolve through the
 * centralized frame-layout profile resolver (so Core, invalid arm counts and
 * unknown layouts produce no fabricated counts). Frame-less synthetic
 * configurations retain the legacy positive-integer rotorCount behavior used by
 * dimension-only electrical checks.
 */
export function resolvePropulsionProfile(
  configuration: Readonly<PropulsionSelection>,
  options?: FrameLayoutProfileOptions,
): PropulsionProfile {
  const architecture = getPropulsionArchitecture(configuration);
  const coaxial = architecture === 'coaxial';
  const frameLayout = resolveFrameLayoutProfileForConfiguration(configuration, options);
  const armCount = configuration.frame
    ? frameLayout?.armCount
    : validArmCount(configuration.rotorCount);
  const representedRotorCount = armCount === undefined
    ? undefined
    : coaxial ? armCount * 2 : armCount;
  return {
    frameLayout,
    architecture,
    armCount,
    motorBlockCount: armCount,
    motorCount: armCount,
    representedRotorCount,
    propellerCount: representedRotorCount,
    validatedPerformanceDataAvailable: !coaxial,
  };
}

/** Arm/layout count: VEGA uses arm counts 4 or 6 for active physical arms. */
export function getArmCount(
  configuration: Readonly<PropulsionSelection>,
  options?: FrameLayoutProfileOptions,
): number | undefined {
  return resolvePropulsionProfile(configuration, options).armCount;
}

/** Total represented rotors: 4/6 standard, 8/12 for coaxial motors. */
export function getRepresentedRotorCount(
  configuration: Readonly<PropulsionSelection>,
  options?: FrameLayoutProfileOptions,
): number | undefined {
  return resolvePropulsionProfile(configuration, options).representedRotorCount;
}

export function getPropulsionQuantities(
  configuration: Readonly<PropulsionSelection>,
  options?: FrameLayoutProfileOptions,
): {
  armCount?: number;
  motorBlockCount?: number;
  motorCount?: number;
  propellerCount?: number;
  representedRotorCount?: number;
} {
  const profile = resolvePropulsionProfile(configuration, options);
  return {
    armCount: profile.armCount,
    motorBlockCount: profile.motorBlockCount,
    motorCount: profile.motorCount,
    representedRotorCount: profile.representedRotorCount,
    propellerCount: profile.propellerCount,
  };
}

export function getPropulsionConfigurationLabel(
  configuration: Readonly<PropulsionSelection>,
  options?: FrameLayoutProfileOptions,
): string {
  const profile = resolvePropulsionProfile(configuration, options);
  const arms = profile.armCount;
  if (profile.architecture === 'coaxial') {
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
