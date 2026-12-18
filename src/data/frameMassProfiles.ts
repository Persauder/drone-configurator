import type {
  FrameMassAccountingClass,
  FrameMassScenario,
  FrameMassScenarioDefinition,
  FrameMassScenarioLayoutParameters,
  FrameStructuralMassEntry,
  FrameStructuralMassProfile,
} from '../configurator/frameMass';
import type { SpecificationMetadata } from '../configurator/specificationProvenance';

const SOURCE_REFERENCE_BASE =
  'src/data/frameMassProfiles.ts; Phase 2.4.4 recalibrated provisional modular frame mass simulation (PROJECT_ESTIMATE)';

const roundMass = (value: number): number => Number(value.toFixed(6));

const freezeEntry = (entry: FrameStructuralMassEntry): FrameStructuralMassEntry =>
  Object.freeze({ ...entry });

const freezeMetadata = (metadata: SpecificationMetadata): SpecificationMetadata =>
  Object.freeze({ ...metadata });

function sharedEntry(
  id: string,
  name: string,
  unitMassKg: number,
  note: string,
  inclusionReason: string,
  scenarioId: string,
): FrameStructuralMassEntry {
  return freezeEntry({
    id,
    name,
    scope: 'shared',
    accountingClass: 'shared-structural',
    unitMassKg,
    quantity: 1,
    totalMassKg: unitMassKg,
    unit: 'kg',
    sourceType: 'PROJECT_ESTIMATE',
    sourceReference: `${SOURCE_REFERENCE_BASE} (${scenarioId})`,
    verificationStatus: 'estimated',
    estimated: true,
    included: true,
    inclusionReason,
    note,
  });
}

function layoutEntry(
  id: string,
  name: string,
  unitMassKg: number,
  quantity: number,
  note: string,
  inclusionReason: string,
  scenarioId: string,
): FrameStructuralMassEntry {
  return freezeEntry({
    id,
    name,
    scope: 'layout-specific',
    accountingClass: 'layout-dependent',
    unitMassKg,
    quantity,
    totalMassKg: roundMass(unitMassKg * quantity),
    unit: 'kg',
    sourceType: 'PROJECT_ESTIMATE',
    sourceReference: `${SOURCE_REFERENCE_BASE} (${scenarioId})`,
    verificationStatus: 'estimated',
    estimated: true,
    included: true,
    inclusionReason,
    note,
  });
}

function excludedPolicyEntry(
  id: string,
  name: string,
  accountingClass: FrameMassAccountingClass,
  sourceType: FrameStructuralMassEntry['sourceType'],
  verificationStatus: FrameStructuralMassEntry['verificationStatus'],
  sourceReference: string,
  exclusionReason: string,
  note: string,
): FrameStructuralMassEntry {
  return freezeEntry({
    id,
    name,
    scope: 'excluded-policy',
    accountingClass,
    unitMassKg: undefined,
    quantity: 1,
    totalMassKg: undefined,
    unit: 'kg',
    sourceType,
    sourceReference,
    verificationStatus,
    estimated: false,
    included: false,
    exclusionReason,
    note,
  });
}

const EXCLUDED_HARDWARE_ALLOWANCE_ID = 'vega-structural-hardware-allowance';

const excludedHardwareAllowanceEntry: FrameStructuralMassEntry = excludedPolicyEntry(
  EXCLUDED_HARDWARE_ALLOWANCE_ID,
  'Structural hardware allowance',
  'unknown-mass',
  'UNKNOWN',
  'unavailable',
  'src/data/massAccountingProvenance.ts; Phase 2.3.1 unresolved mass registry',
  'No documented structural hardware allowance exists. Excluded from the numerical frame structural mass rather than adding an arbitrary fasteners/wiring/connector percentage; tracked as unresolved mass entries.',
  'Structural fasteners, wiring harnesses, connectors/pins and other unresolved hardware are not assigned invented mass and are not counted in the structural total.',
);

