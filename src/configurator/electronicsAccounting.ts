import { electronics as electronicsCatalog } from '../data/electronics';
import {
  calculateElectronicsMassKg,
  calculateElectronicsPowerW,
  calculateKnownElectronicsPowerW,
  calculateTotalMass,
  isValidMassInput,
  isValidPowerInput,
} from './calculator';
import { getDisplayResults } from './configurationStatus';
import {
  contextFromConfiguration,
  getDependencyNode,
  getOptionAvailability,
  isElectronicsRequiredForFrame,
  reconcileConfiguration,
} from './componentDependencies';
import {
  resolveFrameSpecificationForConfiguration,
  type FrameLayoutProfileOptions,
} from './frameLayoutProfiles';
import { isCoaxialConcept } from './propulsionArchitecture';
import {
  resolveSpecificationMetadata,
  type SpecificationMetadata,
} from './specificationProvenance';
import type { DroneConfiguration, ElectronicComponent } from './types';

export type ElectronicsSpecStatus = 'known' | 'estimated' | 'unknown';

export interface ElectronicsComponentAccounting {
  readonly id: string;
  readonly name: string;
  readonly category: string;
  readonly required: boolean;
  readonly integratedSensorExtension: boolean;
  readonly massKg?: number;
  readonly averagePowerW?: number;
  readonly operatingVoltage?: number;
  readonly massStatus: ElectronicsSpecStatus;
  readonly powerStatus: ElectronicsSpecStatus;
  readonly voltageStatus: ElectronicsSpecStatus;
  readonly massEstimated: boolean;
  readonly powerEstimated: boolean;
  readonly voltageEstimated: boolean;
  readonly missingMass: boolean;
  readonly missingPower: boolean;
  readonly missingVoltage: boolean;
  readonly massProvenance?: SpecificationMetadata;
  readonly powerProvenance?: SpecificationMetadata;
  readonly voltageProvenance?: SpecificationMetadata;
  readonly note?: string;
}

export interface ElectronicsAccounting {
  readonly installedComponents: readonly ElectronicsComponentAccounting[];
  /** Alias of installedComponents for convenience. */
  readonly components: readonly ElectronicsComponentAccounting[];
  readonly count: number;
  readonly knownMassSubtotalKg: number;
  readonly completeMassKg?: number;
  readonly massComplete: boolean;
  readonly knownPowerSubtotalW: number;
  readonly completePowerW?: number;
  readonly powerComplete: boolean;
  readonly electronicsMassSharePercent?: number;
  readonly totalMassKg?: number;
  readonly massAccountingComplete: boolean;
  readonly missingMass: readonly string[];
  readonly missingPower: readonly string[];
  readonly missingVoltage: readonly string[];
  readonly estimatedMass: boolean;
  readonly estimatedPower: boolean;
  readonly estimatedComponentIds: readonly string[];
  readonly estimatedSpecificationFields: readonly string[];
}

function validPositiveVoltage(value: number | undefined): value is number {
  return value !== undefined && Number.isFinite(value) && value > 0;
}

function specStatus(
  value: number | undefined,
  valid: boolean,
  metadata: SpecificationMetadata | undefined,
): ElectronicsSpecStatus {
  if (!valid || value === undefined) return 'unknown';
  return metadata?.estimated === true ? 'estimated' : 'known';
}

