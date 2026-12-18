import { WATER_KG_PER_LITRE } from '../data/agriculturalModules';
import {
  calculatePayloadAccounting,
  PAYLOAD_TOLERANCE,
  type PayloadLimitingFactor,
} from './payloadAccounting';
import {
  buildPayloadControlModel,
  PAYLOAD_SLIDER_STEP,
} from './payloadMode';
import { getMissingRequiredSelections } from './configurationStatus';
import { getMassAccountingStatus } from './calculator';
import type { FrameLayoutProfileOptions } from './frameLayoutProfiles';
import { isCoaxialConcept } from './propulsionArchitecture';
import { validateConfiguration, type ValidationMessage } from './validator';
import type { DroneConfiguration } from './types';

export type PayloadZoneState = 'valid' | 'warning' | 'invalid' | 'unknown';

export const PAYLOAD_ZONE_COLORS: Readonly<Record<PayloadZoneState, string>> = Object.freeze({
  valid: '#34D399',
  warning: '#FBBF24',
  invalid: '#F87171',
  unknown: '#64748B',
});

export const PAYLOAD_ZONE_LABELS: Readonly<Record<PayloadZoneState, string>> = Object.freeze({
  valid: 'Valid',
  warning: 'Warning',
  invalid: 'Invalid',
  unknown: 'Unknown',
});

/** Liquid mode uses a finer step so exact quarter-capacity quick-fill values are selectable. */
export const LIQUID_PAYLOAD_SLIDER_STEP = 0.05;
export const PAYLOAD_QUICK_FILL_PERCENTAGES: readonly number[] = Object.freeze([0, 25, 50, 75, 100]);

export interface PayloadZoneSegment {
  readonly id: string;
  readonly start: number;
  readonly end: number;
  readonly startPercent: number;
  readonly endPercent: number;
  readonly state: PayloadZoneState;
  readonly label: string;
  readonly color: string;
  readonly validationCodes: readonly string[];
  readonly errorCodes: readonly string[];
  readonly warningCodes: readonly string[];
  readonly messages: readonly string[];
  readonly explanation: string;
}

export interface PayloadMassLimitMarker {
  readonly value: number;
  readonly unit: 'kg' | 'L';
  readonly positionPercent: number;
  readonly availablePayloadKg: number;
  readonly maximumFillByMassL?: number;
  readonly label: string;
  readonly explanation: string;
  readonly tooltip: string;
  readonly accessibleLabel: string;
  readonly limitingFactor?: PayloadLimitingFactor;
  readonly limitingFactors: readonly PayloadLimitingFactor[];
  readonly notGuaranteedSafeLimit: true;
}

export interface PayloadZones {
  readonly mode: 'standard' | 'liquid';
  readonly unit: 'kg' | 'L';
  readonly displayUnit: 'kg' | 'L';
  readonly sliderMin: number;
  readonly sliderMax: number;
  readonly sliderStep: number;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly availableMassBasedPayloadLimit?: number;
  readonly availablePayloadLimit?: number;
  readonly availablePayloadKg?: number;
  readonly maximumFillByMassL?: number;
  readonly massLimitMarker?: PayloadMassLimitMarker;
  readonly currentSelection: number;
  readonly currentValue: number;
  readonly currentSliderValue: number;
  readonly currentPayloadKg: number;
  readonly currentState: PayloadZoneState;
  readonly currentValidationState: PayloadZoneState;
  readonly currentLabel: string;
  readonly currentExplanation: string;
  readonly currentValidationCodes: readonly string[];
  readonly currentValidationMessages: readonly ValidationMessage[];
  readonly currentMessages: readonly string[];
  readonly validationCodes: readonly string[];
  readonly messages: readonly string[];
  readonly allValidationCodes: readonly string[];
  readonly allMessages: readonly string[];
  readonly persistentValidationCodes: readonly string[];
  readonly persistentErrorCodes: readonly string[];
  readonly persistentMessages: readonly string[];
  readonly segments: readonly PayloadZoneSegment[];
  readonly evaluatedPointCount: number;
  readonly quickFillPercentages: readonly number[];
  readonly quickFillValues: readonly number[];
  readonly missingData: boolean;
  readonly missingDataMessages: readonly string[];
  readonly estimated: boolean;
  readonly estimatedDataStatus: 'estimated' | 'not-estimated';
  readonly limitingFactors: readonly PayloadLimitingFactor[];
  readonly rangeExplanation: string;
  readonly fullyValid: boolean;
  readonly fullyInvalid: boolean;
  readonly allUnknown: boolean;
}

