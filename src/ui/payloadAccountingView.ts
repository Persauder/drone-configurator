import { PAYLOAD_TOLERANCE, type PayloadAccounting } from '../configurator/payloadAccounting';

export function formatAccountingMass(value: number | undefined, signed = false): string {
  if (value === undefined || !Number.isFinite(value)) return '--';
  const magnitude = Number(Math.abs(value).toFixed(3));
  if (!signed) return `${magnitude} kg`;
  if (value > 0) return `+${magnitude} kg`;
  if (value < 0) return `-${magnitude} kg`;
  return `${magnitude} kg`;
}

export function formatAccountingVolume(value: number | undefined): string {
  if (value === undefined || !Number.isFinite(value)) return '--';
  return `${Number(value.toFixed(3))} L`;
}

export function formatAccountingPercent(value: number | undefined): string {
  if (value === undefined || !Number.isFinite(value)) return '--';
  return `${Number(value.toFixed(2))}%`;
}

export interface PayloadAccountingDisplay {
  readonly mode: 'standard' | 'liquid';
  readonly current: string;
  readonly availablePayload: string;
  readonly remainingPayload: string;
  readonly payloadExcess: string;
  readonly framePayloadLimit: string;
  readonly mtowMargin: string;
  readonly framePayloadUsage: string;
  readonly availablePayloadUsage: string;
  readonly mtowUsage: string;
  readonly dryMass: string;
  readonly limitingFactor: string;
  readonly tankCapacity: string;
  readonly liquidVolume: string;
  readonly liquidMass: string;
  readonly currentFillPercent: string;
  readonly maximumFillByMass: string;
  readonly maximumFillByMassPercent: string;
  readonly overloaded: boolean;
  readonly overloadFeedback: string;
}

/** Pure display formatting for the existing compact payload control panel. */
export function buildPayloadAccountingDisplay(
  accounting: PayloadAccounting,
): PayloadAccountingDisplay {
  const mode: 'standard' | 'liquid' = accounting.tank ? 'liquid' : 'standard';
  const current = mode === 'liquid'
    ? formatAccountingVolume(accounting.currentLiquidVolumeL)
    : formatAccountingMass(accounting.currentPayloadKg);
  const remainingPayload = accounting.remainingPayloadKg === undefined
    ? '--'
    : accounting.payloadExcessKg !== undefined && accounting.payloadExcessKg > 0
      ? `0 kg (over ${formatAccountingMass(accounting.payloadExcessKg)})`
      : formatAccountingMass(accounting.remainingPayloadKg);
  const limitingFactor = accounting.limitingFactorDetails.length > 0
    ? accounting.limitingFactorDetails.map((detail) => detail.explanation).join(' ')
    : 'No mass-based limiting factor.';
  const maximumFill = accounting.maximumFillByMassL === undefined
    ? '--'
    : accounting.maximumFillByMassPercent === undefined
      ? `${formatAccountingVolume(accounting.maximumFillByMassL)} (${formatAccountingPercent(undefined)})`
      : `${formatAccountingVolume(accounting.maximumFillByMassL)} (${formatAccountingPercent(accounting.maximumFillByMassPercent)})`;
  const feedbackParts: string[] = [];
  const dryMassExceedsMtow = accounting.dryMassKg !== undefined
    && accounting.maximumTakeoffMassKg !== undefined
    && accounting.dryMassKg > accounting.maximumTakeoffMassKg + PAYLOAD_TOLERANCE;
  if (dryMassExceedsMtow) {
    feedbackParts.push('Empty configuration already exceeds MTOW.');
  } else {
    if (accounting.payloadExcessKg !== undefined
      && accounting.payloadExcessKg > PAYLOAD_TOLERANCE) {
      feedbackParts.push(`Payload exceeds mass budget by ${formatAccountingMass(accounting.payloadExcessKg)}.`);
    }
    if (accounting.mtowMarginKg !== undefined
      && accounting.mtowMarginKg < -PAYLOAD_TOLERANCE) {
      feedbackParts.push(`Maximum takeoff mass exceeded by ${formatAccountingMass(Math.abs(accounting.mtowMarginKg))}.`);
    }
  }
  if (accounting.tank && accounting.tankCapacityL !== undefined
    && accounting.currentLiquidVolumeL !== undefined
    && accounting.currentLiquidVolumeL > accounting.tankCapacityL + PAYLOAD_TOLERANCE) {
    feedbackParts.push(`Tank capacity exceeded by ${formatAccountingVolume(
      accounting.currentLiquidVolumeL - accounting.tankCapacityL,
    )}.`);
  }
  return {
    mode,
    current,
    availablePayload: formatAccountingMass(accounting.availablePayloadKg),
    remainingPayload,
    payloadExcess: formatAccountingMass(accounting.payloadExcessKg),
    framePayloadLimit: formatAccountingMass(accounting.framePayloadLimitKg),
    mtowMargin: formatAccountingMass(accounting.mtowMarginKg, true),
    framePayloadUsage: formatAccountingPercent(accounting.framePayloadUsagePercent),
    availablePayloadUsage: formatAccountingPercent(accounting.availablePayloadUsagePercent),
    mtowUsage: formatAccountingPercent(accounting.mtowUsagePercent),
    dryMass: formatAccountingMass(accounting.dryMassKg),
    limitingFactor,
    tankCapacity: formatAccountingVolume(accounting.tankCapacityL),
    liquidVolume: formatAccountingVolume(accounting.currentLiquidVolumeL),
    liquidMass: formatAccountingMass(accounting.liquidMassKg),
    currentFillPercent: formatAccountingPercent(accounting.currentFillPercent),
    maximumFillByMass: maximumFill,
    maximumFillByMassPercent: formatAccountingPercent(accounting.maximumFillByMassPercent),
    overloaded: accounting.overloaded,
    overloadFeedback: feedbackParts.join(' '),
  };
}
