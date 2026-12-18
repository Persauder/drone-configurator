import type {
  MassAccountingClassification,
  MassAccountingProvenanceEntry,
  MassInclusionStatus,
} from '../configurator/massAccountingProvenance';
import { frames } from './frames';
import { motors } from './motors';
import { propellers } from './propellers';
import { propellerGuards } from './propellerGuards';
import { escs } from './escs';
import { batteries } from './batteries';
import { electronics } from './electronics';
import { agriculturalModules } from './agriculturalModules';

const entries: MassAccountingProvenanceEntry[] = [];

interface MassEntryInput {
  id: string;
  category: string;
  name: string;
  componentId?: string;
  catalogueField?: string;
  classifications: readonly MassAccountingClassification[];
  countedInCalculator: boolean;
  separateCatalogMassEntry: boolean;
  estimated: boolean;
  missingMassData: boolean;
  potentiallyDuplicated: boolean;
  inclusionStatus: MassInclusionStatus;
  sourceReference: string;
  note: string;
}

function add(input: MassEntryInput): void {
  entries.push(Object.freeze({
    ...input,
    classifications: Object.freeze([...input.classifications]),
  }));
}

const threeBladeDerivedMassIds = new Set([
  'propeller-p8038-3',
  'propeller-p8038-3-guarded',
  'propeller-p9045-3',
  'propeller-p9045-3-guarded',
]);

for (const frame of frames) {
  let note = 'Frame mass is a project catalogue baseline and is counted once per configuration.';
  if (frame.id === 'frame-aster-450') {
    note = 'Counted once from the resolved frame profile. Catalogue mass is 0.45 kg; the 7.44 g battery tray/strap estimate is not a separate web entry and whether it is included is unverified. Arms, motor housings, mounts and fasteners have no sub-mass records.';
  } else if (frame.id === 'frame-aster-680') {
    note = 'Counted once from the resolved frame profile (Phase 2.4.4 recalibrated PROJECT_ESTIMATE modular masses: Quad 1.50 kg, Hexa 1.95 kg). No documented component breakdown confirms whether arms, landing supports, upper shell, motor mounts, payload cradle, internal bay and hardware are included.';
  } else if (frame.id === 'frame-aster-960') {
    note = 'Counted once from the resolved frame profile; reserved/unimplemented frame with no production geometry and no component mass breakdown.';
  }
  const estimatedFrame = frame.id === 'frame-aster-680';
  add({
    id: `mass:frame:${frame.id}`,
    category: 'frame',
    name: frame.name,
    componentId: frame.id,
    catalogueField: 'weightKg',
    classifications: estimatedFrame ? ['individually-counted', 'estimated'] : ['individually-counted'],
    countedInCalculator: true,
    separateCatalogMassEntry: true,
    estimated: estimatedFrame,
    missingMassData: false,
    potentiallyDuplicated: false,
    inclusionStatus: 'unverified',
    sourceReference: estimatedFrame
      ? 'src/data/frames.ts; src/data/frameLayoutProfiles.ts; src/data/frameMassProfiles.ts (Phase 2.4.4 PROJECT_ESTIMATE); src/configurator/calculator.ts'
      : 'src/data/frames.ts; src/configurator/calculator.ts',
    note,
  });
}

for (const motor of motors) {
  const conceptual = motor.coaxial === true || motor.conceptual === true;
  add({
    id: `mass:motor:${motor.id}`,
    category: 'motor',
    name: motor.name,
    componentId: motor.id,
    catalogueField: conceptual ? undefined : 'weightKg',
    classifications: conceptual ? ['unknown'] : ['individually-counted'],
    countedInCalculator: !conceptual,
    separateCatalogMassEntry: !conceptual,
    estimated: false,
    missingMassData: conceptual,
    potentiallyDuplicated: false,
    inclusionStatus: conceptual ? 'unknown' : 'not-applicable',
    sourceReference: conceptual
      ? 'src/data/motors.ts; src/configurator/calculator.ts coaxial unavailability'
      : 'src/data/motors.ts; src/configurator/calculator.ts',
    note: conceptual
      ? 'Conceptual coaxial motor intentionally omits validated mass. Coaxial total mass is unavailable; missing mass is not treated as a verified zero and is not replaced with two standard motors.'
      : 'Counted once per physical arm/motor-block in standard configurations. Catalogue mass does not state whether motor housings/mount hardware are included.',
  });
}

