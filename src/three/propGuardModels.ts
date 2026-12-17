export interface PropellerGuardAsset {
  id: string;
  path: string;
  sourceRoot: string;
}

const propellerGuardModels: Readonly<Record<string, PropellerGuardAsset>> = {
  'propguard-compact-9in': {
    id: 'propguard-compact-9in',
    path: '/models/prop-guards/small/compact_prop_guard_9in.glb',
    sourceRoot: 'SmallQuad_PropGuard_Compact_9in',
  },
  'propguard-compact-8in': {
    id: 'propguard-compact-8in',
    path: '/models/prop-guards/small/compact_prop_guard_8in.glb',
    sourceRoot: 'SmallQuad_PropGuard_Compact_8in',
  },
};

export function resolvePropellerGuardModel(id?: string): PropellerGuardAsset | undefined {
  return id ? propellerGuardModels[id] : undefined;
}
