import type { DroneConfiguration } from './types';
import {
  resolveFrameSpecificationForConfiguration,
  type FrameLayoutProfileOptions,
} from './frameLayoutProfiles';
import { WATER_KG_PER_LITRE } from '../data/agriculturalModules';
import {
  clampLiquidVolumeL,
  getFrameLoadPercent,
  getPayloadLoadBand,
  getRemainingPayloadKg,
  getTankFillPercent,
  isLiquidTankModule,
  type PayloadLoadBand,
} from './agriculturalModules';

export const PAYLOAD_SLIDER_STEP = 0.1;

export type PayloadControlMode = 'standard' | 'liquid';

export interface PayloadControlModel {
  readonly mode: PayloadControlMode;
  readonly label: 'Payload' | 'Liquid Volume';
  readonly unit: 'kg' | 'L';
  /** Displayed/edited value in the active unit (kg or L). */
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  /** Clamped slider value; overloaded standard payload stays at max thumb. */
  readonly sliderValue: number;
  /** 0..100 slider fill percentage (thumb position). */
  readonly sliderPercent: number;
  readonly disabled: boolean;
  readonly disabledReason?: string;
  readonly frameLoadPercent?: number;
  readonly loadBand: PayloadLoadBand;
  readonly remainingKg?: number;
  readonly overloaded: boolean;
  readonly overloadKg?: number;
  readonly error?: string;
  // Liquid-tank mode information (also exposed as separate concepts):
  readonly tankId?: string;
  readonly tankName?: string;
  readonly capacityL?: number;
  readonly fillPercent?: number;
  readonly liquidMassKg?: number;
  readonly emptyTankMassKg?: number;
  readonly emptyTankMassEstimated?: boolean;
}

function finiteNonNegative(value: number): number {
  return Number.isFinite(value) && value >= 0 ? value : 0;
}

function formatMass(value: number): string {
  return `${Number(value.toFixed(3))} kg`;
}

/**
 * Derives the single payload control view model from the authoritative
 * configuration. Standard mode edits payloadKg (kg); liquid tank mode edits
 * the liquid volume in litres (1 L water = 1 kg) and mirrors it into payloadKg.
 */