for (const propeller of propellers) {
  const isEstimate = propeller.estimated === true || threeBladeDerivedMassIds.has(propeller.id);
  add({
    id: `mass:propeller:${propeller.id}`,
    category: 'propeller',
    name: propeller.name,
    componentId: propeller.id,
    catalogueField: 'weightKg',
    classifications: isEstimate ? ['individually-counted', 'estimated'] : ['individually-counted'],
    countedInCalculator: true,
    separateCatalogMassEntry: true,
    estimated: isEstimate,
    missingMassData: false,
    potentiallyDuplicated: false,
    inclusionStatus: 'unverified',
    sourceReference: propeller.estimated === true || threeBladeDerivedMassIds.has(propeller.id)
      ? 'src/data/propellers.ts estimates/derived mass comments; src/configurator/calculator.ts'
      : 'src/data/propellers.ts; src/configurator/calculator.ts',
    note: propeller.estimated === true
      ? 'Project mass estimate counted per represented propeller. The catalogue mass does not state whether hubs/caps/adapters are included.'
      : threeBladeDerivedMassIds.has(propeller.id)
        ? 'Mesh-volume-derived mass estimate counted per represented propeller. The catalogue mass does not state whether hubs/caps/adapters are included.'
        : 'Catalogue mass counted per represented propeller. The catalogue mass does not state whether hubs/caps/adapters are included.',
  });
}

for (const guard of propellerGuards) {
  add({
    id: `mass:propellerGuard:${guard.id}`,
    category: 'propellerGuard',
    name: guard.name,
    componentId: guard.id,
    catalogueField: 'weightKg',
    classifications: ['individually-counted', 'estimated'],
    countedInCalculator: true,
    separateCatalogMassEntry: true,
    estimated: true,
    missingMassData: false,
    potentiallyDuplicated: false,
    inclusionStatus: 'not-applicable',
    sourceReference: 'src/data/propellerGuards.ts; src/configurator/calculator.ts',
    note: 'Documented geometric mass estimate at assumed density; counted once per rotor only when a guarded propeller configuration is selected. Separate from blade mass.',
  });
}

for (const esc of escs) {
  add({
    id: `mass:esc:${esc.id}`,
    category: 'esc',
    name: esc.name,
    componentId: esc.id,
    catalogueField: 'weightKg',
    classifications: ['individually-counted'],
    countedInCalculator: true,
    separateCatalogMassEntry: true,
    estimated: false,
    missingMassData: false,
    potentiallyDuplicated: false,
    inclusionStatus: 'not-applicable',
    sourceReference: 'src/data/escs.ts; src/configurator/calculator.ts',
    note: esc.topology === '4in1'
      ? 'Catalogue mass counted once as one central 4-in-1 module; VEGA/grouped visual clones are presentation-only and not separate mass.'
      : 'Catalogue mass counted once per physical arm for individual ESC topology.',
  });
}

for (const battery of batteries) {
  add({
    id: `mass:battery:${battery.id}`,
    category: 'battery',
    name: battery.name,
    componentId: battery.id,
    catalogueField: 'weightKg',
    classifications: ['individually-counted'],
    countedInCalculator: true,
    separateCatalogMassEntry: true,
    estimated: false,
    missingMassData: false,
    potentiallyDuplicated: false,
    inclusionStatus: 'not-applicable',
    sourceReference: 'src/data/batteries.ts; src/configurator/calculator.ts',
    note: 'Catalogue mass counted once per configuration. Visual battery case/shape does not derive or validate mass.',
  });
}