function componentAccounting(component: ElectronicComponent): ElectronicsComponentAccounting {
  const massValid = isValidMassInput(component.weightKg);
  const powerValid = isValidPowerInput(component.averagePowerW);
  const voltageValid = validPositiveVoltage(component.operatingVoltage);
  const massProvenance = resolveSpecificationMetadata('electronics', component.id, 'weightKg');
  const powerProvenance = resolveSpecificationMetadata('electronics', component.id, 'averagePowerW');
  const voltageProvenance = resolveSpecificationMetadata('electronics', component.id, 'operatingVoltage');
  const massStatus = specStatus(component.weightKg, massValid, massProvenance);
  const powerStatus = specStatus(component.averagePowerW, powerValid, powerProvenance);
  const voltageStatus = specStatus(component.operatingVoltage, voltageValid, voltageProvenance);
  return Object.freeze({
    id: component.id,
    name: component.name,
    category: component.category,
    required: component.required,
    integratedSensorExtension: component.integratedSensorExtension === true,
    ...(massValid ? { massKg: component.weightKg } : {}),
    ...(powerValid ? { averagePowerW: component.averagePowerW } : {}),
    ...(voltageValid ? { operatingVoltage: component.operatingVoltage } : {}),
    massStatus,
    powerStatus,
    voltageStatus,
    massEstimated: massValid && massProvenance?.estimated === true,
    powerEstimated: powerValid && powerProvenance?.estimated === true,
    voltageEstimated: voltageValid && voltageProvenance?.estimated === true,
    missingMass: !massValid,
    missingPower: !powerValid,
    missingVoltage: !voltageValid,
    ...(massProvenance ? { massProvenance } : {}),
    ...(powerProvenance ? { powerProvenance } : {}),
    ...(voltageProvenance ? { voltageProvenance } : {}),
    ...(massProvenance?.note ? { note: massProvenance.note } : {}),
  });
}

/**
 * Pure electronics accounting helper. Reuses existing calculator subtotal
 * helpers and Phase 2.3.1 provenance metadata; never invents missing values.
 */
export function calculateElectronicsAccounting(
  configuration: Readonly<DroneConfiguration>,
  options?: FrameLayoutProfileOptions,
): ElectronicsAccounting {
  const electronics = configuration.electronics ?? [];
  const installedComponents = Object.freeze(electronics.map(componentAccounting));
  const knownMassSubtotalKg = calculateElectronicsMassKg(electronics);
  const knownPowerSubtotalW = calculateKnownElectronicsPowerW(electronics);
  const massComplete = installedComponents.every((component) => !component.missingMass);
  const powerComplete = installedComponents.every((component) => !component.missingPower);
  const completeMassKg = massComplete ? knownMassSubtotalKg : undefined;
  const completePowerW = powerComplete ? calculateElectronicsPowerW(configuration) : undefined;
  const missingMass = Object.freeze(installedComponents
    .filter((component) => component.missingMass)
    .map((component) => component.name));
  const missingPower = Object.freeze(installedComponents
    .filter((component) => component.missingPower)
    .map((component) => component.name));
  const missingVoltage = Object.freeze(installedComponents
    .filter((component) => component.missingVoltage)
    .map((component) => component.name));
  const estimatedFields: string[] = [];
  const estimatedComponentIds = new Set<string>();
  for (const component of installedComponents) {
    if (component.massEstimated) {
      estimatedFields.push(`electronics.${component.id}.weightKg`);
      estimatedComponentIds.add(component.id);
    }
    if (component.powerEstimated) {
      estimatedFields.push(`electronics.${component.id}.averagePowerW`);
      estimatedComponentIds.add(component.id);
    }
    if (component.voltageEstimated) {
      estimatedFields.push(`electronics.${component.id}.operatingVoltage`);
      estimatedComponentIds.add(component.id);
    }
  }
  const display = getDisplayResults(configuration, options);
  const massAccounting = display.massAccounting;
  const totalMassCandidate = massAccounting.complete
    && display.status.missing.length === 0
    ? calculateTotalMass(configuration, options)
    : undefined;
  const totalMassKg = typeof totalMassCandidate === 'number'
    && Number.isFinite(totalMassCandidate)
    ? totalMassCandidate
    : undefined;
  const electronicsMassSharePercent = completeMassKg !== undefined
    && totalMassKg !== undefined
    && totalMassKg > 0
    && massAccounting.complete
    && display.status.missing.length === 0
    ? (completeMassKg / totalMassKg) * 100
    : undefined;
  return Object.freeze({
    installedComponents,
    components: installedComponents,
    count: installedComponents.length,
    knownMassSubtotalKg,
    ...(completeMassKg !== undefined ? { completeMassKg } : {}),
    massComplete,
    knownPowerSubtotalW,
    ...(completePowerW !== undefined ? { completePowerW } : {}),
    powerComplete,
    ...(electronicsMassSharePercent !== undefined ? { electronicsMassSharePercent } : {}),
    ...(totalMassKg !== undefined ? { totalMassKg } : {}),
    massAccountingComplete: massAccounting.complete,
    missingMass,
    missingPower,
    missingVoltage,
    estimatedMass: installedComponents.some((component) => component.massEstimated),
    estimatedPower: installedComponents.some((component) => component.powerEstimated),
    estimatedComponentIds: Object.freeze([...estimatedComponentIds]),
    estimatedSpecificationFields: Object.freeze(estimatedFields),
  });
}