export function buildPayloadControlModel(
  configuration: Readonly<DroneConfiguration>,
  options?: FrameLayoutProfileOptions,
): PayloadControlModel {
  const frameSpecification = resolveFrameSpecificationForConfiguration(configuration, options);
  const payloadKg = finiteNonNegative(configuration.payloadKg);
  const tank = configuration.agriculturalModule;
  const frameLoadPercent = getFrameLoadPercent(payloadKg, frameSpecification);
  const loadBand = getPayloadLoadBand(frameLoadPercent);
  const remainingKg = getRemainingPayloadKg(payloadKg, frameSpecification);

  if (tank && isLiquidTankModule(tank)) {
    const capacityL = tank.capacityL;
    const disabled = !frameSpecification;
    const volumeL = payloadKg / WATER_KG_PER_LITRE;
    const clamped = clampLiquidVolumeL(payloadKg, tank);
    const sliderValue = Math.max(0, Math.min(capacityL, clamped.volumeL));
    const fillPercent = getTankFillPercent(payloadKg, tank);
    const overweight = payloadKg > capacityL + 1e-9;
    const frameOverloaded = Boolean(frameSpecification && payloadKg > frameSpecification.maxPayloadKg + 1e-9);
    const error = overweight
      ? `Liquid volume cannot exceed the ${tank.name} capacity (${capacityL} L).`
      : frameOverloaded && frameSpecification
        ? `Payload exceeds frame limit (${payloadKg.toFixed(2)} kg / ${frameSpecification.maxPayloadKg.toFixed(2)} kg).`
        : !frameSpecification
          ? 'Select a frame first.'
          : undefined;
    return {
      mode: 'liquid',
      label: 'Liquid Volume',
      unit: 'L',
      value: volumeL,
      min: 0,
      max: capacityL,
      step: PAYLOAD_SLIDER_STEP,
      sliderValue,
      sliderPercent: capacityL > 0 ? (sliderValue / capacityL) * 100 : 0,
      disabled,
      disabledReason: disabled ? 'Select a frame first.' : undefined,
      frameLoadPercent,
      loadBand,
      remainingKg,
      overloaded: overweight || frameOverloaded,
      overloadKg: frameOverloaded && frameSpecification ? payloadKg - frameSpecification.maxPayloadKg : undefined,
      error,
      tankId: tank.id,
      tankName: tank.name,
      capacityL,
      fillPercent,
      liquidMassKg: payloadKg / WATER_KG_PER_LITRE,
      emptyTankMassKg: tank.emptyMassKg,
      emptyTankMassEstimated: tank.massEstimated === true,
    };
  }

  const hasFrame = Boolean(frameSpecification);
  const max = hasFrame && frameSpecification ? frameSpecification.maxPayloadKg : 0;
  const disabled = !hasFrame;
  const sliderValue = max > 0 ? Math.min(payloadKg, max) : 0;
  const overloaded = Boolean(frameSpecification && payloadKg > frameSpecification.maxPayloadKg + 1e-9);
  const overloadKg = overloaded && frameSpecification ? payloadKg - frameSpecification.maxPayloadKg : undefined;
  const error = !frameSpecification
    ? 'Select a frame first.'
    : overloaded && frameSpecification
      ? `Payload exceeds frame limit (${payloadKg.toFixed(2)} kg / ${frameSpecification.maxPayloadKg.toFixed(2)} kg).`
      : undefined;
  return {
    mode: 'standard',
    label: 'Payload',
    unit: 'kg',
    value: payloadKg,
    min: 0,
    max,
    step: PAYLOAD_SLIDER_STEP,
    sliderValue,
    sliderPercent: max > 0 ? (sliderValue / max) * 100 : 0,
    disabled,
    disabledReason: disabled ? 'Select a frame first.' : undefined,
    frameLoadPercent,
    loadBand,
    remainingKg,
    overloaded,
    overloadKg,
    error,
  };
}

export interface PayloadInputParseResult {
  readonly ok: boolean;
  readonly value?: number;
  readonly error?: string;
}

/**
 * Parses manual numeric input for the active payload mode. Negative values,
 * NaN and infinite values are rejected. In liquid mode the physical tank
 * capacity can never be exceeded, even through manual entry.
 */
export function parsePayloadInput(
  mode: PayloadControlMode,
  rawValue: string | number,
  options: {
    max: number;
    unit: 'kg' | 'L';
    tankName?: string;
  },
): PayloadInputParseResult {
  const text = typeof rawValue === 'string' ? rawValue.trim() : String(rawValue);
  if (text.length === 0) {
    return { ok: false, error: 'Enter a numeric value.' };
  }
  const parsed = typeof rawValue === 'number' ? rawValue : Number(text);
  if (!Number.isFinite(parsed)) {
    return { ok: false, error: 'Enter a finite numeric value.' };
  }
  if (parsed < 0) {
    return { ok: false, error: 'Value cannot be negative.' };
  }
  if (mode === 'liquid' && parsed > options.max + 1e-9) {
    return {
      ok: false,
      error: options.tankName
        ? `Liquid volume cannot exceed ${options.tankName} capacity (${options.max} ${options.unit}).`
        : `Liquid volume cannot exceed the selected tank capacity (${options.max} ${options.unit}).`,
    };
  }
  // Keep reasonable numeric precision while allowing decimal entry.
  const normalized = Number(parsed.toFixed(3));
  return { ok: true, value: normalized };
}

export function formatPayloadValue(value: number): string {
  if (!Number.isFinite(value)) return '0';
  return String(Number(value.toFixed(3)));
}

export function formatPayloadMass(value: number): string {
  return formatMass(value);
}
