import type {
  AgriculturalModule,
  Battery,
  DroneComponent,
  ESC,
  ElectronicComponent,
  Frame,
  Motor,
  Propeller,
  PropellerGuard,
} from './types';
import type { FrameLayoutProfile } from './frameLayoutProfiles';
import { frames as productionFrames } from '../data/frames';
import { frameLayoutProfiles as productionFrameLayoutProfiles } from '../data/frameLayoutProfiles';
import { motors as productionMotors } from '../data/motors';
import { propellers as productionPropellers } from '../data/propellers';
import { propellerGuards as productionPropellerGuards } from '../data/propellerGuards';
import { escs as productionEscs } from '../data/escs';
import { batteries as productionBatteries } from '../data/batteries';
import { electronics as productionElectronics } from '../data/electronics';
import { agriculturalModules as productionAgriculturalModules } from '../data/agriculturalModules';
import {
  CATALOGUE_SPECIFICATION_FIELDS,
  SPECIFICATION_FIELD_UNITS,
  SPECIFICATION_SOURCE_TYPES,
  SPECIFICATION_DISPLAY_STATUSES,
  getConceptualComponentRecords,
  getFrameGeometryMetadata,
  getPropellerGeometryMetadata,
  getSpecificationDisplayStatus,
  getSpecificationMetadataEntries,
  getTankGeometryMetadata,
  isUnavailableSpecification,
  resolveSpecificationMetadata,
  type CatalogueComponentCategory,
  type SpecificationDisplayStatus,
  type SpecificationMetadata,
  type SpecificationProvenanceOptions,
  type SpecificationSourceType,
} from './specificationProvenance';
import {
  getMassAccountingProvenanceEntries,
  summarizeMassAccountingProvenance,
  type MassAccountingProvenanceEntry,
} from './massAccountingProvenance';
import { isImplementedFrame } from './missionProfiles';
import { resolveFrameModel } from '../three/frameModels';
import { resolveMotorModel } from '../three/motorModels';
import { resolvePropellerModel } from '../three/propellerModels';
import { resolvePropellerGuardModel } from '../three/propGuardModels';
import { resolveEscModel } from '../three/escModels';
import { resolveBatteryModel } from '../three/batteryModels';
import { getAgriculturalTankAsset } from '../three/agriculturalModels';
import { CAMERA_CATALOG_ID } from '../three/cameraModels';
import { GIMBAL_CATALOG_ID } from '../three/gimbalModels';
import { requiredElectronicsInstallOrder } from '../three/electronicsModels';

export const CATALOGUE_COMPONENT_CATEGORIES: readonly CatalogueComponentCategory[] = Object.freeze([
  'frame',
  'motor',
  'propeller',
  'propellerGuard',
  'esc',
  'battery',
  'electronics',
  'agriculturalModule',
]);

export const CATALOGUE_FRAME_LAYOUT_SPECIFICATION_FIELDS: readonly string[] = Object.freeze([
  'frameMassKg',
  'maxPayloadKg',
  'maxTakeoffWeightKg',
  'maxPropellerDiameterInch',
]);

export type CatalogueQualityIssueCode =
  | 'missing-specification-value'
  | 'missing-provenance'
  | 'estimated-value'
  | 'invalid-numeric-value'
  | 'inconsistent-unit'
  | 'duplicate-component-id'
  | 'missing-asset-mapping'
  | 'conceptual-component-record'
  | 'missing-source-reference'
  | 'unsupported-performance-claim';

export interface CatalogueQualityIssue {
  readonly code: CatalogueQualityIssueCode;
  readonly severity: 'error' | 'warning' | 'info';
  readonly category: string;
  readonly componentId: string;
  readonly field?: string;
  readonly message: string;
  readonly sourceReference?: string;
}

export type CatalogueSpecificationAvailability = 'specified' | 'missing' | 'invalid';

export interface CatalogueSpecificationInventoryEntry {
  readonly category: CatalogueComponentCategory;
  readonly componentId: string;
  readonly field: string;
  readonly value?: unknown;
  readonly metadata?: SpecificationMetadata;
  readonly displayStatus: SpecificationDisplayStatus;
  readonly availability: CatalogueSpecificationAvailability;
}

export interface CatalogueLayoutSpecificationInventoryEntry {
  readonly frameId: string;
  readonly armCount: number;
  readonly field: string;
  readonly value: unknown;
  readonly metadata?: SpecificationMetadata;
  readonly displayStatus: SpecificationDisplayStatus;
}

export interface CatalogueComponentInventoryItem {
  readonly category: CatalogueComponentCategory;
  readonly id: string;
  readonly name: string;
  readonly conceptual: boolean;
  readonly assetMapped: boolean;
}

