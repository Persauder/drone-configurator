import type { Frame } from './types';
import { resolveFrameArmCounts } from './frameLayoutProfiles';

/** Resolve layout compatibility from the selected frame's resolved layout profiles. */
export function resolveRotorCount(
  frame: Frame | undefined,
  requested: number | undefined,
  autoSelectSingle = true,
): number | undefined {
  if (!frame) return undefined;
  const armCounts = resolveFrameArmCounts(frame);
  if (requested !== undefined && armCounts.includes(requested)) return requested;
  return autoSelectSingle && armCounts.length === 1
    ? armCounts[0]
    : undefined;
}
