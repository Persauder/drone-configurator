import { resolvePropellerGuard } from '../data/propellerGuards';
import type { DroneConfiguration } from './types';
import type { FrameLayoutProfileOptions } from './frameLayoutProfiles';
import { resolvePropulsionProfile } from './propulsionArchitecture';
import {
  resolveFrameStructuralMassBreakdown,
  type FrameStructuralMassBreakdown,
  type FrameStructuralMassResolutionOptions,
  type StructuralMassScope,
} from './frameMass';
import {
  resolveSpecificationMetadata,
  type SpecificationMetadata,
  type SpecificationSourceType,
} from './specificationProvenance';

export type MassBreakdownCategoryId =
  | 'frameStructure'
  | 'motors'
  | 'propellers'
  | 'guards'
  | 'esc'
  | 'battery'
  | 'electronics'
  | 'agriculturalModule'
  | 'liquidPayload';

export type MassBreakdownItemStatus = 'known' | 'estimated' | 'unknown';

export interface MassBreakdownItem {
  readonly id: string;
  readonly name: string;
  readonly quantity?: number;
  readonly unitMassKg?: number;
  readonly totalMassKg?: number;
  readonly estimated: boolean;
  readonly status: MassBreakdownItemStatus;
  readonly includedInTotal: boolean;
  readonly scope?: StructuralMassScope;
  readonly accountingClass?: FrameStructuralMassBreakdown['includedEntries'][number]['accountingClass'];
  readonly provenance?: SpecificationMetadata;
  readonly inclusionReason?: string;
  readonly exclusionReason?: string;
  readonly missingReason?: string;
  readonly note?: string;
}

export type MassBreakdownCategoryStatus =
  | 'complete'
  | 'estimated'
  | 'incomplete'
  | 'unavailable'
  | 'not-selected';

export interface MassBreakdownCategory {
  readonly id: MassBreakdownCategoryId;
  readonly label: string;
  readonly selected: boolean;
  readonly items: readonly MassBreakdownItem[];
  /** Sum of the category's known numeric item totals; omitted when no item mass is known. */
  readonly knownSubtotalKg?: number;
  /** Numeric category total only when every selected item in the category is known. */
  readonly totalMassKg?: number;
  readonly complete: boolean;
  readonly estimated: boolean;
  readonly missing: readonly string[];
  readonly status: MassBreakdownCategoryStatus;
}

export interface MassBreakdownTotal {
  readonly label: 'Total mass';
  /** Sum of known item masses (matches calculator known subtotal for standard configurations). */
  readonly knownSubtotalKg?: number;
  /** Defined only when the entire selected configuration has complete known mass. */
  readonly totalMassKg?: number;
  readonly complete: boolean;
  readonly estimated: boolean;
  readonly missing: readonly string[];
  readonly status: 'complete' | 'estimated' | 'incomplete' | 'unavailable';
}

export interface MassBreakdown {
  readonly categories: readonly MassBreakdownCategory[];
  readonly frameStructure?: FrameStructuralMassBreakdown;
  readonly total: MassBreakdownTotal;
}

export interface MassBreakdownOptions extends FrameStructuralMassResolutionOptions {
  // Keeps the existing frame layout/profile options available for synthetic fixtures.
}

export const MASS_BREAKDOWN_CATEGORY_LABELS: Readonly<Record<MassBreakdownCategoryId, string>> =
  Object.freeze({
    frameStructure: 'Frame structure',
    motors: 'Motors',
    propellers: 'Propellers',
    guards: 'Guards',
    esc: 'ESC',
    battery: 'Battery',
    electronics: 'Electronics',
    agriculturalModule: 'Agricultural module',
    liquidPayload: 'Liquid / Payload',
  });

const roundMass = (value: number): number => Number(value.toFixed(9));

function optionalMass(value: number | undefined): number | undefined {
  return value !== undefined && Number.isFinite(value) && value >= 0 ? value : undefined;
}

function metadataFor(
  category: 'motor' | 'propeller' | 'propellerGuard' | 'esc' | 'battery' | 'electronics' | 'agriculturalModule',
  componentId: string,
  field: string,
): SpecificationMetadata | undefined {
  return resolveSpecificationMetadata(category, componentId, field);
}

