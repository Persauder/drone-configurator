import { configuration } from '../configurator/configuration';
import { getDisplayResults } from '../configurator/configurationStatus';
import { calculatePayloadAccounting } from '../configurator/payloadAccounting';
import { getMissionRecommendations } from '../configurator/recommendations';
import { missionOptions } from './appShell';
import { buildValidationFeedback } from './validationFeedback';

interface SummaryElements {
  mission: HTMLElement;
  totalMass: HTMLElement;
  averageCurrent: HTMLElement;
  maximumCurrent: HTMLElement;
  averagePower: HTMLElement;
  batteryEnergy: HTMLElement;
  usableBatteryEnergy: HTMLElement;
  estimatedFlightTime: HTMLElement;
  totalThrust: HTMLElement;
  thrustToWeight: HTMLElement;
  thrustPerformance: HTMLElement;
  requiredVoltage: HTMLElement;
  status: HTMLElement;
  statusDot: HTMLElement;
  messages: HTMLUListElement;
}

interface RecommendationElements {
  panel: HTMLElement;
  list: HTMLUListElement;
}

export interface ResultsView {
  update(): void;
  updateMissionRecommendations(): void;
  setMissionName(name: string): void;
}

function getThrustPerformanceLabel(thrustToWeight: number | undefined): string {
  if (thrustToWeight === undefined || !Number.isFinite(thrustToWeight)) {
    return '--';
  }

  if (thrustToWeight < 1) return 'Insufficient';
  if (thrustToWeight < 1.3) return 'Very low';
  if (thrustToWeight < 1.6) return 'Moderate';
  if (thrustToWeight < 2) return 'Good';
  return 'High';
}

function formatPower(powerW: number | undefined): string {
  if (powerW === undefined) {
    return '--';
  }

  return powerW >= 1000
    ? `${(powerW / 1000).toFixed(2)} kW`
    : `${powerW.toFixed(1)} W`;
}

function formatBatteryEnergy(energyWh: number | undefined): string {
  if (energyWh === undefined) {
    return '--';
  }

  if (energyWh >= 1000) {
    return `${(energyWh / 1000).toFixed(2)} kWh`;
  }

  return `${energyWh.toFixed(Number.isInteger(energyWh) ? 0 : 1)} Wh`;
}

function querySummaryElements(): SummaryElements {
  const missionOutput = document.querySelector<HTMLElement>('#mission-summary');
  const totalMassOutput = document.querySelector<HTMLElement>('#total-mass');
  const averageCurrentOutput = document.querySelector<HTMLElement>('#average-current');
  const maximumCurrentOutput = document.querySelector<HTMLElement>('#maximum-current');
  const averagePowerOutput = document.querySelector<HTMLElement>('#average-power');
  const batteryEnergyOutput = document.querySelector<HTMLElement>('#battery-energy');
  const usableBatteryEnergyOutput = document.querySelector<HTMLElement>('#usable-battery-energy');
  const estimatedFlightTimeOutput = document.querySelector<HTMLElement>('#estimated-flight-time');
  const totalThrustOutput = document.querySelector<HTMLElement>('#total-thrust');
  const thrustToWeightOutput = document.querySelector<HTMLElement>('#thrust-to-weight');
  const thrustPerformanceOutput = document.querySelector<HTMLElement>('#thrust-performance');
  const requiredVoltageOutput = document.querySelector<HTMLElement>('#required-voltage');
  const validationStatusOutput = document.querySelector<HTMLElement>('#validation-status');
  const validationStatusDot = document.querySelector<HTMLElement>('#status-dot');
  const validationMessagesList = document.querySelector<HTMLUListElement>('#validation-messages');

  if (!missionOutput || !totalMassOutput || !averageCurrentOutput || !maximumCurrentOutput
    || !averagePowerOutput || !batteryEnergyOutput || !usableBatteryEnergyOutput
    || !estimatedFlightTimeOutput || !totalThrustOutput || !thrustToWeightOutput
    || !thrustPerformanceOutput || !requiredVoltageOutput || !validationStatusOutput
    || !validationStatusDot || !validationMessagesList) {
    throw new Error('Summary output elements were not found.');
  }

  return {
    mission: missionOutput,
    totalMass: totalMassOutput,
    averageCurrent: averageCurrentOutput,
    maximumCurrent: maximumCurrentOutput,
    averagePower: averagePowerOutput,
    batteryEnergy: batteryEnergyOutput,
    usableBatteryEnergy: usableBatteryEnergyOutput,
    estimatedFlightTime: estimatedFlightTimeOutput,
    totalThrust: totalThrustOutput,
    thrustToWeight: thrustToWeightOutput,
    thrustPerformance: thrustPerformanceOutput,
    requiredVoltage: requiredVoltageOutput,
    status: validationStatusOutput,
    statusDot: validationStatusDot,
    messages: validationMessagesList,
  };
}