const excludedFramePolicyEntries: readonly FrameStructuralMassEntry[] = Object.freeze([
  excludedHardwareAllowanceEntry,
  excludedPolicyEntry(
    'vega-excluded-selected-propulsion',
    'Selected motors, propellers, propeller guards and ESC modules',
    'separately-selected',
    'DERIVED_VALUE',
    'derived',
    'src/configurator/calculator.ts; Phase 2.3.2 frame structural mass inclusion policy',
    'Separately selected propulsion components are counted by the calculator in their own mass categories; excluded from frame structural mass to avoid double mass accounting.',
    'Motors are counted per physical arm/motor block, propellers (and guards when selected) per represented rotor, and ESC modules by topology. None are duplicated in the frame profile.',
  ),
  excludedPolicyEntry(
    'vega-excluded-selected-battery-electronics',
    'Selected battery and electronics (flight controller, GNSS, RC receiver, camera, gimbal, multispectral sensor)',
    'separately-selected',
    'DERIVED_VALUE',
    'derived',
    'src/configurator/calculator.ts; Phase 2.3.2 frame structural mass inclusion policy',
    'Battery and selected electronics are counted once by the calculator; excluded from frame structural mass to avoid double mass accounting.',
    'The shared internal electronics tray entry covers tray structure only; electronics modules and battery are not duplicated in frame structure.',
  ),
  excludedPolicyEntry(
    'vega-excluded-selected-agricultural-payload',
    'Empty agricultural tank, liquid contents and generic payload',
    'separately-selected',
    'DERIVED_VALUE',
    'derived',
    'src/data/agriculturalModules.ts; src/configurator/calculator.ts; Phase 2.3.2 frame structural mass inclusion policy',
    'The empty tank mass, selected liquid volume/payload and generic payload are counted once by the calculator; excluded from frame structural mass.',
    'The shared payload cradle entry covers cradle structure only; nominal tank capacity is not mass and no liquid/payload mass is duplicated here.',
  ),
  excludedPolicyEntry(
    'vega-excluded-motor-housing-mount-hardware',
    'Arm-end motor housings and motor mounting hardware',
    'included-in-another-assembly',
    'UNKNOWN',
    'unverified',
    'public/models/motors/medium/vega_arm_end_housing.glb; src/data/massAccountingProvenance.ts',
    'No separate mass record exists; inclusion in the motor or frame assembly is unverified, so no separate mass is added and potential duplication is avoided.',
    'Tracked as mass:motor-housings-and-mounts in the Phase 2.3.1 mass accounting provenance registry.',
  ),
  excludedPolicyEntry(
    'vega-excluded-propeller-hub-hardware',
    'Propeller hubs, retaining caps, adapters and fasteners',
    'included-in-another-assembly',
    'UNKNOWN',
    'unverified',
    'public/models/propellers/**; src/data/massAccountingProvenance.ts',
    'Catalogue propeller masses do not state whether hub/cap/adapter hardware is included; no separate mass is added to avoid double counting.',
    'Tracked as mass:propeller-hubs-caps-adapters in the Phase 2.3.1 mass accounting provenance registry.',
  ),
  excludedPolicyEntry(
    'vega-excluded-tank-mounting-brackets',
    'Agricultural tank mounting brackets, flange and mounting bolts',
    'included-in-another-assembly',
    'UNKNOWN',
    'unverified',
    'public/models/agricultural/tanks/*.glb; src/data/massAccountingProvenance.ts',
    'Tank mounting hardware has no separate mass; whether it is inside the tank empty-mass estimate, payload cradle estimate or frame mass is unverified, so no separate mass is added.',
    'Tracked as mass:tank-mounting-brackets in the Phase 2.3.1 mass accounting provenance registry.',
  ),
]);

