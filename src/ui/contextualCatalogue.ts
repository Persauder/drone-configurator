import { calculateEscQuantity, isValidMassInput, isValidPowerInput } from '../configurator/calculator';
import type { DroneConfiguration } from '../configurator/types';
import {
  contextFromConfiguration,
  type ComponentAvailability,
  type ComponentState,
  type DependencyContext,
  type MissingPrerequisite,
  FUTURE_MODULE_DEFINITIONS,
  getCategoryAvailability,
  getElectronicsAvailability,
  getCategoryLabel,
  getDependencyNode,
  getFutureModuleAvailability,
  getOptionAvailability,
  getRequiredElectronicsForFrame,
  isElectronicsRequiredForFrame,
} from '../configurator/componentDependencies';
import {
  getMissionProfile, isImplementedFrame,
} from '../configurator/missionProfiles';
import { filterMotorsForFrame } from '../configurator/motorCompatibility';
import { filterPropellersForFrame } from '../configurator/propellerCompatibility';
import {
  getCoaxialConceptLabel,
  resolvePropulsionProfile,
} from '../configurator/propulsionArchitecture';
import {
  getFrameLayoutProfilesForFrame,
  resolveFrameArmCounts,
  resolveFrameLayoutProfileForConfiguration,
} from '../configurator/frameLayoutProfiles';
import {
  evaluateEscCompatibility,
  filterEscsForFrame,
  getEscMassDisplay,
  orderEscsForCatalog,
  type EscCompatibilityEvaluation,
} from '../configurator/escCompatibility';
import {
  evaluateElectronicsImpact,
  type ElectronicsComponentImpact,
} from '../configurator/electronicsAccounting';
import {
  evaluateBatteryCompatibility,
  filterBatteriesForFrame,
  getBatteryDisplayValues,
  orderBatteriesForCatalog,
  type BatteryComparison,
  type BatteryCompatibilityEvaluation,
} from '../configurator/batteryCompatibility';
import {
  AGRICULTURAL_MODULES_CATEGORY_ID,
  getAgriculturalModuleOptionAvailability,
  getAgriculturalModulesCategoryAvailability,
} from '../configurator/agriculturalModules';
import { resolveMotorPropellerProfile, getMotorPropellerPerformanceSummary } from '../configurator/motorPropellerProfiles';
import {
  getSpecificationDisplayLabel,
  getSpecificationDisplayStatus,
  resolveSpecificationMetadata,
} from '../configurator/specificationProvenance';
import { agriculturalModules } from '../data/agriculturalModules';
import { batteries } from '../data/batteries';
import { resolvePropellerGuard } from '../data/propellerGuards';
import { electronics } from '../data/electronics';
import { escs } from '../data/escs';
import { frames } from '../data/frames';
import { motors } from '../data/motors';
import { propellers } from '../data/propellers';

export interface SpecRow {
  label: string;
  value: string;
}

export interface CatalogueOption {
  id: string;
  name: string;
  specs: readonly SpecRow[];
  quantity: string;
  state: ComponentState;
  installed: boolean;
  selectable: boolean;
  missing: readonly MissingPrerequisite[];
  reason?: string;
  compatibilityPreview?: EscCompatibilityEvaluation | BatteryCompatibilityEvaluation;
  batteryComparison?: BatteryComparison;
  electronicsImpact?: ElectronicsComponentImpact;
}

export interface CatalogueCategory {
  id: string;
  name: string;
  kind: 'frame' | 'rotor' | 'propulsion' | 'power' | 'electronics' | 'agricultural'
    | 'required' | 'future';
  status: ComponentState;
  installedId?: string;
  installedName?: string;
  reason?: string;
  options: readonly CatalogueOption[];
  readOnly?: boolean;
}

export interface GhostPlanItem {
  componentId: string;
  label: string;
  state: 'available' | 'locked';
  selectable: boolean;
  missing: readonly MissingPrerequisite[];
  reason?: string;
}

export function catalogueContext(
  configuration: Readonly<DroneConfiguration>,
  missionSelected = true,
): DependencyContext {
  return contextFromConfiguration(configuration, { missionSelected });
}

function specsForFrame(id: string): SpecRow[] {
  const profiles = getFrameLayoutProfilesForFrame(id);
  if (profiles.length === 0) return [];
  const joinDistinct = <T,>(
    select: (profile: (typeof profiles)[number]) => T,
    format: (value: T) => string,
  ): string => [...new Set(profiles.map(select))].map(format).join(' / ');
  const provisional = profiles.some((profile) => profile.estimated === true)
    ? ' (provisional)' : '';
  return [
    {
      label: 'Mass',
      value: `${joinDistinct((profile) => profile.frameMassKg, (value) => value.toFixed(2))} kg${provisional}`,
    },
    {
      label: 'Max payload',
      value: `${joinDistinct((profile) => profile.maxPayloadKg, String)} kg${provisional}`,
    },
    {
      label: 'Max takeoff weight',
      value: `${joinDistinct((profile) => profile.maxTakeoffWeightKg, String)} kg${provisional}`,
    },
    {
      label: 'Max propeller',
      value: `${joinDistinct((profile) => profile.maxPropellerDiameterInch, String)}"${provisional}`,
    },
    { label: 'Rotor layouts', value: profiles.map((profile) => profile.armCount).join(' / ') },
  ];
}

