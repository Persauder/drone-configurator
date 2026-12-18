import {
  calculateMassBreakdown,
  type MassBreakdown,
  type MassBreakdownCategory,
  type MassBreakdownItem,
  type MassBreakdownOptions,
} from '../configurator/massBreakdown';
import {
  evaluateBatteryCompatibility,
  getBatteryDisplayValues,
  type BatteryCompatibilityEvaluation,
} from '../configurator/batteryCompatibility';
import { BATTERY_RESERVE_RATIO } from '../configurator/calculator';
import {
  calculateElectronicsAccounting,
  type ElectronicsAccounting,
  type ElectronicsComponentAccounting,
} from '../configurator/electronicsAccounting';
import type { DroneConfiguration } from '../configurator/types';

export type MassBreakdownRowStatus =
  | 'complete'
  | 'estimated'
  | 'incomplete'
  | 'unavailable'
  | 'not-selected';

export interface MassBreakdownDisplayRow {
  readonly id: string;
  readonly label: string;
  readonly valueText: string;
  readonly estimated: boolean;
  readonly status: MassBreakdownRowStatus;
  readonly kind: 'category' | 'item';
  readonly title: string;
  readonly missing: readonly string[];
  readonly powerText?: string;
  readonly powerEstimated?: boolean;
}

export interface MassBreakdownDisplayTotal {
  readonly label: 'Total mass';
  readonly valueText: string;
  readonly estimated: boolean;
  readonly status: MassBreakdownRowStatus;
  readonly title: string;
  readonly missing: readonly string[];
}

export interface MassBreakdownBatteryInfo {
  readonly batteryId: string;
  readonly batteryName: string;
  readonly batteryEnergyWh?: number;
  readonly usableBatteryEnergyWh?: number;
  readonly batteryMassContributionKg?: number;
  readonly batteryMassSharePercent?: number;
  readonly rows: readonly MassBreakdownDisplayRow[];
}

export interface MassBreakdownElectronicsInfo {
  readonly count: number;
  readonly knownMassSubtotalKg: number;
  readonly completeMassKg?: number;
  readonly massComplete: boolean;
  readonly knownPowerSubtotalW: number;
  readonly completePowerW?: number;
  readonly powerComplete: boolean;
  readonly electronicsMassSharePercent?: number;
  readonly missingMass: readonly string[];
  readonly missingPower: readonly string[];
  readonly missingVoltage: readonly string[];
  readonly estimatedMass: boolean;
  readonly estimatedPower: boolean;
  readonly components: readonly ElectronicsComponentAccounting[];
  readonly rows: readonly MassBreakdownDisplayRow[];
  readonly accounting: ElectronicsAccounting;
}

export interface MassBreakdownViewModel {
  readonly title: 'Mass breakdown';
  readonly rows: readonly MassBreakdownDisplayRow[];
  readonly total: MassBreakdownDisplayTotal;
  readonly batteryInfo?: MassBreakdownBatteryInfo;
  readonly electronicsInfo?: MassBreakdownElectronicsInfo;
  readonly hasSelection: boolean;
  readonly breakdown: MassBreakdown;
}

function roundForDisplay(value: number): number {
  return Number(value.toFixed(3));
}

export function formatMassBreakdownKg(value: number, estimated = false): string {
  const text = `${roundForDisplay(value)} kg`;
  return estimated ? `~${text}` : text;
}

function quantitySuffix(quantity: number | undefined): string {
  return quantity !== undefined && quantity > 1 ? ` \u00d7 ${quantity}` : '';
}

function formatItemValue(item: MassBreakdownItem): string {
  if (item.totalMassKg === undefined) return 'Unavailable';
  return formatMassBreakdownKg(item.totalMassKg, item.estimated);
}