export interface PayloadZoneCacheStats {
  readonly hits: number;
  readonly misses: number;
  readonly size: number;
  readonly maxEntries: number;
  readonly evictions: number;
}

interface SampleEvaluation {
  readonly value: number;
  readonly state: PayloadZoneState;
  readonly errors: readonly ValidationMessage[];
  readonly warnings: readonly ValidationMessage[];
  readonly messages: readonly ValidationMessage[];
  readonly validationCodes: readonly string[];
  readonly errorCodes: readonly string[];
  readonly warningCodes: readonly string[];
}

interface CachedZoneMap {
  readonly mode: 'standard' | 'liquid';
  readonly unit: 'kg' | 'L';
  readonly sliderMin: number;
  readonly sliderMax: number;
  readonly sliderStep: number;
  readonly availableMassBasedPayloadLimit?: number;
  readonly availablePayloadKg?: number;
  readonly maximumFillByMassL?: number;
  readonly massLimitMarker?: PayloadMassLimitMarker;
  readonly segments: readonly PayloadZoneSegment[];
  readonly evaluatedPointCount: number;
  readonly quickFillPercentages: readonly number[];
  readonly quickFillValues: readonly number[];
  readonly missingData: boolean;
  readonly missingDataMessages: readonly string[];
  readonly estimated: boolean;
  readonly estimatedDataStatus: 'estimated' | 'not-estimated';
  readonly limitingFactors: readonly PayloadLimitingFactor[];
  readonly persistentValidationCodes: readonly string[];
  readonly persistentErrorCodes: readonly string[];
  readonly persistentMessages: readonly string[];
  readonly allValidationCodes: readonly string[];
  readonly allMessages: readonly string[];
  readonly rangeExplanation: string;
  readonly fullyValid: boolean;
  readonly fullyInvalid: boolean;
  readonly allUnknown: boolean;
}

const ZONE_CACHE_MAX_ENTRIES = 32;
const zoneCache = new Map<string, CachedZoneMap>();
const zoneCacheStats = { hits: 0, misses: 0, evictions: 0 };

export function getPayloadZoneCacheStats(): PayloadZoneCacheStats {
  return Object.freeze({
    hits: zoneCacheStats.hits,
    misses: zoneCacheStats.misses,
    size: zoneCache.size,
    maxEntries: ZONE_CACHE_MAX_ENTRIES,
    evictions: zoneCacheStats.evictions,
  });
}

export function clearPayloadZoneCache(): void {
  zoneCache.clear();
  zoneCacheStats.hits = 0;
  zoneCacheStats.misses = 0;
  zoneCacheStats.evictions = 0;
}

function normalizeNumber(value: number): number {
  return Number(value.toFixed(9));
}

function uniqueStrings(values: readonly string[]): readonly string[] {
  return Object.freeze([...new Set(values)]);
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  if (max <= min) return min;
  return Math.max(min, Math.min(max, value));
}

function formatNumber(value: number, digits = 2): string {
  if (!Number.isFinite(value)) return '--';
  return String(Number(value.toFixed(digits)));
}