function specsForMotor(id: string): SpecRow[] {
  const motor = motors.find((item) => item.id === id);
  if (!motor) return [];
  if (motor.coaxial) {
    return [
      { label: 'Type', value: 'Reinforced integrated coaxial motor for dual counter-rotating propellers (concept)' },
      { label: 'Visual mounting', value: 'One top + one bottom propeller mounting point' },
      { label: 'Propeller arrangement', value: 'Two two-blade propellers per module (selected separately)' },
      { label: 'Performance data', value: 'Performance data unavailable: no validated KV, thrust, current, efficiency or mass data' },
      { label: 'Calculations', value: 'Unavailable for coaxial configurations' },
    ];
  }
  return [
    ...(motor.kv !== undefined ? [{ label: 'KV', value: `${motor.kv} KV` }] : []),
    { label: 'Mass', value: `${(motor.weightKg ?? 0).toFixed(3)} kg` },
    { label: 'Voltage range', value: `${(motor.minVoltage ?? 0).toFixed(1)}-${(motor.maxVoltage ?? 0).toFixed(1)} V` },
    { label: 'Average current', value: `${motor.averageCurrent ?? 0} A (catalogue rating)` },
    { label: 'Maximum current', value: `${motor.maxCurrent ?? 0} A (catalogue rating)` },
    { label: 'Catalogue thrust rating', value: `${(motor.maxThrustKg ?? 0).toFixed(2)} kgf (catalogue rating)` },
    { label: 'Performance data status', value: 'Catalogue rating only - combination-specific performance unavailable' },
  ];
}

function guardAvailabilityLabel(propeller: (typeof propellers)[number]): string {
  if (propeller.guardId) {
    const guard = resolvePropellerGuard(propeller.guardId);
    return guard ? `Included (${guard.name})` : 'Guard data unavailable';
  }
  const guardedVariant = propellers.find((candidate) =>
    candidate.guardId
    && candidate.id !== propeller.id
    && candidate.diameterInch === propeller.diameterInch
    && candidate.pitchInch === propeller.pitchInch
    && candidate.bladeCount === propeller.bladeCount);
  return guardedVariant ? 'Available as guarded catalogue variant' : 'Not available';
}

function selectedMotorCompatibilityLabel(
  propeller: (typeof propellers)[number],
  context: DependencyContext | undefined,
): { compatibility: string; performance: string } {
  if (!context?.motor) {
    return {
      compatibility: 'Select a motor to inspect compatibility',
      performance: 'Motor selection required',
    };
  }
  const selection = {
    frame: context.frame,
    rotorCount: context.rotorCount,
    motor: context.motor,
    propeller,
  };
  const resolution = resolveMotorPropellerProfile(selection);
  const performance = getMotorPropellerPerformanceSummary(selection);
  let compatibility: string;
  if (resolution.resolutionStatus === 'resolved') {
    if (resolution.catalogueSelectable && resolution.compatibleWithDigitalFrame) {
      compatibility = resolution.digitallyFitted
        ? 'Catalogue selectable; digital fit verified (virtual)'
        : 'Catalogue selectable; digital fit not verified';
      if (resolution.architecture === 'coaxial') compatibility += '; conceptual coaxial';
    } else {
      compatibility = 'Not selectable with selected motor/frame';
    }
  } else if (resolution.resolutionStatus === 'catalogue-fallback') {
    compatibility = resolution.catalogueSelectable
      ? 'Catalogue fallback; digital fit not verified'
      : 'Not selectable with selected motor/frame';
  } else {
    compatibility = 'Unknown or incomplete motor-propeller combination';
  }
  const performanceLabel = performance.classification === 'missing' || resolution.architecture === 'coaxial'
    ? 'Performance data unavailable (conceptual coaxial)'
    : performance.classification === 'component-catalogue-rating'
      ? 'Catalogue rating only (legacy simulation fallback; not combination-verified)'
      : performance.dataLabel;
  return {
    compatibility: `${context.motor.name}: ${compatibility}`,
    performance: performanceLabel,
  };
}

function specsForPropeller(
  id: string,
  coaxial = false,
  context?: DependencyContext,
): SpecRow[] {
  const propeller = propellers.find((item) => item.id === id);
  if (!propeller) return [];
  const estimated = propeller.estimated === true;
  const diameterMm = Math.round(propeller.diameterInch * 25.4 * 10) / 10;
  const compatibility = selectedMotorCompatibilityLabel(propeller, context);
  return [
    { label: 'Mass', value: `${propeller.weightKg.toFixed(3)} kg${estimated ? ' (estimate)' : ''}` },
    {
      label: 'Diameter',
      value: `${propeller.diameterInch}" (${diameterMm} mm)`,
    },
    { label: 'Pitch', value: `${propeller.pitchInch}"${estimated ? ' (nominal)' : ''}` },
    { label: 'Blades', value: String(propeller.bladeCount) },
    { label: 'Guard availability', value: guardAvailabilityLabel(propeller) },
    { label: 'Selected motor compatibility', value: compatibility.compatibility },
    { label: 'Performance data status', value: compatibility.performance },
    ...(estimated ? [
      { label: 'Compatibility', value: 'VEGA Quad/Hexa - virtual geometric fit only' },
      { label: 'Data status', value: 'Project estimate; real-world performance unverified' },
    ] : []),
    ...(coaxial ? [
      { label: 'Architecture', value: 'Coaxial motor module dual-propeller pair per arm (concept)' },
      { label: 'Pair layout', value: 'Bottom CCW + top CW, 2 blades each' },
      { label: 'Calculations', value: 'Unavailable - conceptual visualization only' },
    ] : []),
  ];
}

