import { calculateBasicSummary, getMassAccountingStatus } from './calculator';
import { validateConfiguration } from './validator';
import type { ValidationMessage } from './validator';
import type { DroneConfiguration } from './types';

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
  present: (configuration: DroneConfiguration) => boolean;
}> = [
  { key: 'frame', phrase: 'a frame', present: (configuration) => Boolean(configuration.frame) },
  {
    key: 'rotorCount',
    phrase: 'a rotor count',
    present: (configuration) => configuration.frame === undefined
      || (configuration.rotorCount !== undefined && Number.isInteger(configuration.rotorCount)),
  },
  { key: 'motor', phrase: 'a motor', present: (configuration) => Boolean(configuration.motor) },
  { key: 'propeller', phrase: 'a propeller', present: (configuration) => Boolean(configuration.propeller) },
  { key: 'esc', phrase: 'an ESC', present: (configuration) => Boolean(configuration.esc) },
  { key: 'battery', phrase: 'a battery', present: (configuration) => Boolean(configuration.battery) },
];

export function getMissingRequiredSelections(
  configuration: DroneConfiguration,
): MissingSelection[] {
  return MISSING_SELECTIONS
    .filter((selection) => !selection.present(configuration))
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
): ConfigurationStatus {
  const missing = getMissingRequiredSelections(configuration);
  const messages = [...validateConfiguration(configuration)];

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
export function getDisplayResults(configuration: DroneConfiguration) {
  const status = getConfigurationStatus(configuration);
  const summary = calculateBasicSummary(configuration);
  const massAccounting = getMassAccountingStatus(configuration);
  if (status.state === 'invalid' || status.missing.length || !massAccounting.complete) {
    summary.estimatedFlightTimeMinutes = undefined;
  }
  return { status, summary, massAccounting };
}