export const getElectronicsAccounting = calculateElectronicsAccounting;

export type ElectronicsImpactAction = 'add' | 'remove' | 'unavailable';
export type ElectronicsImpactTone = 'positive' | 'negative' | 'neutral';

export interface ElectronicsImpactComponentChange {
  readonly id: string;
  readonly name: string;
  readonly action: 'add' | 'remove';
  readonly dependency: boolean;
  readonly massKg?: number;
  readonly averagePowerW?: number;
}

export interface ElectronicsImpactDelta {
  readonly key:
    | 'massChangeKg'
    | 'electronicsPowerChangeW'
    | 'remainingMtowMarginChangeKg'
    | 'estimatedHoverTimeChangeMinutes';
  readonly label: string;
  readonly value: number;
  readonly unit: 'kg' | 'W' | 'min';
  readonly formatted: string;
  readonly direction: 'increase' | 'decrease' | 'unchanged';
  readonly tone: ElectronicsImpactTone;
}

export interface ElectronicsComponentImpact {
  readonly candidateId: string;
  readonly candidateName: string;
  readonly action: ElectronicsImpactAction;
  readonly installed: boolean;
  readonly available: boolean;
  readonly componentChanges: readonly ElectronicsImpactComponentChange[];
  readonly dependencyChangeIds: readonly string[];
  readonly massChangeKg?: number;
  readonly electronicsMassChangeKg?: number;
  readonly electronicsPowerChangeW?: number;
  readonly powerChangeW?: number;
  readonly totalDroneMassChangeKg?: number;
  readonly remainingMtowMarginChangeKg?: number;
  readonly mtowMarginChangeKg?: number;
  readonly estimatedHoverTimeChangeMinutes?: number;
  readonly estimatedFlightTimeChangeMinutes?: number;
  readonly hoverTimeChangeMinutes?: number;
  readonly estimatedHoverTimeAvailable: boolean;
  readonly deltas: readonly ElectronicsImpactDelta[];
  readonly explanation: string;
  readonly educationalModelOnly: true;
  readonly manufacturerCertified: false;
  readonly provenance: SpecificationMetadata;
}

export interface ElectronicsAccountingOptions extends FrameLayoutProfileOptions {
  readonly missionSelected?: boolean;
}

function resolveElectronicsRecord(id: string): ElectronicComponent | undefined {
  return electronicsCatalog.find((component) => component.id === id);
}

function requiredElectronicsClosure(
  id: string,
  installedIds: ReadonlySet<string>,
): string[] {
  const result: string[] = [];
  const visit = (candidateId: string): void => {
    const node = getDependencyNode(candidateId);
    if (!node) return;
    for (const dependencyId of node.requires) {
      if (installedIds.has(dependencyId) || result.includes(dependencyId)) continue;
      if (!resolveElectronicsRecord(dependencyId)) continue;
      visit(dependencyId);
      result.push(dependencyId);
    }
  };
  visit(id);
  return result;
}

interface ImpactSnapshot {
  readonly totalMassKg?: number;
  readonly remainingMtowMarginKg?: number;
  readonly estimatedFlightTimeMinutes?: number;
}

function impactSnapshot(
  configuration: Readonly<DroneConfiguration>,
  options?: ElectronicsAccountingOptions,
): ImpactSnapshot {
  const display = getDisplayResults(configuration, options);
  const massAccounting = display.massAccounting;
  const selectionsComplete = display.status.missing.length === 0;
  const totalMassCandidate = massAccounting.complete && selectionsComplete
    ? calculateTotalMass(configuration, options)
    : undefined;
  const totalMassKg = typeof totalMassCandidate === 'number'
    && Number.isFinite(totalMassCandidate)
    ? totalMassCandidate
    : undefined;
  const frameSpecification = resolveFrameSpecificationForConfiguration(
    configuration,
    options,
  );
  const maxTakeoffWeightKg = frameSpecification?.maxTakeoffWeightKg;
  const remainingMtowMarginKg = totalMassKg !== undefined
    && maxTakeoffWeightKg !== undefined
    && Number.isFinite(maxTakeoffWeightKg)
    ? maxTakeoffWeightKg - totalMassKg
    : undefined;
  const estimatedFlightTimeMinutes = !isCoaxialConcept(configuration)
    && display.status.state !== 'invalid'
    && display.status.state !== 'incomplete'
    && selectionsComplete
    && massAccounting.complete
    ? display.summary.estimatedFlightTimeMinutes
    : undefined;
  return {
    ...(totalMassKg !== undefined ? { totalMassKg } : {}),
    ...(remainingMtowMarginKg !== undefined ? { remainingMtowMarginKg } : {}),
    ...(estimatedFlightTimeMinutes !== undefined ? { estimatedFlightTimeMinutes } : {}),
  };
}