function sharedEntriesForScenario(
  scenario: FrameMassScenarioDefinition,
): readonly FrameStructuralMassEntry[] {
  const { shared, id } = scenario;
  return Object.freeze([
    sharedEntry(
      'vega-shared-central-chassis',
      'Central chassis',
      shared.centralChassisKg,
      'Provisional estimate for the shared VEGA lower chassis/arm-hub structure. Excludes separately counted selected motors, propellers, ESC modules, flight controller, GNSS, RC receiver, camera, gimbal, multispectral sensor, battery, empty tank and payload/liquid mass.',
      'Included once as the shared VEGA central structure for all physical layouts; inherited by X8/X12.',
      id,
    ),
    sharedEntry(
      'vega-shared-electronics-tray',
      'Internal electronics tray',
      shared.electronicsTrayKg,
      'Provisional estimate for the shared internal electronics bay tray structure only. Separately counted flight controller, GNSS, RC receiver, camera and multispectral electronics are excluded; internal wiring/connectors/fasteners remain unresolved and are not added as an arbitrary allowance.',
      'Included once as shared VEGA structure; electronics modules themselves are counted separately by the calculator.',
      id,
    ),
    sharedEntry(
      'vega-shared-landing-supports',
      'Landing supports',
      shared.landingSupportsKg,
      'Provisional estimate for the shared VEGA landing supports. Geometry is unchanged; no mass is inferred from external dimensions or a generic density applied to the complete Blender model.',
      'Included once as shared VEGA structure; not duplicated in layout-specific arm or shell estimates.',
      id,
    ),
    sharedEntry(
      'vega-shared-payload-cradle',
      'Payload cradle',
      shared.payloadCradleKg,
      'Provisional estimate for the shared underbody payload cradle structure only. Excludes separately counted empty agricultural tank mass, selected liquid volume/payload and tank mounting brackets (tracked as unresolved).',
      'Included once as shared VEGA structure; selected tank and payload are counted separately and not duplicated here.',
      id,
    ),
  ]);
}

function layoutEntriesForScenario(
  scenario: FrameMassScenarioDefinition,
  layoutName: 'Quad' | 'Hexa',
  armCount: number,
  layout: FrameMassScenarioLayoutParameters,
): readonly FrameStructuralMassEntry[] {
  return Object.freeze([
    layoutEntry(
      'vega-upper-shell',
      'Upper shell',
      layout.upperShellKg,
      1,
      `${layoutName} upper shell provisional ${scenario.id} estimate. Quad and Hexa use different shell geometry; Hexa is provisionally heavier in the active scenario. No generic density is applied to the complete Blender model.`,
      `Included once for the ${layoutName} physical layout${layoutName === 'Quad' ? '; inherited unchanged by coaxial VEGA X8' : '; inherited unchanged by coaxial VEGA X12'}.`,
      scenario.id,
    ),
    layoutEntry(
      'vega-structural-arm-assemblies',
      'Arms',
      layout.armAssemblyUnitKg,
      armCount,
      'Per-arm structural assembly provisional estimate (arm tube/clamp/latch/structural hardware). Quantity equals the physical arm count (4 or 6), never represented coaxial rotors or propellers.',
      `Included ${armCount} times for the ${layoutName} physical arm layout; coaxial variants inherit the physical arm layout and do not multiply structural arm mass by represented propellers.`,
      scenario.id,
    ),
    layoutEntry(
      'vega-frame-owned-motor-mount-structures',
      'Motor mounting structures',
      layout.motorMountUnitKg,
      armCount,
      'Frame-owned motor mounting structures provisional estimate, one per physical arm. Excludes separately selected motors and separately counted propulsion components; removable motor adapter/housing mass remains unresolved in the Phase 2.3.1 provenance registry.',
      `Included ${armCount} times for the ${layoutName} physical arm layout; coaxial motor-specific mass remains separate and unavailable.`,
      scenario.id,
    ),
  ]);
}

interface ScenarioInput {
  readonly id: string;
  readonly name: string;
  readonly status: FrameMassScenarioDefinition['status'];
  readonly description: string;
  readonly shared: FrameMassScenarioDefinition['shared'];
  readonly quad: FrameMassScenarioLayoutParameters;
  readonly hexa: FrameMassScenarioLayoutParameters;
  readonly assumptions: readonly string[];
}

