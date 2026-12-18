import {
  conceptualComponentRecords,
  frameGeometryProvenance,
  propellerGeometryProvenance,
  specificationMetadataEntries,
  tankGeometryProvenance,
} from '../data/specificationProvenance';

export const SPECIFICATION_SOURCE_TYPES = [
  'CATALOGUE_DEFAULT',
  'MEASURED_DIGITAL_GEOMETRY',
  'MANUFACTURER_DOCUMENTED',
  'PROJECT_ESTIMATE',
  'DERIVED_VALUE',
  'UNKNOWN',
] as const;

export type SpecificationSourceType = (typeof SPECIFICATION_SOURCE_TYPES)[number];

export type SpecificationVerificationStatus =
  | 'source-documented'
  | 'unverified'
  | 'estimated'
  | 'derived'
  | 'measured-digital'
  | 'not-applicable'
  | 'unavailable'
  | 'unknown';

export type SpecificationUnit =
  | 'kg'
  | 'KV'
  | 'V'
  | 'A'
  | 'kgf'
  | 'in'
  | 'mm'
  | 'Ah'
  | 'W'
  | 'L'
  | 'count';

export type CatalogueComponentCategory =
  | 'frame'
  | 'motor'
  | 'propeller'
  | 'propellerGuard'
  | 'esc'
  | 'battery'
  | 'electronics'
  | 'agriculturalModule';

export type CatalogueCategory = CatalogueComponentCategory | 'frameLayout';

export interface SpecificationMetadata {
  readonly sourceType: SpecificationSourceType;
  readonly sourceReference: string;
  readonly estimated: boolean;
  readonly verificationStatus: SpecificationVerificationStatus;
  readonly note: string;
  readonly unit: SpecificationUnit;
}

export interface SpecificationMetadataEntry {
  readonly category: CatalogueComponentCategory;
  readonly componentId: string;
  readonly field: string;
  readonly metadata: SpecificationMetadata;
}

export type SpecificationDisplayStatus = 'documented' | 'estimated' | 'derived' | 'unknown';

export const SPECIFICATION_DISPLAY_STATUSES: readonly SpecificationDisplayStatus[] = [
  'documented',
  'estimated',
  'derived',
  'unknown',
];

export interface FrameGeometryProvenance {
  readonly frameId: string;
  readonly armCount?: number;
  readonly layout: 'Quad' | 'Hexa' | 'Octa' | 'Core' | 'Unavailable';
  readonly layoutShape?: 'rectangular' | 'regular-square' | 'regular-hexagon' | 'none';
  readonly oppositeMotorAxisDistanceMm?: number;
  readonly adjacentMotorAxisDistancesMm?: readonly number[];
  readonly geometryAvailability: 'available' | 'not-applicable' | 'unavailable';
  readonly metadata: SpecificationMetadata;
}

export interface PropellerGeometryProvenance {
  readonly propellerId: string;
  readonly measuredSweptDiameterMm?: number;
  readonly availability: 'available' | 'unavailable';
  readonly metadata: SpecificationMetadata;
}

export interface TankGeometryProvenance {
  readonly tankId: string;
  readonly modelledLiquidCavityLitres?: number;
  readonly externalBoundingBoxLitres?: number;
  readonly externalShellLitres?: number;
  readonly availability: 'available' | 'unavailable';
  readonly metadata: SpecificationMetadata;
}

export interface ConceptualComponentRecord {
  readonly category: CatalogueComponentCategory;
  readonly componentId: string;
  readonly sourceReference: string;
  readonly note: string;
}

export interface SpecificationProvenanceOptions {
  /** Optional request-local metadata overrides; production entries are never mutated. */
  readonly overrides?: readonly SpecificationMetadataEntry[];
  readonly frameGeometryOverrides?: readonly FrameGeometryProvenance[];
  readonly propellerGeometryOverrides?: readonly PropellerGeometryProvenance[];
  readonly tankGeometryOverrides?: readonly TankGeometryProvenance[];
}

export const CATALOGUE_SPECIFICATION_FIELDS: Readonly<
  Record<CatalogueComponentCategory, readonly string[]>
> = Object.freeze({
  frame: Object.freeze([
    'weightKg', 'allowedRotorCounts', 'maxPayloadKg', 'maxTakeoffWeightKg', 'maxPropellerDiameterInch',
  ]),
  motor: Object.freeze([
    'weightKg', 'kv', 'minVoltage', 'maxVoltage', 'averageCurrent', 'maxCurrent', 'maxThrustKg',
  ]),
  propeller: Object.freeze(['weightKg', 'diameterInch', 'pitchInch', 'bladeCount']),
  propellerGuard: Object.freeze(['weightKg', 'innerDiameterMm', 'outerDiameterMm']),
  esc: Object.freeze([
    'weightKg', 'minVoltage', 'maxVoltage', 'continuousCurrent', 'peakCurrent',
  ]),
  battery: Object.freeze(['weightKg', 'voltage', 'capacityAh', 'maxContinuousCurrent']),
  electronics: Object.freeze(['weightKg', 'averagePowerW', 'operatingVoltage']),
  agriculturalModule: Object.freeze(['compatibleRotorCounts', 'capacityL', 'emptyMassKg']),
});

