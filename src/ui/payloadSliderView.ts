import {
  findActiveQuickFillPercent,
  PAYLOAD_ZONE_COLORS,
  type PayloadZones,
  type PayloadZoneState,
} from '../configurator/payloadZones';
import type { PayloadAccounting } from '../configurator/payloadAccounting';
import { buildPayloadAccountingDisplay } from './payloadAccountingView';

export interface PayloadSliderMarkerDisplay {
  readonly leftPercent: number;
  readonly label: string;
  readonly tooltip: string;
  readonly accessibleLabel: string;
}

export interface PayloadSliderDisplay {
  readonly gradient: string;
  readonly bubbleText: string;
  readonly thumbPercent: number;
  readonly statusText: string;
  readonly state: PayloadZoneState;
  readonly ariaValueText: string;
  readonly marker?: PayloadSliderMarkerDisplay;
  readonly quickFillActivePercent?: number;
  readonly feedbackMessage: string;
}

function displayNumber(value: number): string {
  if (!Number.isFinite(value)) return '0';
  const rounded = Number(value.toFixed(2));
  return Number.isInteger(rounded) ? rounded.toFixed(1) : String(rounded);
}

export function formatSliderCurrentValue(value: number, unit: 'kg' | 'L'): string {
  return `${displayNumber(value)} ${unit}`;
}

export function buildZoneGradient(zones: PayloadZones): string {
  const stops: string[] = [];
  for (const segment of zones.segments) {
    const color = segment.color || PAYLOAD_ZONE_COLORS[segment.state];
    const start = Math.max(0, Math.min(100, segment.startPercent));
    const end = Math.max(start, Math.min(100, segment.endPercent));
    if (end <= start) continue;
    stops.push(`${color} ${Number(start.toFixed(3))}%`);
    stops.push(`${color} ${Number(end.toFixed(3))}%`);
  }
  if (stops.length === 0) {
    const fallback = PAYLOAD_ZONE_COLORS.unknown;
    return `linear-gradient(to right, ${fallback} 0%, ${fallback} 100%)`;
  }
  return `linear-gradient(to right, ${stops.join(', ')})`;
}

/** Pure presentation model for the segmented payload slider and its feedback. */
export function buildPayloadSliderDisplay(
  zones: PayloadZones,
  accounting?: PayloadAccounting,
): PayloadSliderDisplay {
  const accountingDisplay = accounting ? buildPayloadAccountingDisplay(accounting) : undefined;
  const span = zones.sliderMax - zones.sliderMin;
  const thumbPercent = span > 0
    ? Math.max(0, Math.min(100, ((zones.currentSliderValue - zones.sliderMin) / span) * 100))
    : 0;
  const bubbleText = formatSliderCurrentValue(zones.currentSelection, zones.unit);
  const marker = zones.massLimitMarker
    ? {
      leftPercent: zones.massLimitMarker.positionPercent,
      label: zones.massLimitMarker.label,
      tooltip: zones.massLimitMarker.tooltip,
      accessibleLabel: zones.massLimitMarker.accessibleLabel,
    }
    : undefined;
  const activeQuickFill = zones.mode === 'liquid'
    ? findActiveQuickFillPercent(zones.currentSelection, zones.sliderMax)
    : undefined;
  let feedbackMessage = '';
  if (zones.fullyInvalid && zones.persistentErrorCodes.length > 0) {
    feedbackMessage = `Existing validation error(s) (${zones.persistentErrorCodes.join(', ')}) `
      + 'make the entire payload range invalid; reducing payload cannot resolve them.';
  } else if (zones.currentState === 'unknown') {
    feedbackMessage = zones.currentExplanation;
  } else if (zones.currentState === 'invalid') {
    feedbackMessage = accountingDisplay?.overloadFeedback
      || `Payload value is invalid under existing validation checks (${zones.currentValidationCodes.join(', ')}).`;
  }
  const statusText = `Status: ${zones.currentLabel}`;
  const ariaValueText = `${bubbleText}, ${zones.currentLabel}. ${zones.currentExplanation}`;
  return {
    gradient: buildZoneGradient(zones),
    bubbleText,
    thumbPercent,
    statusText,
    state: zones.currentState,
    ariaValueText,
    ...(marker ? { marker } : {}),
    ...(activeQuickFill !== undefined ? { quickFillActivePercent: activeQuickFill } : {}),
    feedbackMessage,
  };
}