export interface CatalogueMissingSpecification {
  readonly category: CatalogueComponentCategory;
  readonly componentId: string;
  readonly field: string;
  readonly metadata?: SpecificationMetadata;
  readonly reason: string;
}

export interface CatalogueMissingGeometrySpecification {
  readonly category: 'frame' | 'propeller' | 'tank';
  readonly componentId: string;
  readonly field: string;
  readonly availability: 'not-applicable' | 'unavailable';
  readonly metadata: SpecificationMetadata;
}

export interface CatalogueEstimatedSpecification {
  readonly category: CatalogueComponentCategory;
  readonly componentId: string;
  readonly field: string;
  readonly sourceType: SpecificationSourceType;
  readonly metadata: SpecificationMetadata;
}

export interface CatalogueMissingAssetMapping {
  readonly category: CatalogueComponentCategory;
  readonly componentId: string;
  readonly name: string;
  readonly reason: string;
}

export interface CatalogueConceptualRecord {
  readonly category: CatalogueComponentCategory;
  readonly componentId: string;
  readonly name: string;
  readonly sourceReference: string;
  readonly note: string;
}

export interface CatalogueDuplicateIdIssue {
  readonly category: CatalogueComponentCategory | 'global';
  readonly componentId: string;
  readonly occurrences: readonly string[];
}

export interface CatalogueQualityReport {
  readonly totalComponents: number;
  readonly componentsByCategory: Readonly<Record<CatalogueComponentCategory, number>>;
  readonly components: readonly CatalogueComponentInventoryItem[];
  readonly specifications: {
    readonly total: number;
    readonly populated: number;
    readonly missing: number;
    readonly sourceTypeCounts: Readonly<Record<SpecificationSourceType, number>>;
    readonly displayStatusCounts: Readonly<Record<SpecificationDisplayStatus, number>>;
    readonly entries: readonly CatalogueSpecificationInventoryEntry[];
    readonly frameLayoutEntries: readonly CatalogueLayoutSpecificationInventoryEntry[];
  };
  readonly issues: readonly CatalogueQualityIssue[];
  readonly issuesByCode: Readonly<Record<CatalogueQualityIssueCode, readonly CatalogueQualityIssue[]>>;
  readonly missingSpecifications: readonly CatalogueMissingSpecification[];
  readonly missingGeometrySpecifications: readonly CatalogueMissingGeometrySpecification[];
  readonly estimatedValues: readonly CatalogueEstimatedSpecification[];
  readonly invalidNumericValues: readonly CatalogueQualityIssue[];
  readonly inconsistentUnits: readonly CatalogueQualityIssue[];
  readonly duplicateComponentIds: readonly CatalogueDuplicateIdIssue[];
  readonly missingAssetMappings: readonly CatalogueMissingAssetMapping[];
  readonly conceptualComponentRecords: readonly CatalogueConceptualRecord[];
  readonly missingSourceReferences: readonly CatalogueQualityIssue[];
  readonly unsupportedPerformanceClaims: readonly CatalogueQualityIssue[];
  readonly missingProvenance: readonly CatalogueQualityIssue[];
  readonly massAccounting: {
    readonly entries: readonly MassAccountingProvenanceEntry[];
    readonly summary: ReturnType<typeof summarizeMassAccountingProvenance>;
  };
}

export interface CatalogueQualityOptions {
  readonly frames?: readonly Frame[];
  readonly frameLayoutProfiles?: readonly FrameLayoutProfile[];
  readonly motors?: readonly Motor[];
  readonly propellers?: readonly Propeller[];
  readonly propellerGuards?: readonly PropellerGuard[];
  readonly escs?: readonly ESC[];
  readonly batteries?: readonly Battery[];
  readonly electronics?: readonly ElectronicComponent[];
  readonly agriculturalModules?: readonly AgriculturalModule[];
  readonly provenance?: SpecificationProvenanceOptions;
  readonly isAssetMapped?: (category: CatalogueComponentCategory, component: { id: string; name?: string; guardId?: string }) => boolean;
  readonly massAccounting?: readonly MassAccountingProvenanceEntry[];
}

interface CategoryRecord {
  readonly category: CatalogueComponentCategory;
  readonly items: readonly (DroneComponent & Record<string, unknown>)[];
  readonly sourceFile: string;
}

