import { WATER_KG_PER_LITRE } from '../data/agriculturalModules';
import { isLiquidTankModule } from './agriculturalModules';
import { getMissingRequiredSelections } from './configurationStatus';
import {
  calculateTotalMass,
  getMassAccountingStatus,
} from './calculator';
import { calculateMassBreakdown } from './massBreakdown';
import {
  resolveFrameSpecificationForConfiguration,
  type FrameLayoutProfileOptions,
} from './frameLayoutProfiles';
import { isCoaxialConcept } from './propulsionArchitecture';
import type { DroneConfiguration } from './types';

/** Same floating-point tolerance used by existing frame-limit validation. */
export const PAYLOAD_TOLERANCE = 1e-9;

export type PayloadLimitingFactor =
  | 'frame-payload-limit'
  | 'maximum-takeoff-mass'
  | 'tank-capacity'
  | 'dry-mass-exceeds-mtow'
  | 'missing-mass-data'
  | 'incomplete-configuration'
  | 'conceptual-propulsion';

export interface PayloadLimitingFactorDetail {
  readonly code: PayloadLimitingFactor;
  readonly label: string;
  readonly explanation: string;
}

export const PAYLOAD_LIMITING_FACTOR_INFO: Readonly<
  Record<PayloadLimitingFactor, Readonly<Pick<PayloadLimitingFactorDetail, 'label' | 'explanation'>>>
> = Object.freeze({
  'frame-payload-limit': Object.freeze({
    label: 'Frame payload limit',
    explanation: 'Limited by frame payload rating.',
  }),
  'maximum-takeoff-mass': Object.freeze({
    label: 'Maximum takeoff mass',
    explanation: 'Limited by maximum takeoff mass.',
  }),
  'tank-capacity': Object.freeze({
    label: 'Tank capacity',
    explanation: 'Limited by installed tank capacity.',
  }),
  'dry-mass-exceeds-mtow': Object.freeze({
    label: 'Dry mass exceeds MTOW',
    explanation: 'Installed components already exceed MTOW.',
  }),
  'missing-mass-data': Object.freeze({
    label: 'Missing mass data',
    explanation: 'Available payload cannot be calculated because component mass data is incomplete.',
  }),
  'incomplete-configuration': Object.freeze({
    label: 'Incomplete configuration',
    explanation: 'Available payload cannot be calculated until required selections are complete.',
  }),
  'conceptual-propulsion': Object.freeze({
    label: 'Conceptual propulsion',
    explanation: 'Coaxial propulsion is conceptual; dependent mass-based payload calculations remain unavailable.',
  }),
});

const LIMITING_FACTOR_ORDER: readonly PayloadLimitingFactor[] = Object.freeze([
  'frame-payload-limit',
  'maximum-takeoff-mass',
  'tank-capacity',
  'dry-mass-exceeds-mtow',
  'missing-mass-data',
  'incomplete-configuration',
  'conceptual-propulsion',
]);

export interface PayloadTankAccounting {
  readonly tankId: string;
  readonly tankName: string;
  readonly tankCapacityL?: number;
  readonly currentLiquidVolumeL?: number;
  readonly liquidMassKg?: number;
  readonly currentFillPercent?: number;
  readonly maximumFillByMassL?: number;
  readonly maximumFillByMassKg?: number;
  readonly maximumFillByMassPercent?: number;
  readonly waterKgPerLitre: number;
}

export type PayloadAccountingStatus = 'ok' | 'overloaded' | 'unavailable';