function specsForEsc(
  id: string,
  evaluation?: EscCompatibilityEvaluation,
): SpecRow[] {
  const esc = escs.find((item) => item.id === id);
  if (!esc) return [];
  const massDisplay = evaluation ? getEscMassDisplay(evaluation) : undefined;
  const validPositive = (value: number | undefined): value is number =>
    value !== undefined && Number.isFinite(value) && value > 0;
  return [
    { label: 'Topology', value: esc.topology === '4in1' ? '4-in-1 central' : 'Individual' },
    {
      label: 'Individual mass',
      value: massDisplay?.individualMass
        ?? (validPositive(esc.weightKg) ? `${esc.weightKg.toFixed(3)} kg` : 'Unavailable'),
    },
    {
      label: 'Total ESC mass',
      value: massDisplay?.totalMass
        ?? (validPositive(esc.weightKg) ? `${esc.weightKg.toFixed(3)} kg` : 'Unavailable'),
    },
    {
      label: 'Voltage range',
      value: validPositive(esc.minVoltage) && validPositive(esc.maxVoltage)
        ? `${esc.minVoltage.toFixed(1)}-${esc.maxVoltage.toFixed(1)} V`
        : 'Unavailable',
    },
    {
      label: 'Continuous current rating',
      value: validPositive(esc.continuousCurrent) ? `${esc.continuousCurrent} A` : 'Unavailable',
    },
    {
      label: 'Peak current rating',
      value: validPositive(esc.peakCurrent) ? `${esc.peakCurrent} A` : 'Unavailable',
    },
    ...(evaluation ? [
      { label: 'Compatibility', value: evaluation.label },
      { label: 'Compatibility note', value: evaluation.explanation },
    ] : []),
  ];
}

function specsForBattery(
  id: string,
  evaluation?: BatteryCompatibilityEvaluation,
): SpecRow[] {
  const battery = batteries.find((item) => item.id === id);
  if (!battery) return [];
  const display = evaluation
    ? getBatteryDisplayValues(evaluation)
    : {
      nominalVoltage: `${battery.voltage.toFixed(1)} V`,
      capacityAh: `${battery.capacityAh} Ah`,
      capacityMah: `${Number((battery.capacityAh * 1000).toFixed(3))} mAh`,
      totalEnergy: 'Unavailable',
      usableEnergy: 'Unavailable',
      individualMass: `${battery.weightKg.toFixed(3)} kg`,
      batteryMassContribution: `${battery.weightKg.toFixed(3)} kg`,
      specificEnergy: 'Unavailable',
      continuousCurrentRating: `${battery.maxContinuousCurrent} A`,
      batteryMassShare: 'Unavailable',
    };
  return [
    { label: 'Nominal voltage', value: display.nominalVoltage },
    { label: 'Capacity', value: display.capacityAh },
    { label: 'Capacity (mAh)', value: display.capacityMah },
    { label: 'Total energy', value: display.totalEnergy },
    { label: 'Usable energy', value: display.usableEnergy },
    { label: 'Individual mass', value: display.individualMass },
    { label: 'Specific energy', value: display.specificEnergy },
    { label: 'Catalogue continuous current rating', value: display.continuousCurrentRating },
    { label: 'Battery mass contribution', value: display.batteryMassContribution },
    { label: 'Battery mass share', value: display.batteryMassShare },
    ...(evaluation ? [
      { label: 'Compatibility', value: evaluation.label },
      { label: 'Compatibility note', value: evaluation.explanation },
      ...(evaluation.mtowExceeded ? [{
        label: 'Frame mass finding',
        value: evaluation.frameMassLimitations.map((message) => message.message).join(' ')
          || 'Maximum takeoff weight exceeded.',
      }] : []),
    ] : []),
  ];
}

function validPositiveVoltage(value: number | undefined): value is number {
  return value !== undefined && Number.isFinite(value) && value > 0;
}

function electronicsSpecificationStatus(component: (typeof electronics)[number]): string {
  const fields: readonly [string, string][] = [
    ['weightKg', 'mass'],
    ['averagePowerW', 'power'],
    ['operatingVoltage', 'voltage'],
  ];
  const missing: string[] = [];
  const statuses: string[] = [];
  for (const [field, label] of fields) {
    const metadata = resolveSpecificationMetadata('electronics', component.id, field);
    if (!metadata) {
      missing.push(label);
      continue;
    }
    statuses.push(getSpecificationDisplayStatus(metadata));
    const value = component[field as 'weightKg' | 'averagePowerW' | 'operatingVoltage'];
    const valid = field === 'weightKg'
      ? isValidMassInput(value)
      : field === 'averagePowerW'
        ? isValidPowerInput(value)
        : validPositiveVoltage(value);
    if (!valid) missing.push(label);
  }
  if (missing.length > 0) {
    return `Not specified (${missing.join(', ')})`;
  }
  if (statuses.includes('unknown')) return 'Not specified';
  if (statuses.includes('estimated')) {
    return `${getSpecificationDisplayLabel('estimated')} - project estimate / reference-based simulation; not manufacturer-verified`;
  }
  if (statuses.includes('derived')) {
    return `${getSpecificationDisplayLabel('derived')} - derived project value; not manufacturer-verified`;
  }
  return `${getSpecificationDisplayLabel('documented')} - catalogue baseline; not manufacturer-verified`;
}

function electronicsDependencySummary(
  component: (typeof electronics)[number],
  frameId?: string,
): string {
  const parts: string[] = [];
  const node = getDependencyNode(component.id);
  if (node && node.requires.length > 0) {
    parts.push(`Requires ${node.requires.map(getCategoryLabel).join(', ')}`);
  }
  if (component.id === 'electronics-camera' && frameId === 'frame-aster-680') {
    parts.push('Required on VEGA and auto-installed once');
  }
  if (component.id === 'electronics-multispectral-camera') {
    parts.push('VEGA Quad/Hexa integrated sensor extension only; requires front Camera');
  }
  if (component.id === 'electronics-rc-receiver') {
    parts.push('Visual companion: RC antenna (no separate mass/power record; inclusion unresolved)');
  }
  if (component.integratedSensorExtension) {
    parts.push('Integrated sensor extension');
  }
  if (parts.length === 0) {
    parts.push(component.required ? 'Required baseline module' : 'Optional; no additional dependency');
  }
  return parts.join('; ');
}