function selectionMissingMessage(
  missingSelections: readonly string[],
  missingMass: readonly string[],
  conceptual: boolean,
): string {
  const parts: string[] = [];
  if (conceptual) {
    parts.push('Conceptual coaxial propulsion: mass-based payload evaluation is unavailable.');
  }
  if (missingSelections.length > 0) {
    parts.push(`Missing required selections: ${missingSelections.join(', ')}.`);
  }
  if (missingMass.length > 0) {
    parts.push(`Missing component mass data: ${missingMass.join(', ')}.`);
  }
  return parts.join(' ') || 'Required selections or mathematical data are unavailable.';
}

function collectMessagesByCode(
  samples: readonly SampleEvaluation[],
  codes: ReadonlySet<string>,
): readonly string[] {
  const messages: string[] = [];
  const seenCodes = new Set<string>();
  for (const sample of samples) {
    for (const message of sample.messages) {
      if (codes.has(message.code) && !seenCodes.has(message.code)) {
        seenCodes.add(message.code);
        messages.push(message.message);
      }
    }
  }
  return Object.freeze(messages);
}

function persistentCodeIntersection(
  samples: readonly SampleEvaluation[],
  pickCodes: (sample: SampleEvaluation) => readonly string[],
): readonly string[] {
  if (samples.length === 0) return Object.freeze([]);
  const first = new Set(pickCodes(samples[0]));
  for (const sample of samples.slice(1)) {
    const current = new Set(pickCodes(sample));
    for (const code of [...first]) {
      if (!current.has(code)) first.delete(code);
    }
  }
  return Object.freeze([...first]);
}

function classifySample(
  configuration: DroneConfiguration,
  options: FrameLayoutProfileOptions | undefined,
  baseInfo: { readonly missingInfo: boolean; readonly missingInfoMessage: string },
): SampleEvaluation {
  const messages = validateConfiguration(configuration, options);
  const errors = messages.filter((message) => message.level === 'error');
  const warnings = messages.filter((message) => message.level === 'warning');
  const state: PayloadZoneState = errors.length > 0
    ? 'invalid'
    : baseInfo.missingInfo
      ? 'unknown'
      : warnings.length > 0
        ? 'warning'
        : 'valid';
  return {
    value: 0,
    state,
    errors: Object.freeze(errors),
    warnings: Object.freeze(warnings),
    messages: Object.freeze(messages),
    validationCodes: uniqueStrings(messages.map((message) => message.code)),
    errorCodes: uniqueStrings(errors.map((message) => message.code)),
    warningCodes: uniqueStrings(warnings.map((message) => message.code)),
  };
}

function zoneExplanation(
  state: PayloadZoneState,
  codes: readonly string[],
  errorMessages: readonly string[],
  warningMessages: readonly string[],
  persistentErrorCodes: ReadonlySet<string>,
  missingInfoMessage: string,
): string {
  if (state === 'invalid') {
    const persistent = codes.some((code) => persistentErrorCodes.has(code));
    if (persistent) {
      return `Existing validation errors cannot be resolved by reducing payload: ${errorMessages.join(' ')}`;
    }
    return errorMessages.join(' ') || 'Confirmed validation errors apply in this payload range.';
  }
  if (state === 'unknown') {
    return missingInfoMessage || 'Required selections or mathematical data are unavailable in this payload range.';
  }
  if (state === 'warning') {
    return warningMessages.join(' ') || 'Validation warnings apply in this payload range.';
  }
  return 'All applicable simulation checks pass in this payload range.';
}

function buildSliderValues(min: number, max: number, step: number): readonly number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min || !Number.isFinite(step) || step <= 0) {
    return Object.freeze([Number.isFinite(min) ? min : 0]);
  }
  const values: number[] = [];
  const count = Math.floor((max - min) / step + 1e-9);
  for (let index = 0; index <= count; index++) {
    const value = normalizeNumber(min + index * step);
    if (value <= max + PAYLOAD_TOLERANCE) values.push(Math.min(max, value));
  }
  if (values.length === 0 || values[0] > min + PAYLOAD_TOLERANCE) {
    values.unshift(min);
  } else {
    values[0] = min;
  }
  if (Math.abs(values[values.length - 1] - max) <= PAYLOAD_TOLERANCE) {
    values[values.length - 1] = max;
  } else {
    values.push(max);
  }
  return Object.freeze(values);
}

