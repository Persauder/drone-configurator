/**
 * Stable metadata for the conceptual VEGA internal electronics kit and
 * internal positioning. These are presentation-only modular objects under the
 * approved white shell; they are not validated mechanical/electrical parts.
 * The selected ESC uses its own VEGA V40/V55/V70 GLB family and is shown as a
 * conceptual grouped bank of separate individual modules.
 */
export const VEGA_INTERNAL_KIT_PATH = '/models/electronics/vega/vega_internal_electronics.glb';

export type VegaInternalSlotKey =
  | 'tray'
  | 'flight-controller'
  | 'gnss'
  | 'rc-receiver'
  | 'rc-antenna'
  | 'esc'
  | 'battery';

export interface VegaInternalSlotSpec {
  key: VegaInternalSlotKey;
  kitNodeName: string;
  runtimeName: string;
  label: string;
  role: string;
  required: boolean;
  componentId?: string;
  durationSeconds: number;
  dropHeight: number;
  /** Slot-local centre in VEGA frame coordinates for bay framing and checks. */
  slot: readonly [number, number, number];
}

const SLOTS: Readonly<Record<VegaInternalSlotKey, VegaInternalSlotSpec>> = {
  tray: {
    key: 'tray',
    kitNodeName: 'VegaInternalBay',
    runtimeName: 'VegaInternalBay',
    label: 'Internal electronics bay tray',
    role: 'internal-bay-tray',
    required: true,
    durationSeconds: 0,
    dropHeight: 0,
    slot: [0, 0.480, 0],
  },
  'flight-controller': {
    key: 'flight-controller',
    kitNodeName: 'VegaInternal_FC',
    runtimeName: 'VegaInternal_FlightController',
    label: 'Flight Controller',
    role: 'required-electronics',
    required: true,
    componentId: 'electronics-flight-controller',
    durationSeconds: 0.27,
    dropHeight: 0.075,
    slot: [0.065, 0.486, -0.015],
  },
  gnss: {
    key: 'gnss',
    kitNodeName: 'VegaInternal_GNSS',
    runtimeName: 'VegaInternal_GNSS',
    label: 'GNSS',
    role: 'required-electronics',
    required: true,
    componentId: 'electronics-gnss',
    durationSeconds: 0.25,
    dropHeight: 0.075,
    slot: [0.065, 0.486, 0.065],
  },
  'rc-receiver': {
    key: 'rc-receiver',
    kitNodeName: 'VegaInternal_RCReceiver',
    runtimeName: 'VegaInternal_RCReceiver',
    label: 'RC Receiver',
    role: 'required-electronics',
    required: true,
    componentId: 'electronics-rc-receiver',
    durationSeconds: 0.25,
    dropHeight: 0.075,
    slot: [0.065, 0.486, 0.135],
  },
  'rc-antenna': {
    key: 'rc-antenna',
    kitNodeName: 'VegaExternal_RCAntenna',
    runtimeName: 'VegaExternal_RCAntenna',
    label: 'RC Antenna (RC Receiver companion)',
    role: 'rc-antenna-companion',
    required: true,
    durationSeconds: 0.24,
    dropHeight: 0,
    slot: [-0.100, 0.486, -0.175],
  },
  esc: {
    key: 'esc',
    kitNodeName: 'VegaInternal_ESC',
    runtimeName: 'VegaInternal_ESC',
    label: 'Selected ESC',
    role: 'selected-esc',
    required: false,
    durationSeconds: 0.28,
    dropHeight: 0.075,
    // Centre of the rear internal bay strip reserved for the grouped V40/V55/V70
    // individual ESC bank (4 modules in Quad, 6 in Hexa).
    slot: [0.029, 0.486, -0.144],
  },
  battery: {
    key: 'battery',
    kitNodeName: 'VegaInternal_Battery',
    runtimeName: 'VegaInternal_Battery',
    label: 'Selected battery',
    role: 'selected-battery',
    required: false,
    durationSeconds: 0.30,
    dropHeight: 0.085,
    slot: [-0.055, 0.486, 0.020],
  },
};

export const VEGA_INTERNAL_SLOTS = SLOTS;

export const VEGA_INTERNAL_REQUIRED_ORDER: readonly VegaInternalSlotKey[] = [
  'flight-controller',
  'gnss',
  'rc-receiver',
  'rc-antenna',
];

/** VEGA frame-space centre of the internal bay (used for camera framing). */
export const VEGA_INTERNAL_BAY_CENTER: readonly [number, number, number] = [0, 0.505, 0.0];

/** Grouped internal ESC-bank layout limits (metres, local VEGA frame space). */
export const VEGA_INTERNAL_ESC_BANK = Object.freeze({
  maxWidth: 0.200,
  maxDepth: 0.092,
  gap: 0.004,
});

/** Inspector camera offset from the bay centre when internals are shown.
 * A lower front-right angle looks under the lifted/slid-open shell so the
 * rear ESC bank, battery, FC, GNSS and receiver remain visible together. */
export const VEGA_INTERNAL_BAY_CAMERA_OFFSET: readonly [number, number, number] = [0.36, 0.22, 0.52];

export interface VegaInternalCameraTiming {
  focusSeconds: number;
  restoreSeconds: number;
  openSeconds: number;
  closeSeconds: number;
  liftHeight: number;
  slideBack: number;
  componentStagger: number;
}

/** Compact shared timing for shell motion and electronics install sequences. */
export const VEGA_SHELL_TIMING: VegaInternalCameraTiming = {
  focusSeconds: 0.30,
  restoreSeconds: 0.26,
  openSeconds: 0.34,
  closeSeconds: 0.30,
  liftHeight: 0.18,
  slideBack: 0.22,
  componentStagger: 0.07,
};

/** VEGA front-nose camera mount centre in VEGA frame space (Three.js Y-up).
 * Projected slightly forward of the nose face so the fixed chassis bracket
 * and side trunnion yoke remain visible below the white shell lip. */
export const VEGA_FRONT_CAMERA_SLOT: readonly [number, number, number] = [0, 0.430, 0.298];

export const VEGA_FRONT_CAMERA_TIMING = Object.freeze({
  focusSeconds: 0.28,
  installSeconds: 0.34,
  restoreSeconds: VEGA_SHELL_TIMING.restoreSeconds,
  /** Wrapper offset relative to the mount before the seating animation. */
  startOffset: [0, 0.045, 0.085] as readonly [number, number, number],
  /** Viewer camera offset from the front camera when focusing on its mount. */
  focusOffset: [0.24, 0.11, 0.36] as readonly [number, number, number],
});

/** Dynamic pitch-tilt joint for the integrated VEGA front RGB camera.
 * Positive degrees look upward; negative degrees look downward. The visual
 * pivot sits at the side mounting ears, leaving the fixed chassis mount in
 * place while the camera head rotates. */
export const VEGA_FRONT_CAMERA_TILT = Object.freeze({
  pivot: [0, 0.004, -0.010] as readonly [number, number, number],
  minDegrees: -30,
  maxDegrees: 10,
  defaultDegrees: 0,
  /** Maximum angular travel speed of the smoothed runtime tilt animation. */
  degreesPerSecond: 70,
  /** Optional automatic demonstration sweep range and speed. */
  sweepMinDegrees: -26,
  sweepMaxDegrees: 8,
  sweepDegreesPerSecond: 18,
});

export function vegaInternalSlot(key: VegaInternalSlotKey): VegaInternalSlotSpec {
  return SLOTS[key];
}