function specsForElectronics(
  id: string,
  frameId?: string,
  _context?: DependencyContext,
): SpecRow[] {
  const component = electronics.find((item) => item.id === id);
  if (!component) return [];
  const required = component.required || isElectronicsRequiredForFrame(id, frameId);
  const massValid = isValidMassInput(component.weightKg);
  const powerValid = isValidPowerInput(component.averagePowerW);
  const voltageValid = validPositiveVoltage(component.operatingVoltage);
  const specs: SpecRow[] = [
    { label: 'Mass', value: massValid ? `${component.weightKg!.toFixed(3)} kg` : 'Not specified' },
    { label: 'Category', value: component.category },
    { label: 'Average power', value: powerValid ? `${component.averagePowerW} W` : 'Not specified' },
    { label: 'Operating voltage', value: voltageValid ? `${component.operatingVoltage} V` : 'Not specified' },
    {
      label: 'Installation',
      value: required
        ? 'Required, single-instance'
        : component.integratedSensorExtension
          ? 'Optional, integrated sensor extension'
          : 'Optional, single-instance',
    },
    { label: 'Specification status', value: electronicsSpecificationStatus(component) },
    { label: 'Dependencies', value: electronicsDependencySummary(component, frameId) },
  ];
  if (component.integratedSensorExtension) {
    specs.push({ label: 'Integration', value: 'VEGA front camera extension' });
  }
  const missingFields = [
    !massValid && 'mass',
    !powerValid && 'power',
    !voltageValid && 'voltage',
  ].filter((field): field is string => Boolean(field));
  if (missingFields.length > 0) {
    specs.push({
      label: 'Catalog notes',
      value: `Not specified: ${missingFields.join(', ')} (no invented zero value)`,
    });
  }
  return specs;
}

function specsForAgriculturalModule(module: (typeof agriculturalModules)[number]): SpecRow[] {
  const arms = module.compatibleRotorCounts.includes(4)
    ? (module.compatibleRotorCounts.includes(6) ? 'VEGA Quad (4 arms) / Hexa (6 arms)' : 'VEGA Quad (4 arms)')
    : 'VEGA Hexa (6 arms)';
  const emptyMass = module.emptyMassKg !== undefined
    ? `${module.emptyMassKg.toFixed(2)} kg${module.massEstimated ? ' (simulation estimate)' : ''}`
    : 'Not specified';
  return [
    { label: 'Family', value: module.family === 'liquid-tank' ? 'Liquid Tanks' : module.family },
    { label: 'Capacity', value: module.capacityL !== undefined ? `${module.capacityL} L` : 'Not specified' },
    { label: 'Empty mass', value: emptyMass },
    { label: 'Frame compatibility', value: arms },
    { label: 'Missions', value: 'Agriculture, Custom Build' },
    { label: 'Mounting', value: 'Underbody payload cradle (single, exclusive)' },
    { label: 'Liquid density', value: 'Simulation conversion: 1 L water = 1 kg' },
    { label: 'Data status', value: 'Conceptual visualization; empty mass is a simulated catalog assumption, not manufacturer data' },
  ];
}

function buildAgriculturalModulesCategory(context: DependencyContext): CatalogueCategory {
  const availability = getAgriculturalModulesCategoryAvailability({
    mission: context.mission,
    frame: context.frame,
    rotorCount: context.rotorCount,
    agriculturalModule: context.agriculturalModule,
  });
  const installed = context.agriculturalModule;
  // Show every liquid tank option so the strict Quad/Hexa compatibility rules
  // remain visible: incompatible options are marked unavailable with a reason.
  const options = agriculturalModules.map((module) => {
    const optionAvailability = getAgriculturalModuleOptionAvailability(module, {
      mission: context.mission,
      frame: context.frame,
      rotorCount: context.rotorCount,
      agriculturalModule: context.agriculturalModule,
    });
    const installedOption = installed?.id === module.id;
    const state: ComponentState = installedOption ? 'installed' : optionAvailability.state;
    const resolvedAvailability: ComponentAvailability = {
      category: AGRICULTURAL_MODULES_CATEGORY_ID,
      optionId: module.id,
      state,
      installed: installedOption,
      selectable: installedOption ? false : optionAvailability.selectable,
      implemented: true,
      installedId: installedOption ? module.id : undefined,
      missing: [...optionAvailability.missing],
      reason: optionAvailability.reason,
    };
    return optionFromAvailability(
      module.id,
      module.name,
      specsForAgriculturalModule(module),
      resolvedAvailability,
      '1 module',
    );
  });
  const fallbackAvailability: ComponentAvailability = {
    category: AGRICULTURAL_MODULES_CATEGORY_ID,
    state: availability.state,
    installed: Boolean(installed),
    selectable: availability.selectable,
    implemented: true,
    missing: [...availability.missing],
    reason: availability.reason,
  };
  const status: ComponentState = installed
    ? 'installed'
    : categoryState(undefined, options, fallbackAvailability);
  return {
    id: AGRICULTURAL_MODULES_CATEGORY_ID,
    name: 'Agricultural Modules',
    kind: 'agricultural',
    status,
    installedId: installed?.id,
    installedName: installed
      ? `${installed.name}${installed.capacityL !== undefined ? ` (${installed.capacityL} L)` : ''}`
      : undefined,
    reason: availability.reason,
    options,
  };
}

function optionFromAvailability(
  id: string,
  name: string,
  specs: SpecRow[],
  availability: ComponentAvailability,
  quantity: string,
  compatibilityPreview?: EscCompatibilityEvaluation | BatteryCompatibilityEvaluation,
  batteryComparison?: BatteryComparison,
  electronicsImpact?: ElectronicsComponentImpact,
): CatalogueOption {
  return {
    id,
    name,
    specs,
    quantity,
    state: availability.state,
    installed: availability.installed,
    selectable: availability.selectable,
    missing: availability.missing,
    reason: availability.reason,
    ...(compatibilityPreview ? { compatibilityPreview } : {}),
    ...(batteryComparison ? { batteryComparison } : {}),
    ...(electronicsImpact ? { electronicsImpact } : {}),
  };
}

