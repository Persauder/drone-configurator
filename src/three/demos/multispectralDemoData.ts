export type MultispectralStageId =
  | 'idle'
  | 'takeoff'
  | 'identification'
  | 'activation'
  | 'scanning'
  | 'problems'
  | 'completion';

export type MultispectralCameraMode = 'rgb' | 'multispectral';

export interface MultispectralStageDefinition {
  readonly id: Exclude<MultispectralStageId, 'idle'>;
  readonly index: number;
  readonly label: string;
  readonly shortLabel: string;
  readonly status: string;
  readonly description: string;
  readonly start: number;
  readonly end: number;
}

/** Target duration ~25-35 s; reuses the approved flight animation passes. */
export const MULTISPECTRAL_DEMO_DURATION = 33.7;
export const MULTISPECTRAL_ANIMATION_OFFSET = 4.1;
export const MULTISPECTRAL_ANIMATION_OFFSET_START = 9.4;

export const MULTISPECTRAL_STAGES: readonly MultispectralStageDefinition[] = Object.freeze([
  {
    id: 'takeoff',
    index: 1,
    label: 'Stage 1 / 6 — Takeoff',
    shortLabel: 'Takeoff',
    status: 'RGB camera feed active',
    description: 'Configured VEGA lifts off on the approved cinematic takeoff while the normal RGB camera feed and wide third-person view are displayed.',
    start: 0,
    end: 4.2,
  },
  {
    id: 'identification',
    index: 2,
    label: 'Stage 2 / 6 — Field identification',
    shortLabel: 'Field ID',
    status: 'Field identified',
    description: 'The existing field boundary visualization and agricultural minimap identify the selected square field while terrain stays naturally colored.',
    start: 4.2,
    end: 6.4,
  },
  {
    id: 'activation',
    index: 3,
    label: 'Stage 3 / 6 — Multispectral activation',
    shortLabel: 'Activation',
    status: 'Multispectral scan active',
    description: 'The simulated multispectral visualization activates through a smooth false-color transition with a compact vegetation condition legend.',
    start: 6.4,
    end: 9.4,
  },
  {
    id: 'scanning',
    index: 4,
    label: 'Stage 4 / 6 — Field scanning',
    shortLabel: 'Scanning',
    status: 'Simulated scan in progress',
    description: 'VEGA follows the approved scripted agricultural flight while the predefined vegetation condition map gradually accumulates beneath the scanned area.',
    start: 9.4,
    end: 25.9,
  },
  {
    id: 'problems',
    index: 5,
    label: 'Stage 5 / 6 — Problem areas',
    shortLabel: 'Stress areas',
    status: 'Predefined stress regions',
    description: 'Several predefined vegetation stress regions are highlighted with subtle outlines and small informational markers showing their simulated condition category.',
    start: 25.9,
    end: 29.2,
  },
  {
    id: 'completion',
    index: 6,
    label: 'Stage 6 / 6 — Completion',
    shortLabel: 'Complete',
    status: 'Simulated analysis complete',
    description: 'A wide cinematic overview holds VEGA with the completed vegetation condition map and a compact simulated analysis report.',
    start: 29.2,
    end: 33.7,
  },
]);

export function mepClamp01(value: number): number {
  return Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
}

function smootherStep(value: number): number {
  const t = mepClamp01(value);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

export function getMultispectralStage(elapsed: number): {
  stage: MultispectralStageDefinition;
  progress: number;
} {
  const clamped = Math.max(0, Math.min(MULTISPECTRAL_DEMO_DURATION, elapsed));
  const stage = MULTISPECTRAL_STAGES.find((item) =>
    clamped >= item.start && (clamped < item.end || item.id === 'completion'))
    ?? MULTISPECTRAL_STAGES[MULTISPECTRAL_STAGES.length - 1];
  const duration = Math.max(0.001, stage.end - stage.start);
  return {
    stage,
    progress: mepClamp01((clamped - stage.start) / duration),
  };
}

/** Maps multispectral timeline to the shared approved presentation animation. */
export function getMultispectralAnimationTime(elapsed: number): number {
  if (elapsed <= MULTISPECTRAL_ANIMATION_OFFSET_START) {
    return Math.max(0, Math.min(36, elapsed));
  }
  return Math.max(0, Math.min(36, elapsed + MULTISPECTRAL_ANIMATION_OFFSET));
}

/**
 * Camera profile timeline: establishing and normal follow match the approved
 * flight timeline; Stage 5 keeps close follow while problem areas are shown,
 * then Stage 6 performs the final wide completion pullback.
 */
export function getMultispectralCameraTime(elapsed: number): number {
  if (elapsed <= MULTISPECTRAL_ANIMATION_OFFSET_START) return Math.max(0, elapsed);
  if (elapsed < 25.9) {
    return Math.max(0, Math.min(30, elapsed + MULTISPECTRAL_ANIMATION_OFFSET));
  }
  if (elapsed < 29.2) return 30;
  const completion = MULTISPECTRAL_STAGES[MULTISPECTRAL_STAGES.length - 1];
  const u = mepClamp01((elapsed - completion.start) / (completion.end - completion.start));
  return 30 + u * 6;
}

export function getMultispectralBoundaryReveal(elapsed: number): number {
  if (elapsed < 4.2) return 0;
  if (elapsed >= 6.4) return 1;
  return smootherStep((elapsed - 4.2) / 2.2);
}

export function getMultispectralRouteReveal(elapsed: number): number {
  if (elapsed < 4.8) return 0;
  if (elapsed >= 8.8) return 1;
  return smootherStep((elapsed - 4.8) / 4.0);
}

export function getMultispectralScanProgress(elapsed: number): number {
  if (elapsed <= 6.4) return 0;
  if (elapsed < 9.4) {
    return 0.14 * smootherStep((elapsed - 6.4) / 3.0);
  }
  if (elapsed < 25.9) {
    const progress = (elapsed - 9.4) / (25.9 - 9.4);
    return 0.14 + 0.86 * progress;
  }
  return 1;
}

export function getMultispectralProblemReveal(elapsed: number): number {
  if (elapsed <= 25.9) return 0;
  if (elapsed >= 29.2) return 1;
  return smootherStep(Math.min(1, (elapsed - 25.9) / 1.1));
}

export function getMultispectralTransitionFlash(animationSample: { transitionFlash: number }): number {
  return Math.max(0, Math.min(1, animationSample.transitionFlash));
}