function uniqueStrings(values: readonly string[]): readonly string[] {
  return Object.freeze([...new Set(values)]);
}

function metadataFromStructuralEntry(entry: FrameStructuralMassBreakdown['entries'][number]): SpecificationMetadata {
  return Object.freeze({
    sourceType: entry.sourceType,
    sourceReference: entry.sourceReference,
    estimated: entry.estimated,
    verificationStatus: entry.verificationStatus,
    note: entry.note,
    unit: 'kg',
  });
}

function finalizeCategory(
  id: MassBreakdownCategoryId,
  selected: boolean,
  items: readonly MassBreakdownItem[],
  extraMissing: readonly string[] = [],
): MassBreakdownCategory {
  const label = MASS_BREAKDOWN_CATEGORY_LABELS[id];
  const missing = uniqueStrings([
    ...extraMissing,
    ...items
      .filter((item) => item.totalMassKg === undefined)
      .map((item) => item.missingReason ?? item.name),
  ]);
  const knownItems = items.filter((item) => item.totalMassKg !== undefined);
  const knownSubtotalKg = selected && knownItems.length > 0
    ? roundMass(knownItems.reduce((sum, item) => sum + (item.totalMassKg ?? 0), 0))
    : undefined;
  const complete = selected && items.every((item) => item.totalMassKg !== undefined) && missing.length === 0;
  const estimated = selected && items.some((item) =>
    item.totalMassKg !== undefined && item.estimated);
  const totalMassKg = complete && knownSubtotalKg !== undefined ? knownSubtotalKg : undefined;
  let status: MassBreakdownCategoryStatus;
  if (!selected) status = 'not-selected';
  else if (complete) status = estimated ? 'estimated' : 'complete';
  else if (knownSubtotalKg !== undefined) status = 'incomplete';
  else status = 'unavailable';
  return Object.freeze({
    id,
    label,
    selected,
    items: Object.freeze([...items]),
    ...(knownSubtotalKg !== undefined ? { knownSubtotalKg } : {}),
    ...(totalMassKg !== undefined ? { totalMassKg } : {}),
    complete,
    estimated,
    missing,
    status,
  });
}

function frameStructureCategory(breakdown: FrameStructuralMassBreakdown | undefined): MassBreakdownCategory {
  if (!breakdown) {
    return finalizeCategory('frameStructure', false, []);
  }
  const items: MassBreakdownItem[] = breakdown.includedEntries.map((entry) => {
    const totalMassKg = entry.totalMassKg;
    const missingReason = totalMassKg === undefined
      ? `${entry.name} mass unavailable`
      : undefined;
    return Object.freeze({
      id: entry.id,
      name: entry.name,
      quantity: entry.quantity,
      ...(entry.unitMassKg !== undefined ? { unitMassKg: entry.unitMassKg } : {}),
      ...(totalMassKg !== undefined ? { totalMassKg } : {}),
      estimated: entry.estimated,
      status: totalMassKg === undefined ? 'unknown' : entry.estimated ? 'estimated' : 'known',
      includedInTotal: true,
      scope: entry.scope,
      accountingClass: entry.accountingClass,
      provenance: metadataFromStructuralEntry(entry),
      inclusionReason: entry.inclusionReason,
      ...(missingReason ? { missingReason } : {}),
      note: entry.note,
    });
  });
  const breakdownMissing = breakdown.complete
    ? []
    : (breakdown.missingReasons.length > 0
      ? breakdown.missingReasons
      : ['Frame structural mass is incomplete.']);
  const missing = uniqueStrings([
    ...items
      .filter((item) => item.totalMassKg === undefined)
      .map((item) => item.missingReason ?? item.name),
    ...breakdownMissing,
  ]);
  const knownSubtotalKg = breakdown.knownSubtotalKg;
  const itemsComplete = items.every((item) => item.totalMassKg !== undefined);
  const complete = breakdown.complete && itemsComplete && breakdownMissing.length === 0;
  const estimated = breakdown.estimated || items.some((item) =>
    item.totalMassKg !== undefined && item.estimated);
  const totalMassKg = complete && knownSubtotalKg !== undefined ? knownSubtotalKg : undefined;
  let status: MassBreakdownCategoryStatus;
  if (complete) status = estimated ? 'estimated' : 'complete';
  else if (knownSubtotalKg !== undefined) status = 'incomplete';
  else status = 'unavailable';
  return Object.freeze({
    id: 'frameStructure',
    label: MASS_BREAKDOWN_CATEGORY_LABELS.frameStructure,
    selected: true,
    items: Object.freeze([...items]),
    ...(knownSubtotalKg !== undefined ? { knownSubtotalKg } : {}),
    ...(totalMassKg !== undefined ? { totalMassKg } : {}),
    complete,
    estimated,
    missing,
    status,
  });
}

