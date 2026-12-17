/**
 * Normal-configuration animation timings. These affect only the interactive
 * component install/replace stages; Play Assembly and flight demos keep their
 * own timing.
 */
export interface SelectionTiming {
  /** Playback speed multiplier for the compacted source clip. */
  speed: number;
  /** Start offset between symmetric component groups, in seconds. */
  stagger?: number;
}

export const SELECTION_TIMING = {
  frame: { speed: 4.8 } satisfies SelectionTiming,
  motor: { speed: 2.0, stagger: 0.08 } satisfies SelectionTiming,
  propeller: { speed: 2.2, stagger: 0.06 } satisfies SelectionTiming,
  esc: { speed: 1.9 } satisfies SelectionTiming,
  battery: { speed: 2.6 } satisfies SelectionTiming,
  camera: { speed: 2.2 } satisfies SelectionTiming,
  gimbal: { speed: 2.0 } satisfies SelectionTiming,
  gimbalCamera: { speed: 2.0 } satisfies SelectionTiming,
} as const;

/** Battery removal tween before the next pack approaches. */
export const BATTERY_EXIT_DURATION = 0.22;

/** Modular compact guard installation: four guards with a short stagger. */
export const PROP_GUARD_TIMING = {
  duration: 0.13,
  stagger: 0.04,
  total: 3 * 0.04 + 0.13,
} as const;

/** Required-electronics stage durations. */
export const ELECTRONICS_TIMING: Readonly<Record<string, number>> = {
  'electronics-flight-controller': 0.4,
  'electronics-gnss': 0.35,
  'electronics-rc-receiver': 0.35,
  'electronics-rc-antenna': 0.3,
};

/**
 * Modular VEGA frame transitions. Durations are driven by fixed phases so the
 * shell exchange, arm removal and arm installation stay concise and
 * deterministic. Core <-> layout settles in about 0.85-0.93 s; layout <-> layout
 * settles in about 1.28 s.
 */
export const VEGA_FRAME_TIMING = {
  shellLift: 0.18,
  shellSeat: 0.30,
  armRemove: 0.30,
  armInstall: 0.52,
  armStagger: 0.03,
  coreArmOverlap: 0.06,
  layoutArmOverlap: 0.04,
  shellLiftHeight: 0.12,
  shellSeatHeight: 0.10,
  armRadialOffset: 0.16,
  armVerticalOffset: 0.035,
} as const;