function formatCategoryValue(category: MassBreakdownCategory): string {
  if (category.complete && category.totalMassKg !== undefined) {
    return formatMassBreakdownKg(category.totalMassKg, category.estimated);
  }
  if (category.knownSubtotalKg !== undefined) {
    return `${formatMassBreakdownKg(category.knownSubtotalKg, category.estimated)} known subtotal`;
  }
  return 'Unavailable';
}

function itemTitle(item: MassBreakdownItem): string {
  const parts: string[] = [];
  if (item.estimated) parts.push('Project estimate (approximate); not a manufacturer-verified specification.');
  if (item.status === 'unknown') {
    parts.push(item.missingReason ? `Unavailable: ${item.missingReason}.` : 'Mass unavailable.');
  }
  if (item.note) parts.push(item.note);
  return parts.join(' ');
}

function categoryTitle(category: MassBreakdownCategory): string {
  const parts: string[] = [];
  if (category.estimated) parts.push('Includes approximate project estimates; not manufacturer-verified specifications.');
  if (!category.complete && category.missing.length > 0) {
    parts.push(`Incomplete or unavailable: ${category.missing.join('; ')}`);
  }
  return parts.join(' ');
}

function itemRows(
  items: readonly MassBreakdownItem[],
): MassBreakdownDisplayRow[] {
  return items.map((item) => ({
    id: item.id,
    label: `${item.name}${quantitySuffix(item.quantity)}`,
    valueText: formatItemValue(item),
    estimated: item.estimated,
    status: item.totalMassKg === undefined
      ? 'unavailable'
      : item.estimated ? 'estimated' : 'complete',
    kind: 'item',
    title: itemTitle(item),
    missing: item.totalMassKg === undefined
      ? [item.missingReason ?? item.name]
      : [],
  }));
}

function buildBatteryInfo(
  configuration: Readonly<DroneConfiguration>,
  options?: MassBreakdownOptions,
): MassBreakdownBatteryInfo | undefined {
  const battery = configuration.battery;
  if (!battery) return undefined;
  const evaluation: BatteryCompatibilityEvaluation = evaluateBatteryCompatibility(
    configuration,
    battery,
    options,
  );
  const display = getBatteryDisplayValues(evaluation);
  const reservePercent = (BATTERY_RESERVE_RATIO * 100).toFixed(0);
  const makeRow = (
    id: string,
    label: string,
    valueText: string,
    available: boolean,
    title: string,
  ): MassBreakdownDisplayRow => ({
    id,
    label,
    valueText,
    estimated: false,
    status: available ? 'complete' : 'unavailable',
    kind: 'item',
    title,
    missing: available ? [] : [label],
  });
  const rows: MassBreakdownDisplayRow[] = [
    makeRow(
      'battery:energy',
      'Battery energy',
      display.totalEnergy,
      evaluation.batteryEnergyWh !== undefined,
      'Nominal catalogue battery energy (voltage x capacity); catalogue model value, not manufacturer-certified.',
    ),
    makeRow(
      'battery:usable-energy',
      'Usable battery energy',
      display.usableEnergy,
      evaluation.usableBatteryEnergyWh !== undefined,
      `Usable energy after the existing ${reservePercent}% battery reserve.`,
    ),
    makeRow(
      'battery:mass-contribution',
      'Battery mass contribution',
      display.batteryMassContribution,
      evaluation.batteryMassContributionKg !== undefined,
      'Battery catalogue mass counted once (current supported quantity: 1).',
    ),
    makeRow(
      'battery:mass-share',
      'Battery mass share',
      display.batteryMassShare,
      evaluation.batteryMassSharePercent !== undefined,
      evaluation.batteryMassSharePercent === undefined
        ? 'Unavailable because the battery mass or complete total mass subtotal is unavailable.'
        : 'Share of complete total drone mass; unavailable when mass accounting is incomplete.',
    ),
  ];
  return Object.freeze({
    batteryId: battery.id,
    batteryName: battery.name,
    ...(evaluation.batteryEnergyWh !== undefined
      ? { batteryEnergyWh: evaluation.batteryEnergyWh }
      : {}),
    ...(evaluation.usableBatteryEnergyWh !== undefined
      ? { usableBatteryEnergyWh: evaluation.usableBatteryEnergyWh }
      : {}),
    ...(evaluation.batteryMassContributionKg !== undefined
      ? { batteryMassContributionKg: evaluation.batteryMassContributionKg }
      : {}),
    ...(evaluation.batteryMassSharePercent !== undefined
      ? { batteryMassSharePercent: evaluation.batteryMassSharePercent }
      : {}),
    rows: Object.freeze(rows),
  });
}