const scenarioInputs: readonly ScenarioInput[] = [
  {
    id: 'recalibrated-provisional-2-4-4',
    name: 'Phase 2.4.4 recalibrated provisional model (active default)',
    status: 'active-provisional-default',
    description: 'Phase 2.4.4 recalibrated educational modular allocation based on the approved Scenario B structural mass targets: Quad 1.50 kg and Hexa 1.95 kg. Shared structure 0.58 kg; Quad adds shell 0.30 kg, 4 arms x 0.12 kg and 4 motor mounts x 0.035 kg; Hexa adds shell 0.44 kg, 6 arms x 0.12 kg and 6 motor mounts x 0.035 kg. Marked PROJECT_ESTIMATE; not a measured or manufacturer-verified mass specification.',
    shared: {
      centralChassisKg: 0.30,
      electronicsTrayKg: 0.05,
      landingSupportsKg: 0.14,
      payloadCradleKg: 0.09,
    },
    quad: {
      upperShellKg: 0.30,
      armAssemblyUnitKg: 0.12,
      motorMountUnitKg: 0.035,
    },
    hexa: {
      upperShellKg: 0.44,
      armAssemblyUnitKg: 0.12,
      motorMountUnitKg: 0.035,
    },
    assumptions: [
      'Shared central chassis + electronics tray + landing supports + payload cradle = 0.30 + 0.05 + 0.14 + 0.09 = 0.58 kg Phase 2.4.4 PROJECT_ESTIMATE allowance.',
      'Quad shell 0.30 kg + 4 arms x 0.12 kg + 4 motor mounts x 0.035 kg = 0.92 kg layout-specific provisional estimate; Quad total 0.58 + 0.92 = 1.50 kg.',
      'Hexa shell 0.44 kg + 6 arms x 0.12 kg + 6 motor mounts x 0.035 kg = 1.37 kg layout-specific provisional estimate; Hexa total 0.58 + 1.37 = 1.95 kg.',
      'Values are transparent rounded Phase 2.4.4 PROJECT_ESTIMATE simulation assumptions; they are not derived from Blender external dimensions, a generic model density, or manufacturer data, and require physical measurement before engineering use.',
    ],
  },
  {
    id: 'conservative-provisional',
    name: 'Conservative lighter modular estimate (review only)',
    status: 'review-only-provisional',
    description: 'Lower provisional simulation scenario for review only; not active in production calculations. Demonstrates smaller shared and per-arm estimates while retaining an explicit Hexa differential.',
    shared: {
      centralChassisKg: 0.24,
      electronicsTrayKg: 0.04,
      landingSupportsKg: 0.11,
      payloadCradleKg: 0.07,
    },
    quad: {
      upperShellKg: 0.14,
      armAssemblyUnitKg: 0.10,
      motorMountUnitKg: 0.028,
    },
    hexa: {
      upperShellKg: 0.18,
      armAssemblyUnitKg: 0.10,
      motorMountUnitKg: 0.028,
    },
    assumptions: [
      'Shared subtotal 0.46 kg; Quad total 1.112 kg; Hexa total 1.408 kg.',
      'Review-only provisional scenario; not used in production calculations until approved.',
    ],
  },
  {
    id: 'heavier-hexa-review',
    name: 'Higher Hexa differential estimate (review only)',
    status: 'review-only-provisional',
    description: 'Higher provisional simulation scenario for review only; not active in production calculations. Represents a heavier shared structure and larger Hexa arm/shell differential.',
    shared: {
      centralChassisKg: 0.29,
      electronicsTrayKg: 0.05,
      landingSupportsKg: 0.13,
      payloadCradleKg: 0.09,
    },
    quad: {
      upperShellKg: 0.18,
      armAssemblyUnitKg: 0.11,
      motorMountUnitKg: 0.032,
    },
    hexa: {
      upperShellKg: 0.23,
      armAssemblyUnitKg: 0.12,
      motorMountUnitKg: 0.035,
    },
    assumptions: [
      'Shared subtotal 0.56 kg; Quad total 1.308 kg; Hexa total 1.72 kg.',
      'Review-only provisional scenario; not used in production calculations until approved.',
    ],
  },
];

