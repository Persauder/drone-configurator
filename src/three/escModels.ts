// Stable catalog IDs for the Aster 450 central 4-in-1 ESC family and the
// VEGA V40/V55/V70 individual ESC concept models.
export interface VegaEscAsset {
  id: string;
  path: string;
  root: string;
  label: string;
}

const ASTER_ESC_MODELS: Readonly<Record<string, string>> = {
  'esc-v25': '/models/escs/small/esc_v25_4in1.glb',
  'esc-v35': '/models/escs/small/esc_v35_4in1.glb',
  'esc-v45': '/models/escs/small/esc_v45_4in1.glb',
};

export const VEGA_ESC_MODELS: Readonly<Record<string, VegaEscAsset>> = {
  'esc-v40': {
    id: 'esc-v40',
    path: '/models/escs/vega/esc_v40.glb',
    root: 'VegaESC_V40',
    label: 'V40',
  },
  'esc-v55': {
    id: 'esc-v55',
    path: '/models/escs/vega/esc_v55.glb',
    root: 'VegaESC_V55',
    label: 'V55',
  },
  'esc-v70': {
    id: 'esc-v70',
    path: '/models/escs/vega/esc_v70.glb',
    root: 'VegaESC_V70',
    label: 'V70',
  },
};

const escModels: Readonly<Record<string, string>> = {
  ...ASTER_ESC_MODELS,
  ...Object.fromEntries(Object.values(VEGA_ESC_MODELS).map((asset) => [asset.id, asset.path])),
};

export function resolveEscModel(escId?: string): string | undefined {
  return escId ? escModels[escId] : undefined;
}

export function resolveVegaEscAsset(escId?: string): VegaEscAsset | undefined {
  return escId ? VEGA_ESC_MODELS[escId] : undefined;
}