function formatPowerW(value: number, estimated = false): string {
  const rounded = Number(value.toFixed(3));
  return `${estimated ? '~' : ''}${rounded} W`;
}

function buildElectronicsInfo(
  configuration: Readonly<DroneConfiguration>,
  options?: MassBreakdownOptions,
): MassBreakdownElectronicsInfo | undefined {
  if (!configuration.electronics || configuration.electronics.length === 0) return undefined;
  const accounting = calculateElectronicsAccounting(configuration, options);
  const rows: MassBreakdownDisplayRow[] = [];
  for (const component of accounting.components) {
    const massText = component.massKg !== undefined
      ? formatMassBreakdownKg(component.massKg, component.massEstimated)
      : 'Unavailable';
    const powerText = component.averagePowerW !== undefined
      ? formatPowerW(component.averagePowerW, component.powerEstimated)
      : 'Unavailable';
    const missing = [
      ...(component.missingMass ? [`${component.name} mass`] : []),
      ...(component.missingPower ? [`${component.name} power`] : []),
    ];
    rows.push({
      id: `electronics:${component.id}`,
      label: component.name,
      valueText: massText,
      estimated: component.massEstimated,
      status: component.missingMass
        ? 'unavailable'
        : component.missingPower
          ? 'incomplete'
          : component.massEstimated || component.powerEstimated ? 'estimated' : 'complete',
      kind: 'item',
      title: [
        component.massEstimated || component.powerEstimated
          ? 'Includes project estimate values; not manufacturer-verified.'
          : '',
        missing.length > 0 ? `Unavailable: ${missing.join('; ')}.` : '',
        component.note ?? '',
      ].filter(Boolean).join(' '),
      missing,
      powerText,
      powerEstimated: component.powerEstimated,
    });
  }
  const totalMassText = accounting.massComplete && accounting.completeMassKg !== undefined
    ? formatMassBreakdownKg(accounting.completeMassKg, accounting.estimatedMass)
    : `${formatMassBreakdownKg(accounting.knownMassSubtotalKg, accounting.estimatedMass)} known subtotal (incomplete)`;
  const totalPowerText = accounting.powerComplete && accounting.completePowerW !== undefined
    ? formatPowerW(accounting.completePowerW, accounting.estimatedPower)
    : `${formatPowerW(accounting.knownPowerSubtotalW, accounting.estimatedPower)} known subtotal (incomplete)`;
  const missingMassText = accounting.missingMass.length > 0
    ? `Missing mass: ${accounting.missingMass.join(', ')}.`
    : '';
  const missingPowerText = accounting.missingPower.length > 0
    ? `Missing power: ${accounting.missingPower.join(', ')}.`
    : '';
  rows.push({
    id: 'electronics:summary-mass',
    label: 'Total electronics mass',
    valueText: totalMassText,
    estimated: accounting.estimatedMass,
    status: accounting.massComplete
      ? accounting.estimatedMass ? 'estimated' : 'complete'
      : 'incomplete',
    kind: 'category',
    title: [missingMassText, accounting.massComplete ? '' : 'Known subtotal excludes missing component mass.']
      .filter(Boolean).join(' '),
    missing: accounting.missingMass,
  });
  rows.push({
    id: 'electronics:summary-power',
    label: 'Total electronics power',
    valueText: totalPowerText,
    estimated: accounting.estimatedPower,
    status: accounting.powerComplete
      ? accounting.estimatedPower ? 'estimated' : 'complete'
      : 'incomplete',
    kind: 'category',
    title: [missingPowerText, accounting.powerComplete ? '' : 'Known subtotal excludes missing component power.']
      .filter(Boolean).join(' '),
    missing: accounting.missingPower,
  });
  rows.push({
    id: 'electronics:summary-share',
    label: 'Electronics mass share',
    valueText: accounting.electronicsMassSharePercent !== undefined
      ? `${accounting.electronicsMassSharePercent.toFixed(1)}%`
      : 'Unavailable',
    estimated: false,
    status: accounting.electronicsMassSharePercent !== undefined ? 'complete' : 'unavailable',
    kind: 'category',
    title: accounting.electronicsMassSharePercent !== undefined
      ? 'Share of complete total drone mass.'
      : 'Unavailable until electronics mass and complete total mass subtotal are available.',
    missing: accounting.electronicsMassSharePercent !== undefined ? [] : ['complete mass subtotal'],
  });
  return Object.freeze({
    count: accounting.count,
    knownMassSubtotalKg: accounting.knownMassSubtotalKg,
    ...(accounting.completeMassKg !== undefined ? { completeMassKg: accounting.completeMassKg } : {}),
    massComplete: accounting.massComplete,
    knownPowerSubtotalW: accounting.knownPowerSubtotalW,
    ...(accounting.completePowerW !== undefined ? { completePowerW: accounting.completePowerW } : {}),
    powerComplete: accounting.powerComplete,
    ...(accounting.electronicsMassSharePercent !== undefined
      ? { electronicsMassSharePercent: accounting.electronicsMassSharePercent }
      : {}),
    missingMass: accounting.missingMass,
    missingPower: accounting.missingPower,
    missingVoltage: accounting.missingVoltage,
    estimatedMass: accounting.estimatedMass,
    estimatedPower: accounting.estimatedPower,
    components: accounting.components,
    rows: Object.freeze(rows),
    accounting,
  });
}