export interface PayloadAccounting {
  readonly dryMassKg?: number;
  readonly knownDryMassSubtotalKg?: number;
  readonly knownCurrentMassSubtotalKg?: number;
  readonly currentPayloadKg: number;
  readonly framePayloadLimitKg?: number;
  readonly maximumTakeoffMassKg?: number;
  readonly mtowPayloadBudgetKg?: number;
  readonly availablePayloadKg?: number;
  readonly remainingPayloadKg?: number;
  readonly payloadExcessKg?: number;
  readonly currentTotalMassKg?: number;
  readonly mtowMarginKg?: number;
  readonly framePayloadUsagePercent?: number;
  readonly availablePayloadUsagePercent?: number;
  readonly mtowUsagePercent?: number;
  readonly limitingFactors: readonly PayloadLimitingFactor[];
  readonly limitingFactorDetails: readonly PayloadLimitingFactorDetail[];
  readonly limitingFactor?: PayloadLimitingFactor;
  readonly limitingFactorLabel?: string;
  readonly limitingFactorExplanation?: string;
  readonly explanation: string;
  readonly tank?: PayloadTankAccounting;
  readonly tankCapacityL?: number;
  readonly currentLiquidVolumeL?: number;
  readonly liquidMassKg?: number;
  readonly currentFillPercent?: number;
  readonly maximumFillByMassL?: number;
  readonly maximumFillByMassKg?: number;
  readonly maximumFillByMassPercent?: number;
  readonly massComplete: boolean;
  readonly selectionComplete: boolean;
  readonly conceptual: boolean;
  readonly estimated: boolean;
  readonly overloaded: boolean;
  readonly status: PayloadAccountingStatus;
  readonly missingData: readonly string[];
  readonly missingMassData: readonly string[];
  readonly missingSelections: readonly string[];
}

function validNonNegative(value: number | undefined): value is number {
  return value !== undefined && Number.isFinite(value) && value >= 0;
}

function finiteNonNegative(value: number): number {
  return Number.isFinite(value) && value >= 0 ? value : 0;
}

function validNonNegativeNumber(value: number | undefined): number | undefined {
  return validNonNegative(value) ? value : undefined;
}

function percentage(numerator: number | undefined, denominator: number | undefined):
  number | undefined {
  if (numerator === undefined || denominator === undefined
    || !Number.isFinite(numerator) || !Number.isFinite(denominator)
    || denominator <= 0) {
    return undefined;
  }
  const result = (numerator / denominator) * 100;
  return Number.isFinite(result) ? result : undefined;
}

function selectionLabel(key: string): string {
  switch (key) {
    case 'frame': return 'Frame';
    case 'rotorCount': return 'Rotor configuration';
    case 'motor': return 'Motor';
    case 'propeller': return 'Propeller';
    case 'esc': return 'ESC';
    case 'battery': return 'Battery';
    default: return key;
  }
}

function createLimitingFactorDetail(code: PayloadLimitingFactor): PayloadLimitingFactorDetail {
  const info = PAYLOAD_LIMITING_FACTOR_INFO[code];
  return Object.freeze({
    code,
    label: info.label,
    explanation: info.explanation,
  });
}

const PRIMARY_LIMITING_FACTOR_PRIORITY: readonly PayloadLimitingFactor[] = Object.freeze([
  'incomplete-configuration',
  'conceptual-propulsion',
  'missing-mass-data',
  'dry-mass-exceeds-mtow',
  'maximum-takeoff-mass',
  'frame-payload-limit',
  'tank-capacity',
]);

/**
 * Pure, non-mutating dynamic payload and MTOW accounting.
 *
 * Dry mass is the current configured assembly without variable cargo/liquid
 * contents. It reuses the existing calculator/frame-profile/breakdown helpers
 * and counts an empty agricultural tank exactly once. Available payload is
 * the total mass-based payload budget for the current assembly, independent of
 * the current payload slider position; it is not a flight-capability guarantee
 * and does not replace electrical, thrust or other validation rules.
 */
