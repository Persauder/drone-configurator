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

export interface MassBreakdownViewModel {
  readonly title: 'Mass breakdown';
  readonly rows: readonly MassBreakdownDisplayRow[];
  readonly total: MassBreakdownDisplayTotal;
  readonly batteryInfo?: MassBreakdownBatteryInfo;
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
    if (category.id === 'frameStructure' || category.items.length > 1) {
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
  element.append(label, value);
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
    for (const row of view.rows) fragment.append(createRowElement(row));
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