/**
 * Pure display model for the compact expandable mass breakdown. Unknown mass
 * is rendered as "Unavailable" (never fabricated zero); estimate values carry
 * an approximate "~" indicator. Frame structure exposes its own component rows.
 */
export function buildMassBreakdownViewModel(
  configuration: Readonly<DroneConfiguration>,
  options?: MassBreakdownOptions,
): MassBreakdownViewModel {
  const breakdown = calculateMassBreakdown(configuration, options);
  const rows: MassBreakdownDisplayRow[] = [];
  const selectedCategories = breakdown.categories.filter((category) => category.selected);

  const electronicsInfo = buildElectronicsInfo(configuration, options);
  for (const category of selectedCategories) {
    const singleItem = category.items.length === 1 ? category.items[0] : undefined;
    const suffix = singleItem ? quantitySuffix(singleItem.quantity) : '';
    rows.push({
      id: `category:${category.id}`,
      label: `${category.label}${suffix}`,
      valueText: formatCategoryValue(category),
      estimated: category.estimated,
      status: category.status,
      kind: 'category',
      title: categoryTitle(category),
      missing: category.missing,
    });
    if (category.id === 'electronics' && electronicsInfo) {
      rows.push(...electronicsInfo.rows);
    } else if (category.id === 'frameStructure' || category.items.length > 1) {
      rows.push(...itemRows(category.items));
    }
  }

  const total = breakdown.total;
  const totalValue = total.complete && total.totalMassKg !== undefined
    ? formatMassBreakdownKg(total.totalMassKg, total.estimated)
    : total.knownSubtotalKg !== undefined
      ? `${formatMassBreakdownKg(total.knownSubtotalKg, total.estimated)} known subtotal`
      : 'Unavailable';
  const totalTitleParts: string[] = [];
  if (total.estimated) {
    totalTitleParts.push('Total includes approximate project estimates; not a manufacturer-verified specification.');
  }
  if (!total.complete && total.missing.length > 0) {
    totalTitleParts.push(`Incomplete or unavailable: ${total.missing.join('; ')}`);
  }
  const batteryInfo = buildBatteryInfo(configuration, options);
  return Object.freeze({
    title: 'Mass breakdown',
    rows: Object.freeze(rows),
    total: Object.freeze({
      label: 'Total mass',
      valueText: totalValue,
      estimated: total.estimated,
      status: total.status,
      title: totalTitleParts.join(' '),
      missing: total.missing,
    }),
    ...(batteryInfo ? { batteryInfo } : {}),
    ...(electronicsInfo ? { electronicsInfo } : {}),
    hasSelection: selectedCategories.length > 0,
    breakdown,
  });
}