function catalogueRecords(options?: CatalogueQualityOptions): readonly CategoryRecord[] {
  return [
    {
      category: 'frame',
      items: (options?.frames ?? productionFrames) as unknown as readonly (DroneComponent & Record<string, unknown>)[],
      sourceFile: 'src/data/frames.ts',
    },
    {
      category: 'motor',
      items: (options?.motors ?? productionMotors) as unknown as readonly (DroneComponent & Record<string, unknown>)[],
      sourceFile: 'src/data/motors.ts',
    },
    {
      category: 'propeller',
      items: (options?.propellers ?? productionPropellers) as unknown as readonly (DroneComponent & Record<string, unknown>)[],
      sourceFile: 'src/data/propellers.ts',
    },
    {
      category: 'propellerGuard',
      items: (options?.propellerGuards ?? productionPropellerGuards) as unknown as readonly (DroneComponent & Record<string, unknown>)[],
      sourceFile: 'src/data/propellerGuards.ts',
    },
    {
      category: 'esc',
      items: (options?.escs ?? productionEscs) as unknown as readonly (DroneComponent & Record<string, unknown>)[],
      sourceFile: 'src/data/escs.ts',
    },
    {
      category: 'battery',
      items: (options?.batteries ?? productionBatteries) as unknown as readonly (DroneComponent & Record<string, unknown>)[],
      sourceFile: 'src/data/batteries.ts',
    },
    {
      category: 'electronics',
      items: (options?.electronics ?? productionElectronics) as unknown as readonly (DroneComponent & Record<string, unknown>)[],
      sourceFile: 'src/data/electronics.ts',
    },
    {
      category: 'agriculturalModule',
      items: (options?.agriculturalModules ?? productionAgriculturalModules) as unknown as readonly (DroneComponent & Record<string, unknown>)[],
      sourceFile: 'src/data/agriculturalModules.ts',
    },
  ];
}

const GENERIC_FALLBACK_FRAME_PATHS = new Set([
  '/models/quad_frame.glb',
  '/models/hexa_frame.glb',
  '/models/octo_frame.glb',
]);

const mappedRequiredElectronics = new Set(requiredElectronicsInstallOrder.map((item) => item.id));

function defaultIsAssetMapped(
  category: CatalogueComponentCategory,
  component: { id: string; name?: string; guardId?: string },
): boolean {
  switch (category) {
    case 'frame': {
      if (!isImplementedFrame(component.id)) return false;
      const model = resolveFrameModel(component.id);
      if (!model?.path) return false;
      return !GENERIC_FALLBACK_FRAME_PATHS.has(model.path);
    }
    case 'motor':
      return Boolean(resolveMotorModel(component.id));
    case 'propeller': {
      const pair = resolvePropellerModel(component.id);
      if (!pair?.cw || !pair?.ccw) return false;
      if (component.guardId && !resolvePropellerGuardModel(component.guardId)) return false;
      return true;
    }
    case 'propellerGuard':
      return Boolean(resolvePropellerGuardModel(component.id));
    case 'esc':
      return Boolean(resolveEscModel(component.id));
    case 'battery':
      return Boolean(resolveBatteryModel(component.id));
    case 'electronics':
      return mappedRequiredElectronics.has(component.id)
        || component.id === CAMERA_CATALOG_ID
        || component.id === GIMBAL_CATALOG_ID;
    case 'agriculturalModule':
      return Boolean(getAgriculturalTankAsset(component.id)?.path);
  }
}

function wrongAssetMappingReason(
  category: CatalogueComponentCategory,
): string {
  switch (category) {
    case 'frame':
      return 'No production frame model mapping exists; generic fallback frame GLBs are placeholders, not production geometry.';
    case 'propeller':
      return 'No active propeller GLB mapping exists in propellerModels.ts.';
    case 'esc':
      return 'No active ESC GLB mapping exists in escModels.ts.';
    case 'motor':
      return 'No active motor GLB mapping exists in motorModels.ts.';
    case 'battery':
      return 'No active battery GLB mapping exists in batteryModels.ts.';
    case 'propellerGuard':
      return 'No active guard GLB mapping exists in propGuardModels.ts.';
    case 'electronics':
      return 'No dedicated catalogue hardware GLB mapping exists; any in-app visualization is procedural or conceptual.';
    case 'agriculturalModule':
      return 'No tank asset mapping exists in agriculturalModels.ts.';
  }
}

function explicitConceptualRecord(
  category: CatalogueComponentCategory,
  item: Record<string, unknown>,
): boolean {
  if (category === 'motor') return item.conceptual === true || item.coaxial === true;
  if (category === 'electronics') {
    return item.specificationsUnavailable === true || item.integratedSensorExtension === true;
  }
  if (category === 'agriculturalModule') return item.massEstimated === true;
  if (category === 'propeller') return item.estimated === true;
  return false;
}