function buildZoneMap(
  configuration: Readonly<DroneConfiguration>,
  options: FrameLayoutProfileOptions | undefined,
): CachedZoneMap {
  const model = buildPayloadControlModel(configuration, options);
  const zeroPayloadConfig = { ...configuration, payloadKg: 0 };
  const accountingZero = calculatePayloadAccounting(zeroPayloadConfig, options);
  const massStatus = getMassAccountingStatus(configuration, options);
  const missingSelections = getMissingRequiredSelections(configuration, options).map(
    (selection) => selection.phrase,
  );
  const conceptual = isCoaxialConcept(configuration);
  const missingInfo = missingSelections.length > 0 || !massStatus.complete || conceptual;
  const missingDataMessages = uniqueStrings(accountingZero.missingData);
  const missingInfoMessage = selectionMissingMessage(
    missingSelections,
    massStatus.missing,
    conceptual,
  );
  const sliderMin = Number.isFinite(model.min) && model.min >= 0 ? model.min : 0;
  const sliderMax = Number.isFinite(model.max) && model.max >= sliderMin ? model.max : sliderMin;
  const sliderStep = model.mode === 'liquid'
    ? LIQUID_PAYLOAD_SLIDER_STEP
    : PAYLOAD_SLIDER_STEP;
  const values = buildSliderValues(sliderMin, sliderMax, sliderStep);
  const sampleEvaluations: SampleEvaluation[] = values.map((value) => {
    const payloadKg = model.mode === 'liquid'
      ? value * WATER_KG_PER_LITRE
      : value;
    const candidate: DroneConfiguration = { ...configuration, payloadKg };
    const evaluation = classifySample(candidate, options, { missingInfo, missingInfoMessage });
    return { ...evaluation, value };
  });

  const persistentErrorCodes = persistentCodeIntersection(
    sampleEvaluations,
    (sample) => sample.errorCodes,
  );
  const persistentErrorCodeSet = new Set(persistentErrorCodes);
  const persistentMessages = collectMessagesByCode(sampleEvaluations, persistentErrorCodeSet);
  const persistentWarningCodes = persistentCodeIntersection(
    sampleEvaluations,
    (sample) => sample.warningCodes,
  );
  const persistentValidationCodes = uniqueStrings([
    ...persistentErrorCodes,
    ...persistentWarningCodes,
  ]);

  const segments: PayloadZoneSegment[] = [];
  let runStartIndex = 0;
  let rangeStartValue = sliderMin;
  const pushRun = (
    startIndex: number,
    sampleEndIndex: number,
    segmentStartValue: number,
    rangeEndValue: number,
  ): void => {
    const startValue = segmentStartValue;
    const runSamples = sampleEvaluations.slice(startIndex, sampleEndIndex + 1);
    const state = runSamples[0].state;
    const validationCodes = uniqueStrings(runSamples.flatMap((sample) => [...sample.validationCodes]));
    const errorCodes = uniqueStrings(runSamples.flatMap((sample) => [...sample.errorCodes]));
    const warningCodes = uniqueStrings(runSamples.flatMap((sample) => [...sample.warningCodes]));
    const messagesByCode = new Map<string, string>();
    for (const sample of runSamples) {
      for (const message of sample.messages) {
        if (!messagesByCode.has(message.code)) messagesByCode.set(message.code, message.message);
      }
    }
    const messages = [...messagesByCode.values()];
    const errorMessages = Object.freeze(runSamples[0].errors.length > 0
      ? [...new Set(runSamples.flatMap((sample) => sample.errors.map((message) => message.message)))]
        .filter((message) => [...messagesByCode.values()].includes(message))
      : []);
    const warningMessages = Object.freeze(runSamples[0].warnings.length > 0
      ? [...new Set(runSamples.flatMap((sample) => sample.warnings.map((message) => message.message)))]
        .filter((message) => [...messagesByCode.values()].includes(message))
      : []);
    const startPercent = sliderMax > sliderMin
      ? ((startValue - sliderMin) / (sliderMax - sliderMin)) * 100
      : 0;
    const endPercent = sliderMax > sliderMin
      ? ((rangeEndValue - sliderMin) / (sliderMax - sliderMin)) * 100
      : 100;
    segments.push(Object.freeze({
      id: `zone-${segments.length}-${state}`,
      start: startValue,
      end: rangeEndValue,
      startPercent,
      endPercent,
      state,
      label: PAYLOAD_ZONE_LABELS[state],
      color: PAYLOAD_ZONE_COLORS[state],
      validationCodes,
      errorCodes,
      warningCodes,
      messages,
      explanation: zoneExplanation(
        state,
        validationCodes,
        errorMessages,
        warningMessages,
        persistentErrorCodeSet,
        missingInfoMessage,
      ),
    }));
  };
  for (let index = 1; index < sampleEvaluations.length; index++) {
    if (sampleEvaluations[index].state !== sampleEvaluations[index - 1].state) {
      const boundary = index === values.length - 1
        ? values[index - 1] + (values[index] - values[index - 1]) / 2
        : values[index];
      pushRun(runStartIndex, index - 1, rangeStartValue, boundary);
      runStartIndex = index;
      rangeStartValue = boundary;
    }
  }
  pushRun(
    runStartIndex,
    sampleEvaluations.length - 1,
    rangeStartValue,
    values[values.length - 1],
  );

  const availablePayloadKg = accountingZero.availablePayloadKg;
  const maximumFillByMassL = accountingZero.maximumFillByMassL;
  const availableMassBasedPayloadLimit = model.mode === 'liquid'
    ? maximumFillByMassL
    : availablePayloadKg;
  let massLimitMarker: PayloadMassLimitMarker | undefined;
  if (availableMassBasedPayloadLimit !== undefined
    && Number.isFinite(availableMassBasedPayloadLimit)
    && availablePayloadKg !== undefined
    && sliderMax > sliderMin) {
    const markerValue = availableMassBasedPayloadLimit;
    const markerUnit = model.unit;
    const markerPositionPercent = clamp(
      ((markerValue - sliderMin) / (sliderMax - sliderMin)) * 100,
      0,
      100,
    );
    const markerLabel = `Mass limit: ${formatNumber(markerValue)} ${markerUnit}`;
    const markerExplanation = accountingZero.explanation
      || 'Mass-based payload accounting limit.';
    massLimitMarker = Object.freeze({
      value: markerValue,
      unit: markerUnit,
      positionPercent: markerPositionPercent,
      availablePayloadKg,
      ...(maximumFillByMassL !== undefined ? { maximumFillByMassL } : {}),
      label: markerLabel,
      explanation: markerExplanation,
      tooltip: `${markerLabel}. ${markerExplanation} Not a guaranteed safe flight limit.`,
      accessibleLabel: `${markerLabel}. ${markerExplanation} Not a guaranteed safe flight limit.`,
      ...(accountingZero.limitingFactor ? { limitingFactor: accountingZero.limitingFactor } : {}),
      limitingFactors: accountingZero.limitingFactors,
      notGuaranteedSafeLimit: true,
    });
  }

  const quickFillValues = model.mode === 'liquid' && sliderMax > 0
    ? getPayloadQuickFillValues(sliderMax)
    : Object.freeze([]);
  const quickFillPercentages = model.mode === 'liquid'
    ? PAYLOAD_QUICK_FILL_PERCENTAGES
    : Object.freeze([]);

  const fullyValid = segments.length > 0 && segments.every((segment) => segment.state === 'valid');
  const fullyInvalid = segments.length > 0 && segments.every((segment) => segment.state === 'invalid');
  const allUnknown = segments.length > 0 && segments.every((segment) => segment.state === 'unknown');
  const rangeExplanation = fullyInvalid
    ? persistentErrorCodes.length > 0
      ? `Configuration remains invalid across the entire payload range because of existing validation errors: ${persistentMessages.join(' ')} Reducing payload cannot resolve these errors.`
      : 'Every payload value in this range is invalid under existing validation rules.'
    : allUnknown
      ? `Payload zone evaluation is unavailable across this range: ${missingInfoMessage}`
      : fullyValid
        ? 'All selectable payload values in this range are valid under existing simulation checks.'
        : 'Payload zones reflect existing simulation validation results across the selectable slider range.';

  return Object.freeze({
    mode: model.mode,
    unit: model.unit,
    sliderMin,
    sliderMax,
    sliderStep,
    ...(availableMassBasedPayloadLimit !== undefined
      ? { availableMassBasedPayloadLimit }
      : {}),
    ...(availablePayloadKg !== undefined ? { availablePayloadKg } : {}),
    ...(maximumFillByMassL !== undefined ? { maximumFillByMassL } : {}),
    ...(massLimitMarker ? { massLimitMarker } : {}),
    segments: Object.freeze(segments),
    evaluatedPointCount: sampleEvaluations.length,
    quickFillPercentages,
    quickFillValues,
    missingData: missingInfo || availablePayloadKg === undefined,
    missingDataMessages: missingInfo || availablePayloadKg === undefined
      ? (missingDataMessages.length > 0
        ? missingDataMessages
        : ['Required payload-accounting data or frame limits are unavailable.'])
      : missingDataMessages,
    estimated: accountingZero.estimated,
    estimatedDataStatus: accountingZero.estimated ? 'estimated' : 'not-estimated',
    limitingFactors: accountingZero.limitingFactors,
    persistentValidationCodes,
    persistentErrorCodes,
    persistentMessages,
    allValidationCodes: uniqueStrings(segments.flatMap((segment) => [...segment.validationCodes])),
    allMessages: uniqueStrings(segments.flatMap((segment) => [...segment.messages])),
    rangeExplanation,
    fullyValid,
    fullyInvalid,
    allUnknown,
  });
}

