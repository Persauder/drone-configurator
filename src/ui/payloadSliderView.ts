import {
  findActiveQuickFillPercent,
  PAYLOAD_ZONE_COLORS,
  type PayloadZones,
  type PayloadZoneState,
} from '../configurator/payloadZones';
import type { PayloadAccounting } from '../configurator/payloadAccounting';
import { buildPayloadAccountingDisplay } from './payloadAccountingView';
import { buildValidationFeedback } from './validationFeedback';

/** Native range thumb diameter used by both the CSS rail inset and geometry helper. */
export const PAYLOAD_SLIDER_THUMB_SIZE_PX = 16;
export const PAYLOAD_SLIDER_THUMB_RADIUS_PX = PAYLOAD_SLIDER_THUMB_SIZE_PX / 2;

export interface PayloadSliderGeometry {
  readonly trackWidthPx: number;
  readonly thumbSizePx: number;
  readonly railInsetPx: number;
  readonly railWidthPx: number;
  readonly percent: number;
  /** Native thumb-center position in shell pixels. */
  readonly thumbCenterPx: number;
  /** The same thumb center expressed relative to the inset rail (0..100%). */
  readonly railPercent: number;
}

/**
 * Single coordinate model for the range thumb, gradient track, bubble and
 * marker. A native input thumb center travels from half a thumb width to
 * width minus half a thumb width; the visual rail is inset by that same half
 * thumb width so 0..100% on the rail maps exactly onto native thumb centers.
 */
export function calculatePayloadSliderGeometry(
  valuePercent: number,
  trackWidthPx: number,
  thumbSizePx = PAYLOAD_SLIDER_THUMB_SIZE_PX,
): PayloadSliderGeometry {
  const percent = Number.isFinite(valuePercent)
    ? Math.max(0, Math.min(100, valuePercent))
    : 0;
  const width = Number.isFinite(trackWidthPx) ? Math.max(0, trackWidthPx) : 0;
  const thumb = Number.isFinite(thumbSizePx) ? Math.max(0, thumbSizePx) : 0;
  const railInsetPx = thumb / 2;
  const railWidthPx = Math.max(0, width - thumb);
  const thumbCenterPx = railInsetPx + (railWidthPx * percent) / 100;
  return Object.freeze({
    trackWidthPx: width,
    thumbSizePx: thumb,
    railInsetPx,
    railWidthPx,
    percent,
    thumbCenterPx,
    railPercent: percent,
  });
}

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
      label: `${zones.estimated ? '~' : ''}${zones.massLimitMarker.label}`,
      tooltip: `${zones.estimated ? 'Estimated mass-based limit. ' : ''}${zones.massLimitMarker.tooltip}`,
      accessibleLabel: `${zones.estimated ? '~' : ''}${zones.massLimitMarker.accessibleLabel}`,
    }
    : undefined;
  const activeQuickFill = zones.mode === 'liquid'
    ? findActiveQuickFillPercent(zones.currentSelection, zones.sliderMax)
    : undefined;
  const feedback = buildValidationFeedback(zones.currentValidationMessages, accounting);
  const errorFeedbackText = feedback.items
    .filter((item) => item.level === 'error')
    .map((item) => item.text)
    .join(' ');
  let feedbackMessage = '';
  if (zones.fullyInvalid && zones.persistentErrorCodes.length > 0) {
    feedbackMessage = errorFeedbackText
      ? `${errorFeedbackText} Reducing payload will not resolve these errors.`
      : 'Existing validation errors make the entire payload range invalid; reducing payload cannot resolve them.';
  } else if (zones.currentState === 'unknown') {
    feedbackMessage = zones.currentExplanation;
  } else if (zones.currentState === 'invalid') {
    feedbackMessage = errorFeedbackText
      || accountingDisplay?.overloadFeedback
      || 'Configuration is invalid.';
  }
  const detailMessage = feedbackMessage || zones.currentExplanation;
  const statusText = `Status: ${zones.currentLabel}`;
  const ariaValueText = `${bubbleText}, ${zones.currentLabel}. ${detailMessage}`;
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