function createImpactDelta(
  key: ElectronicsImpactDelta['key'],
  label: string,
  value: number | undefined,
  unit: ElectronicsImpactDelta['unit'],
  positiveIsImprovement: boolean,
): { readonly delta?: ElectronicsImpactDelta; readonly value?: number } {
  if (value === undefined || !Number.isFinite(value)) return {};
  const normalized = Math.abs(value) < 1e-9 ? 0 : value;
  const decimals = unit === 'min' ? 1 : 3;
  const rawMagnitude = Math.abs(normalized).toFixed(decimals);
  const magnitude = unit === 'W'
    ? String(Number(rawMagnitude))
    : rawMagnitude;
  const formatted = normalized > 0
    ? `+${magnitude} ${unit}`
    : normalized < 0
      ? `-${magnitude} ${unit}`
      : `${magnitude} ${unit}`;
  const direction: ElectronicsImpactDelta['direction'] = normalized > 0
    ? 'increase'
    : normalized < 0
      ? 'decrease'
      : 'unchanged';
  const tone: ElectronicsImpactTone = normalized === 0
    ? 'neutral'
    : (normalized > 0) === positiveIsImprovement
      ? 'positive'
      : 'negative';
  return {
    delta: Object.freeze({
      key,
      label,
      value: normalized,
      unit,
      formatted,
      direction,
      tone,
    }),
    value: normalized,
  };
}

function changeEntry(
  componentId: string,
  action: 'add' | 'remove',
  dependency: boolean,
  accounting: ElectronicsAccounting,
): ElectronicsImpactComponentChange {
  const component = resolveElectronicsRecord(componentId);
  const row = accounting.installedComponents.find((item) => item.id === componentId);
  return Object.freeze({
    id: componentId,
    name: component?.name ?? componentId,
    action,
    dependency,
    ...(row?.massKg !== undefined ? { massKg: row.massKg } : {}),
    ...(row?.averagePowerW !== undefined ? { averagePowerW: row.averagePowerW } : {}),
  });
}

/**
 * Pure optional-electronics impact preview. Evaluates adding/removing a
 * candidate on a temporary immutable configuration, includes complete
 * dependency changes, and never mutates the real configuration/store.
 */
