import { calculateBasicSummary, getMassAccountingStatus } from './calculator';
import { getMotorPropellerPerformanceSummary } from './motorPropellerProfiles';
import { validateConfiguration } from './validator';
import type { ValidationMessage } from './validator';
import type { DroneConfiguration } from './types';
import {
  resolveFrameLayoutProfileForConfiguration,
  type FrameLayoutProfileOptions,
} from './frameLayoutProfiles';

export type ConfigurationState = 'incomplete' | 'valid' | 'warning' | 'invalid';

export interface MissingSelection {
  key: string;
  phrase: string;
}

export interface ConfigurationStatus {
  state: ConfigurationState;
  missing: MissingSelection[];
  messages: ValidationMessage[];
}

const MISSING_SELECTIONS: ReadonlyArray<{
  key: string;
  phrase: string;
  present: (configuration: DroneConfiguration, options?: FrameLayoutProfileOptions) => boolean;
}> = [
  { key: 'frame', phrase: 'a frame', present: (configuration) => Boolean(configuration.frame) },
  {
    key: 'rotorCount',
    phrase: 'a rotor count',
    present: (configuration, options) => configuration.frame === undefined
      || resolveFrameLayoutProfileForConfiguration(configuration, options) !== undefined,
  },
  { key: 'motor', phrase: 'a motor', present: (configuration) => Boolean(configuration.motor) },
  { key: 'propeller', phrase: 'a propeller', present: (configuration) => Boolean(configuration.propeller) },
  { key: 'esc', phrase: 'an ESC', present: (configuration) => Boolean(configuration.esc) },
  { key: 'battery', phrase: 'a battery', present: (configuration) => Boolean(configuration.battery) },
];

export function getMissingRequiredSelections(
  configuration: DroneConfiguration,
  options?: FrameLayoutProfileOptions,
): MissingSelection[] {
  return MISSING_SELECTIONS
    .filter((selection) => !selection.present(configuration, options))
    .map(({ key, phrase }) => ({ key, phrase }));
}

function formatSelectionList(items: readonly MissingSelection[]): string {
  const phrases = items.map((item) => item.phrase);
  if (phrases.length <= 1) return phrases[0] ?? '';
  if (phrases.length === 2) return `${phrases[0]} and ${phrases[1]}`;
  return `${phrases.slice(0, -1).join(', ')} and ${phrases.at(-1)}`;
}

export function getConfigurationStatus(
  configuration: DroneConfiguration,
  options?: FrameLayoutProfileOptions,
): ConfigurationStatus {
  const missing = getMissingRequiredSelections(configuration, options);
  const messages = [...validateConfiguration(configuration, options)];

  if (missing.length > 0) {
    messages.push({
      level: 'warning',
      code: 'configuration-incomplete',
      message: `Configuration incomplete — select ${formatSelectionList(missing)}.`,
    });
  }

  const hasError = messages.some((message) => message.level === 'error');
  const hasWarning = messages.some((message) => message.level === 'warning');
  const state: ConfigurationState = hasError
    ? 'invalid'
    : missing.length > 0
      ? 'incomplete'
      : hasWarning
        ? 'warning'
        : 'valid';

  return { state, missing, messages };
}

/** Both views apply the same display rules. Keep raw estimates available for diagnostics. */
export function getDisplayResults(
  configuration: DroneConfiguration,
  options?: FrameLayoutProfileOptions,
) {
  const status = getConfigurationStatus(configuration, options);
  const summary = calculateBasicSummary(configuration, options);
  const massAccounting = getMassAccountingStatus(configuration, options);
  const performanceProvenance = getMotorPropellerPerformanceSummary(configuration);
  if (status.state === 'invalid' || status.missing.length || !massAccounting.complete) {
    summary.estimatedFlightTimeMinutes = undefined;
  }
  return { status, summary, massAccounting, performanceProvenance };
}