export const SPECIFICATION_FIELD_UNITS: Readonly<Record<string, SpecificationUnit>> =
  Object.freeze({
    weightKg: 'kg',
    kv: 'KV',
    frameMassKg: 'kg',
    emptyMassKg: 'kg',
    allowedRotorCounts: 'count',
    bladeCount: 'count',
    maxPayloadKg: 'kg',
    maxTakeoffWeightKg: 'kg',
    maxPropellerDiameterInch: 'in',
    diameterInch: 'in',
    pitchInch: 'in',
    minVoltage: 'V',
    maxVoltage: 'V',
    voltage: 'V',
    operatingVoltage: 'V',
    averageCurrent: 'A',
    maxCurrent: 'A',
    continuousCurrent: 'A',
    peakCurrent: 'A',
    maxContinuousCurrent: 'A',
    maxThrustKg: 'kgf',
    innerDiameterMm: 'mm',
    outerDiameterMm: 'mm',
    wheelbaseMm: 'mm',
    capacityAh: 'Ah',
    averagePowerW: 'W',
    capacityL: 'L',
  });

const FRAME_LAYOUT_FIELD_ALIASES: Readonly<Record<string, string>> = Object.freeze({
  frameMassKg: 'weightKg',
  maxPayloadKg: 'maxPayloadKg',
  maxTakeoffWeightKg: 'maxTakeoffWeightKg',
  maxPropellerDiameterInch: 'maxPropellerDiameterInch',
});

const WHEELBASE_UNKNOWN_METADATA: SpecificationMetadata = Object.freeze({
  sourceType: 'UNKNOWN',
  sourceReference: 'docs/mathematical-model/01-frame-profiles.md; docs/mathematical-model/02-geometry-audit.md',
  estimated: false,
  verificationStatus: 'unknown',
  note: 'No measured wheelbase is defined for this frame layout. The numeric part of a frame name or historical ID is not a measurement; measured motor-axis geometry is recorded separately where available.',
  unit: 'mm',
});

export function specificationMetadataKey(
  category: CatalogueCategory,
  componentId: string,
  field: string,
): string {
  return `${category}:${componentId}:${field}`;
}

const productionMetadataByKey: ReadonlyMap<string, SpecificationMetadata> = new Map(
  specificationMetadataEntries.map((entry) => [
    specificationMetadataKey(entry.category, entry.componentId, entry.field),
    entry.metadata,
  ]),
);

function overrideMetadata(
  category: CatalogueCategory,
  componentId: string,
  field: string,
  options?: SpecificationProvenanceOptions,
): SpecificationMetadata | undefined {
  const overrides = options?.overrides;
  if (!overrides || overrides.length === 0) return undefined;
  for (let index = overrides.length - 1; index >= 0; index -= 1) {
    const entry = overrides[index];
    if (entry.category === category
      && entry.componentId === componentId
      && entry.field === field) {
      return entry.metadata;
    }
  }
  return undefined;
}

/**
 * Centralized specification provenance lookup. Component records keep their
 * existing flat numeric API; provenance is stored separately and never
 * mutates catalogue data.
 */
export function resolveSpecificationMetadata(
  category: CatalogueCategory,
  componentId: string | undefined,
  field: string,
  options?: SpecificationProvenanceOptions,
): SpecificationMetadata | undefined {
  if (!componentId || !field) return undefined;
  const directOverride = overrideMetadata(category, componentId, field, options);
  if (directOverride) return directOverride;

  if (category === 'frameLayout') {
    if (field === 'wheelbaseMm') return WHEELBASE_UNKNOWN_METADATA;
    const frameField = FRAME_LAYOUT_FIELD_ALIASES[field];
    if (!frameField) return undefined;
    const frameOverride = overrideMetadata('frame', componentId, frameField, options);
    if (frameOverride) return frameOverride;
    return productionMetadataByKey.get(specificationMetadataKey('frame', componentId, frameField));
  }

  return productionMetadataByKey.get(specificationMetadataKey(category, componentId, field));
}

export function getSpecificationMetadataEntries(
  options?: SpecificationProvenanceOptions,
): readonly SpecificationMetadataEntry[] {
  const overrides = options?.overrides;
  if (!overrides || overrides.length === 0) return specificationMetadataEntries;
  const byKey = new Map<string, SpecificationMetadataEntry>();
  for (const entry of specificationMetadataEntries) {
    byKey.set(specificationMetadataKey(entry.category, entry.componentId, entry.field), entry);
  }
  for (const entry of overrides) {
    byKey.set(specificationMetadataKey(entry.category, entry.componentId, entry.field), entry);
  }
  return Object.freeze([...byKey.values()]);
}

