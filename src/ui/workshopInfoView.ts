import { getDisplayResults } from '../configurator/configurationStatus';
import { calculatePayloadAccounting } from '../configurator/payloadAccounting';
import {
  resolveFrameLayoutProfileForConfiguration,
  resolveFrameSpecificationForConfiguration,
} from '../configurator/frameLayoutProfiles';
import { getMissionProfile } from '../configurator/missionProfiles';
import {
  getPropulsionArchitecture,
  getPropulsionConfigurationLabel,
  isCoaxialConcept,
} from '../configurator/propulsionArchitecture';
import type { DroneConfiguration } from '../configurator/types';
import {
  buildValidationFeedback,
  type ValidationFeedbackItem,
} from './validationFeedback';

const COMPONENT_KEYS = ['frame', 'rotorCount', 'motor', 'propeller', 'esc', 'battery'] as const;

export interface WorkshopTextValue {
  readonly text: string;
  readonly title: string;
  readonly estimated: boolean;
  readonly incomplete?: boolean;
  readonly unavailable?: boolean;
}

export interface WorkshopPerformanceDetailRow extends WorkshopTextValue {
  readonly id:
    | 'average-current'
    | 'maximum-current'
    | 'average-power'
    | 'total-thrust'
    | 'battery-energy'
    | 'usable-battery-energy'
    | 'required-voltage'
    | 'provenance';
  readonly label: string;
  readonly hidden?: boolean;
  readonly provenanceStatus?: 'estimated' | 'unavailable' | 'documented';
}

export interface WorkshopStatusView {
  readonly state: 'incomplete' | 'valid' | 'warning' | 'invalid';
  readonly label: 'Incomplete' | 'Valid' | 'Warning' | 'Invalid';
  readonly text: string;
  readonly title: string;
}

export interface WorkshopInfoView {
  readonly propulsionArchitecture: 'standard' | 'coaxial';
  readonly missionTitle: string;
  readonly missionName: string;
  readonly frameName: string;
  readonly propulsionLabel: string;
  readonly selectedCount: number;
  readonly totalComponents: number;
  readonly progressPercent: number;
  readonly totalMass: WorkshopTextValue;
  readonly massMtow: WorkshopTextValue;
  readonly flightTime: WorkshopTextValue;
  readonly thrustToWeight: WorkshopTextValue;
  readonly status: WorkshopStatusView;
  readonly validationItems: readonly ValidationFeedbackItem[];
  readonly validationCount: number;
  readonly performanceAvailable: boolean;
  readonly performanceDetails: readonly WorkshopPerformanceDetailRow[];
}

function presentKey(configuration: Readonly<DroneConfiguration>, key: string): boolean {
  switch (key) {
    case 'frame': return Boolean(configuration.frame);
    case 'rotorCount': return resolveFrameLayoutProfileForConfiguration(configuration) !== undefined;
    case 'motor': return Boolean(configuration.motor);
    case 'propeller': return Boolean(configuration.propeller);
    case 'esc': return Boolean(configuration.esc);
    case 'battery': return Boolean(configuration.battery);
    default: return false;
  }
}

function formatPower(powerW: number): string {
  return powerW >= 1000
    ? `${(powerW / 1000).toFixed(2)} kW`
    : `${powerW.toFixed(1)} W`;
}

function formatBatteryEnergy(energyWh: number): string {
  if (energyWh >= 1000) return `${(energyWh / 1000).toFixed(2)} kWh`;
  return `${energyWh.toFixed(Number.isInteger(energyWh) ? 0 : 1)} Wh`;
}

function estimatedText(text: string, estimated: boolean): string {
  return estimated && text !== '--' && text !== 'Unavailable' ? `~${text}` : text;
}

function stateLabel(state: WorkshopStatusView['state']): WorkshopStatusView['label'] {
  switch (state) {
    case 'valid': return 'Valid';
    case 'warning': return 'Warning';
    case 'invalid': return 'Invalid';
    default: return 'Incomplete';
  }
}