function categoryState(
  installedId: string | undefined,
  options: readonly CatalogueOption[],
  fallback: ComponentAvailability,
): ComponentState {
  if (installedId) return 'installed';
  if (fallback.state === 'unavailable') return 'unavailable';
  if (options.some((option) => option.state === 'available')) return 'available';
  if (options.some((option) => option.state === 'locked')) return 'locked';
  if (options.some((option) => option.state === 'unavailable')) return 'unavailable';
  return fallback.state;
}

function buildFrameCategory(context: DependencyContext): CatalogueCategory {
  const profile = getMissionProfile(context.mission);
  const missionFrameIds = context.mission ? profile.frameIds : [];
  const options: CatalogueOption[] = [];
  for (const frame of frames) {
    if (!missionFrameIds.includes(frame.id)) continue;
    if (!isImplementedFrame(frame.id)) continue;
    const availability = getOptionAvailability('frame', frame.id, context);
    const qty = 'Single assembly';
    options.push(optionFromAvailability(
      frame.id,
      frame.name,
      specsForFrame(frame.id),
      availability,
      qty,
    ));
  }
  const fallback = getCategoryAvailability('frame', context);
  const installedFrame = context.frame;
  return {
    id: 'frame',
    name: 'Frame',
    kind: 'frame',
    status: installedFrame ? 'installed' : categoryState(undefined, options, fallback),
    installedId: installedFrame?.id,
    installedName: installedFrame?.name,
    reason: fallback.reason,
    options,
  };
}

function isCoaxialContext(context: DependencyContext): boolean {
  return context.motor?.coaxial === true;
}

function buildRotorCategory(context: DependencyContext): CatalogueCategory {
  const options: CatalogueOption[] = [];
  const coaxial = isCoaxialContext(context);
  const layoutProfile = resolveFrameLayoutProfileForConfiguration({
    frame: context.frame,
    rotorCount: context.rotorCount,
  });
  const armCount = layoutProfile?.armCount;
  if (context.frame) {
    for (const count of resolveFrameArmCounts(context.frame)) {
      const availability = getOptionAvailability('rotorCount', String(count), context);
      const optionProfile = resolvePropulsionProfile({
        frame: context.frame,
        rotorCount: count,
        motor: context.motor,
      });
      if (optionProfile.armCount === undefined) continue;
      const coaxialOption = optionProfile.architecture === 'coaxial';
      const coaxialLabel = getCoaxialConceptLabel(optionProfile.armCount);
      const quantity = coaxialOption
        ? `${optionProfile.armCount} arms / ${optionProfile.motorBlockCount} motor blocks / ${optionProfile.propellerCount} propellers (${coaxialLabel} concept)`
        : optionProfile.armCount === 4
          ? '4 motors / 4 propellers / 4 individual ESCs'
          : `${optionProfile.motorCount} motors / ${optionProfile.propellerCount} propellers / ${optionProfile.propellerCount} individual ESCs`;
      options.push(optionFromAvailability(
        String(count),
        coaxialOption ? `${count} arms — ${coaxialLabel} concept` : `${count} rotors`,
        coaxialOption ? [
          { label: 'Arm positions', value: String(optionProfile.armCount) },
          { label: 'Motor blocks', value: `${optionProfile.motorBlockCount} (1 coaxial motor module per arm)` },
          { label: 'Propeller quantity', value: `${optionProfile.propellerCount} (2 per arm)` },
          { label: 'Represented rotors', value: String(optionProfile.representedRotorCount) },
          { label: 'Individual ESC quantity', value: 'Not specified (concept)' },
        ] : [
          { label: 'Rotor positions', value: String(optionProfile.armCount) },
          { label: 'Motor quantity', value: String(optionProfile.motorCount) },
          { label: 'Propeller quantity', value: String(optionProfile.propellerCount) },
          { label: 'Individual ESC quantity', value: String(optionProfile.armCount) },
        ],
        availability,
        quantity,
      ));
    }
  }
  const fallback = getCategoryAvailability('rotorCount', context);
  const installedId = armCount !== undefined ? String(armCount) : undefined;
  return {
    id: 'rotorCount',
    name: 'Rotor configuration',
    kind: 'rotor',
    status: installedId ? 'installed' : categoryState(undefined, options, fallback),
    installedId,
    installedName: installedId
      ? (coaxial
        ? `${installedId} arms — ${getCoaxialConceptLabel(Number(installedId))} concept`
        : `${installedId} rotors`)
      : undefined,
    reason: fallback.reason,
    options,
  };
}