function resolveGeometryOverride<T>(
  production: readonly T[],
  overrides: readonly T[] | undefined,
  predicate: (entry: T) => boolean,
): T | undefined {
  if (overrides && overrides.length > 0) {
    for (let index = overrides.length - 1; index >= 0; index -= 1) {
      if (predicate(overrides[index])) return overrides[index];
    }
  }
  return production.find(predicate);
}

/** Digital-geometry evidence for a physical frame layout or VEGA Core state. */
export function getFrameGeometryMetadata(
  frameId: string | undefined,
  armCount?: number,
  options?: SpecificationProvenanceOptions,
): FrameGeometryProvenance | undefined {
  if (!frameId) return undefined;
  const normalizedArmCount = armCount === 0 ? undefined : armCount;
  return resolveGeometryOverride(
    frameGeometryProvenance,
    options?.frameGeometryOverrides,
    (entry) => entry.frameId === frameId
      && (frameId === 'frame-aster-960'
        ? true
        : entry.armCount === normalizedArmCount),
  );
}

export function getPropellerGeometryMetadata(
  propellerId: string | undefined,
  options?: SpecificationProvenanceOptions,
): PropellerGeometryProvenance | undefined {
  if (!propellerId) return undefined;
  return resolveGeometryOverride(
    propellerGeometryProvenance,
    options?.propellerGeometryOverrides,
    (entry) => entry.propellerId === propellerId,
  );
}

export function getTankGeometryMetadata(
  tankId: string | undefined,
  options?: SpecificationProvenanceOptions,
): TankGeometryProvenance | undefined {
  if (!tankId) return undefined;
  return resolveGeometryOverride(
    tankGeometryProvenance,
    options?.tankGeometryOverrides,
    (entry) => entry.tankId === tankId,
  );
}

export function getConceptualComponentRecords(): readonly ConceptualComponentRecord[] {
  return conceptualComponentRecords;
}

export function isConceptualComponentRecord(
  category: CatalogueComponentCategory,
  componentId: string | undefined,
): boolean {
  if (!componentId) return false;
  return conceptualComponentRecords.some((entry) =>
    entry.category === category && entry.componentId === componentId);
}

// ---------------------------------------------------------------------------
// Display-transparency helpers (future UI indicators; no UI changes here)
// ---------------------------------------------------------------------------

/**
 * Collapse raw provenance into the four future display categories:
 * documented = catalogue baseline or sourced manufacturer documentation;
 * estimated = project estimate; derived = derived value or measured digital
 * geometry; unknown = missing/unknown provenance.
 */
export function getSpecificationDisplayStatus(
  metadata: SpecificationMetadata | undefined,
): SpecificationDisplayStatus {
  if (!metadata) return 'unknown';
  switch (metadata.sourceType) {
    case 'CATALOGUE_DEFAULT':
    case 'MANUFACTURER_DOCUMENTED':
      return 'documented';
    case 'PROJECT_ESTIMATE':
      return 'estimated';
    case 'DERIVED_VALUE':
    case 'MEASURED_DIGITAL_GEOMETRY':
      return 'derived';
    case 'UNKNOWN':
    default:
      return 'unknown';
  }
}

export function getSpecificationDisplayLabel(status: SpecificationDisplayStatus): string {
  switch (status) {
    case 'documented': return 'Documented';
    case 'estimated': return 'Estimated';
    case 'derived': return 'Derived';
    case 'unknown': return 'Unknown';
  }
}

export function isDocumentedSpecification(metadata: SpecificationMetadata | undefined): boolean {
  return getSpecificationDisplayStatus(metadata) === 'documented';
}

export function isEstimatedSpecification(metadata: SpecificationMetadata | undefined): boolean {
  return getSpecificationDisplayStatus(metadata) === 'estimated';
}

export function isDerivedSpecification(metadata: SpecificationMetadata | undefined): boolean {
  return getSpecificationDisplayStatus(metadata) === 'derived';
}

export function isUnknownSpecification(metadata: SpecificationMetadata | undefined): boolean {
  return getSpecificationDisplayStatus(metadata) === 'unknown';
}

export function isUnavailableSpecification(metadata: SpecificationMetadata | undefined): boolean {
  return Boolean(metadata && (metadata.sourceType === 'UNKNOWN'
    || metadata.verificationStatus === 'unavailable'));
}

export interface SpecificationTransparency {
  readonly status: SpecificationDisplayStatus;
  readonly label: string;
  readonly metadata?: SpecificationMetadata;
}

export function getSpecificationTransparency(
  category: CatalogueCategory,
  componentId: string | undefined,
  field: string,
  options?: SpecificationProvenanceOptions,
): SpecificationTransparency {
  const metadata = resolveSpecificationMetadata(category, componentId, field, options);
  const status = getSpecificationDisplayStatus(metadata);
  const result: SpecificationTransparency = metadata
    ? { status, label: getSpecificationDisplayLabel(status), metadata }
    : { status, label: getSpecificationDisplayLabel(status) };
  return Object.freeze(result);
}