export function calculatePayloadAccounting(
  configuration: Readonly<DroneConfiguration>,
  options?: FrameLayoutProfileOptions,
): PayloadAccounting {
  const currentPayloadKg = finiteNonNegative(configuration.payloadKg);
  const frameSpecification = resolveFrameSpecificationForConfiguration(configuration, options);
  const framePayloadLimitKg = validNonNegativeNumber(frameSpecification?.maxPayloadKg);
  const maximumTakeoffMassKg = validNonNegativeNumber(frameSpecification?.maxTakeoffWeightKg);
  const conceptual = isCoaxialConcept(configuration);

  const massStatus = getMassAccountingStatus(configuration, options);
  const massComplete = massStatus.complete;
  const missingSelections = getMissingRequiredSelections(configuration, options)
    .map((selection) => selection.key);
  const selectionComplete = missingSelections.length === 0;

  const dryConfiguration: DroneConfiguration = { ...configuration, payloadKg: 0 };
  const dryBreakdown = calculateMassBreakdown(dryConfiguration, options);
  const knownBreakdownDryKg = dryBreakdown.categories
    .filter((category) => category.selected)
    .reduce((sum, category) => sum + (category.knownSubtotalKg ?? 0), 0);
  const knownDryFromCalculator = conceptual
    ? undefined
    : calculateTotalMass(dryConfiguration, options);
  const knownDryMassSubtotalKg = validNonNegative(knownDryFromCalculator)
    ? knownDryFromCalculator
    : Number.isFinite(knownBreakdownDryKg) && knownBreakdownDryKg >= 0
      ? Number(knownBreakdownDryKg.toFixed(9))
      : undefined;
  const knownCurrentMassSubtotalKg = knownDryMassSubtotalKg !== undefined
    ? knownDryMassSubtotalKg + currentPayloadKg
    : undefined;

  const dryMassKg = !conceptual && massComplete
    ? validNonNegative(knownDryFromCalculator)
      ? knownDryFromCalculator
      : undefined
    : undefined;
  const currentTotalFromCalculator = !conceptual && massComplete
    ? calculateTotalMass(configuration, options)
    : undefined;
  const currentTotalMassKg = !conceptual && massComplete
    && validNonNegative(currentTotalFromCalculator)
    ? currentTotalFromCalculator
    : undefined;

  const missingMassData = Object.freeze([...massStatus.missing]);
  const missingSelectionLabels = Object.freeze(missingSelections.map(selectionLabel));
  const missingData = Object.freeze([
    ...new Set([...missingMassData, ...missingSelectionLabels]),
  ]);

  const frameLimitsValid = framePayloadLimitKg !== undefined && maximumTakeoffMassKg !== undefined;
  const budgetAvailable = !conceptual && massComplete && selectionComplete
    && frameLimitsValid && dryMassKg !== undefined && maximumTakeoffMassKg !== undefined;
  const mtowPayloadBudgetKg = budgetAvailable && dryMassKg !== undefined
    && maximumTakeoffMassKg !== undefined
    ? maximumTakeoffMassKg - dryMassKg
    : undefined;
  const availablePayloadKg = budgetAvailable && mtowPayloadBudgetKg !== undefined
    && framePayloadLimitKg !== undefined
    ? Math.max(0, Math.min(framePayloadLimitKg, mtowPayloadBudgetKg))
    : undefined;

  const remainingPayloadKg = availablePayloadKg !== undefined
    ? (() => {
      const difference = availablePayloadKg - currentPayloadKg;
      return difference > PAYLOAD_TOLERANCE ? difference : 0;
    })()
    : undefined;
  const payloadExcessKg = availablePayloadKg !== undefined
    ? (() => {
      const difference = currentPayloadKg - availablePayloadKg;
      return difference > PAYLOAD_TOLERANCE ? difference : 0;
    })()
    : undefined;
  const mtowMarginKg = budgetAvailable && currentTotalMassKg !== undefined
    && maximumTakeoffMassKg !== undefined
    ? maximumTakeoffMassKg - currentTotalMassKg
    : undefined;

  const framePayloadUsagePercent = percentage(currentPayloadKg, framePayloadLimitKg);
  const mtowUsagePercent = !conceptual && massComplete && selectionComplete
    ? percentage(currentTotalMassKg, maximumTakeoffMassKg)
    : undefined;
  let availablePayloadUsagePercent: number | undefined;
  if (availablePayloadKg !== undefined) {
    if (availablePayloadKg > 0) {
      availablePayloadUsagePercent = percentage(currentPayloadKg, availablePayloadKg);
    } else {
      availablePayloadUsagePercent = currentPayloadKg > PAYLOAD_TOLERANCE ? undefined : 0;
    }
  }

  const dryMassExceedsMtow = dryMassKg !== undefined && maximumTakeoffMassKg !== undefined
    && dryMassKg > maximumTakeoffMassKg + PAYLOAD_TOLERANCE;
  const overloaded = Boolean(
    dryMassExceedsMtow
    || (payloadExcessKg !== undefined && payloadExcessKg > 0)
    || (mtowMarginKg !== undefined && mtowMarginKg < -PAYLOAD_TOLERANCE),
  );

  const factors = new Set<PayloadLimitingFactor>();
  if (!selectionComplete || !frameLimitsValid) factors.add('incomplete-configuration');
  if (conceptual) factors.add('conceptual-propulsion');
  if (!massComplete) factors.add('missing-mass-data');
  if (dryMassExceedsMtow) {
    factors.add('dry-mass-exceeds-mtow');
    factors.add('maximum-takeoff-mass');
  }
  if (availablePayloadKg !== undefined && mtowPayloadBudgetKg !== undefined
    && framePayloadLimitKg !== undefined) {
    const difference = mtowPayloadBudgetKg - framePayloadLimitKg;
    if (Math.abs(difference) <= PAYLOAD_TOLERANCE) {
      factors.add('frame-payload-limit');
      factors.add('maximum-takeoff-mass');
    } else if (difference < 0) {
      factors.add('maximum-takeoff-mass');
    } else {
      factors.add('frame-payload-limit');
    }
  }
  if (framePayloadLimitKg !== undefined
    && currentPayloadKg > framePayloadLimitKg + PAYLOAD_TOLERANCE) {
    factors.add('frame-payload-limit');
  }
  if (maximumTakeoffMassKg !== undefined && currentTotalMassKg !== undefined
    && currentTotalMassKg > maximumTakeoffMassKg + PAYLOAD_TOLERANCE) {
    factors.add('maximum-takeoff-mass');
  }
  if (frameSpecification && !frameLimitsValid) factors.add('incomplete-configuration');

  const tank = configuration.agriculturalModule;
  const hasValidLiquidTank = Boolean(tank && isLiquidTankModule(tank));
  const tankCapacityL = hasValidLiquidTank && tank ? tank.capacityL : undefined;
  const capacityMassKg = tankCapacityL !== undefined
    ? tankCapacityL * WATER_KG_PER_LITRE
    : undefined;
  if (capacityMassKg !== undefined) {
    if (availablePayloadKg !== undefined
      && capacityMassKg <= availablePayloadKg + PAYLOAD_TOLERANCE) {
      factors.add('tank-capacity');
    }
    if (currentPayloadKg > capacityMassKg + PAYLOAD_TOLERANCE) {
      factors.add('tank-capacity');
    }
  }

  const limitingFactors = Object.freeze(
    LIMITING_FACTOR_ORDER.filter((factor) => factors.has(factor)),
  );
  const limitingFactorDetails = Object.freeze(
    limitingFactors.map(createLimitingFactorDetail),
  );
  const limitingFactor = PRIMARY_LIMITING_FACTOR_PRIORITY
    .find((factor) => factors.has(factor))
    ?? limitingFactors[0];
  const limitingFactorInfo = limitingFactor
    ? PAYLOAD_LIMITING_FACTOR_INFO[limitingFactor]
    : undefined;
  const explanation = limitingFactorDetails.length > 0
    ? limitingFactorDetails.map((detail) => detail.explanation).join(' ')
    : conceptual || !massComplete || !selectionComplete
      ? 'Available payload is unavailable for the current configuration.'
      : 'No mass-based limiting factor is active.';

  const tankAccounting: PayloadTankAccounting | undefined = tank && hasValidLiquidTank
    ? (() => {
      const currentLiquidVolumeL = currentPayloadKg / WATER_KG_PER_LITRE;
      const liquidMassKg = currentLiquidVolumeL * WATER_KG_PER_LITRE;
      const currentFillPercent = percentage(currentLiquidVolumeL, tankCapacityL);
      const maximumFillByMassL = tankCapacityL !== undefined && availablePayloadKg !== undefined
        ? Math.min(tankCapacityL, availablePayloadKg / WATER_KG_PER_LITRE)
        : undefined;
      const maximumFillByMassKg = maximumFillByMassL !== undefined
        ? maximumFillByMassL * WATER_KG_PER_LITRE
        : undefined;
      const maximumFillByMassPercent = maximumFillByMassL !== undefined
        ? percentage(maximumFillByMassL, tankCapacityL)
        : undefined;
      return Object.freeze({
        tankId: tank.id,
        tankName: tank.name,
        tankCapacityL,
        currentLiquidVolumeL,
        liquidMassKg,
        currentFillPercent,
        maximumFillByMassL,
        maximumFillByMassKg,
        maximumFillByMassPercent,
        waterKgPerLitre: WATER_KG_PER_LITRE,
      });
    })()
    : undefined;

  const status: PayloadAccountingStatus = availablePayloadKg === undefined
    ? 'unavailable'
    : overloaded
      ? 'overloaded'
      : 'ok';

  return Object.freeze({
    ...(dryMassKg !== undefined ? { dryMassKg } : {}),
    ...(knownDryMassSubtotalKg !== undefined ? { knownDryMassSubtotalKg } : {}),
    ...(knownCurrentMassSubtotalKg !== undefined ? { knownCurrentMassSubtotalKg } : {}),
    currentPayloadKg,
    ...(framePayloadLimitKg !== undefined ? { framePayloadLimitKg } : {}),
    ...(maximumTakeoffMassKg !== undefined ? { maximumTakeoffMassKg } : {}),
    ...(mtowPayloadBudgetKg !== undefined ? { mtowPayloadBudgetKg } : {}),
    ...(availablePayloadKg !== undefined ? { availablePayloadKg } : {}),
    ...(remainingPayloadKg !== undefined ? { remainingPayloadKg } : {}),
    ...(payloadExcessKg !== undefined ? { payloadExcessKg } : {}),
    ...(currentTotalMassKg !== undefined ? { currentTotalMassKg } : {}),
    ...(mtowMarginKg !== undefined ? { mtowMarginKg } : {}),
    ...(framePayloadUsagePercent !== undefined ? { framePayloadUsagePercent } : {}),
    ...(availablePayloadUsagePercent !== undefined ? { availablePayloadUsagePercent } : {}),
    ...(mtowUsagePercent !== undefined ? { mtowUsagePercent } : {}),
    limitingFactors,
    limitingFactorDetails,
    ...(limitingFactor ? { limitingFactor } : {}),
    ...(limitingFactorInfo ? { limitingFactorLabel: limitingFactorInfo.label } : {}),
    ...(limitingFactorInfo
      ? { limitingFactorExplanation: limitingFactorInfo.explanation }
      : {}),
    explanation,
    ...(tankAccounting ? { tank: tankAccounting } : {}),
    ...(tankAccounting?.tankCapacityL !== undefined
      ? { tankCapacityL: tankAccounting.tankCapacityL }
      : {}),
    ...(tankAccounting?.currentLiquidVolumeL !== undefined
      ? { currentLiquidVolumeL: tankAccounting.currentLiquidVolumeL }
      : {}),
    ...(tankAccounting?.liquidMassKg !== undefined
      ? { liquidMassKg: tankAccounting.liquidMassKg }
      : {}),
    ...(tankAccounting?.currentFillPercent !== undefined
      ? { currentFillPercent: tankAccounting.currentFillPercent }
      : {}),
    ...(tankAccounting?.maximumFillByMassL !== undefined
      ? { maximumFillByMassL: tankAccounting.maximumFillByMassL }
      : {}),
    ...(tankAccounting?.maximumFillByMassKg !== undefined
      ? { maximumFillByMassKg: tankAccounting.maximumFillByMassKg }
      : {}),
    ...(tankAccounting?.maximumFillByMassPercent !== undefined
      ? { maximumFillByMassPercent: tankAccounting.maximumFillByMassPercent }
      : {}),
    massComplete,
    selectionComplete,
    conceptual,
    estimated: massStatus.estimated.length > 0 || dryBreakdown.total.estimated,
    overloaded,
    status,
    missingData,
    missingMassData,
    missingSelections: Object.freeze([...missingSelections]),
  });
}