for (const component of electronics) {
  const unavailable = component.specificationsUnavailable === true;
  const referenceEstimated = component.id === 'electronics-multispectral-camera';
  add({
    id: `mass:electronics:${component.id}`,
    category: 'electronics',
    name: component.name,
    componentId: component.id,
    catalogueField: unavailable ? undefined : 'weightKg',
    classifications: unavailable
      ? ['unknown']
      : referenceEstimated
        ? ['individually-counted', 'estimated']
        : ['individually-counted'],
    countedInCalculator: !unavailable,
    separateCatalogMassEntry: !unavailable,
    estimated: referenceEstimated,
    missingMassData: unavailable,
    potentiallyDuplicated: false,
    inclusionStatus: unavailable ? 'unknown' : 'not-applicable',
    sourceReference: unavailable
      ? 'src/data/electronics.ts (specificationsUnavailable); src/configurator/calculator.ts mass status'
      : referenceEstimated
        ? 'https://www.mapir.camera/products/survey3w-camera-red-green-nir-rgn-ndvi; src/data/electronics.ts; docs/mathematical-model/03-6-electronics-accounting.md'
        : 'src/data/electronics.ts; src/configurator/calculator.ts',
    note: unavailable
      ? 'Mass intentionally unspecified. Calculator mass status reports the missing component and marks accounting incomplete; the missing value is not a verified zero.'
      : referenceEstimated
        ? 'Project-estimate simulation mass of 0.050 kg based on the MAPIR Survey3W RGN (NDVI) reference camera mass without internal battery; conceptual VEGA integration is not an exact MAPIR product. Counted once when installed; mounting bracket/fastener hardware remains tracked separately as unresolved.'
        : 'Catalogue mass counted once when installed. Required electronics are auto-installed by frame/context policy without adding duplicate records.',
  });
}

for (const module of agriculturalModules) {
  add({
    id: `mass:agriculturalModule:${module.id}`,
    category: 'agriculturalModule',
    name: module.name,
    componentId: module.id,
    catalogueField: 'emptyMassKg',
    classifications: ['individually-counted', 'estimated'],
    countedInCalculator: true,
    separateCatalogMassEntry: true,
    estimated: true,
    missingMassData: false,
    potentiallyDuplicated: false,
    inclusionStatus: 'unverified',
    sourceReference: 'src/data/agriculturalModules.ts; src/configurator/calculator.ts',
    note: 'Simulation-assumption empty mass counted once when the tank is installed; not manufacturer data. Tank mounting brackets/bolts are visually represented but no separate mass is specified; inclusion in empty mass is unverified.',
  });
}