export function calculateMassBreakdown(
  configuration: Readonly<DroneConfiguration>,
  options?: MassBreakdownOptions,
): MassBreakdown {
  const propulsionProfile = resolvePropulsionProfile(configuration, options);
  const armCount = propulsionProfile.armCount;
  const propellerCount = propulsionProfile.propellerCount;
  const frameBreakdown = resolveFrameStructuralMassBreakdown(configuration, options);
  const categories: MassBreakdownCategory[] = [];

  // Frame structure
  categories.push(frameStructureCategory(frameBreakdown));

  // Motors: one motor per physical arm/motor block; coaxial represented
  // rotors are never used as a mass multiplier. Coaxial motor mass itself is
  // intentionally unavailable and remains separate.
  if (configuration.motor) {
    const motor = configuration.motor;
    const quantity = propulsionProfile.motorBlockCount;
    const unitMassKg = optionalMass(motor.weightKg);
    const totalMassKg = unitMassKg !== undefined && quantity !== undefined
      ? roundMass(unitMassKg * quantity)
      : undefined;
    const metadata = metadataFor('motor', motor.id, 'weightKg');
    const missingReasons: string[] = [];
    if (unitMassKg === undefined) missingReasons.push('Motor');
    if (quantity === undefined) missingReasons.push('Motor count');
    const estimated = metadata?.estimated === true;
    const item: MassBreakdownItem = Object.freeze({
      id: `motor:${motor.id}`,
      name: motor.name,
      ...(quantity !== undefined ? { quantity } : {}),
      ...(unitMassKg !== undefined ? { unitMassKg } : {}),
      ...(totalMassKg !== undefined ? { totalMassKg } : {}),
      estimated,
      status: totalMassKg === undefined ? 'unknown' : estimated ? 'estimated' : 'known',
      includedInTotal: totalMassKg !== undefined,
      provenance: metadata,
      ...(totalMassKg === undefined
        ? {
          missingReason: unitMassKg === undefined ? 'Motor' : 'Motor count',
          note: motor.coaxial === true
            ? 'Coaxial motor-specific mass is intentionally unavailable until validated data exists; no two-standard-motor substitution is made.'
            : metadata?.note,
        }
        : { note: metadata?.note }),
    });
    categories.push(finalizeCategory('motors', true, [item], missingReasons));
  } else {
    categories.push(finalizeCategory('motors', false, []));
  }

  // Propellers
  if (configuration.propeller) {
    const propeller = configuration.propeller;
    const unitMassKg = optionalMass(propeller.weightKg);
    const totalMassKg = unitMassKg !== undefined && propellerCount !== undefined
      ? roundMass(unitMassKg * propellerCount)
      : undefined;
    const metadata = metadataFor('propeller', propeller.id, 'weightKg');
    const estimated = propeller.estimated === true || metadata?.estimated === true;
    const missingReasons: string[] = [];
    if (unitMassKg === undefined) missingReasons.push('Propeller');
    if (propellerCount === undefined) missingReasons.push('Propeller quantity');
    const item: MassBreakdownItem = Object.freeze({
      id: `propeller:${propeller.id}`,
      name: propeller.name,
      ...(propellerCount !== undefined ? { quantity: propellerCount } : {}),
      ...(unitMassKg !== undefined ? { unitMassKg } : {}),
      ...(totalMassKg !== undefined ? { totalMassKg } : {}),
      estimated,
      status: totalMassKg === undefined ? 'unknown' : estimated ? 'estimated' : 'known',
      includedInTotal: totalMassKg !== undefined,
      provenance: metadata,
      ...(totalMassKg === undefined
        ? { missingReason: unitMassKg === undefined ? 'Propeller' : 'Propeller quantity' }
        : {}),
      note: metadata?.note,
    });
    categories.push(finalizeCategory('propellers', true, [item], missingReasons));
  } else {
    categories.push(finalizeCategory('propellers', false, []));
  }

  // Guards: only present for guarded propeller configurations; counted once per
  // represented propeller/rotor exactly like the calculator, separate from blades.
  if (configuration.propeller?.guardId) {
    const guardId = configuration.propeller.guardId;
    const guard = resolvePropellerGuard(guardId);
    if (guard) {
      const unitMassKg = optionalMass(guard.weightKg);
      const totalMassKg = unitMassKg !== undefined && propellerCount !== undefined
        ? roundMass(unitMassKg * propellerCount)
        : undefined;
      const metadata = metadataFor('propellerGuard', guard.id, 'weightKg');
      const estimated = metadata?.estimated === true;
      const missingReasons: string[] = [];
      if (unitMassKg === undefined) missingReasons.push('Propeller guard');
      if (propellerCount === undefined) missingReasons.push('Propeller guard quantity');
      const item: MassBreakdownItem = Object.freeze({
        id: `propellerGuard:${guard.id}`,
        name: guard.name,
        ...(propellerCount !== undefined ? { quantity: propellerCount } : {}),
        ...(unitMassKg !== undefined ? { unitMassKg } : {}),
        ...(totalMassKg !== undefined ? { totalMassKg } : {}),
        estimated,
        status: totalMassKg === undefined ? 'unknown' : estimated ? 'estimated' : 'known',
        includedInTotal: totalMassKg !== undefined,
        provenance: metadata,
        ...(totalMassKg === undefined
          ? { missingReason: unitMassKg === undefined ? 'Propeller guard' : 'Propeller guard quantity' }
          : {}),
        note: metadata?.note,
      });
      categories.push(finalizeCategory('guards', true, [item], missingReasons));
    } else {
      const item: MassBreakdownItem = Object.freeze({
        id: `propellerGuard:${guardId}`,
        name: 'Propeller guard',
        estimated: false,
        status: 'unknown',
        includedInTotal: false,
        missingReason: 'Propeller guard',
        note: 'Selected guarded propeller references an unknown guard model; no fabricated mass is added.',
      });
      categories.push(finalizeCategory('guards', true, [item], ['Propeller guard']));
    }
  } else {
    categories.push(finalizeCategory('guards', false, []));
  }

  // ESC: topology semantics preserved (4-in-1 once, individual per physical arm).
  if (configuration.esc) {
    const esc = configuration.esc;
    let quantity: number | undefined;
    if (esc.topology === '4in1') quantity = 1;
    else if (armCount !== undefined) quantity = armCount;
    const unitMassKg = optionalMass(esc.weightKg);
    const totalMassKg = unitMassKg !== undefined && quantity !== undefined
      ? roundMass(unitMassKg * quantity)
      : undefined;
    const metadata = metadataFor('esc', esc.id, 'weightKg');
    const estimated = metadata?.estimated === true;
    const missingReasons: string[] = [];
    if (unitMassKg === undefined) missingReasons.push('ESC');
    if (quantity === undefined) missingReasons.push('ESC quantity');
    const item: MassBreakdownItem = Object.freeze({
      id: `esc:${esc.id}`,
      name: esc.name,
      ...(quantity !== undefined ? { quantity } : {}),
      ...(unitMassKg !== undefined ? { unitMassKg } : {}),
      ...(totalMassKg !== undefined ? { totalMassKg } : {}),
      estimated,
      status: totalMassKg === undefined ? 'unknown' : estimated ? 'estimated' : 'known',
      includedInTotal: totalMassKg !== undefined,
      provenance: metadata,
      ...(totalMassKg === undefined
        ? { missingReason: unitMassKg === undefined ? 'ESC' : 'ESC quantity' }
        : {}),
      note: metadata?.note,
    });
    categories.push(finalizeCategory('esc', true, [item], missingReasons));
  } else {
    categories.push(finalizeCategory('esc', false, []));
  }

  // Battery
  if (configuration.battery) {
    const battery = configuration.battery;
    const unitMassKg = optionalMass(battery.weightKg);
    const totalMassKg = unitMassKg;
    const metadata = metadataFor('battery', battery.id, 'weightKg');
    const estimated = metadata?.estimated === true;
    const item: MassBreakdownItem = Object.freeze({
      id: `battery:${battery.id}`,
      name: battery.name,
      quantity: 1,
      ...(unitMassKg !== undefined ? { unitMassKg } : {}),
      ...(totalMassKg !== undefined ? { totalMassKg } : {}),
      estimated,
      status: totalMassKg === undefined ? 'unknown' : estimated ? 'estimated' : 'known',
      includedInTotal: totalMassKg !== undefined,
      provenance: metadata,
      ...(totalMassKg === undefined ? { missingReason: 'Battery' } : {}),
      note: metadata?.note,
    });
    categories.push(finalizeCategory('battery', true, [item], totalMassKg === undefined ? ['Battery'] : []));
  } else {
    categories.push(finalizeCategory('battery', false, []));
  }

  // Electronics: each installed component counted once, including required
  // electronics; missing specifications remain unknown and are not shown as zero.
  const electronics = configuration.electronics ?? [];
  if (electronics.length > 0) {
    const items: MassBreakdownItem[] = electronics.map((component) => {
      const unitMassKg = optionalMass(component.weightKg);
      const totalMassKg = unitMassKg;
      const metadata = metadataFor('electronics', component.id, 'weightKg');
      const estimated = metadata?.estimated === true;
      return Object.freeze({
        id: `electronics:${component.id}`,
        name: component.name,
        quantity: 1,
        ...(unitMassKg !== undefined ? { unitMassKg } : {}),
        ...(totalMassKg !== undefined ? { totalMassKg } : {}),
        estimated,
        status: totalMassKg === undefined ? 'unknown' : estimated ? 'estimated' : 'known',
        includedInTotal: totalMassKg !== undefined,
        provenance: metadata,
        ...(totalMassKg === undefined ? { missingReason: component.name } : {}),
        note: metadata?.note,
      });
    });
    categories.push(finalizeCategory('electronics', true, items));
  } else {
    categories.push(finalizeCategory('electronics', false, []));
  }

  // Agricultural module (empty tank mass only; nominal capacity and selected
  // liquid/payload mass are preserved as separate concepts below).
  if (configuration.agriculturalModule) {
    const tank = configuration.agriculturalModule;
    const unitMassKg = optionalMass(tank.emptyMassKg);
    const totalMassKg = unitMassKg;
    const metadata = metadataFor('agriculturalModule', tank.id, 'emptyMassKg');
    const estimated = tank.massEstimated === true || metadata?.estimated === true;
    const isLiquidTank = tank.family === 'liquid-tank';
    const massLabel = isLiquidTank ? 'empty mass' : 'mass';
    const missingLabel = `${tank.name} ${massLabel}`;
    const item: MassBreakdownItem = Object.freeze({
      id: `agriculturalModule:${tank.id}`,
      name: `${tank.name} (${massLabel})`,
      quantity: 1,
      ...(unitMassKg !== undefined ? { unitMassKg } : {}),
      ...(totalMassKg !== undefined ? { totalMassKg } : {}),
      estimated,
      status: totalMassKg === undefined ? 'unknown' : estimated ? 'estimated' : 'known',
      includedInTotal: totalMassKg !== undefined,
      provenance: metadata,
      ...(totalMassKg === undefined ? { missingReason: missingLabel } : {}),
      note: isLiquidTank
        ? `${metadata?.note ?? ''} Nominal tank capacity${tank.capacityL !== undefined ? ` (${tank.capacityL} L)` : ''} is not mass; selected liquid volume/payload is counted separately in Liquid / Payload.`.trim()
        : `${metadata?.note ?? ''} Agricultural equipment mass counted once in its own category; optional power is handled by the auxiliary power accounting helpers.`.trim(),
    });
    categories.push(finalizeCategory('agriculturalModule', true, [item], totalMassKg === undefined ? [missingLabel] : []));
  } else {
    categories.push(finalizeCategory('agriculturalModule', false, []));
  }

  // Liquid / Payload: selected payloadKg is the single mass source of truth
  // (1 L water = 1 kg when a liquid tank is installed), counted once.
  {
    const tank = configuration.agriculturalModule;
    const isLiquid = Boolean(tank && tank.family === 'liquid-tank');
    const payloadMass = optionalMass(configuration.payloadKg);
    const totalMassKg = payloadMass;
    const payloadMetadata: SpecificationMetadata = Object.freeze({
      sourceType: 'DERIVED_VALUE',
      sourceReference: 'src/data/agriculturalModules.ts WATER_KG_PER_LITRE; src/configurator/calculator.ts',
      estimated: false,
      verificationStatus: 'derived',
      note: isLiquid
        ? 'Declared simulation conversion 1 L water = 1 kg; payloadKg is counted once as liquid/payload mass and not duplicated as a separate liquid mass.'
        : 'Selected payload mass payloadKg counted once; not duplicated in any other category.',
      unit: 'kg',
    });
    const item: MassBreakdownItem = Object.freeze({
      id: isLiquid ? 'liquid-payload' : 'payload',
      name: isLiquid ? 'Liquid payload' : 'Payload',
      quantity: 1,
      ...(payloadMass !== undefined ? { unitMassKg: payloadMass } : {}),
      ...(totalMassKg !== undefined ? { totalMassKg } : {}),
      estimated: false,
      status: totalMassKg === undefined ? 'unknown' : 'known',
      includedInTotal: totalMassKg !== undefined,
      provenance: payloadMetadata,
      ...(totalMassKg === undefined ? { missingReason: 'Payload' } : {}),
      note: payloadMetadata.note,
    });
    categories.push(finalizeCategory('liquidPayload', true, [item], totalMassKg === undefined ? ['Payload'] : []));
  }

  // Total: sum of known selected category contributions. For non-coaxial
  // configurations this equals calculateTotalMass (known subtotal when
  // incomplete). Coaxial mass overall remains unavailable by design.
  const selectedCategories = categories.filter((category) => category.selected);
  const knownSum = roundMass(selectedCategories.reduce(
    (sum, category) => sum + (category.knownSubtotalKg ?? 0), 0,
  ));
  const massModelAvailable = propulsionProfile.validatedPerformanceDataAvailable;
  const missing = uniqueStrings(selectedCategories.flatMap((category) => category.missing));
  const complete = massModelAvailable
    && selectedCategories.every((category) => category.complete);
  const knownSubtotalKg = massModelAvailable ? knownSum : undefined;
  const totalMassKg = complete ? knownSubtotalKg : undefined;
  const estimated = selectedCategories.some((category) => category.estimated);
  const totalStatus: MassBreakdownTotal['status'] = !massModelAvailable
    ? 'unavailable'
    : complete
      ? (estimated ? 'estimated' : 'complete')
      : 'incomplete';
  const total: MassBreakdownTotal = Object.freeze({
    label: 'Total mass',
    ...(knownSubtotalKg !== undefined ? { knownSubtotalKg } : {}),
    ...(totalMassKg !== undefined ? { totalMassKg } : {}),
    complete,
    estimated,
    missing,
    status: totalStatus,
  });

  return Object.freeze({
    categories: Object.freeze(categories),
    ...(frameBreakdown ? { frameStructure: frameBreakdown } : {}),
    total,
  });
}

export function getMassBreakdownCategory(
  breakdown: MassBreakdown | undefined,
  categoryId: MassBreakdownCategoryId,
): MassBreakdownCategory | undefined {
  return breakdown?.categories.find((category) => category.id === categoryId);
}

export function getFrameStructuralMassResolution(
  configuration: Readonly<Pick<DroneConfiguration, 'frame' | 'rotorCount'>>,
  options?: FrameStructuralMassResolutionOptions,
): FrameStructuralMassBreakdown | undefined {
  return resolveFrameStructuralMassBreakdown(configuration, options);
}

/** Re-export convenience for future display helpers/tests. */
export type { FrameLayoutProfileOptions, SpecificationSourceType };