function buildCacheKey(
  configuration: Readonly<DroneConfiguration>,
  options: FrameLayoutProfileOptions | undefined,
): string {
  const { payloadKg: _payloadKg, ...nonPayload } = configuration;
  return JSON.stringify({ configuration: nonPayload, options: options ?? null });
}

/**
 * Pure calculation of dynamic payload slider zones. The expensive zone map is
 * cached using all non-payload configuration inputs; payload changes only
 * recalculate the lightweight current selection/state overlay.
 */
export function calculatePayloadZones(
  configuration: Readonly<DroneConfiguration>,
  options?: FrameLayoutProfileOptions,
): PayloadZones {
  const key = buildCacheKey(configuration, options);
  let zoneMap = zoneCache.get(key);
  if (zoneMap) {
    zoneCacheStats.hits++;
    zoneCache.delete(key);
    zoneCache.set(key, zoneMap);
  } else {
    zoneCacheStats.misses++;
    zoneMap = buildZoneMap(configuration, options);
    zoneCache.set(key, zoneMap);
    if (zoneCache.size > ZONE_CACHE_MAX_ENTRIES) {
      const oldest = zoneCache.keys().next().value;
      if (oldest !== undefined) {
        zoneCache.delete(oldest);
        zoneCacheStats.evictions++;
      }
    }
  }

  const accounting = calculatePayloadAccounting(configuration, options);
  const currentPayloadKg = accounting.currentPayloadKg;
  const currentSelection = zoneMap.mode === 'liquid'
    ? currentPayloadKg / WATER_KG_PER_LITRE
    : currentPayloadKg;
  const currentSliderValue = clamp(
    currentSelection,
    zoneMap.sliderMin,
    zoneMap.sliderMax,
  );
  const missingSelections = getMissingRequiredSelections(configuration, options).map(
    (selection) => selection.phrase,
  );
  const massStatus = getMassAccountingStatus(configuration, options);
  const conceptual = isCoaxialConcept(configuration);
  const missingInfo = missingSelections.length > 0 || !massStatus.complete || conceptual;
  const missingInfoMessage = selectionMissingMessage(
    missingSelections,
    massStatus.missing,
    conceptual,
  );
  const currentMessages = validateConfiguration(configuration, options);
  const currentErrors = currentMessages.filter((message) => message.level === 'error');
  const currentWarnings = currentMessages.filter((message) => message.level === 'warning');
  const currentState: PayloadZoneState = currentErrors.length > 0
    ? 'invalid'
    : missingInfo
      ? 'unknown'
      : currentWarnings.length > 0
        ? 'warning'
        : 'valid';
  const currentValidationCodes = uniqueStrings(currentMessages.map((message) => message.code));
  const persistentErrorCodeSet = new Set(zoneMap.persistentErrorCodes);
  const currentErrorMessages = uniqueStrings(currentErrors.map((message) => message.message));
  const currentWarningMessages = uniqueStrings(currentWarnings.map((message) => message.message));
  const currentExplanation = zoneExplanation(
    currentState,
    currentValidationCodes,
    currentErrorMessages,
    currentWarningMessages,
    persistentErrorCodeSet,
    missingInfoMessage,
  );
  const currentMessageTexts = uniqueStrings(currentMessages.map((message) => message.message));

  return Object.freeze({
    ...zoneMap,
    availablePayloadLimit: zoneMap.availableMassBasedPayloadLimit,
    min: zoneMap.sliderMin,
    max: zoneMap.sliderMax,
    step: zoneMap.sliderStep,
    displayUnit: zoneMap.unit,
    currentSelection,
    currentValue: currentSelection,
    currentSliderValue,
    currentPayloadKg,
    currentState,
    currentValidationState: currentState,
    currentLabel: PAYLOAD_ZONE_LABELS[currentState],
    currentExplanation,
    currentValidationCodes,
    currentValidationMessages: Object.freeze([...currentMessages]),
    currentMessages: Object.freeze(currentMessageTexts),
    validationCodes: currentValidationCodes,
    messages: Object.freeze(currentMessageTexts),
    allValidationCodes: uniqueStrings([
      ...zoneMap.allValidationCodes,
      ...currentValidationCodes,
    ]),
    allMessages: uniqueStrings([
      ...zoneMap.allMessages,
      ...currentMessageTexts,
    ]),
  });
}

/** Exact quick-fill values in display/volume units for a liquid tank capacity. */
export function getPayloadQuickFillValues(capacityL: number | undefined): readonly number[] {
  if (capacityL === undefined || !Number.isFinite(capacityL) || capacityL <= 0) {
    return Object.freeze([]);
  }
  return Object.freeze(PAYLOAD_QUICK_FILL_PERCENTAGES.map((percent) =>
    normalizeNumber((capacityL * percent) / 100)));
}

export function findActiveQuickFillPercent(
  currentValue: number | undefined,
  capacityL: number | undefined,
  tolerance = PAYLOAD_TOLERANCE,
): number | undefined {
  if (currentValue === undefined || !Number.isFinite(currentValue)) return undefined;
  const values = getPayloadQuickFillValues(capacityL);
  if (values.length === 0) return undefined;
  for (let index = 0; index < PAYLOAD_QUICK_FILL_PERCENTAGES.length; index++) {
    if (Math.abs(currentValue - values[index]) <= tolerance) {
      return PAYLOAD_QUICK_FILL_PERCENTAGES[index];
    }
  }
  return undefined;
}