// Additional structural/hardware mass uncertainties from the Phase 2.2 audit.
add({
  id: 'mass:frame-aster-450-structural-accessories',
  category: 'frame-structure',
  name: 'Aster 450 arms, motor housings, mounts, landing/hardware',
  classifications: ['unknown'],
  countedInCalculator: false,
  separateCatalogMassEntry: false,
  estimated: false,
  missingMassData: true,
  potentiallyDuplicated: true,
  inclusionStatus: 'unverified',
  sourceReference: 'Phase 2.2 mass accounting audit; src/data/frames.ts; Aster 450 Blender assets',
  note: 'Arms, housings, mounts, bolts and structural accessories are modelled with no separate catalogue mass. Whether they are included in the 0.45 kg frame mass is unverified; adding a separate mass could double-count. No geometry-derived density assignment is made.',
});
add({
  id: 'mass:frame-aster-680-structural-accessories',
  category: 'frame-structure',
  name: 'VEGA arms, landing supports, upper shell, motor mounts, payload cradle, internal bay/hardware',
  classifications: ['unknown'],
  countedInCalculator: false,
  separateCatalogMassEntry: false,
  estimated: false,
  missingMassData: true,
  potentiallyDuplicated: true,
  inclusionStatus: 'unverified',
  sourceReference: 'Phase 2.2 mass accounting audit; Phase 2.4.4 recalibration; src/data/frames.ts; src/data/frameMassProfiles.ts; VEGA Blender assets',
  note: 'Phase 2.4.4 provides a provisional PROJECT_ESTIMATE modular breakdown (Quad 1.50 kg / Hexa 1.95 kg) for shared chassis/tray/landing/cradle, shell, arms and motor mounts; physical verification and whether additional internal bay/hardware is included remain unverified. This audit entry stays excluded from the calculator to avoid double-counting; no arbitrary extra mass or percentage is added.',
});
add({
  id: 'mass:aster450-battery-tray-straps',
  category: 'battery-tray',
  name: 'Aster 450 top battery tray and straps',
  classifications: ['estimated', 'potentially-duplicated'],
  countedInCalculator: false,
  separateCatalogMassEntry: false,
  estimated: true,
  missingMassData: false,
  potentiallyDuplicated: true,
  inclusionStatus: 'unverified',
  sourceReference: 'Aster 450 Blender workspace battery tray report via Phase 2.2 mass accounting audit',
  note: 'Documented Blender estimate of 7.44 g for the tray/strap assembly at assumed tray/strap densities. It is not a separate web catalogue mass entry; whether it is already inside 0.45 kg frame mass is unverified, so adding it could duplicate mass.',
});
add({
  id: 'mass:motor-housings-and-mounts',
  category: 'motor-hardware',
  name: 'VEGA arm-end motor housings and motor mounting hardware',
  classifications: ['unknown', 'potentially-duplicated'],
  countedInCalculator: false,
  separateCatalogMassEntry: false,
  estimated: false,
  missingMassData: true,
  potentiallyDuplicated: true,
  inclusionStatus: 'unverified',
  sourceReference: 'public/models/motors/medium/vega_arm_end_housing.glb; src/data/motors.ts; src/data/frames.ts',
  note: 'Housing/mount hardware is visually attached with standard motors but has no separate catalogue mass. Inclusion in motor or frame catalogue mass is unknown; no arbitrary value assigned.',
});
add({
  id: 'mass:propeller-hubs-caps-adapters',
  category: 'propeller-hardware',
  name: 'Propeller hubs, retaining caps, adapters and fasteners',
  classifications: ['unknown', 'potentially-duplicated'],
  countedInCalculator: false,
  separateCatalogMassEntry: false,
  estimated: false,
  missingMassData: true,
  potentiallyDuplicated: true,
  inclusionStatus: 'unverified',
  sourceReference: 'public/models/propellers/**; src/data/propellers.ts; Phase 2.2 mass accounting audit',
  note: 'Visual propeller assets include hubs, retaining caps and adapters; catalog propeller masses do not state whether these parts are included. Adding separate mass could duplicate propeller mass.',
});
add({
  id: 'mass:rc-antenna-companion',
  category: 'electronics-companion',
  name: 'RC Antenna companion geometry',
  classifications: ['unknown'],
  countedInCalculator: false,
  separateCatalogMassEntry: false,
  estimated: false,
  missingMassData: true,
  potentiallyDuplicated: false,
  inclusionStatus: 'unknown',
  sourceReference: 'src/three/electronicsModels.ts; public/models/electronics/rc-antenna/small_rc_antenna.glb',
  note: 'Loaded as a visual companion of the required RC receiver; it has no separate catalogue mass record and is not included in electronics mass accounting.',
});
add({
  id: 'mass:vega-internal-electronics-hardware',
  category: 'electronics-hardware',
  name: 'VEGA internal electronics bay tray, cables, connectors, straps and fasteners',
  classifications: ['unknown'],
  countedInCalculator: false,
  separateCatalogMassEntry: false,
  estimated: false,
  missingMassData: true,
  potentiallyDuplicated: false,
  inclusionStatus: 'unverified',
  sourceReference: 'public/models/electronics/vega/vega_internal_electronics.glb; VEGA Blender workspace',
  note: 'Visual-only internal kit hardware has no separate mass entries. Selected battery/ESC catalog masses are counted separately; whether kit hardware mass is inside frame mass is unknown.',
});
add({
  id: 'mass:vega-front-camera-bracket-hardware',
  category: 'electronics-hardware',
  name: 'VEGA front camera bracket and mounting hardware',
  classifications: ['unknown'],
  countedInCalculator: false,
  separateCatalogMassEntry: false,
  estimated: false,
  missingMassData: true,
  potentiallyDuplicated: false,
  inclusionStatus: 'unverified',
  sourceReference: 'src/three/scene/vegaFrontCameraBracket.ts; src/three/vegaInternalModels.ts',
  note: 'Procedural bracket/fasteners have no separate mass record; whether they are included in the camera or frame catalogue mass is unverified.',
});
add({
  id: 'mass:wiring-harnesses',
  category: 'wiring',
  name: 'Wiring harnesses, battery leads and ESC cables',
  classifications: ['unknown'],
  countedInCalculator: false,
  separateCatalogMassEntry: false,
  estimated: false,
  missingMassData: true,
  potentiallyDuplicated: false,
  inclusionStatus: 'unverified',
  sourceReference: 'VEGA internal kit GLB; Aster battery tray power-lead GLBs; Phase 2.2 mass accounting audit',
  note: 'No separate mass entries exist and no generic percentage allowance is added. Whether any wiring mass is included in parent catalog masses is unknown.',
});
add({
  id: 'mass:connectors-and-pins',
  category: 'connectors',
  name: 'Power/signal connectors and pins',
  classifications: ['unknown'],
  countedInCalculator: false,
  separateCatalogMassEntry: false,
  estimated: false,
  missingMassData: true,
  potentiallyDuplicated: false,
  inclusionStatus: 'unknown',
  sourceReference: 'Battery/ESC/internal kit/Aster tray GLBs; Phase 2.2 mass accounting audit',
  note: 'No separate connector mass entries exist and no generic allowance is added. Missing separate mass data is recorded; not treated as verified zero.',
});
add({
  id: 'mass:fasteners',
  category: 'fasteners',
  name: 'Screws, bolts, nuts, rivets and threaded inserts',
  classifications: ['unknown'],
  countedInCalculator: false,
  separateCatalogMassEntry: false,
  estimated: false,
  missingMassData: true,
  potentiallyDuplicated: false,
  inclusionStatus: 'unverified',
  sourceReference: 'Production frame/component GLBs; Phase 2.2 mass accounting audit',
  note: 'Fasteners are modelled throughout assets but have no separate catalogue mass entries. No arbitrary fastener percentage or material-density mass is added; inclusion in parent masses is unverified.',
});
add({
  id: 'mass:tank-mounting-brackets',
  category: 'tank-hardware',
  name: 'Agricultural tank mounting brackets, flange and mounting bolts',
  classifications: ['unknown', 'potentially-duplicated'],
  countedInCalculator: false,
  separateCatalogMassEntry: false,
  estimated: false,
  missingMassData: true,
  potentiallyDuplicated: true,
  inclusionStatus: 'unverified',
  sourceReference: 'public/models/agricultural/tanks/*.glb; Phase 2.2 agricultural tank audit',
  note: 'Tank visual assets include mounting flange/bolts/details. No separate mass is specified; whether these details are represented inside the estimated tank empty mass or frame mass is unverified. Adding separate mass could double-count.',
});
add({
  id: 'mass:liquid-payload',
  category: 'payload',
  name: 'Selected liquid payload mass',
  classifications: ['individually-counted'],
  countedInCalculator: true,
  separateCatalogMassEntry: false,
  estimated: false,
  missingMassData: false,
  potentiallyDuplicated: false,
  inclusionStatus: 'not-applicable',
  sourceReference: 'src/data/agriculturalModules.ts WATER_KG_PER_LITRE; src/configurator/calculator.ts',
  note: 'Derived declared simulation conversion 1 L water = 1 kg; payloadKg is counted once and is not duplicated as a separate liquid mass.',
});

export const massAccountingProvenanceEntries: readonly MassAccountingProvenanceEntry[] =
  Object.freeze(entries);