function buildPropulsionCategory(
  id: 'motor' | 'propeller' | 'esc',
  context: DependencyContext,
  configuration: Readonly<DroneConfiguration>,
): CatalogueCategory {
  const name = id === 'motor' ? 'Motors' : id === 'propeller' ? 'Propellers' : 'ESCs';
  const kind = 'propulsion' as const;
  const installedId = id === 'motor' ? context.motor?.id
    : id === 'propeller' ? context.propeller?.id : context.esc?.id;
  const installedName = id === 'motor' ? context.motor?.name
    : id === 'propeller' ? context.propeller?.name : context.esc?.name;
  const options: CatalogueOption[] = [];
  const propulsionProfile = resolvePropulsionProfile({
    frame: context.frame,
    rotorCount: context.rotorCount,
    motor: context.motor,
  });
  const coaxial = propulsionProfile.architecture === 'coaxial';
  const armCount = propulsionProfile.armCount;
  // One motor block per arm for both standard and coaxial motors; coaxial
  // modules carry two propeller mounting points each.
  const motorQty = propulsionProfile.motorBlockCount !== undefined
    ? String(propulsionProfile.motorBlockCount)
    : 'Rotor configuration required';
  const propellerQty = coaxial && propulsionProfile.propellerCount !== undefined
    ? `${propulsionProfile.propellerCount} (2 per arm — coaxial concept)`
    : motorQty;
  if (id === 'motor') {
    const list = context.frame ? filterMotorsForFrame(context.frame.id, motors) : motors;
    for (const motor of list) {
      const availability = getOptionAvailability('motor', motor.id, context);
      options.push(optionFromAvailability(
        motor.id, motor.name, specsForMotor(motor.id), availability, motorQty,
      ));
    }
  } else if (id === 'propeller') {
    const list = filterPropellersForFrame(
      context.frame?.id,
      propellers,
      propulsionProfile.armCount ?? context.rotorCount,
    );
    for (const propeller of list) {
      const availability = getOptionAvailability('propeller', propeller.id, context);
      options.push(optionFromAvailability(
        propeller.id, propeller.name, specsForPropeller(propeller.id, coaxial, context), availability,
        propellerQty,
      ));
    }
  } else {
    const list = filterEscsForFrame(context.frame?.id, orderEscsForCatalog(escs));
    for (const esc of list) {
      const quantity = coaxial
        ? 'Not calculated (concept)'
        : esc.topology === '4in1'
          ? '1 central module'
          : armCount !== undefined
            ? `${calculateEscQuantity(esc, armCount)} individual units`
            : 'Rotor configuration required';
      const availability = getOptionAvailability('esc', esc.id, context);
      const compatibilityPreview = evaluateEscCompatibility(configuration, esc);
      options.push(optionFromAvailability(
        esc.id,
        esc.name,
        specsForEsc(esc.id, compatibilityPreview),
        availability,
        quantity,
        compatibilityPreview,
      ));
    }
  }
  const fallback = getCategoryAvailability(id, context);
  return {
    id,
    name,
    kind,
    status: installedId ? 'installed' : categoryState(undefined, options, fallback),
    installedId,
    installedName,
    reason: fallback.reason,
    options,
  };
}

function buildBatteryCategory(
  context: DependencyContext,
  configuration: Readonly<DroneConfiguration>,
): CatalogueCategory {
  const list = filterBatteriesForFrame(
    context.frame?.id,
    orderBatteriesForCatalog(batteries),
  );
  const options = list.map((battery) => {
    const evaluation = evaluateBatteryCompatibility(configuration, battery);
    return optionFromAvailability(
      battery.id,
      battery.name,
      specsForBattery(battery.id, evaluation),
      getOptionAvailability('battery', battery.id, context),
      '1 pack',
      evaluation,
      evaluation.comparison,
    );
  });
  const fallback = getCategoryAvailability('battery', context);
  return {
    id: 'battery',
    name: 'Battery',
    kind: 'power',
    status: context.battery ? 'installed' : categoryState(undefined, options, fallback),
    installedId: context.battery?.id,
    installedName: context.battery?.name,
    reason: fallback.reason,
    options,
  };
}

function buildElectronicsCategory(
  id: string,
  context: DependencyContext,
  configuration: Readonly<DroneConfiguration>,
): CatalogueCategory {
  const component = electronics.find((item) => item.id === id);
  if (!component) {
    return { id, name: id, kind: 'electronics', status: 'unavailable', options: [] };
  }
  const availability = getElectronicsAvailability(id, context);
  const impact = evaluateElectronicsImpact(configuration, id, {
    missionSelected: context.mission !== undefined,
  });
  const option = optionFromAvailability(
    id,
    component.name,
    specsForElectronics(id, context.frame?.id, context),
    availability,
    '1 module',
    undefined,
    undefined,
    impact,
  );
  const fallback = getCategoryAvailability(id, context);
  return {
    id,
    name: component.name,
    kind: 'electronics',
    status: availability.installed ? 'installed' : categoryState(undefined, [option], fallback),
    installedId: availability.installed ? id : undefined,
    installedName: availability.installed ? component.name : undefined,
    reason: availability.reason,
    options: [option],
  };
}

function buildRequiredElectronicsCategory(context: DependencyContext): CatalogueCategory {
  const required = getRequiredElectronicsForFrame(context.frame?.id, electronics);
  const options = required.map((component) => {
    const installed = context.electronics.some((item) => item.id === component.id);
    const availability: ComponentAvailability = {
      category: component.id,
      optionId: component.id,
      state: installed ? 'installed' : 'available',
      installed,
      selectable: false,
      implemented: true,
      installedId: installed ? component.id : undefined,
      missing: [],
    };
    return optionFromAvailability(
      component.id,
      component.name,
      specsForElectronics(component.id, context.frame?.id),
      availability,
      '1 module',
    );
  });
  return {
    id: 'required-electronics',
    name: 'Required electronics',
    kind: 'required',
    status: 'installed',
    installedId: 'required-electronics',
    installedName: `${required.length} required modules`,
    readOnly: true,
    options,
  };
}

function buildFutureCategory(context: DependencyContext): CatalogueCategory {
  const definitions = FUTURE_MODULE_DEFINITIONS.filter((module) => module.implemented === false);
  const options = definitions.map((module) => {
    const availability = getFutureModuleAvailability(module.id, context);
    return optionFromAvailability(
      module.id,
      module.name,
      [],
      availability,
      'Not implemented',
    );
  });
  return {
    id: 'future-modules',
    name: 'Future agricultural modules',
    kind: 'future',
    status: categoryState(undefined, options, {
      category: 'future-modules', state: 'unavailable', installed: false,
      selectable: false, implemented: false, missing: [],
      reason: 'Optional agricultural modules are not implemented yet.',
    }),
    reason: 'Optional agricultural modules are not implemented yet.',
    readOnly: true,
    options,
  };
}