function queryRecommendationElements(): RecommendationElements {
  const panel = document.querySelector<HTMLElement>('#mission-recommendations');
  const list = document.querySelector<HTMLUListElement>('#mission-recommendations-list');

  if (!panel || !list) {
    throw new Error('Mission recommendation elements were not found.');
  }

  return { panel, list };
}

export function createResultsView(): ResultsView {
  const elements = querySummaryElements();
  const recommendations = queryRecommendationElements();

  const updateMissionRecommendations = (): void => {
    const items = getMissionRecommendations(configuration);
    recommendations.list.replaceChildren();

    for (const recommendation of items) {
      const item = document.createElement('li');
      item.textContent = recommendation.message;
      item.dataset.level = recommendation.level;
      recommendations.list.append(item);
    }

    recommendations.panel.hidden = items.length === 0;
  };

  const update = (): void => {
    const { status, summary, massAccounting, performanceProvenance } = getDisplayResults(configuration);
    const complete = status.missing.length === 0;
    const estimated = (text: string): string =>
      performanceProvenance.estimated ? `~${text}` : text;
    const setEstimatedTitle = (element: HTMLElement): void => {
      if (complete && performanceProvenance.estimated) {
        element.title = performanceProvenance.note;
        element.dataset.provenance = 'estimated';
      } else {
        element.removeAttribute('title');
        delete element.dataset.provenance;
      }
    };

    elements.mission.textContent = missionOptions.find((item) => item.id === configuration.mission)?.name ?? '--';
    elements.totalMass.textContent = complete && summary.totalMassKg !== undefined
      ? `${summary.totalMassKg.toFixed(2)} kg${massAccounting.complete ? '' : ' (incomplete)'}`
      : '--';
    elements.averageCurrent.textContent = complete && summary.averageCurrentA !== undefined
      ? estimated(`${summary.averageCurrentA.toFixed(1)} A`)
      : '--';
    elements.maximumCurrent.textContent = complete && summary.maximumCurrentA !== undefined
      ? estimated(`${summary.maximumCurrentA.toFixed(1)} A`)
      : '--';
    elements.averagePower.textContent = complete && summary.averagePowerW !== undefined
      ? estimated(formatPower(summary.averagePowerW))
      : '--';
    elements.batteryEnergy.textContent = complete ? formatBatteryEnergy(summary.batteryEnergyWh) : '--';
    elements.usableBatteryEnergy.textContent = complete ? formatBatteryEnergy(summary.usableBatteryEnergyWh) : '--';
    elements.estimatedFlightTime.textContent = complete && summary.estimatedFlightTimeMinutes !== undefined
      ? estimated(`${summary.estimatedFlightTimeMinutes.toFixed(1)} min`)
      : '--';
    elements.totalThrust.textContent = complete && summary.totalThrustKg !== undefined
      ? estimated(`${summary.totalThrustKg.toFixed(2)} kgf`)
      : '--';
    elements.thrustToWeight.textContent = complete && summary.thrustToWeight !== undefined
      ? estimated(summary.thrustToWeight.toFixed(2))
      : '--';
    elements.thrustPerformance.textContent = complete
      ? getThrustPerformanceLabel(summary.thrustToWeight)
      : '--';
    for (const element of [
      elements.averageCurrent, elements.maximumCurrent, elements.averagePower,
      elements.estimatedFlightTime, elements.totalThrust, elements.thrustToWeight,
    ]) {
      setEstimatedTitle(element);
    }
    elements.requiredVoltage.textContent = complete
      && summary.requiredVoltageMin !== undefined
      && summary.requiredVoltageMax !== undefined
      ? `${summary.requiredVoltageMin.toFixed(1)}–${summary.requiredVoltageMax.toFixed(1)} V`
      : '--';

    const feedback = buildValidationFeedback(
      status.messages,
      calculatePayloadAccounting(configuration),
    );
    const hasError = status.state === 'invalid';
    const hasWarning = status.state === 'warning';

    elements.status.textContent = status.state === 'incomplete'
      ? 'Incomplete'
      : hasError
        ? 'Invalid'
        : hasWarning
          ? 'Warning'
          : 'Valid';
    elements.statusDot.classList.toggle('valid', status.state === 'valid');
    elements.statusDot.classList.toggle('invalid', hasError);
    elements.statusDot.classList.toggle('warning', hasWarning);
    elements.statusDot.classList.toggle('incomplete', status.state === 'incomplete');
    elements.messages.replaceChildren();

    for (const item of feedback.items) {
      const listItem = document.createElement('li');
      listItem.textContent = item.text;
      listItem.classList.add(item.level);
      elements.messages.append(listItem);
    }
    updateMissionRecommendations();
  };

  const setMissionName = (name: string): void => {
    elements.mission.textContent = name;
  };

  return { update, updateMissionRecommendations, setMissionName };
}
