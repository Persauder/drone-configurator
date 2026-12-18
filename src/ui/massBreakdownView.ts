import {
  calculateMassBreakdown,
  type MassBreakdown,
  type MassBreakdownCategory,
  type MassBreakdownItem,
  type MassBreakdownOptions,
} from '../configurator/massBreakdown';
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

export interface MassBreakdownViewModel {
  readonly title: 'Mass breakdown';
  readonly rows: readonly MassBreakdownDisplayRow[];
  readonly total: MassBreakdownDisplayTotal;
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
  host.replaceChildren(fragment);
}