function buildProfile(
  scenario: ScenarioInput,
  layoutName: 'Quad' | 'Hexa',
): FrameStructuralMassProfile {
  const armCount = layoutName === 'Quad' ? 4 : 6;
  const sharedEntries = sharedEntriesForScenario(scenario as FrameMassScenarioDefinition);
  const layoutSpecificEntries = layoutEntriesForScenario(
    scenario as FrameMassScenarioDefinition,
    layoutName,
    armCount,
    layoutName === 'Quad' ? scenario.quad : scenario.hexa,
  );
  const excludedEntries = excludedFramePolicyEntries;
  const entries = Object.freeze([...sharedEntries, ...layoutSpecificEntries, ...excludedEntries]);
  const sharedSubtotalKg = roundMass(sharedEntries.reduce(
    (sum, entry) => sum + (entry.totalMassKg ?? 0), 0,
  ));
  const layoutSpecificSubtotalKg = roundMass(layoutSpecificEntries.reduce(
    (sum, entry) => sum + (entry.totalMassKg ?? 0), 0,
  ));
  const totalMassKg = roundMass(sharedSubtotalKg + layoutSpecificSubtotalKg);
  const complete = [...sharedEntries, ...layoutSpecificEntries].every(
    (entry) => entry.totalMassKg !== undefined
      && Number.isFinite(entry.totalMassKg)
      && entry.totalMassKg >= 0,
  );
  const estimated = [...sharedEntries, ...layoutSpecificEntries].some((entry) => entry.estimated);
  const provenance = freezeMetadata({
    sourceType: 'PROJECT_ESTIMATE',
    sourceReference: `${SOURCE_REFERENCE_BASE} (${scenario.id})`,
    estimated: true,
    verificationStatus: 'estimated',
    note: `${layoutName} VEGA structural mass provisional simulation profile (${scenario.name}). ${scenario.description} Not a measured physical mass or manufacturer-verified specification.`,
    unit: 'kg',
  });
  return Object.freeze({
    frameId: 'frame-aster-680',
    frameName: 'VEGA',
    scenarioId: scenario.id,
    layoutName,
    armCount,
    entries,
    excludedEntries,
    sharedEntries,
    layoutSpecificEntries,
    sharedSubtotalKg,
    layoutSpecificSubtotalKg,
    totalMassKg,
    complete,
    estimated,
    assumptions: Object.freeze([...scenario.assumptions]),
    provenance,
  });
}

export const frameMassScenarioDefinitions: readonly FrameMassScenarioDefinition[] =
  Object.freeze(scenarioInputs.map((scenario) => Object.freeze({
    ...scenario,
    shared: Object.freeze({ ...scenario.shared }),
    quad: Object.freeze({ ...scenario.quad }),
    hexa: Object.freeze({ ...scenario.hexa }),
    assumptions: Object.freeze([...scenario.assumptions]),
  })));

export const frameMassScenarios: readonly FrameMassScenario[] = Object.freeze(
  scenarioInputs.map((scenario) => {
    const quad = buildProfile(scenario, 'Quad');
    const hexa = buildProfile(scenario, 'Hexa');
    return Object.freeze({
      id: scenario.id,
      name: scenario.name,
      status: scenario.status,
      description: scenario.description,
      assumptions: Object.freeze([...scenario.assumptions]),
      profiles: Object.freeze([quad, hexa]),
      quadTotalMassKg: quad.totalMassKg,
      hexaTotalMassKg: hexa.totalMassKg,
    });
  }),
);

export const ACTIVE_FRAME_MASS_SCENARIO_ID = 'recalibrated-provisional-2-4-4' as const;

const activeScenario = frameMassScenarios.find(
  (scenario) => scenario.id === ACTIVE_FRAME_MASS_SCENARIO_ID,
);
if (!activeScenario) {
  throw new Error('Active provisional frame mass scenario is missing.');
}

/** Active production VEGA Quad/Hexa structural mass profiles. */
export const frameMassProfiles: readonly FrameStructuralMassProfile[] = activeScenario.profiles;

export function getActiveFrameMassProfile(
  frameId: string,
  armCount: number,
): FrameStructuralMassProfile | undefined {
  return frameMassProfiles.find(
    (profile) => profile.frameId === frameId && profile.armCount === armCount,
  );
}

const activeQuadProfile = getActiveFrameMassProfile('frame-aster-680', 4);
const activeHexaProfile = getActiveFrameMassProfile('frame-aster-680', 6);
if (!activeQuadProfile || !activeHexaProfile) {
  throw new Error('Active VEGA Quad/Hexa frame mass profiles are missing.');
}

/** Included shared structural entries from the active scenario. */
export const activeSharedFrameMassEntries: readonly FrameStructuralMassEntry[] =
  activeQuadProfile.sharedEntries;

/** Unknown/separately-selected/included-elsewhere policy exclusions from the active profile. */
export const activeExcludedFrameMassEntries: readonly FrameStructuralMassEntry[] =
  activeQuadProfile.excludedEntries;

/** Shared included structural subtotal for VEGA Core (layout-specific remainder unresolved). */
export const activeSharedFrameMassSubtotalKg = activeQuadProfile.sharedSubtotalKg;

export const activeVegaFrameMassTotals = Object.freeze({
  quadMassKg: activeQuadProfile.totalMassKg,
  hexaMassKg: activeHexaProfile.totalMassKg,
  sharedMassKg: activeQuadProfile.sharedSubtotalKg,
});
