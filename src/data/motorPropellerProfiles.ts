import type {
  MotorPropellerArchitecture,
  MotorPropellerCompatibilityProfile,
} from '../configurator/motorPropellerProfiles';
import type { SpecificationMetadata } from '../configurator/specificationProvenance';
import {
  FRAME_MOTOR_IDS,
  VEGA_COAXIAL_MOTOR_ID,
} from '../configurator/motorCompatibility';
import {
  FRAME_PROPELLER_IDS,
  VEGA_FRAME_ID,
} from '../configurator/propellerCompatibility';
import { motors, resolveMotor, VEGA_STANDARD_MOTOR_IDS } from './motors';
import { propellers, resolvePropeller } from './propellers';
import { resolvePropellerGuard } from './propellerGuards';

const ASTER_450_FRAME_ID = 'frame-aster-450';
const PROFILE_SOURCE =
  'src/data/motorPropellerProfiles.ts; Phase 2.2 geometry audit; Phase 2.2.1 coaxial visual correction; src/data/motors.ts; src/data/propellers.ts';
const PERFORMANCE_SOURCE =
  'src/data/motors.ts (maxThrustKg component catalogue rating); docs/mathematical-model/03-3-motor-propeller-profiles.md';
const COAXIAL_PERFORMANCE_SOURCE =
  'src/data/motors.ts (motor-vega-coaxial-reinforced conceptual entry); docs/mathematical-model/03-3-motor-propeller-profiles.md';

const freezeMetadata = (metadata: SpecificationMetadata): SpecificationMetadata =>
  Object.freeze({ ...metadata });

const PROFILE_PROVENANCE = freezeMetadata({
  sourceType: 'DERIVED_VALUE',
  sourceReference: PROFILE_SOURCE,
  estimated: false,
  verificationStatus: 'derived',
  note: 'Combination relationship derived from existing project catalogue pools and Phase 2.2 digital geometry evidence. Digital fit is simulator visual evidence only; it is not validated physical compatibility or manufacturer documentation.',
  unit: 'count',
});

const STANDARD_PERFORMANCE_PROVENANCE = freezeMetadata({
  sourceType: 'CATALOGUE_DEFAULT',
  sourceReference: PERFORMANCE_SOURCE,
  estimated: false,
  verificationStatus: 'unverified',
  note: 'Component-level motor maxThrustKg catalogue rating only. It is not combination-specific documented performance; existing numerical results are a legacy simulation fallback pending later motor-propeller modelling.',
  unit: 'kgf',
});

const COAXIAL_PERFORMANCE_PROVENANCE = freezeMetadata({
  sourceType: 'UNKNOWN',
  sourceReference: COAXIAL_PERFORMANCE_SOURCE,
  estimated: false,
  verificationStatus: 'unavailable',
  note: 'Performance data unavailable: the conceptual coaxial module has no validated thrust, current, efficiency or power data. No two-standard-motor equivalence, arbitrary efficiency or thrust multiplier is assumed.',
  unit: 'kgf',
});