export function buildWorkshopCatalogue(
  configuration: Readonly<DroneConfiguration>,
  missionSelected = true,
): CatalogueCategory[] {
  const context = contextFromConfiguration(configuration, { missionSelected });
  const categories: CatalogueCategory[] = [
    buildFrameCategory(context),
    buildRotorCategory(context),
    buildPropulsionCategory('motor', context, configuration),
    buildPropulsionCategory('propeller', context, configuration),
    buildPropulsionCategory('esc', context, configuration),
    buildBatteryCategory(context, configuration),
  ];
  const profile = getMissionProfile(context.mission);
  if (context.mission) {
    for (const id of profile.optionalElectronicsIds) {
      // Required frame-scoped electronics (e.g. the VEGA RGB camera) are shown
      // only in the read-only required-electronics list, not as optional picks.
      if (isElectronicsRequiredForFrame(id, context.frame?.id)) continue;
      categories.push(buildElectronicsCategory(id, context, configuration));
    }
  }
  categories.push(buildAgriculturalModulesCategory(context));
  categories.push(buildRequiredElectronicsCategory(context));
  categories.push(buildFutureCategory(context));
  return categories;
}

export function getCatalogueCategory(
  configuration: Readonly<DroneConfiguration>,
  categoryId: string,
  missionSelected = true,
): CatalogueCategory | undefined {
  return buildWorkshopCatalogue(configuration, missionSelected)
    .find((category) => category.id === categoryId);
}

/**
 * Pure ghost plan: only uninstalled selectable/locked categories are ghosted.
 * Ghosts never appear in the configuration object or calculator inputs.
 */
export function getGhostPlan(
  configuration: Readonly<DroneConfiguration>,
  missionSelected = true,
): GhostPlanItem[] {
  return buildWorkshopCatalogue(configuration, missionSelected)
    .filter((category) => !category.readOnly
      && category.id !== 'future-modules'
      && category.status !== 'installed')
    .map((category) => {
      const preferred = category.options.find((option) => option.state === 'available')
        ?? category.options.find((option) => option.state === 'locked');
      const state = category.status === 'available' ? 'available' : 'locked';
      return {
        componentId: category.id,
        label: category.name,
        state,
        selectable: state === 'available' && Boolean(preferred?.selectable),
        missing: preferred?.missing ?? [],
        reason: category.reason ?? preferred?.reason,
      };
    });
}

export interface CatalogueRenderHandlers {
  onSelectCategory(categoryId: string): void;
  onHoverCategory?(categoryId?: string): void;
  onBackToCatalogue(): void;
  onInstall(categoryId: string, optionId: string): void;
  onRemove(categoryId: string): void;
  onClose(): void;
}

function statusLabel(state: ComponentState): string {
  switch (state) {
    case 'installed': return 'Installed';
    case 'available': return 'Available';
    case 'locked': return 'Locked';
    default: return 'Unavailable';
  }
}

function specList(specs: readonly SpecRow[]): string {
  return specs.map((row) => `<dt>${row.label}</dt><dd>${row.value}</dd>`).join('');
}