function noPerformanceDataRecord(
  category: CatalogueComponentCategory,
  item: Record<string, unknown>,
): boolean {
  if (category === 'motor') return item.conceptual === true || item.coaxial === true;
  if (category === 'electronics') return item.specificationsUnavailable === true;
  return false;
}

const PERFORMANCE_FIELDS = new Set([
  'maxThrustKg',
  'averageCurrent',
  'maxCurrent',
  'minVoltage',
  'maxVoltage',
  'averagePowerW',
  'operatingVoltage',
  'continuousCurrent',
  'peakCurrent',
  'maxContinuousCurrent',
  'capacityAh',
  'maxPayloadKg',
  'maxTakeoffWeightKg',
]);

const PLACEHOLDER_SOURCE_REFERENCES = new Set([
  '',
  'unknown',
  'n/a',
  'na',
  'none',
  'todo',
  'catalogue',
  'catalogue default',
]);

function isCredibleManufacturerSource(metadata: SpecificationMetadata): boolean {
  if (metadata.sourceType !== 'MANUFACTURER_DOCUMENTED') return true;
  const normalized = metadata.sourceReference.trim().toLowerCase();
  return !PLACEHOLDER_SOURCE_REFERENCES.has(normalized);
}

function isNumericArray(value: unknown): value is readonly number[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === 'number');
}

function invalidNumericMessage(field: string, value: unknown): string | undefined {
  if (Array.isArray(value)) {
    if (!value.every((entry) => typeof entry === 'number' && Number.isFinite(entry) && entry > 0 && Number.isInteger(entry))) {
      return `${field} must contain positive finite integers.`;
    }
    return undefined;
  }
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return `${field} must be a finite non-negative number.`;
  }
  if ((field === 'bladeCount' || field === 'allowedRotorCounts')
    && (!Number.isInteger(value) || value <= 0)) {
    return `${field} must be a positive integer.`;
  }
  return undefined;
}

const issueCodeList: readonly CatalogueQualityIssueCode[] = Object.freeze([
  'missing-specification-value',
  'missing-provenance',
  'estimated-value',
  'invalid-numeric-value',
  'inconsistent-unit',
  'duplicate-component-id',
  'missing-asset-mapping',
  'conceptual-component-record',
  'missing-source-reference',
  'unsupported-performance-claim',
]);