function profiler(
  motorId: string,
  propellerId: string,
  frameId: string,
  architecture: MotorPropellerArchitecture,
): MotorPropellerCompatibilityProfile {
  const motor = resolveMotor(motorId);
  const propeller = resolvePropeller(propellerId);
  if (!motor || !propeller) {
    throw new Error(`Cannot build motor-propeller profile for unknown record: ${motorId} / ${propellerId}`);
  }
  const coaxial = architecture === 'coaxial';
  const guard = propeller.guardId ? resolvePropellerGuard(propeller.guardId) : undefined;
  const performanceProvenance = coaxial
    ? COAXIAL_PERFORMANCE_PROVENANCE
    : STANDARD_PERFORMANCE_PROVENANCE;
  const guardNote = propeller.guardId
    ? `Guarded catalogue variant integrates the compact guard${guard ? ` (${guard.id})` : ''}; guard mass is counted once per represented rotor.`
    : '';
  const digitalFitNote = coaxial
    ? 'Digital visual coaxial arrangement uses corrected Phase 2.2.1 coaxial motor/propeller assets; visual fit only, not validated physical coaxial compatibility or performance.'
    : 'Digital fit verified for simulator geometry only (Phase 2.2 assembled checks: positive clearances and zero measured intersections for supported standard/guarded configurations). Visual fit is not validated physical compatibility.';
  const performanceNote = coaxial
    ? 'Performance data unavailable: conceptual coaxial module has no validated thrust, current, efficiency or power figures; calculation outputs remain unavailable.'
    : 'Catalogue rating only: the motor maxThrustKg catalogue value is a component-level rating used by the legacy simulation fallback for every selected propeller. No combination-specific documented performance table exists.';
  const notes = Object.freeze([
    coaxial
      ? 'Conceptual VEGA coaxial configuration preserves the existing X8/X12 physical arm-layout inheritance and unavailable performance fields; no two-standard-motor equivalence is assumed.'
      : `Existing ${frameId === ASTER_450_FRAME_ID ? 'Aster 450' : 'VEGA'} component pool combination; no new motor or propeller product is introduced.`,
    'Digital visual fit verification and performance/engineering verification remain independent.',
    ...(guardNote ? [guardNote] : []),
  ]);
  return Object.freeze({
    id: `${motorId}:${propellerId}:${architecture}`,
    motorId,
    propellerId,
    architecture,
    frameIds: Object.freeze([frameId]),
    motorName: motor.name,
    propellerName: propeller.name,
    catalogueSelectable: true,
    catalogueAvailable: true,
    compatibleWithDigitalFrame: true,
    digitalFrameCompatibility: 'compatible',
    digitallyFitted: true,
    digitalFitStatus: 'verified-digital-fit',
    digitalGeometryVerificationStatus: 'verified-digital-fit',
    performanceDataAvailable: false,
    performanceDataClassification: coaxial ? 'missing' : 'component-catalogue-rating',
    catalogueRatingAvailable: !coaxial,
    simulationEstimateAvailable: !coaxial,
    legacySimulationFallback: !coaxial,
    manufacturerVerified: false,
    physicalCompatibilityVerified: false,
    unknown: false,
    ...(propeller.guardId ? { guardId: propeller.guardId } : {}),
    guardSupported: Boolean(propeller.guardId && guard),
    ...(guard ? { guardName: guard.name } : {}),
    digitalFitNote,
    performanceNote,
    notes,
    provenance: PROFILE_PROVENANCE,
    specificationProvenance: PROFILE_PROVENANCE,
    performanceProvenance,
  });
}

const profiles: MotorPropellerCompatibilityProfile[] = [];
const aster450MotorIds = FRAME_MOTOR_IDS[ASTER_450_FRAME_ID];
const aster450PropellerIds = FRAME_PROPELLER_IDS[ASTER_450_FRAME_ID];
const vegaPropellerIds = FRAME_PROPELLER_IDS[VEGA_FRAME_ID];

if (!aster450MotorIds || !aster450PropellerIds || !vegaPropellerIds) {
  throw new Error('Required motor-propeller catalogue pools are missing.');
}

for (const motorId of aster450MotorIds) {
  for (const propellerId of aster450PropellerIds) {
    profiles.push(profiler(motorId, propellerId, ASTER_450_FRAME_ID, 'standard'));
  }
}

for (const motorId of VEGA_STANDARD_MOTOR_IDS) {
  for (const propellerId of vegaPropellerIds) {
    profiles.push(profiler(motorId, propellerId, VEGA_FRAME_ID, 'standard'));
  }
}

for (const propellerId of vegaPropellerIds) {
  profiles.push(profiler(VEGA_COAXIAL_MOTOR_ID, propellerId, VEGA_FRAME_ID, 'coaxial'));
}

if (profiles.length !== 30) {
  throw new Error(`Unexpected motor-propeller profile count: ${profiles.length}`);
}

if (motors.length !== 8 || propellers.length !== 14) {
  throw new Error('Base motor/propeller catalogue unexpectedly changed while building profiles.');
}

export const motorPropellerProfiles: readonly MotorPropellerCompatibilityProfile[] =
  Object.freeze(profiles);

export const ASTER_450_MOTOR_PROPELLER_PROFILE_COUNT =
  aster450MotorIds.length * aster450PropellerIds.length;
export const VEGA_STANDARD_MOTOR_PROPELLER_PROFILE_COUNT =
  VEGA_STANDARD_MOTOR_IDS.length * vegaPropellerIds.length;
export const VEGA_COAXIAL_MOTOR_PROPELLER_PROFILE_COUNT = vegaPropellerIds.length;