function createRowElement(
  row: MassBreakdownDisplayRow,
  extraClass?: string,
): HTMLElement {
  const element = document.createElement('div');
  element.className = [
    'mass-breakdown-row',
    row.kind === 'item' ? 'is-item' : 'is-category',
    row.estimated ? 'is-estimated' : '',
    row.status === 'unavailable' || row.status === 'incomplete' ? 'is-unavailable' : '',
    extraClass ?? '',
  ].filter(Boolean).join(' ');
  element.dataset.massRow = row.id;
  element.dataset.status = row.status;
  if (row.estimated) element.dataset.estimated = 'true';
  if (row.title) element.title = row.title;

  const label = document.createElement('span');
  label.className = 'mass-breakdown-label';
  label.textContent = row.label;
  const value = document.createElement('span');
  value.className = 'mass-breakdown-value';
  value.textContent = row.valueText;
  if (row.powerText) {
    const values = document.createElement('span');
    values.className = 'mass-breakdown-values';
    value.classList.add('mass-breakdown-mass-value');
    const power = document.createElement('span');
    power.className = `mass-breakdown-power${row.powerEstimated ? ' is-estimated' : ''}`;
    power.textContent = row.powerText;
    element.dataset.hasPower = 'true';
    values.append(value, power);
    element.append(label, values);
  } else {
    element.append(label, value);
  }
  return element;
}

export function renderMassBreakdownContent(
  host: HTMLElement,
  configuration: Readonly<DroneConfiguration>,
  options?: MassBreakdownOptions,
): void {
  const view = buildMassBreakdownViewModel(configuration, options);
  const fragment = document.createDocumentFragment();
  if (view.rows.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'mass-breakdown-empty';
    empty.textContent = 'Select components to see the mass breakdown.';
    fragment.append(empty);
  } else {
    let index = 0;
    while (index < view.rows.length) {
      const row = view.rows[index];
      if (row.id === 'category:electronics' && view.electronicsInfo) {
        fragment.append(createRowElement(row));
        const details = document.createElement('details');
        details.className = 'mass-breakdown-electronics-details';
        const summary = document.createElement('summary');
        summary.textContent = 'Electronic components';
        details.append(summary);
        let next = index + 1;
        while (next < view.rows.length && view.rows[next].id.startsWith('electronics:')) {
          details.append(createRowElement(view.rows[next]));
          next += 1;
        }
        fragment.append(details);
        index = next;
        continue;
      }
      fragment.append(createRowElement(row));
      index += 1;
    }
  }
  fragment.append(createRowElement({
    id: 'total',
    label: view.total.label,
    valueText: view.total.valueText,
    estimated: view.total.estimated,
    status: view.total.status,
    kind: 'category',
    title: view.total.title,
    missing: view.total.missing,
  }, 'mass-breakdown-total'));
  if (view.batteryInfo) {
    const heading = document.createElement('div');
    heading.className = 'mass-breakdown-subheading';
    heading.textContent = `Battery: ${view.batteryInfo.batteryName}`;
    fragment.append(heading);
    for (const row of view.batteryInfo.rows) {
      fragment.append(createRowElement(row, 'mass-breakdown-battery-row'));
    }
  }
  host.replaceChildren(fragment);
}