export function inspectCatalogueQuality(
  options?: CatalogueQualityOptions,
): CatalogueQualityReport {
  const records = catalogueRecords(options);
  const provenanceOptions = options?.provenance;
  const issues: CatalogueQualityIssue[] = [];
  const missingSpecifications: CatalogueMissingSpecification[] = [];
  const estimatedValues: CatalogueEstimatedSpecification[] = [];
  const missingAssetMappings: CatalogueMissingAssetMapping[] = [];
  const conceptualComponentRecords: CatalogueConceptualRecord[] = [];
  const missingGeometrySpecifications: CatalogueMissingGeometrySpecification[] = [];
  const duplicateComponentIds: CatalogueDuplicateIdIssue[] = [];
  const specificationInventory: CatalogueSpecificationInventoryEntry[] = [];
  const frameLayoutEntries: CatalogueLayoutSpecificationInventoryEntry[] = [];
  const componentInventory: CatalogueComponentInventoryItem[] = [];
  const componentsByCategory = Object.fromEntries(
    CATALOGUE_COMPONENT_CATEGORIES.map((category) => [category, 0]),
  ) as Record<CatalogueComponentCategory, number>;
  const sourceTypeCounts = Object.fromEntries(
    SPECIFICATION_SOURCE_TYPES.map((sourceType) => [sourceType, 0]),
  ) as Record<SpecificationSourceType, number>;
  const displayStatusCounts = Object.fromEntries(
    SPECIFICATION_DISPLAY_STATUSES.map((status) => [status, 0]),
  ) as Record<SpecificationDisplayStatus, number>;

  const pushIssue = (issue: CatalogueQualityIssue): void => {
    issues.push(Object.freeze(issue));
  };

  const globalIds = new Map<string, string[]>();
  const conceptualRegistry = new Map(
    getConceptualComponentRecords().map((entry) => [
      `${entry.category}:${entry.componentId}`,
      entry,
    ]),
  );
  const isAssetMapped = options?.isAssetMapped ?? defaultIsAssetMapped;

  for (const { category, items, sourceFile } of records) {
    componentsByCategory[category] += items.length;
    const categoryIds = new Map<string, number>();
    for (const item of items) {
      const id = String(item.id);
      categoryIds.set(id, (categoryIds.get(id) ?? 0) + 1);
      const globalOccurrences = globalIds.get(id) ?? [];
      globalOccurrences.push(category);
      globalIds.set(id, globalOccurrences);

      const conceptualKey = `${category}:${id}`;
      const registryConceptual = conceptualRegistry.get(conceptualKey);
      const conceptual = Boolean(registryConceptual) || explicitConceptualRecord(category, item);
      if (conceptual) {
        const record: CatalogueConceptualRecord = Object.freeze({
          category,
          componentId: id,
          name: String(item.name ?? id),
          sourceReference: registryConceptual?.sourceReference ?? sourceFile,
          note: registryConceptual?.note ?? 'Conceptual catalogue record identified by explicit catalogue flag.',
        });
        conceptualComponentRecords.push(record);
        pushIssue({
          code: 'conceptual-component-record',
          severity: 'info',
          category,
          componentId: id,
          message: `${record.name} is a conceptual catalogue record: ${record.note}`,
          sourceReference: record.sourceReference,
        });
      }

      const assetMapped = Boolean(isAssetMapped(category, {
        id,
        name: typeof item.name === 'string' ? item.name : undefined,
        guardId: typeof item.guardId === 'string' ? item.guardId : undefined,
      }));
      componentInventory.push(Object.freeze({
        category,
        id,
        name: String(item.name ?? id),
        conceptual,
        assetMapped,
      }));
      if (!assetMapped) {
        const mapping: CatalogueMissingAssetMapping = Object.freeze({
          category,
          componentId: id,
          name: String(item.name ?? id),
          reason: wrongAssetMappingReason(category),
        });
        missingAssetMappings.push(mapping);
        pushIssue({
          code: 'missing-asset-mapping',
          severity: 'warning',
          category,
          componentId: id,
          message: `${mapping.name}: ${mapping.reason}`,
          sourceReference: sourceFile,
        });
      }

      const expectedFields = CATALOGUE_SPECIFICATION_FIELDS[category];
      const actualNumericFields = Object.keys(item).filter((field) => {
        const value = item[field];
        return typeof value === 'number' || isNumericArray(value);
      });
      const fields = [...new Set([...expectedFields, ...actualNumericFields])];
      for (const field of fields) {
        const value = item[field];
        const metadata = resolveSpecificationMetadata(category, id, field, provenanceOptions);
        const displayStatus = getSpecificationDisplayStatus(metadata);
        const missing = value === undefined || value === null;
        let availability: CatalogueSpecificationAvailability = missing ? 'missing' : 'specified';
        if (metadata) {
          sourceTypeCounts[metadata.sourceType] = (sourceTypeCounts[metadata.sourceType] ?? 0) + 1;
        }
        displayStatusCounts[displayStatus] = (displayStatusCounts[displayStatus] ?? 0) + 1;
        if (!metadata) {
          pushIssue({
            code: 'missing-provenance',
            severity: 'error',
            category,
            componentId: id,
            field,
            message: `${category}/${id}.${field} has no specification provenance metadata.`,
            sourceReference: sourceFile,
          });
        } else {
          if (metadata.sourceReference.trim().length === 0
            || PLACEHOLDER_SOURCE_REFERENCES.has(metadata.sourceReference.trim().toLowerCase())) {
            pushIssue({
              code: 'missing-source-reference',
              severity: 'error',
              category,
              componentId: id,
              field,
              message: `${category}/${id}.${field} metadata has an empty or placeholder source reference.`,
              sourceReference: metadata.sourceReference,
            });
          }
          if (!isCredibleManufacturerSource(metadata)) {
            pushIssue({
              code: 'unsupported-performance-claim',
              severity: 'warning',
              category,
              componentId: id,
              field,
              message: `${category}/${id}.${field} claims MANUFACTURER_DOCUMENTED without an actual manufacturer/source reference.`,
              sourceReference: metadata.sourceReference,
            });
          }
          const expectedUnit = SPECIFICATION_FIELD_UNITS[field];
          if (expectedUnit && metadata.unit !== expectedUnit) {
            pushIssue({
              code: 'inconsistent-unit',
              severity: 'error',
              category,
              componentId: id,
              field,
              message: `${category}/${id}.${field} expected unit ${expectedUnit}, metadata declares ${metadata.unit}.`,
              sourceReference: sourceFile,
            });
          }
          if (isUnavailableSpecification(metadata)) {
            if (!missing) {
              // An unavailable/unknown specification should not silently carry a fabricated value.
              // Existing catalogue data has no such values for these entries.
            }
          }
          if (metadata.estimated && !missing) {
            estimatedValues.push(Object.freeze({
              category,
              componentId: id,
              field,
              sourceType: metadata.sourceType,
              metadata,
            }));
            pushIssue({
              code: 'estimated-value',
              severity: 'info',
              category,
              componentId: id,
              field,
              message: `${category}/${id}.${field} is an estimated/derived estimate value (${metadata.sourceType}).`,
              sourceReference: metadata.sourceReference,
            });
          }
        }
        if (missing) {
          const reason = metadata?.note
            ?? `No value stored for expected catalogue field ${field}.`;
          missingSpecifications.push(Object.freeze({
            category,
            componentId: id,
            field,
            metadata,
            reason,
          }));
          pushIssue({
            code: 'missing-specification-value',
            severity: metadata?.sourceType === 'UNKNOWN' ? 'info' : 'warning',
            category,
            componentId: id,
            field,
            message: `${category}/${id}.${field} is missing: ${reason}`,
            sourceReference: metadata?.sourceReference ?? sourceFile,
          });
        } else {
          const numericError = invalidNumericMessage(field, value);
          if (numericError) {
            availability = 'invalid';
            pushIssue({
              code: 'invalid-numeric-value',
              severity: 'error',
              category,
              componentId: id,
              field,
              message: `${category}/${id}.${field}: ${numericError}`,
              sourceReference: sourceFile,
            });
          }
          if (noPerformanceDataRecord(category, item) && PERFORMANCE_FIELDS.has(field)) {
            pushIssue({
              code: 'unsupported-performance-claim',
              severity: 'error',
              category,
              componentId: id,
              field,
              message: `${category}/${id} is a conceptual/no-validated-data record but exposes performance field ${field}=${String(value)}.`,
              sourceReference: sourceFile,
            });
          }
        }
        specificationInventory.push(Object.freeze({
          category,
          componentId: id,
          field,
          ...(missing ? {} : { value }),
          ...(metadata ? { metadata } : {}),
          displayStatus,
          availability,
        }));
      }
    }
    for (const [id, count] of categoryIds) {
      if (count > 1) {
        duplicateComponentIds.push(Object.freeze({
          category,
          componentId: id,
          occurrences: Object.freeze(Array(count).fill(category)),
        }));
        pushIssue({
          code: 'duplicate-component-id',
          severity: 'error',
          category,
          componentId: id,
          message: `${category}: duplicate component id ${id} occurs ${count} times.`,
          sourceReference: sourceFile,
        });
      }
    }
  }

  for (const [id, categories] of globalIds) {
    if (categories.length > 1) {
      duplicateComponentIds.push(Object.freeze({
        category: 'global',
        componentId: id,
        occurrences: Object.freeze([...categories]),
      }));
      pushIssue({
        code: 'duplicate-component-id',
        severity: 'error',
        category: 'global',
        componentId: id,
        message: `Duplicate component id ${id} appears across categories: ${categories.join(', ')}.`,
      });
    }
  }

  // Frame layout profiles share frame provenance via the centralized alias;
  // verify every profile field resolves and declares the expected unit.
  const layoutProfiles = options?.frameLayoutProfiles ?? productionFrameLayoutProfiles;
  for (const profile of layoutProfiles) {
    for (const field of CATALOGUE_FRAME_LAYOUT_SPECIFICATION_FIELDS) {
      const value = (profile as unknown as Record<string, unknown>)[field];
      const metadata = resolveSpecificationMetadata('frameLayout', profile.frameId, field, provenanceOptions);
      const displayStatus = getSpecificationDisplayStatus(metadata);
      if (!metadata) {
        pushIssue({
          code: 'missing-provenance',
          severity: 'error',
          category: 'frameLayout',
          componentId: `${profile.frameId}:${profile.armCount}`,
          field,
          message: `frameLayout/${profile.frameId}:${profile.armCount}.${field} has no specification provenance metadata.`,
          sourceReference: 'src/data/frameLayoutProfiles.ts',
        });
      } else if (SPECIFICATION_FIELD_UNITS[field] && metadata.unit !== SPECIFICATION_FIELD_UNITS[field]) {
        pushIssue({
          code: 'inconsistent-unit',
          severity: 'error',
          category: 'frameLayout',
          componentId: `${profile.frameId}:${profile.armCount}`,
          field,
          message: `frameLayout/${profile.frameId}:${profile.armCount}.${field} expected unit ${SPECIFICATION_FIELD_UNITS[field]}, metadata declares ${metadata.unit}.`,
          sourceReference: 'src/data/frameLayoutProfiles.ts',
        });
      }
      const numericError = invalidNumericMessage(field, value);
      if (numericError) {
        pushIssue({
          code: 'invalid-numeric-value',
          severity: 'error',
          category: 'frameLayout',
          componentId: `${profile.frameId}:${profile.armCount}`,
          field,
          message: `frameLayout/${profile.frameId}:${profile.armCount}.${field}: ${numericError}`,
          sourceReference: 'src/data/frameLayoutProfiles.ts',
        });
      }
      frameLayoutEntries.push(Object.freeze({
        frameId: profile.frameId,
        armCount: profile.armCount,
        field,
        value,
        ...(metadata ? { metadata } : {}),
        displayStatus,
      }));
    }
  }

  // Supplemental digital geometry metadata source-reference checks and missing
  // geometry availability inventory. Overrides replace matching production
  // records for this inspection only and never mutate production data.
  const frameGeometryOverrideKey = (entry: {
    frameId: string;
    armCount?: number;
  }): string => `${entry.frameId}:${entry.armCount === undefined ? 'core' : entry.armCount}`;
  const frameGeometryOverrides = new Map(
    (provenanceOptions?.frameGeometryOverrides ?? []).map((entry) => [
      frameGeometryOverrideKey(entry),
      entry,
    ]),
  );
  const productionFrameGeometry = framesForGeometryCheck();
  const productionFrameKeys = new Set(productionFrameGeometry.map(frameGeometryOverrideKey));
  const frameGeometryForCheck = [
    ...productionFrameGeometry.map((entry) =>
      frameGeometryOverrides.get(frameGeometryOverrideKey(entry)) ?? entry),
    ...[...frameGeometryOverrides.values()].filter((entry) =>
      !productionFrameKeys.has(frameGeometryOverrideKey(entry))),
  ];
  for (const geometry of frameGeometryForCheck) {
    if (geometry.metadata.sourceReference.trim().length === 0
      || PLACEHOLDER_SOURCE_REFERENCES.has(geometry.metadata.sourceReference.trim().toLowerCase())) {
      pushIssue({
        code: 'missing-source-reference',
        severity: 'error',
        category: 'frameGeometry',
        componentId: geometry.armCount === undefined
          ? geometry.frameId
          : `${geometry.frameId}:${geometry.armCount}`,
        field: 'motorAxisGeometry',
        message: 'Frame geometry provenance has an empty or placeholder source reference.',
        sourceReference: geometry.metadata.sourceReference,
      });
    }
    if (geometry.geometryAvailability === 'unavailable') {
      missingGeometrySpecifications.push(Object.freeze({
        category: 'frame',
        componentId: geometry.frameId,
        field: 'motorAxisGeometry',
        availability: 'unavailable',
        metadata: geometry.metadata,
      }));
    }
  }
  for (const propeller of (options?.propellers ?? productionPropellers)) {
    const geometry = getPropellerGeometryMetadata(propeller.id, provenanceOptions);
    if (!geometry) {
      pushIssue({
        code: 'missing-provenance',
        severity: 'error',
        category: 'propellerGeometry',
        componentId: propeller.id,
        field: 'measuredSweptDiameterMm',
        message: `propellerGeometry/${propeller.id} has no digital geometry provenance record.`,
        sourceReference: 'src/data/specificationProvenance.ts',
      });
      continue;
    }
    if (geometry.metadata.sourceReference.trim().length === 0
      || PLACEHOLDER_SOURCE_REFERENCES.has(geometry.metadata.sourceReference.trim().toLowerCase())) {
      pushIssue({
        code: 'missing-source-reference',
        severity: 'error',
        category: 'propellerGeometry',
        componentId: propeller.id,
        field: 'measuredSweptDiameterMm',
        message: 'Propeller geometry provenance has an empty or placeholder source reference.',
        sourceReference: geometry.metadata.sourceReference,
      });
    }
    if (geometry.availability === 'unavailable') {
      missingGeometrySpecifications.push(Object.freeze({
        category: 'propeller',
        componentId: propeller.id,
        field: 'measuredSweptDiameterMm',
        availability: 'unavailable',
        metadata: geometry.metadata,
      }));
    }
  }
  for (const module of (options?.agriculturalModules ?? productionAgriculturalModules)) {
    const geometry = getTankGeometryMetadata(module.id, provenanceOptions);
    if (!geometry) {
      pushIssue({
        code: 'missing-provenance',
        severity: 'error',
        category: 'tankGeometry',
        componentId: module.id,
        field: 'modelledLiquidCavityLitres',
        message: `tankGeometry/${module.id} has no digital geometry provenance record.`,
        sourceReference: 'src/data/specificationProvenance.ts',
      });
    } else if (geometry.metadata.sourceReference.trim().length === 0
      || PLACEHOLDER_SOURCE_REFERENCES.has(geometry.metadata.sourceReference.trim().toLowerCase())) {
      pushIssue({
        code: 'missing-source-reference',
        severity: 'error',
        category: 'tankGeometry',
        componentId: module.id,
        field: 'modelledLiquidCavityLitres',
        message: 'Tank geometry provenance has an empty or placeholder source reference.',
        sourceReference: geometry.metadata.sourceReference,
      });
    }
  }

  // Ensure all metadata entries (including overrides and entries not reached by
  // current record lists) have non-empty source references.
  const checkedMetadataKeys = new Set<string>();
  for (const entry of getSpecificationMetadataEntries(provenanceOptions)) {
    const key = `${entry.category}:${entry.componentId}:${entry.field}`;
    if (checkedMetadataKeys.has(key)) continue;
    checkedMetadataKeys.add(key);
    if (entry.metadata.sourceReference.trim().length === 0
      || PLACEHOLDER_SOURCE_REFERENCES.has(entry.metadata.sourceReference.trim().toLowerCase())) {
      const already = issues.some((issue) => issue.code === 'missing-source-reference'
        && issue.category === entry.category
        && issue.componentId === entry.componentId
        && issue.field === entry.field);
      if (!already) {
        pushIssue({
          code: 'missing-source-reference',
          severity: 'error',
          category: entry.category,
          componentId: entry.componentId,
          field: entry.field,
          message: `${entry.category}/${entry.componentId}.${entry.field} metadata has an empty or placeholder source reference.`,
          sourceReference: entry.metadata.sourceReference,
        });
      }
    }
  }

  const issuesByCode = Object.fromEntries(
    issueCodeList.map((code) => [
      code,
      Object.freeze(issues.filter((issue) => issue.code === code)),
    ]),
  ) as Record<CatalogueQualityIssueCode, readonly CatalogueQualityIssue[]>;

  const massEntries = options?.massAccounting ?? getMassAccountingProvenanceEntries();
  const totalComponents = componentInventory.length;
  const populated = specificationInventory.filter((entry) => entry.availability !== 'missing').length;
  const report: CatalogueQualityReport = Object.freeze({
    totalComponents,
    componentsByCategory: Object.freeze({ ...componentsByCategory }),
    components: Object.freeze(componentInventory),
    specifications: Object.freeze({
      total: specificationInventory.length,
      populated,
      missing: specificationInventory.length - populated,
      sourceTypeCounts: Object.freeze({ ...sourceTypeCounts }),
      displayStatusCounts: Object.freeze({ ...displayStatusCounts }),
      entries: Object.freeze(specificationInventory),
      frameLayoutEntries: Object.freeze(frameLayoutEntries),
    }),
    issues: Object.freeze(issues),
    issuesByCode: Object.freeze(issuesByCode),
    missingSpecifications: Object.freeze(missingSpecifications),
    missingGeometrySpecifications: Object.freeze(missingGeometrySpecifications),
    estimatedValues: Object.freeze(estimatedValues),
    invalidNumericValues: issuesByCode['invalid-numeric-value'],
    inconsistentUnits: issuesByCode['inconsistent-unit'],
    duplicateComponentIds: Object.freeze(duplicateComponentIds),
    missingAssetMappings: Object.freeze(missingAssetMappings),
    conceptualComponentRecords: Object.freeze(conceptualComponentRecords),
    missingSourceReferences: issuesByCode['missing-source-reference'],
    unsupportedPerformanceClaims: issuesByCode['unsupported-performance-claim'],
    missingProvenance: issuesByCode['missing-provenance'],
    massAccounting: Object.freeze({
      entries: Object.freeze([...massEntries]),
      summary: summarizeMassAccountingProvenance(massEntries),
    }),
  });
  return report;
}

function framesForGeometryCheck() {
  return productionFrames.flatMap((frame) => {
    if (frame.id === 'frame-aster-960') {
      const geometry = getFrameGeometryMetadata(frame.id);
      return geometry ? [geometry] : [];
    }
    if (frame.id === 'frame-aster-680') {
      const core = getFrameGeometryMetadata(frame.id);
      const layouts = frame.allowedRotorCounts
        .map((armCount) => getFrameGeometryMetadata(frame.id, armCount))
        .filter((entry): entry is NonNullable<typeof entry> => Boolean(entry));
      return core ? [core, ...layouts] : layouts;
    }
    return frame.allowedRotorCounts
      .map((armCount) => getFrameGeometryMetadata(frame.id, armCount))
      .filter((entry): entry is NonNullable<typeof entry> => Boolean(entry));
  });
}
