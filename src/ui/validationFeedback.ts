import {
  PAYLOAD_TOLERANCE,
  type PayloadAccounting,
} from '../configurator/payloadAccounting';
import type { ValidationMessage } from '../configurator/validator';

export type ValidationFeedbackLevel = 'error' | 'warning';

export interface ValidationFeedbackItem {
  readonly code?: string;
  readonly level: ValidationFeedbackLevel;
  readonly text: string;
}

export interface ValidationFeedback {
  readonly items: readonly ValidationFeedbackItem[];
  readonly primary?: ValidationFeedbackItem;
  readonly compactText: string;
  readonly liquidReductionL?: number;
  readonly payloadReductionKg?: number;
}

export const VALIDATION_CODE_FEEDBACK: Readonly<Record<string, string>> = Object.freeze({
  'frame-payload-exceeded': 'Payload exceeds the frame payload limit.',
  'tank-capacity-exceeded': 'Liquid volume exceeds the selected tank capacity.',
  'frame-propeller-diameter-exceeded': 'Selected propeller is too large for this frame.',
  'frame-mtow-exceeded': 'Maximum takeoff mass exceeded.',
  'motor-esc-voltage-incompatible': 'Selected motor and ESC voltage ranges do not overlap.',
  'battery-voltage-too-low': 'Selected battery voltage is too low for the motor and ESC.',
  'battery-voltage-too-high': 'Selected battery voltage is too high for the motor and ESC.',
  'esc-continuous-current-too-low': 'Selected ESC cannot supply the required current.',
  'battery-continuous-current-too-low': 'Selected battery cannot supply the required current.',
  'thrust-to-weight-insufficient': 'Insufficient thrust for the total mass.',
  'thrust-reserve-very-low': 'Very low thrust reserve.',
  'thrust-reserve-moderate': 'Low thrust reserve.',
  'propeller-three-blade-load': 'Three-blade propellers add motor and ESC load.',
  'prop-guard-model-invalid': 'Selected propeller guard model is unavailable.',
  'prop-guard-frame-incompatible': 'Guarded propellers are only supported on the Aster 450 frame.',
  'prop-guard-propeller-incompatible': 'Selected guard is too small for this propeller.',
  'calculation-data-missing': 'Some component mass or power data is unavailable.',
  'coaxial-concept-unavailable': 'Coaxial configuration is conceptual only; performance is unavailable.',
});

const INSTALLED_COMPONENTS_EXCEED_FRAME = 'Installed components already exceed the frame mass limit.';
const FRAME_LIMIT_CODES = new Set([
  'frame-payload-exceeded',
  'tank-capacity-exceeded',
  'frame-mtow-exceeded',
]);

function validNumber(value: number | undefined): value is number {
  return value !== undefined && Number.isFinite(value);
}

function formatDelta(value: number): string {
  const rounded = Number(Math.abs(value).toFixed(2));
  return String(rounded === 0 ? 0 : rounded);
}

function sanitizeFallback(message: ValidationMessage, codes: ReadonlySet<string>): string {
  const text = message.message?.trim() ?? '';
  if (!text) return 'Review configuration details.';
  const lower = text.toLowerCase();
  if (message.code && lower.includes(message.code.toLowerCase())) {
    return 'Review configuration details.';
  }
  for (const code of codes) {
    if (lower.includes(code.toLowerCase())) return 'Review configuration details.';
  }
  return text;
}

/**
 * Converts validator messages into short, human-readable feedback.
 *
 * Liquid and payload reductions are only emitted when reducing payload can
 * actually clear the corresponding frame/MTOW/tank error. Installed-component
 * mass overloads never suggest reducing liquid. Duplicate explanations are
 * collapsed into one item.
 */