export function evaluateElectronicsImpact(
  configuration: Readonly<DroneConfiguration>,
  candidateId: string,
  options?: ElectronicsAccountingOptions,
): ElectronicsComponentImpact | undefined {
  const candidate = resolveElectronicsRecord(candidateId);
  if (!candidate) return undefined;
  const missionSelected = options?.missionSelected ?? true;
  const context = contextFromConfiguration(configuration, { missionSelected });
  const frameRequired = isElectronicsRequiredForFrame(candidate.id, configuration.frame?.id);
  if (candidate.required || frameRequired) {
    return undefined;
  }
  const installed = configuration.electronics.some((component) => component.id === candidate.id);
  const availability = getOptionAvailability(candidate.id, candidate.id, context);
  const provenanceBase: SpecificationMetadata = Object.freeze({
    sourceType: 'DERIVED_VALUE',
    sourceReference:
      'src/configurator/electronicsAccounting.ts; src/configurator/calculator.ts; src/configurator/componentDependencies.ts; docs/mathematical-model/03-6-electronics-accounting.md',
    estimated: false,
    verificationStatus: 'derived',
    note: 'Educational catalogue-model electronics component impact preview derived from existing calculation/dependency helpers on a temporary configuration; not manufacturer-certified and never automatically installed.',
    unit: 'count',
  });

  let action: ElectronicsImpactAction;
  let available = true;
  let proposedConfiguration: DroneConfiguration;
  let explanationPrefix: string;

  if (installed) {
    action = 'remove';
    const proposedElectronics = configuration.electronics.filter(
      (component) => component.id !== candidate.id,
    );
    const reconciled = reconcileConfiguration(
      { ...configuration, electronics: proposedElectronics },
      { missionSelected },
    );
    proposedConfiguration = reconciled.configuration;
    explanationPrefix = `Removing ${candidate.name}`;
  } else if (availability.state === 'unavailable'
    || (availability.state === 'locked' && availability.missing.length === 0)) {
    action = 'unavailable';
    available = false;
    proposedConfiguration = configuration;
    explanationPrefix = `Adding ${candidate.name} is not available`;
  } else {
    action = 'add';
    const installedIds = new Set(configuration.electronics.map((component) => component.id));
    const dependencyIds = requiredElectronicsClosure(candidate.id, installedIds);
    const additions = [
      ...dependencyIds
        .map((id) => resolveElectronicsRecord(id))
        .filter((component): component is ElectronicComponent => component !== undefined),
      candidate,
    ];
    const proposedElectronics = [
      ...configuration.electronics,
      ...additions.filter((component) => !installedIds.has(component.id)),
    ];
    const reconciled = reconcileConfiguration(
      { ...configuration, electronics: proposedElectronics },
      { missionSelected },
    );
    proposedConfiguration = reconciled.configuration;
    if (!proposedConfiguration.electronics.some((component) => component.id === candidate.id)) {
      action = 'unavailable';
      available = false;
      proposedConfiguration = configuration;
      explanationPrefix = `Adding ${candidate.name} is not available`;
    } else {
      explanationPrefix = dependencyIds.length > 0
        ? `Adding ${dependencyIds.map((id) => resolveElectronicsRecord(id)?.name ?? id).join(' + ')} + ${candidate.name}`
        : `Adding ${candidate.name}`;
    }
  }

  if (action === 'unavailable') {
    const reason = availability.reason
      ? `${availability.reason}`
      : 'Component is not available in the current frame/mission context.';
    return Object.freeze({
      candidateId: candidate.id,
      candidateName: candidate.name,
      action,
      installed,
      available: false,
      componentChanges: Object.freeze([]),
      dependencyChangeIds: Object.freeze([]),
      estimatedHoverTimeAvailable: false,
      deltas: Object.freeze([]),
      explanation: `${explanationPrefix}: ${reason} No impact deltas are shown for an unavailable component.`,
      educationalModelOnly: true,
      manufacturerCertified: false,
      provenance: provenanceBase,
    });
  }

  const baselineAccounting = calculateElectronicsAccounting(configuration, options);
  const proposedAccounting = calculateElectronicsAccounting(proposedConfiguration, options);
  const originalIds = new Set(configuration.electronics.map((component) => component.id));
  const proposedIds = new Set(proposedConfiguration.electronics.map((component) => component.id));
  const componentChanges: ElectronicsImpactComponentChange[] = [];
  const dependencyChangeIds: string[] = [];
  if (action === 'add') {
    for (const component of proposedConfiguration.electronics) {
      if (originalIds.has(component.id)) continue;
      const dependency = component.id !== candidate.id;
      componentChanges.push(changeEntry(component.id, 'add', dependency, proposedAccounting));
      if (dependency) dependencyChangeIds.push(component.id);
    }
  } else {
    for (const component of configuration.electronics) {
      if (proposedIds.has(component.id)) continue;
      const dependency = component.id !== candidate.id;
      componentChanges.push(changeEntry(component.id, 'remove', dependency, baselineAccounting));
      if (dependency) dependencyChangeIds.push(component.id);
    }
  }

  const electronicsMassChangeKg = baselineAccounting.completeMassKg !== undefined
    && proposedAccounting.completeMassKg !== undefined
    ? proposedAccounting.completeMassKg - baselineAccounting.completeMassKg
    : undefined;
  const electronicsPowerChangeW = baselineAccounting.completePowerW !== undefined
    && proposedAccounting.completePowerW !== undefined
    ? proposedAccounting.completePowerW - baselineAccounting.completePowerW
    : undefined;
  const baselineSnapshot = impactSnapshot(configuration, options);
  const proposedSnapshot = impactSnapshot(proposedConfiguration, options);
  const totalDroneMassChangeKg = baselineSnapshot.totalMassKg !== undefined
    && proposedSnapshot.totalMassKg !== undefined
    ? proposedSnapshot.totalMassKg - baselineSnapshot.totalMassKg
    : undefined;
  const remainingMtowMarginChangeKg = baselineSnapshot.remainingMtowMarginKg !== undefined
    && proposedSnapshot.remainingMtowMarginKg !== undefined
    ? proposedSnapshot.remainingMtowMarginKg - baselineSnapshot.remainingMtowMarginKg
    : undefined;
  const estimatedHoverTimeChangeMinutes = baselineSnapshot.estimatedFlightTimeMinutes !== undefined
    && proposedSnapshot.estimatedFlightTimeMinutes !== undefined
    ? proposedSnapshot.estimatedFlightTimeMinutes - baselineSnapshot.estimatedFlightTimeMinutes
    : undefined;

  const deltas: ElectronicsImpactDelta[] = [];
  const pushDelta = (
    key: ElectronicsImpactDelta['key'],
    label: string,
    value: number | undefined,
    unit: ElectronicsImpactDelta['unit'],
    positiveIsImprovement: boolean,
  ): void => {
    const created = createImpactDelta(key, label, value, unit, positiveIsImprovement);
    if (created.delta) deltas.push(created.delta);
  };
  pushDelta('massChangeKg', 'Mass change', electronicsMassChangeKg, 'kg', false);
  pushDelta('electronicsPowerChangeW', 'Electronics power change', electronicsPowerChangeW, 'W', false);
  pushDelta(
    'remainingMtowMarginChangeKg',
    'Remaining MTOW margin change',
    remainingMtowMarginChangeKg,
    'kg',
    true,
  );
  pushDelta(
    'estimatedHoverTimeChangeMinutes',
    'Estimated hover time change',
    estimatedHoverTimeChangeMinutes,
    'min',
    true,
  );

  const changedNames = componentChanges.map((change) =>
    `${change.action === 'add' ? '+' : '-'}${change.name}`);
  const dependencyText = dependencyChangeIds.length > 0
    ? ` Complete dependency change included: ${dependencyChangeIds
      .map((id) => resolveElectronicsRecord(id)?.name ?? id)
      .join(', ')}.`
    : '';
  const explanation = `${explanationPrefix}${changedNames.length > 0 ? ` (${changedNames.join(', ')})` : ''}.${dependencyText} Educational catalogue-model preview; no automatic selection or installation.`;

  return Object.freeze({
    candidateId: candidate.id,
    candidateName: candidate.name,
    action,
    installed,
    available,
    componentChanges: Object.freeze(componentChanges),
    dependencyChangeIds: Object.freeze(dependencyChangeIds),
    ...(electronicsMassChangeKg !== undefined
      ? { massChangeKg: electronicsMassChangeKg, electronicsMassChangeKg }
      : {}),
    ...(electronicsPowerChangeW !== undefined
      ? { powerChangeW: electronicsPowerChangeW, electronicsPowerChangeW }
      : {}),
    ...(totalDroneMassChangeKg !== undefined ? { totalDroneMassChangeKg } : {}),
    ...(remainingMtowMarginChangeKg !== undefined
      ? { remainingMtowMarginChangeKg, mtowMarginChangeKg: remainingMtowMarginChangeKg }
      : {}),
    ...(estimatedHoverTimeChangeMinutes !== undefined
      ? {
        estimatedHoverTimeChangeMinutes,
        estimatedFlightTimeChangeMinutes: estimatedHoverTimeChangeMinutes,
        hoverTimeChangeMinutes: estimatedHoverTimeChangeMinutes,
      }
      : {}),
    estimatedHoverTimeAvailable: estimatedHoverTimeChangeMinutes !== undefined,
    deltas: Object.freeze(deltas),
    explanation,
    educationalModelOnly: true,
    manufacturerCertified: false,
    provenance: provenanceBase,
  });
}

export const getElectronicsComponentImpact = evaluateElectronicsImpact;
