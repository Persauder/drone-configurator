import {
  VEGETATION_CONDITIONS,
  VEGETATION_PROBLEM_REGIONS,
  getVegetationConditionStats,
  type VegetationConditionId,
} from './vegetationConditionMap';

export interface VegetationAnalysisRow {
  readonly id: VegetationConditionId;
  readonly label: string;
  readonly colorHex: string;
  readonly percentage: number;
}

export interface VegetationAnalysisReport {
  readonly title: 'VEGETATION ANALYSIS';
  readonly subtitle: 'Simulated results';
  readonly rows: readonly VegetationAnalysisRow[];
  readonly totalPercentage: number;
  readonly scanCoveragePercent: number;
  readonly problemRegionCount: number;
  readonly overallCondition: string;
  readonly simulated: true;
  readonly disclaimer: string;
}

/**
 * Report derived only from the predefined deterministic simulation map and
 * scan progress. No real multispectral processing or agricultural measurement
 * is performed.
 */
export function createVegetationAnalysisReport(options: {
  scanProgress: number;
}): VegetationAnalysisReport {
  const stats = getVegetationConditionStats();
  const rows: VegetationAnalysisRow[] = VEGETATION_CONDITIONS.map((category) => ({
    id: category.id,
    label: category.label,
    colorHex: category.colorHex,
    percentage: stats.percentages[category.id],
  }));
  const totalPercentage = rows.reduce((sum, row) => sum + row.percentage, 0);
  const scan = Math.max(0, Math.min(1, Number.isFinite(options.scanProgress)
    ? options.scanProgress : 0));
  return {
    title: 'VEGETATION ANALYSIS',
    subtitle: 'Simulated results',
    rows,
    totalPercentage,
    scanCoveragePercent: Math.round(scan * 100),
    problemRegionCount: VEGETATION_PROBLEM_REGIONS.length,
    overallCondition: stats.overallLabel,
    simulated: true,
    disclaimer: 'Simulated educational visualization — not real agricultural measurements or NDVI.',
  };
}