export function buildValidationFeedback(
  messages: readonly ValidationMessage[],
  accounting?: PayloadAccounting,
): ValidationFeedback {
  const codeSet = new Set(messages.map((message) => message.code));
  const liquid = accounting?.tank !== undefined || accounting?.currentLiquidVolumeL !== undefined;
  const currentPayload = accounting?.currentPayloadKg;
  const framePayloadLimit = accounting?.framePayloadLimitKg;
  const maximumTakeoffMass = accounting?.maximumTakeoffMassKg;
  const dryMass = accounting?.dryMassKg;
  const tankCapacityL = accounting?.tankCapacityL ?? accounting?.tank?.tankCapacityL;

  const installedExceedsMtow = codeSet.has('frame-mtow-exceeded')
    && validNumber(dryMass)
    && validNumber(maximumTakeoffMass)
    && dryMass > maximumTakeoffMass + PAYLOAD_TOLERANCE;

  let liquidReductionL: number | undefined;
  let payloadReductionKg: number | undefined;
  if (accounting && validNumber(currentPayload)) {
    const reductions: number[] = [];
    if (framePayloadLimit !== undefined && validNumber(framePayloadLimit)
      && codeSet.has('frame-payload-exceeded')
      && currentPayload > framePayloadLimit + PAYLOAD_TOLERANCE) {
      reductions.push(currentPayload - framePayloadLimit);
    }
    if (tankCapacityL !== undefined && validNumber(tankCapacityL)
      && codeSet.has('tank-capacity-exceeded')
      && currentPayload > tankCapacityL + PAYLOAD_TOLERANCE) {
      reductions.push(currentPayload - tankCapacityL);
    }
    if (!installedExceedsMtow && maximumTakeoffMass !== undefined
      && validNumber(maximumTakeoffMass) && validNumber(dryMass)
      && codeSet.has('frame-mtow-exceeded')) {
      const over = dryMass + currentPayload - maximumTakeoffMass;
      if (over > PAYLOAD_TOLERANCE) reductions.push(over);
    }
    if (reductions.length > 0) {
      const reduction = Math.max(...reductions);
      if (liquid) liquidReductionL = reduction;
      else payloadReductionKg = reduction;
    }
  }

  const items: ValidationFeedbackItem[] = [];
  const itemIndexByText = new Map<string, number>();
  const push = (text: string, level: ValidationFeedbackLevel, code?: string): void => {
    const normalized = text.trim();
    if (!normalized) return;
    const existingIndex = itemIndexByText.get(normalized);
    if (existingIndex !== undefined) {
      const existing = items[existingIndex];
      if (level === 'error' && existing.level !== 'error') {
        items[existingIndex] = Object.freeze({
          ...existing,
          level: 'error',
        });
      }
      return;
    }
    itemIndexByText.set(normalized, items.length);
    items.push(Object.freeze({
      ...(code ? { code } : {}),
      level,
      text: normalized,
    }));
  };

  const getCodeText = (message: ValidationMessage): string => {
    if (message.code === 'configuration-incomplete') {
      return sanitizeFallback(message, codeSet);
    }
    return VALIDATION_CODE_FEEDBACK[message.code]
      ?? sanitizeFallback(message, codeSet);
  };

  let liquidReductionAdded = false;
  let payloadReductionAdded = false;
  for (const message of messages) {
    if (message.level === 'valid') continue;
    const level: ValidationFeedbackLevel = message.level === 'error' ? 'error' : 'warning';
    if (message.code === 'frame-mtow-exceeded' && installedExceedsMtow) {
      push(INSTALLED_COMPONENTS_EXCEED_FRAME, level, message.code);
      continue;
    }
    if (FRAME_LIMIT_CODES.has(message.code)) {
      if (liquidReductionL !== undefined) {
        if (!liquidReductionAdded) {
          push(`Reduce liquid volume by ${formatDelta(liquidReductionL)} L.`, 'error', message.code);
          liquidReductionAdded = true;
        }
        continue;
      }
      if (payloadReductionKg !== undefined) {
        if (!payloadReductionAdded) {
          push(`Reduce payload by ${formatDelta(payloadReductionKg)} kg.`, 'error', message.code);
          payloadReductionAdded = true;
        }
        continue;
      }
    }
    push(getCodeText(message), level, message.code);
  }

  const sorted = [...items].sort((left, right) =>
    Number(left.level === 'warning') - Number(right.level === 'warning'));
  const frozenItems = Object.freeze(sorted);
  const primary = frozenItems[0];
  const compactText = primary
    ? `${primary.text}${frozenItems.length > 1 ? ` +${frozenItems.length - 1} more` : ''}`
    : '';
  return Object.freeze({
    items: frozenItems,
    ...(primary ? { primary } : {}),
    compactText,
    ...(liquidReductionL !== undefined ? { liquidReductionL } : {}),
    ...(payloadReductionKg !== undefined ? { payloadReductionKg } : {}),
  });
}
