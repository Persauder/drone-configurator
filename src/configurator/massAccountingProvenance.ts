import {
  massAccountingProvenanceEntries,
} from '../data/massAccountingProvenance';

export const MASS_ACCOUNTING_CLASSIFICATIONS = [
  'individually-counted',
  'included-in-parent-component',
  'estimated',
  'unknown',
  'potentially-duplicated',
] as const;

export type MassAccountingClassification =
  (typeof MASS_ACCOUNTING_CLASSIFICATIONS)[number];

export type MassInclusionStatus =
  | 'verified'
  | 'unverified'
  | 'unknown'
  | 'not-applicable';

export interface MassAccountingProvenanceEntry {
  readonly id: string;
  readonly category: string;
  readonly name: string;
  readonly componentId?: string;
  readonly catalogueField?: string;
  readonly classifications: readonly MassAccountingClassification[];
  /** True when the current calculator includes this mass term (if value is present). */
  readonly countedInCalculator: boolean;
  /** True when the component catalog record stores its own mass field. */
  readonly separateCatalogMassEntry: boolean;
  readonly estimated: boolean;
  /** True when no separate mass value exists and no verified inclusion is known. */
  readonly missingMassData: boolean;
  readonly potentiallyDuplicated: boolean;
  readonly inclusionStatus: MassInclusionStatus;
  readonly sourceReference: string;
  readonly note: string;
}

export function getMassAccountingProvenanceEntries(): readonly MassAccountingProvenanceEntry[] {
  return massAccountingProvenanceEntries;
}

export function resolveMassAccountingProvenance(
  id: string | undefined,
): MassAccountingProvenanceEntry | undefined {
  if (!id) return undefined;
  return massAccountingProvenanceEntries.find((entry) => entry.id === id);
}

export interface MassAccountingProvenanceSummary {
  readonly totalEntries: number;
  readonly individuallyCounted: number;
  readonly estimated: number;
  readonly unknown: number;
  readonly potentiallyDuplicated: number;
  readonly missingMassDataIds: readonly string[];
  readonly unverifiedInclusionIds: readonly string[];
  readonly potentiallyDuplicatedIds: readonly string[];
}

export function summarizeMassAccountingProvenance(
  entries: readonly MassAccountingProvenanceEntry[] = massAccountingProvenanceEntries,
): MassAccountingProvenanceSummary {
  return Object.freeze({
    totalEntries: entries.length,
    individuallyCounted: entries.filter((entry) =>
      entry.classifications.includes('individually-counted')).length,
    estimated: entries.filter((entry) => entry.estimated).length,
    unknown: entries.filter((entry) => entry.classifications.includes('unknown')).length,
    potentiallyDuplicated: entries.filter((entry) => entry.potentiallyDuplicated).length,
    missingMassDataIds: Object.freeze(entries
      .filter((entry) => entry.missingMassData)
      .map((entry) => entry.id)),
    unverifiedInclusionIds: Object.freeze(entries
      .filter((entry) => entry.inclusionStatus === 'unverified')
      .map((entry) => entry.id)),
    potentiallyDuplicatedIds: Object.freeze(entries
      .filter((entry) => entry.potentiallyDuplicated)
      .map((entry) => entry.id)),
  });
}