export function buildWorkshopInfoView(
  configuration: Readonly<DroneConfiguration>,
  missionSelected: boolean,
): WorkshopInfoView {
  const profile = getMissionProfile(configuration.mission);
  const architecture = getPropulsionArchitecture(configuration);
  const coaxial = isCoaxialConcept(configuration);
  const { status, summary, massAccounting, performanceProvenance } = getDisplayResults(configuration);
  const accounting = calculatePayloadAccounting(configuration);
  const feedback = buildValidationFeedback(status.messages, accounting);
  const selectedCount = COMPONENT_KEYS.filter((key) => presentKey(configuration, key)).length;
  const frameSpecification = resolveFrameSpecificationForConfiguration(configuration);
  const performanceEstimated = performanceProvenance.estimated;
  const configurationComplete = status.missing.length === 0 && massAccounting.complete;
  const massEstimated = massAccounting.estimated.length > 0;
  const massIncomplete = !massAccounting.complete;
  const totalMassKg = summary.totalMassKg;
  const massTitleParts: string[] = [];
  if (coaxial) {
    massTitleParts.push('Coaxial configuration is conceptual only; mass and performance are unavailable until supporting data exists.');
  }
  if (massEstimated) {
    massTitleParts.push(`Includes simulated estimates: ${massAccounting.estimated.join(', ')}.`);
  }
  if (massIncomplete) {
    massTitleParts.push(massAccounting.missing.length > 0
      ? `Mass accounting incomplete - missing: ${massAccounting.missing.join(', ')}.`
      : 'Mass accounting incomplete.');
  }
  const massTitle = massTitleParts.join(' ');

  const totalMassText = coaxial
    ? 'Unavailable'
    : configuration.frame && totalMassKg !== undefined
      ? `${estimatedText(`${totalMassKg.toFixed(2)} kg${massIncomplete ? ' (incomplete)' : ''}`, massEstimated)}`
      : '--';

  const limit = frameSpecification?.maxTakeoffWeightKg;
  let massMtowText = '--';
  if (limit !== undefined && Number.isFinite(limit)) {
    const totalValue = coaxial
      ? 'Unavailable'
      : totalMassKg !== undefined
        ? `${estimatedText(totalMassKg.toFixed(2), massEstimated)}`
        : '--';
    const ratio = !coaxial && totalMassKg !== undefined && limit > 0
      ? `${(100 * totalMassKg / limit).toFixed(1)}%`
      : undefined;
    massMtowText = `${totalValue} / ${limit} kg`
      + `${ratio ? ` (${ratio})` : ''}`
      + `${!coaxial && totalMassKg !== undefined && massIncomplete ? ' (incomplete)' : ''}`;
  }

  let flightTime: WorkshopTextValue;
  if (coaxial) {
    flightTime = Object.freeze({
      text: 'Unavailable',
      title: performanceProvenance.note || 'Performance is unavailable for coaxial concepts.',
      estimated: false,
      unavailable: true,
    });
  } else if (summary.estimatedFlightTimeMinutes !== undefined) {
    flightTime = Object.freeze({
      text: estimatedText(`${summary.estimatedFlightTimeMinutes.toFixed(1)} min`, performanceEstimated),
      title: performanceEstimated
        ? performanceProvenance.note
        : 'Estimated flight time from usable battery energy and hover power.',
      estimated: performanceEstimated,
    });
  } else {
    flightTime = Object.freeze({
      text: '--',
      title: status.state === 'invalid'
        ? 'Flight time unavailable while configuration is invalid.'
        : status.missing.length > 0 || !massAccounting.complete
          ? 'Flight time unavailable until required selections and mass data are complete.'
          : performanceProvenance.note || 'Flight time is unavailable.',
      estimated: false,
    });
  }

  let thrustToWeight: WorkshopTextValue;
  if (coaxial) {
    thrustToWeight = Object.freeze({
      text: 'Unavailable',
      title: performanceProvenance.note || 'Thrust-to-weight is unavailable for coaxial concepts.',
      estimated: false,
      unavailable: true,
    });
  } else if (configurationComplete && summary.thrustToWeight !== undefined) {
    thrustToWeight = Object.freeze({
      text: estimatedText(summary.thrustToWeight.toFixed(2), performanceEstimated),
      title: performanceEstimated
        ? performanceProvenance.note
        : 'Thrust-to-weight ratio = total maximum thrust / total mass.',
      estimated: performanceEstimated,
    });
  } else {
    thrustToWeight = Object.freeze({
      text: '--',
      title: 'Thrust-to-weight is unavailable until required selections and mass data are complete.',
      estimated: false,
    });
  }

  const performanceAvailable = Boolean(configuration.motor || configuration.propeller);
  const detailValue = (
    id: WorkshopPerformanceDetailRow['id'],
    label: string,
    value: number | undefined,
    formatter: (value: number) => string,
    options: {
      readonly estimated: boolean;
      readonly title: string;
      readonly unavailableTitle: string;
      readonly hidden?: boolean;
    },
  ): WorkshopPerformanceDetailRow => {
    if (coaxial) {
      return Object.freeze({
        id,
        label,
        text: 'Unavailable',
        title: options.unavailableTitle,
        estimated: false,
        unavailable: true,
        ...(options.hidden !== undefined ? { hidden: options.hidden } : {}),
      });
    }
    if (!configurationComplete || value === undefined || !Number.isFinite(value)) {
      return Object.freeze({
        id,
        label,
        text: '--',
        title: status.missing.length > 0 || !massAccounting.complete
          ? 'Unavailable until required selections and mass data are complete.'
          : options.title,
        estimated: false,
        ...(options.hidden !== undefined ? { hidden: options.hidden } : {}),
      });
    }
    return Object.freeze({
      id,
      label,
      text: estimatedText(formatter(value), options.estimated),
      title: options.title,
      estimated: options.estimated,
      ...(options.hidden !== undefined ? { hidden: options.hidden } : {}),
    });
  };

  const performanceDetails: WorkshopPerformanceDetailRow[] = [
    detailValue('average-current', 'Average current', summary.averageCurrentA,
      (value) => `${value.toFixed(1)} A`, {
        estimated: performanceEstimated,
        title: performanceEstimated ? performanceProvenance.note : 'Estimated average current at nominal battery voltage.',
        unavailableTitle: performanceProvenance.note || 'Current is unavailable for coaxial concepts.',
      }),
    detailValue('maximum-current', 'Maximum current', summary.maximumCurrentA,
      (value) => `${value.toFixed(1)} A`, {
        estimated: performanceEstimated,
        title: performanceEstimated ? performanceProvenance.note : 'Estimated maximum current at nominal battery voltage.',
        unavailableTitle: performanceProvenance.note || 'Current is unavailable for coaxial concepts.',
      }),
    detailValue('average-power', 'Average power', summary.averagePowerW, formatPower, {
      estimated: performanceEstimated,
      title: performanceEstimated ? performanceProvenance.note : 'Estimated average electrical power.',
      unavailableTitle: performanceProvenance.note || 'Power is unavailable for coaxial concepts.',
    }),
    detailValue('total-thrust', 'Total thrust', summary.totalThrustKg,
      (value) => `${value.toFixed(2)} kgf`, {
        estimated: performanceEstimated,
        title: performanceEstimated ? performanceProvenance.note : 'Total thrust from motor catalogue ratings.',
        unavailableTitle: performanceProvenance.note || 'Thrust is unavailable for coaxial concepts.',
      }),
    detailValue('battery-energy', 'Battery energy', summary.batteryEnergyWh, formatBatteryEnergy, {
      estimated: false,
      title: 'Nominal battery energy (voltage x capacity).',
      unavailableTitle: performanceProvenance.note || 'Battery energy is unavailable for coaxial concepts.',
    }),
    detailValue('usable-battery-energy', 'Usable battery energy', summary.usableBatteryEnergyWh, formatBatteryEnergy, {
      estimated: false,
      title: 'Usable energy after the existing 20% battery reserve.',
      unavailableTitle: performanceProvenance.note || 'Usable battery energy is unavailable for coaxial concepts.',
    }),
    (() => {
      const min = summary.requiredVoltageMin;
      const max = summary.requiredVoltageMax;
      const available = coaxial ? 'Unavailable'
        : configurationComplete && min !== undefined && max !== undefined && Number.isFinite(min) && Number.isFinite(max)
          ? `${min.toFixed(1)}-${max.toFixed(1)} V`
          : '--';
      return Object.freeze({
        id: 'required-voltage' as const,
        label: 'Required voltage',
        text: available,
        title: coaxial
          ? performanceProvenance.note || 'Voltage is unavailable for coaxial concepts.'
          : 'Required combined motor/ESC voltage range.',
        estimated: false,
        ...(coaxial ? { unavailable: true } : {}),
      });
    })(),
    Object.freeze({
      id: 'provenance' as const,
      label: 'Performance basis',
      text: performanceProvenance.estimated
        ? 'Catalogue rating (estimated)'
        : performanceProvenance.performanceDataAvailable && performanceProvenance.manufacturerVerified
          ? 'Documented'
          : 'Unavailable',
      title: performanceProvenance.note,
      estimated: false,
      ...(performanceProvenance.estimated ? {} : { unavailable: performanceProvenance.unavailable }),
      provenanceStatus: performanceProvenance.estimated
        ? 'estimated'
        : performanceProvenance.unavailable ? 'unavailable' : 'documented',
      hidden: !performanceAvailable,
    }),
  ];

  const state = status.state;
  const label = stateLabel(state);
  let statusText: string;
  if (state === 'valid') {
    statusText = 'Configuration complete and valid.';
  } else if (state === 'incomplete' && !configuration.frame) {
    statusText = 'Select the frame ghost or open the catalogue to install a frame.';
  } else if (feedback.primary) {
    statusText = feedback.primary.text;
  } else if (state === 'incomplete') {
    statusText = 'Complete the required selections.';
  } else if (state === 'warning') {
    statusText = 'Review the validation details.';
  } else {
    statusText = 'Configuration is invalid.';
  }
  const statusTitle = feedback.items.length > 1
    ? feedback.items.map((item) => item.text).join(' ')
    : '';

  return Object.freeze({
    propulsionArchitecture: architecture,
    missionTitle: missionSelected ? profile.name : 'Choose a mission',
    missionName: missionSelected ? profile.name : '\u2014',
    frameName: configuration.frame?.name ?? 'No frame installed',
    propulsionLabel: coaxial
      ? `${getPropulsionConfigurationLabel(configuration)} \u2014 non-operational concept`
      : getPropulsionConfigurationLabel(configuration),
    selectedCount,
    totalComponents: COMPONENT_KEYS.length,
    progressPercent: (selectedCount / COMPONENT_KEYS.length) * 100,
    totalMass: Object.freeze({
      text: totalMassText,
      title: massTitle,
      estimated: massEstimated && !coaxial && totalMassKg !== undefined,
      ...(massIncomplete ? { incomplete: true } : {}),
      ...(coaxial ? { unavailable: true } : {}),
    }),
    massMtow: Object.freeze({
      text: massMtowText,
      title: massTitle,
      estimated: massEstimated && !coaxial && totalMassKg !== undefined,
      ...(massIncomplete ? { incomplete: true } : {}),
      ...(coaxial ? { unavailable: true } : {}),
    }),
    flightTime,
    thrustToWeight,
    status: Object.freeze({
      state,
      label,
      text: statusText,
      title: statusTitle,
    }),
    validationItems: feedback.items,
    validationCount: feedback.items.length,
    performanceAvailable,
    performanceDetails: Object.freeze(performanceDetails),
  });
}