export function renderContextualCatalogue(
  container: HTMLElement,
  categories: readonly CatalogueCategory[],
  selectedCategoryId: string | undefined,
  handlers: CatalogueRenderHandlers,
): void {
  const selected = selectedCategoryId
    ? categories.find((category) => category.id === selectedCategoryId)
    : undefined;
  container.replaceChildren();
  const header = document.createElement('div');
  header.className = 'catalogue-header';
  const heading = document.createElement('div');
  heading.innerHTML = `<span class="eyebrow">Component catalogue</span><h2>${
    selected ? selected.name : 'Select a component'
  }</h2>`;
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'catalogue-close';
  close.setAttribute('aria-label', 'Close component catalogue');
  close.textContent = '×';
  close.addEventListener('click', handlers.onClose);
  header.append(heading, close);
  container.append(header);

  if (selected) {
    const back = document.createElement('button');
    back.type = 'button';
    back.className = 'catalogue-back';
    back.textContent = '← All components';
    back.addEventListener('click', handlers.onBackToCatalogue);
    container.append(back);

    const detail = document.createElement('div');
    detail.className = 'catalogue-detail';
    const status = document.createElement('div');
    status.className = `catalogue-status is-${selected.status}`;
    status.textContent = selected.installedName
      ? `${statusLabel(selected.status)}: ${selected.installedName}`
      : statusLabel(selected.status);
    detail.append(status);
    if (selected.reason) {
      const note = document.createElement('p');
      note.className = 'catalogue-note';
      note.textContent = selected.reason;
      detail.append(note);
    }
    if (selected.installedId && !selected.readOnly) {
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'catalogue-button catalogue-button--danger';
      remove.textContent = selected.kind === 'rotor'
        ? 'Reset rotor configuration'
        : `Remove ${selected.installedName ?? selected.name}`;
      remove.addEventListener('click', () => handlers.onRemove(selected.id));
      detail.append(remove);
    }
    container.append(detail);

    const list = document.createElement('div');
    list.className = 'catalogue-options';
    for (const option of selected.options) {
      const card = document.createElement('article');
      card.className = `catalogue-option is-${option.state}`;
      const title = document.createElement('h3');
      title.textContent = option.name;
      const badge = document.createElement('span');
      badge.className = `catalogue-badge is-${option.state}`;
      badge.textContent = statusLabel(option.state);
      const quantity = document.createElement('p');
      quantity.className = 'catalogue-quantity';
      quantity.textContent = `Required quantity: ${option.quantity}`;
      const specs = document.createElement('dl');
      specs.className = 'catalogue-specs';
      specs.innerHTML = specList(option.specs);
      card.append(title, badge, quantity);
      if (option.compatibilityPreview) {
        const preview = option.compatibilityPreview;
        const compatibilityBadge = document.createElement('span');
        compatibilityBadge.className = `catalogue-compatibility-badge is-${preview.state}`;
        compatibilityBadge.dataset.compatibility = preview.state;
        compatibilityBadge.setAttribute('role', 'status');
        compatibilityBadge.setAttribute(
          'aria-label',
          `${preview.kind === 'battery' ? 'Battery' : 'ESC'} compatibility: ${preview.label} (educational catalogue model)`,
        );
        compatibilityBadge.title = preview.explanation;
        const icon = document.createElement('span');
        icon.className = 'catalogue-compatibility-icon';
        icon.setAttribute('aria-hidden', 'true');
        icon.textContent = preview.icon;
        const label = document.createElement('span');
        label.textContent = preview.label;
        compatibilityBadge.append(icon, label);
        card.dataset.compatibility = preview.state;
        card.append(compatibilityBadge);
      }
      if (option.specs.length > 0) card.append(specs);
      const comparison = option.batteryComparison
        ?? (option.compatibilityPreview?.kind === 'battery'
          ? option.compatibilityPreview.comparison
          : undefined);
      if (comparison && comparison.deltas.length > 0) {
        const section = document.createElement('div');
        section.className = 'catalogue-battery-comparison';
        const heading = document.createElement('h4');
        heading.textContent = 'Compared to installed battery';
        section.append(heading);
        for (const delta of comparison.deltas) {
          const row = document.createElement('div');
          row.className = `catalogue-battery-delta is-${delta.tone}`;
          row.dataset.delta = delta.key;
          row.dataset.tone = delta.tone;
          const deltaLabel = document.createElement('span');
          deltaLabel.textContent = delta.label;
          const deltaValue = document.createElement('span');
          deltaValue.className = 'catalogue-battery-delta-value';
          deltaValue.textContent = delta.formatted;
          row.append(deltaLabel, deltaValue);
          section.append(row);
        }
        card.append(section);
      }
      if (option.electronicsImpact
        && option.electronicsImpact.action !== 'unavailable'
        && (option.electronicsImpact.deltas.length > 0
          || option.electronicsImpact.componentChanges.length > 0)) {
        const impact = option.electronicsImpact;
        const section = document.createElement('div');
        section.className = 'catalogue-battery-comparison catalogue-electronics-impact';
        section.dataset.impactAction = impact.action;
        const heading = document.createElement('h4');
        heading.textContent = impact.action === 'remove'
          ? 'Impact preview: removing component'
          : 'Impact preview: adding component';
        section.append(heading);
        const note = document.createElement('p');
        note.className = 'catalogue-electronics-impact-note';
        note.textContent = impact.explanation;
        section.append(note);
        for (const delta of impact.deltas) {
          const row = document.createElement('div');
          row.className = `catalogue-battery-delta is-${delta.tone}`;
          row.dataset.delta = delta.key;
          row.dataset.tone = delta.tone;
          const deltaLabel = document.createElement('span');
          deltaLabel.textContent = delta.label;
          const deltaValue = document.createElement('span');
          deltaValue.className = 'catalogue-battery-delta-value';
          deltaValue.textContent = delta.formatted;
          row.append(deltaLabel, deltaValue);
          section.append(row);
        }
        card.append(section);
      }
      if (option.reason) {
        const reason = document.createElement('p');
        reason.className = 'catalogue-note';
        reason.textContent = option.reason;
        card.append(reason);
      }
      if (option.missing.length > 0) {
        const missing = document.createElement('p');
        missing.className = 'catalogue-missing';
        missing.textContent = `Missing prerequisites: ${option.missing.map((item) => item.label).join(', ')}`;
        card.append(missing);
      }
      if (!selected.readOnly) {
        const action = document.createElement('button');
        action.type = 'button';
        action.className = 'catalogue-button';
        action.disabled = !option.selectable;
        if (option.installed) {
          action.textContent = 'Installed';
        } else if (!option.selectable) {
          action.textContent = option.state === 'unavailable' ? 'Unavailable' : 'Locked';
        } else {
          action.textContent = selected.installedId ? `Replace with ${option.name}` : `Install ${option.name}`;
        }
        if (option.reason) action.title = option.reason;
        action.addEventListener('click', () => {
          if (option.selectable) handlers.onInstall(selected.id, option.id);
        });
        card.append(action);
      }
      list.append(card);
    }
    container.append(list);
    return;
  }

  const intro = document.createElement('p');
  intro.className = 'catalogue-note';
  intro.textContent = 'Choose a component to inspect specifications, compatibility and installation controls.';
  container.append(intro);
  const grid = document.createElement('div');
  grid.className = 'catalogue-category-list';
  for (const category of categories) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `catalogue-category is-${category.status}`;
    button.dataset.category = category.id;
    const label = document.createElement('span');
    label.textContent = category.name;
    const badge = document.createElement('small');
    badge.className = `catalogue-badge is-${category.status}`;
    badge.textContent = category.installedName
      ? category.installedName
      : statusLabel(category.status);
    button.append(label, badge);
    button.addEventListener('click', () => handlers.onSelectCategory(category.id));
    button.addEventListener('pointerenter', () => handlers.onHoverCategory?.(category.id));
    button.addEventListener('pointerleave', () => handlers.onHoverCategory?.(undefined));
    button.addEventListener('focus', () => handlers.onHoverCategory?.(category.id));
    button.addEventListener('blur', () => handlers.onHoverCategory?.(undefined));
    grid.append(button);
  }
  container.append(grid);
}
