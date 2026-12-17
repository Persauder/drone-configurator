import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const bundle = await build({
  stdin: {
    contents: "export * from './src/three/frameModels'; export * from './src/three/motorModels'; export * from './src/three/propellerModels'; export * from './src/three/escModels'; export * from './src/three/batteryModels'; export * from './src/three/assemblyModels';",
    resolveDir: root,
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
});
const { resolveFrameModel, resolveMotorModel, resolveMotorAsset, resolvePropellerModel, resolveEscModel, resolveBatteryModel,
  resolveVegaEscAsset, resolveVegaBatteryAsset,
  ASTER_PROPELLER_HANDEDNESS, PROPELLER_CAP_PATH, resolveAssemblyModel,
  resolvePresentationModel, VEGA_QUAD_PROPELLER_HANDEDNESS,
  VEGA_HEXA_PROPELLER_HANDEDNESS, isVegaPropellerId, vegaPropellerHandedness,
  resolveVegaCoaxialLowerModel } = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`
);


function glbPositions(bytes, glb) {
  const jsonLength = bytes.readUInt32LE(12);
  const binHeader = 20 + jsonLength;
  const binLength = bytes.readUInt32LE(binHeader);
  const binStart = binHeader + 8;
  assert.equal(bytes.readUInt32LE(binHeader + 4), 0x004e4942);
  const positions = [];
  for (const mesh of glb.meshes) {
    for (const primitive of mesh.primitives) {
      const accessor = glb.accessors[primitive.attributes.POSITION];
      assert.equal(accessor.componentType, 5126);
      assert.equal(accessor.type, 'VEC3');
      const view = glb.bufferViews[accessor.bufferView];
      const stride = view.byteStride ?? 12;
      const start = binStart + (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
      for (let index = 0; index < accessor.count; index++) {
        const offset = start + index * stride;
        positions.push([bytes.readFloatLE(offset), bytes.readFloatLE(offset + 4),
          bytes.readFloatLE(offset + 8)]);
      }
    }
  }
  return positions;
}

function parseGlb(bytes) {
  assert.equal(bytes.readUInt32LE(0), 0x46546c67);
  const length = bytes.readUInt32LE(12);
  return JSON.parse(bytes.subarray(20, 20 + length).toString('utf8'));
}

function glbNodePositions(bytes, glb, nodeName) {
  const node = glb.nodes.find((item) => item.name === nodeName);
  assert.ok(node && node.mesh !== undefined, `${nodeName}: mesh node`);
  const jsonLength = bytes.readUInt32LE(12);
  const binHeader = 20 + jsonLength;
  const binStart = binHeader + 8;
  const positions = [];
  for (const primitive of glb.meshes[node.mesh].primitives) {
    const accessor = glb.accessors[primitive.attributes.POSITION];
    const view = glb.bufferViews[accessor.bufferView];
    const stride = view.byteStride ?? 12;
    const start = binStart + (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
    for (let index = 0; index < accessor.count; index++) {
      const offset = start + index * stride;
      positions.push([bytes.readFloatLE(offset), bytes.readFloatLE(offset + 4),
        bytes.readFloatLE(offset + 8)]);
    }
  }
  return positions;
}

test('stable frame and motor IDs resolve to separate approved assets', () => {
  assert.equal(resolveFrameModel('frame-aster-450', 4).path,
    '/models/frames/aster-450/aster_450_quad.glb');
  assert.equal(resolveAssemblyModel('frame-aster-450', 4),
    '/models/animations/aster-450/aster450_full_assembly.glb');
  assert.equal(resolvePresentationModel('frame-aster-450', 4),
    '/models/animations/aster-450/aster450_full_assembly_presentation.glb');
  for (const [id, rotors] of [['frame-aster-450', 6], ['frame-aster-680', 4], ['frame-aster-960', 8]]) {
    assert.equal(resolveAssemblyModel(id, rotors), undefined);
    assert.equal(resolvePresentationModel(id, rotors), undefined);
  }
  assert.equal(resolveMotorModel('motor-m2216'), '/models/motors/small/small_motor_open.glb');
  assert.equal(resolveMotorModel('motor-m2814'), '/models/motors/small/m2814_700kv.glb');
  assert.equal(resolveMotorModel('motor-m3110'), '/models/motors/small/m3110_650kv.glb');
  const m2216 = resolveMotorAsset('motor-m2216');
  const m2814 = resolveMotorAsset('motor-m2814');
  const m3110 = resolveMotorAsset('motor-m3110');
  assert.ok(m2216 && m2814 && m3110);
  assert.equal(new Set([m2216.path, m2814.path, m3110.path]).size, 3, 'three unique motor URLs');
  assert.equal(new Set([m2216.signature, m2814.signature, m3110.signature]).size, 3,
    'three unique source signatures');
  assert.equal(m2216.signature, 'SmallMotorOpen_Base');
  assert.equal(m2814.signature, 'SmallMotor_M2814_Base');
  assert.equal(m3110.signature, 'SmallMotor_M3110_Base');
  assert.equal(resolveMotorModel('motor-m3508'), '/models/motors/medium/m3508_580kv.glb');
  assert.equal(resolveMotorModel('motor-m4012'), '/models/motors/medium/m4012_400kv.glb');
  assert.equal(resolveMotorModel('motor-m5010'), '/models/motors/medium/m5010_320kv.glb');
  assert.equal(resolveMotorModel('motor-vega-coaxial-reinforced'),
    '/models/motors/medium/vega_coaxial_reinforced.glb');
  for (const removed of [
    'motor-vega-coaxial-m3508', 'motor-vega-coaxial-m4012', 'motor-vega-coaxial-m5010',
  ]) {
    assert.equal(resolveMotorModel(removed), undefined, `${removed} removed from active catalog`);
    assert.equal(resolveMotorAsset(removed), undefined, `${removed} asset removed`);
  }
  assert.equal(resolveMotorModel('motor-m6215'), undefined);
  const medium = ['motor-m3508', 'motor-m4012', 'motor-m5010'].map(resolveMotorAsset);
  assert.ok(medium.every(Boolean));
  assert.equal(new Set(medium.map((asset) => asset.path)).size, 3, 'three unique medium motor URLs');
  assert.equal(new Set(medium.map((asset) => asset.signature)).size, 3,
    'three unique medium source signatures');
  assert.equal(medium.every((asset) => asset.coaxial !== true), true);
  assert.equal(medium[0].signature, 'MediumMotor_M3508_Base');
  assert.equal(medium[1].signature, 'MediumMotor_M4012_Base');
  assert.equal(medium[2].signature, 'MediumMotor_M5010_Base');
  const coaxialAssets = ['motor-vega-coaxial-reinforced'].map(resolveMotorAsset);
  assert.equal(coaxialAssets.length, 1, 'exactly one reinforced coaxial motor option');
  assert.equal(coaxialAssets.every((asset) => asset?.coaxial === true), true);
  assert.equal(new Set(coaxialAssets.map((asset) => asset.path)).size, 1);
  assert.equal(coaxialAssets[0].signature, 'VegaCoaxialMotor_Reinforced_Housing');
  const p9045 = resolvePropellerModel('propeller-p9045');
  const p8038 = resolvePropellerModel('propeller-p8038-3');
  const p9045Three = resolvePropellerModel('propeller-p9045-3');
  assert.deepEqual(p9045, {
    cw: '/models/propellers/small/small_propeller_cw.glb',
    ccw: '/models/propellers/small/small_propeller_ccw.glb',
    bladeCount: 2,
  });
  assert.deepEqual(p8038, {
    cw: '/models/propellers/small/8in-3blade/cw.glb',
    ccw: '/models/propellers/small/8in-3blade/ccw.glb',
    bladeCount: 3,
  });
  assert.deepEqual(p9045Three, {
    cw: '/models/propellers/small/9in-3blade/cw.glb',
    ccw: '/models/propellers/small/9in-3blade/ccw.glb',
    bladeCount: 3,
  });
  assert.equal(new Set([p9045.cw, p8038.cw, p9045Three.cw]).size, 3,
    'three propeller IDs use distinct CW assets');
  assert.equal(new Set([p9045.ccw, p8038.ccw, p9045Three.ccw]).size, 3,
    'three propeller IDs use distinct CCW assets');
  assert.equal(resolvePropellerModel('propeller-p1045'), undefined);
  assert.equal(resolvePropellerModel(undefined), undefined);
  assert.deepEqual(ASTER_PROPELLER_HANDEDNESS, ['cw', 'ccw', 'cw', 'ccw']);
  assert.equal(PROPELLER_CAP_PATH, '/models/propellers/small/small_prop_retaining_cap.glb');

  const vegaModels = [
    ['propeller-vega-v240', 'v240', 2],
    ['propeller-vega-v280', 'v280', 2],
    ['propeller-vega-v300', 'v300', 2],
  ];
  for (const [id, stem, bladeCount] of vegaModels) {
    assert.equal(isVegaPropellerId(id), true, id);
    assert.deepEqual(resolvePropellerModel(id), {
      cw: `/models/propellers/vega/${stem}_cw.glb`,
      ccw: `/models/propellers/vega/${stem}_ccw.glb`,
      coaxialLowerCcw: `/models/propellers/vega/coaxial/${stem}_lower_ccw.glb`,
      bladeCount,
    }, id);
    assert.equal(resolveVegaCoaxialLowerModel(id),
      `/models/propellers/vega/coaxial/${stem}_lower_ccw.glb`, `${id} coaxial lower`);
  }
  assert.equal(isVegaPropellerId('propeller-p9045'), false);
  assert.equal(isVegaPropellerId(undefined), false);
  assert.equal(isVegaPropellerId('propeller-vega-v280-tri'), false,
    'removed three-blade VEGA option no longer resolves at runtime');
  assert.equal(resolvePropellerModel('propeller-vega-v280-tri'), undefined);
  assert.equal(resolveVegaCoaxialLowerModel('propeller-p9045'), undefined);
  assert.equal(resolveVegaCoaxialLowerModel('propeller-vega-v280-tri'), undefined);
  assert.equal(new Set(vegaModels.map(([id]) => id).map((id) => resolvePropellerModel(id).cw)).size, 3);
  assert.equal(new Set(vegaModels.map(([id]) => id).map((id) => resolvePropellerModel(id).ccw)).size, 3);
  assert.deepEqual(VEGA_QUAD_PROPELLER_HANDEDNESS, ['cw', 'ccw', 'cw', 'ccw']);
  assert.deepEqual(VEGA_HEXA_PROPELLER_HANDEDNESS, ['cw', 'ccw', 'cw', 'ccw', 'cw', 'ccw']);
  assert.deepEqual([0, 1, 2, 3].map((index) => vegaPropellerHandedness(4, index)),
    ['cw', 'ccw', 'cw', 'ccw']);
  assert.deepEqual([0, 1, 2, 3, 4, 5].map((index) => vegaPropellerHandedness(6, index)),
    ['cw', 'ccw', 'cw', 'ccw', 'cw', 'ccw']);
  assert.equal(vegaPropellerHandedness(8, 0), undefined);
  assert.equal(resolveEscModel('esc-v25'), '/models/escs/small/esc_v25_4in1.glb');
  assert.equal(resolveEscModel('esc-v35'), '/models/escs/small/esc_v35_4in1.glb');
  assert.equal(resolveEscModel('esc-v45'), '/models/escs/small/esc_v45_4in1.glb');
  assert.equal(resolveEscModel('esc-v40'), '/models/escs/vega/esc_v40.glb');
  assert.equal(resolveEscModel('esc-v55'), '/models/escs/vega/esc_v55.glb');
  assert.equal(resolveEscModel('esc-v70'), '/models/escs/vega/esc_v70.glb');
  assert.equal(new Set(['esc-v25', 'esc-v35', 'esc-v45'].map(resolveEscModel)).size, 3,
    'three unique Aster ESC URLs');
  assert.equal(new Set(['esc-v40', 'esc-v55', 'esc-v70'].map(resolveEscModel)).size, 3,
    'three unique VEGA ESC URLs');
  assert.equal(resolveVegaEscAsset('esc-v40').root, 'VegaESC_V40');
  assert.equal(resolveVegaEscAsset('esc-v55').root, 'VegaESC_V55');
  assert.equal(resolveVegaEscAsset('esc-v70').root, 'VegaESC_V70');
  assert.equal(resolveVegaEscAsset('esc-v25'), undefined);
  assert.equal(resolveBatteryModel('battery-b4-4000'),
    '/models/batteries/small/battery_light_b4-4000.glb');
  assert.equal(resolveBatteryModel('battery-b4-6000'),
    '/models/batteries/small/battery_balanced_b4-6000.glb');
  assert.equal(resolveBatteryModel('battery-b6-5000'),
    '/models/batteries/small/battery_endurance_b6-5000.glb');
  assert.equal(new Set(['battery-b4-4000', 'battery-b4-6000', 'battery-b6-5000']
    .map(resolveBatteryModel)).size, 3, 'three unique Aster battery URLs');
  assert.equal(resolveBatteryModel('battery-b6-10000'),
    '/models/batteries/vega/vega_battery_b6_10000.glb');
  assert.equal(resolveBatteryModel('battery-b8-12000'),
    '/models/batteries/vega/vega_battery_b8_12000.glb');
  assert.equal(resolveBatteryModel('battery-b12-16000'),
    '/models/batteries/vega/vega_battery_b12_16000.glb');
  assert.equal(new Set(['battery-b6-10000', 'battery-b8-12000', 'battery-b12-16000']
    .map(resolveBatteryModel)).size, 3, 'three unique VEGA battery URLs');
  assert.equal(resolveVegaBatteryAsset('battery-b6-10000').root, 'VegaBattery_B6_10000');
  assert.equal(resolveVegaBatteryAsset('battery-b8-12000').root, 'VegaBattery_B8_12000');
  assert.equal(resolveVegaBatteryAsset('battery-b12-16000').root, 'VegaBattery_B12_16000');
  assert.equal(resolveVegaBatteryAsset('battery-b4-4000'), undefined);
  assert.equal(resolveBatteryModel(undefined), undefined);
  assert.equal(resolveEscModel('esc-v90'), undefined);
  assert.equal(resolveEscModel('esc-v110'), undefined);
  assert.equal(resolveEscModel(undefined), undefined);
});

test('VEGA V40/V55/V70 ESC GLBs are distinct industrial conceptual models with editable sources', async () => {
  const specs = [
    {
      file: 'esc_v40.glb', id: 'esc-v40', root: 'VegaESC_V40',
      parts: ['VegaESC_V40_Body', 'VegaESC_V40_MountPlate', 'VegaESC_V40_HeatsinkBase',
        'VegaESC_V40_HeatsinkFin_01', 'VegaESC_V40_HeatsinkFin_05',
        'VegaESC_V40_PhasePad_01', 'VegaESC_V40_PowerPad_01'],
      absent: ['VegaESC_V40_CoolingFin_01', 'VegaESC_V40_HeavyFin_01'],
      minParts: 15,
    },
    {
      file: 'esc_v55.glb', id: 'esc-v55', root: 'VegaESC_V55',
      parts: ['VegaESC_V55_Body', 'VegaESC_V55_BaseFrame', 'VegaESC_V55_HeatsinkBase',
        'VegaESC_V55_CoolingFin_01', 'VegaESC_V55_CoolingFin_09',
        'VegaESC_V55_SideRail_L', 'VegaESC_V55_Vent_L_01',
        'VegaESC_V55_Capacitor_01', 'VegaESC_V55_TerminalBlock'],
      absent: ['VegaESC_V55_HeavyFin_01', 'VegaESC_V55_MetalChassis'],
      minParts: 30,
    },
    {
      file: 'esc_v70.glb', id: 'esc-v70', root: 'VegaESC_V70',
      parts: ['VegaESC_V70_MetalChassis', 'VegaESC_V70_MountFoot_01',
        'VegaESC_V70_HeatSpreader', 'VegaESC_V70_HeatsinkBase',
        'VegaESC_V70_HeavyFin_01', 'VegaESC_V70_HeavyFin_05',
        'VegaESC_V70_SideRib_L_01', 'VegaESC_V70_PhaseBlock',
        'VegaESC_V70_Capacitor_01', 'VegaESC_V70_Capacitor_03'],
      absent: ['VegaESC_V70_CoolingFin_01', 'VegaESC_V70_MountPlate'],
      minParts: 30,
    },
  ];
  const summaries = [];
  for (const spec of specs) {
    assert.equal(resolveEscModel(spec.id), `/models/escs/vega/${spec.file}`);
    assert.equal(resolveVegaEscAsset(spec.id).root, spec.root);
    const bytes = await readFile(new URL(`../public/models/escs/vega/${spec.file}`, import.meta.url));
    const glb = parseGlb(bytes);
    const names = new Set(glb.nodes.map((node) => node.name));
    assert.ok(names.has(spec.root), `${spec.file}: root ${spec.root}`);
    for (const part of spec.parts) assert.ok(names.has(part), `${spec.file}: ${part}`);
    for (const absent of spec.absent) assert.ok(!names.has(absent), `${spec.file}: not ${absent}`);
    assert.equal((glb.animations?.length ?? 0), 0, `${spec.file}: static asset`);
    const meshPrimitives = glb.meshes.reduce((sum, mesh) => sum + mesh.primitives.length, 0);
    assert.ok(meshPrimitives >= spec.minParts, `${spec.file}: detailed industrial part count`);
    const materials = new Set(glb.materials.map((material) => material.name));
    assert.ok(materials.has('VegaESC_Graphite'));
    assert.ok(materials.has('VegaESC_Metal') || materials.has('VegaESC_MetalLight'));
    assert.equal([...materials].some((name) => /SmallESC|SmallQuad/.test(name)), false);
    const loaded = await new Promise((resolve, reject) => {
      new GLTFLoader().parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
        '', resolve, reject);
    });
    loaded.scene.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(loaded.scene);
    const size = box.getSize(new THREE.Vector3());
    assert.ok(Math.abs(box.min.y) < 1e-5, `${spec.file}: base sits at Y=0`);
    summaries.push({ file: spec.file, x: size.x, y: size.y, z: size.z });
  }
  const [v40, v55, v70] = summaries;
  assert.ok(v40.x < v55.x && v55.x < v70.x,
    `distinct length progression V40 ${v40.x.toFixed(4)} < V55 ${v55.x.toFixed(4)} < V70 ${v70.x.toFixed(4)}`);
  assert.ok(v40.y < v55.y && v55.y < v70.y,
    `distinct height progression V40 ${v40.y.toFixed(4)} < V55 ${v55.y.toFixed(4)} < V70 ${v70.y.toFixed(4)}`);
  assert.ok(v40.z < v55.z && v55.z < v70.z, 'distinct width progression');
  const sources = await Promise.all(specs.map((spec) => readFile(
    `E:/Drone project/vega_medium/components/escs/vega_esc_${spec.id.replace('esc-', '')}.blend`,
  )));
  assert.equal(sources.every((source) => source.length > 1000), true,
    'editable Blender sources saved for all three models');
});

test('new small motor variants expose approved roots, anchors, materials and dimensions', async () => {
  for (const [filename, prefix, anchorY, outerDiameter, totalHeight] of [
    ['m2814_700kv.glb', 'SmallMotor_M2814', 0.029, 0.038, 0.033],
    ['m3110_650kv.glb', 'SmallMotor_M3110', 0.0295, 0.040, 0.034],
  ]) {
    const glb = parseGlb(await readFile(new URL(`../public/models/motors/small/${filename}`, import.meta.url)));
    const names = new Set(glb.nodes.map((node) => node.name));
    assert.ok(names.has(prefix), `${prefix} root`);
    for (const part of ['Base', 'Stator', 'Coils', 'Bell', 'TopRing', 'Bearing', 'Shaft',
      'PropellerMount']) {
      assert.ok(names.has(`${prefix}_${part}`), `${prefix}_${part}`);
    }
    assert.equal(glb.animations?.length ?? 0, 0);
    const materials = new Set(glb.materials?.map((material) => material.name));
    for (const material of ['Motor_DarkMetal', 'Motor_Black', 'Motor_Copper',
      'Motor_ShaftMetal', 'Motor_DarkBase']) {
      assert.ok(materials.has(material), material);
    }
    const anchor = glb.nodes.find((node) => node.name === `${prefix}_PropellerMount`);
    assert.ok(anchor);
    assert.equal(Math.round(anchor.translation[1] * 1e6) / 1e6, anchorY);
    const low = [Infinity, Infinity, Infinity];
    const high = [-Infinity, -Infinity, -Infinity];
    for (const node of glb.nodes) {
      if (node.mesh === undefined) continue;
      for (const primitive of glb.meshes[node.mesh].primitives) {
        const accessor = glb.accessors[primitive.attributes.POSITION];
        for (let axis = 0; axis < 3; axis++) {
          low[axis] = Math.min(low[axis], accessor.min[axis]);
          high[axis] = Math.max(high[axis], accessor.max[axis]);
        }
      }
    }
    assert.ok(Math.abs((high[0] - low[0]) - outerDiameter) < 1e-6, `${prefix} X diameter`);
    assert.ok(Math.abs((high[2] - low[2]) - outerDiameter) < 1e-6, `${prefix} Z diameter`);
    assert.ok(Math.abs(high[1] - totalHeight) < 1e-6, `${prefix} height`);
    assert.ok(Math.abs(low[1]) < 1e-6, `${prefix} base at Y=0`);
  }
});


test('VEGA medium motor family exposes distinct roots, anchors, materials and proportions', async () => {
  const specs = [
    ['m3508_580kv.glb', 'MediumMotor_M3508', 0.031, 0.05, 0.034],
    ['m4012_400kv.glb', 'MediumMotor_M4012', 0.039, 0.064, 0.0432],
    ['m5010_320kv.glb', 'MediumMotor_M5010', 0.051, 0.082, 0.057],
  ];
  const dimensions = [];
  for (const [filename, prefix, anchorY, outerDiameter, totalHeight] of specs) {
    const glb = parseGlb(await readFile(new URL(`../public/models/motors/medium/${filename}`, import.meta.url)));
    const names = new Set(glb.nodes.map((node) => node.name));
    assert.ok(names.has(prefix), `${prefix} root`);
    for (const part of ['Base', 'Stator', 'Coils', 'Bell', 'TopRing', 'Bearing', 'Shaft',
      'PropellerMount', 'CoolingFins', 'VentRing', 'AccentBand']) {
      assert.ok(names.has(`${prefix}_${part}`), `${prefix}_${part}`);
    }
    assert.equal(glb.animations?.length ?? 0, 0);
    const materials = new Set(glb.materials?.map((material) => material.name));
    for (const material of ['Motor_DarkBase', 'Motor_DarkMetal', 'Motor_Black', 'Motor_Copper',
      'Motor_ShaftMetal', 'Motor_Aluminum', 'Motor_Accent']) {
      assert.ok(materials.has(material), `${filename}: ${material}`);
    }
    const anchor = glb.nodes.find((node) => node.name === `${prefix}_PropellerMount`);
    assert.ok(anchor);
    assert.equal(Math.round(anchor.translation[1] * 1e6) / 1e6, anchorY);
    const low = [Infinity, Infinity, Infinity];
    const high = [-Infinity, -Infinity, -Infinity];
    for (const node of glb.nodes) {
      if (node.mesh === undefined) continue;
      for (const primitive of glb.meshes[node.mesh].primitives) {
        const accessor = glb.accessors[primitive.attributes.POSITION];
        for (let axis = 0; axis < 3; axis++) {
          low[axis] = Math.min(low[axis], accessor.min[axis]);
          high[axis] = Math.max(high[axis], accessor.max[axis]);
        }
      }
    }
    const diameter = Math.max(high[0] - low[0], high[2] - low[2]);
    assert.ok(Math.abs(diameter - outerDiameter) < 0.001, `${prefix} diameter ${diameter.toFixed(4)}`);
    assert.ok(Math.abs((high[1] - low[1]) - totalHeight) < 1e-4, `${prefix} height`);
    assert.ok(Math.abs(low[1]) < 1e-6, `${prefix} base at Y=0`);
    dimensions.push({ diameter, height: high[1] - low[1] });
  }
  assert.ok(dimensions[0].diameter < dimensions[1].diameter
    && dimensions[1].diameter < dimensions[2].diameter, 'medium motor diameter progression');
  assert.ok(dimensions[0].height < dimensions[1].height
    && dimensions[1].height < dimensions[2].height, 'medium motor height progression');
});

test('three-blade propeller GLBs expose their own roots, dimensions and blade geometry', async () => {
  for (const [directory, filename, expectedRoot, diameter, maxHeight] of [
    ['8in-3blade', 'cw.glb', 'SmallProp_8in_3Blade_CW', 0.204, 0.0101],
    ['8in-3blade', 'ccw.glb', 'SmallProp_8in_3Blade_CCW', 0.204, 0.0101],
    ['9in-3blade', 'cw.glb', 'SmallProp_9in_3Blade_CW', 0.229, 0.00981],
    ['9in-3blade', 'ccw.glb', 'SmallProp_9in_3Blade_CCW', 0.229, 0.00981],
  ]) {
    const bytes = await readFile(new URL(
      `../public/models/propellers/small/${directory}/${filename}`, import.meta.url));
    const glb = parseGlb(bytes);
    assert.deepEqual(glb.nodes.map((node) => node.name), [expectedRoot]);
    assert.equal(glb.animations?.length ?? 0, 0);
    assert.equal(glb.meshes.length, 1);
    let triangles = 0;
    for (const mesh of glb.meshes) {
      for (const primitive of mesh.primitives) {
        triangles += (glb.accessors[primitive.indices]?.count ?? 0) / 3;
      }
    }
    assert.equal(triangles, 3608, `${filename} triangles`);
    const positions = glbPositions(bytes, glb);
    const radius = Math.max(...positions.map(([x, , z]) => Math.hypot(x, z)));
    const lowY = Math.min(...positions.map(([, y]) => y));
    const highY = Math.max(...positions.map(([, y]) => y));
    assert.ok(Math.abs(radius * 2 - diameter) < 1e-5, `${filename} true diameter`);
    assert.ok(Math.abs(lowY) < 1e-6, `${filename} seating plane at Y=0`);
    assert.ok(Math.abs(highY - maxHeight) < 5e-5, `${filename} height`);
    assert.ok(Math.abs(Math.min(...positions.map(([x, , z]) => Math.hypot(x, z))) * 2 - 0.0051) < 1e-5,
      `${filename} 5.10 mm bore`);
    assert.deepEqual(glb.materials.map((material) => material.name), ['SmallProp_Graphite']);
  }
});

test('VEGA single reinforced coaxial motor exposes compact unified housing straddling the arm centerline with top/bottom mounts', async () => {
  const filename = 'vega_coaxial_reinforced.glb';
  const bottomSeat = -0.077;
  const topSeat = 0.0595;
  const topMost = 0.0655;
  const bottomMost = -0.081;
  const bytes = await readFile(new URL(`../public/models/motors/medium/${filename}`, import.meta.url));
  const glb = parseGlb(bytes);
  const root = 'VegaCoaxialMotor_Reinforced';
  const names = new Set(glb.nodes.map((node) => node.name));
  assert.ok(names.has(root), `${filename}: single product root`);
  for (const part of [
    'Housing', 'CoolingFinsLower', 'CoolingFinsUpper', 'CopperAccent',
    'MetalTrimLower', 'MetalTrimUpper', 'LowerOutput', 'UpperOutput',
    'BottomMountCollar', 'TopMountCollar', 'MountBoltsBottom', 'MountBoltsTop',
    'ArmClamp', 'ArmClampBand', 'TopPropellerMount', 'BottomPropellerMount',
  ]) {
    assert.ok(names.has(`${root}_${part}`), `${filename}: ${part}`);
  }
  assert.equal(names.has(`${root}_RetainingCap`), false);
  assert.equal(glb.nodes.some((node) => /Mast|UpperMotor|LowerMotor/.test(node.name)), false,
    `${filename}: integrated module has no separate motor/mast nodes`);
  assert.equal(glb.animations?.length ?? 0, 0);
  const materials = new Set(glb.materials.map((material) => material.name));
  assert.deepEqual([...materials].sort(), [
    'VegaCoaxialMotor_Carbon', 'VegaCoaxialMotor_Copper', 'VegaCoaxialMotor_Graphite',
    'VegaCoaxialMotor_Metal', 'VegaCoaxialMotor_MetalLight',
  ]);
  const materialNamesFor = (nodeName) => {
    const node = glb.nodes.find((item) => item.name === nodeName);
    assert.ok(node && node.mesh !== undefined, `${filename}: ${nodeName} mesh`);
    return [...new Set(glb.meshes[node.mesh].primitives.map(
      (primitive) => glb.materials[primitive.material].name,
    ))];
  };
  assert.deepEqual(materialNamesFor(`${root}_Housing`), ['VegaCoaxialMotor_Graphite'],
    `${filename}: wide graphite housing`);
  assert.deepEqual(materialNamesFor(`${root}_CoolingFinsLower`), ['VegaCoaxialMotor_Carbon']);
  assert.deepEqual(materialNamesFor(`${root}_MetalTrimLower`), ['VegaCoaxialMotor_Metal']);
  assert.deepEqual(materialNamesFor(`${root}_ArmClamp`), ['VegaCoaxialMotor_Carbon']);
  assert.deepEqual(materialNamesFor(`${root}_ArmClampBand`), ['VegaCoaxialMotor_Metal']);
  const topNode = glb.nodes.find((node) => node.name === `${root}_TopPropellerMount`);
  const bottomNode = glb.nodes.find((node) => node.name === `${root}_BottomPropellerMount`);
  assert.ok(topNode && bottomNode, `${filename}: top/bottom anchors`);
  assert.ok(Math.abs(topNode.translation[1] - topSeat) < 1e-6, `${filename}: top mount`);
  assert.ok(Math.abs(bottomNode.translation[1] - bottomSeat) < 1e-6, `${filename}: bottom mount`);
  assert.ok(Math.abs(topNode.translation[0]) < 1e-6 && Math.abs(topNode.translation[2]) < 1e-6);
  assert.ok(Math.abs(bottomNode.translation[0]) < 1e-6 && Math.abs(bottomNode.translation[2]) < 1e-6);
  assert.ok(topNode.translation[1] > 0, 'upper propeller mount sits above the arm centerline');
  assert.ok(bottomNode.translation[1] < 0, 'lower propeller mount sits below the arm centerline');
  assert.ok(topNode.translation[1] > bottomNode.translation[1]);
  const positions = glbPositions(bytes, glb);
  const lowY = Math.min(...positions.map(([, y]) => y));
  const highY = Math.max(...positions.map(([, y]) => y));
  assert.ok(Math.abs(lowY - bottomMost) < 1e-4, `${filename}: compact lower output height`);
  assert.ok(Math.abs(highY - topMost) < 1e-4, `${filename}: compact top boss height`);
  assert.ok(highY - lowY < 0.16, `${filename}: compact integrated module`);
  assert.ok(lowY < 0 && highY > 0, `${filename}: module straddles the arm centerline`);
  const housingPositions = glbNodePositions(bytes, glb, `${root}_Housing`);
  const housingRadius = Math.max(...housingPositions.map(([x, , z]) => Math.hypot(x, z)));
  assert.ok(housingRadius > 0.055 && housingRadius < 0.060,
    `${filename}: compact cylindrical housing/drum`);
  const housingLowY = Math.min(...housingPositions.map(([, y]) => y));
  const housingHighY = Math.max(...housingPositions.map(([, y]) => y));
  assert.ok(housingLowY < -0.045 && housingHighY > 0.045,
    `${filename}: compact housing extends visibly above and below the horizontal arm`);
  assert.ok(bottomNode.translation[1] < housingLowY && topNode.translation[1] > housingHighY,
    'propeller mounts sit beyond the housing body');
  const clampPositions = glbNodePositions(bytes, glb, `${root}_ArmClamp`);
  const clampMinX = Math.min(...clampPositions.map(([x]) => x));
  const clampMaxX = Math.max(...clampPositions.map(([x]) => x));
  const clampRadii = clampPositions.map(([, y, z]) => Math.hypot(y, z));
  const clampInner = Math.min(...clampRadii);
  const clampOuter = Math.max(...clampRadii);
  assert.ok(clampMinX < -0.058 && clampMaxX > -0.058,
    `${filename}: side clamp reaches inboard and overlaps the housing middle`);
  assert.ok(clampMaxX < 0, `${filename}: arm clamp sits on the inboard (-X) side`);
  assert.ok(clampInner > 0.0312 && clampInner < clampOuter,
    `${filename}: clamp bore clears the 31.2 mm arm tube`);
  assert.ok(clampOuter < 0.058,
    `${filename}: compact side clamp stays inside the housing radius`);
  for (const removed of ['vega_coaxial_m3508.glb', 'vega_coaxial_m4012.glb', 'vega_coaxial_m5010.glb']) {
    await assert.rejects(readFile(new URL(`../public/models/motors/medium/${removed}`, import.meta.url)),
      `${removed} removed from active runtime assets`);
  }
});

test('VEGA B6 10000/B8 12000/B12 16000 battery GLBs are distinct hard-case industrial concepts', async () => {
  const specs = [
    {
      id: 'battery-b6-10000', label: 'B6 10000', file: 'vega_battery_b6_10000.glb',
      root: 'VegaBattery_B6_10000', prefix: 'VegaBattery_B6_10000',
      parts: ['Case', 'TopPlate', 'HandleGrip', 'HandlePost_01', 'LEDPanel',
        'LED_01', 'LED_03', 'ConnectorGuard', 'ConnectorHousing',
        'ConnectorPin_01', 'SideRib_L_01', 'RubberFoot_01'],
      ledgerGlow: 3,
    },
    {
      id: 'battery-b8-12000', label: 'B8 12000', file: 'vega_battery_b8_12000.glb',
      root: 'VegaBattery_B8_12000', prefix: 'VegaBattery_B8_12000',
      parts: ['Case', 'ArmorFront', 'ArmorRear', 'TopRail_L', 'TopRail_R',
        'HandleGrip', 'LEDPanel', 'LED_01', 'LED_04', 'ConnectorGuard',
        'ConnectorHousing', 'SideRib_L_01', 'SideRib_L_04'],
      ledgerGlow: 4,
    },
    {
      id: 'battery-b12-16000', label: 'B12 16000', file: 'vega_battery_b12_16000.glb',
      root: 'VegaBattery_B12_16000', prefix: 'VegaBattery_B12_16000',
      parts: ['Case', 'ArmorFront', 'ArmorRear', 'TopInset', 'HandleGrip',
        'LEDPanel', 'LED_01', 'LED_05', 'ConnectorGuard', 'ConnectorHousing',
        'Latch_L_01', 'LatchAccent_L_01', 'SideRib_L_01', 'SideRib_L_05'],
      ledgerGlow: 5,
    },
  ];
  const summaries = [];
  for (const spec of specs) {
    assert.equal(resolveBatteryModel(spec.id), `/models/batteries/vega/${spec.file}`);
    assert.equal(resolveVegaBatteryAsset(spec.id).root, spec.root);
    const bytes = await readFile(new URL(`../public/models/batteries/vega/${spec.file}`, import.meta.url));
    const glb = parseGlb(bytes);
    const names = new Set(glb.nodes.map((node) => node.name));
    assert.ok(names.has(spec.root), `${spec.file}: root`);
    assert.ok(names.has('VegaBattery_' + spec.prefix.replace('VegaBattery_', '') + '_Case'));
    for (const part of spec.parts) {
      assert.ok(names.has(`${spec.prefix}_${part}`), `${spec.file}: ${part}`);
    }
    for (const handlePart of ['HandleGrip', 'HandlePost_01', 'HandlePost_02', 'HandleFoot_01']) {
      assert.ok(names.has(`${spec.prefix}_${handlePart}`), `${spec.file}: carrying handle ${handlePart}`);
    }
    for (const ledPart of ['LEDPanel', 'LED_01']) {
      assert.ok(names.has(`${spec.prefix}_${ledPart}`), `${spec.file}: LED indicator ${ledPart}`);
    }
    for (const connectorPart of ['ConnectorGuard', 'ConnectorHousing', 'ConnectorPin_01',
      'ConnectorPin_02', 'ConnectorBoot']) {
      assert.ok(names.has(`${spec.prefix}_${connectorPart}`), `${spec.file}: protected connector ${connectorPart}`);
    }
    assert.equal(names.has(`${spec.prefix}_LED_0${spec.ledgerGlow + 1}`), false,
      `${spec.file}: exact LED count ${spec.ledgerGlow}`);
    assert.ok(names.has(`${spec.prefix}_LED_0${spec.ledgerGlow}`));
    assert.equal((glb.animations?.length ?? 0), 0);
    const materials = new Set(glb.materials.map((material) => material.name));
    assert.ok(materials.has('VegaBattery_GraphiteDark'));
    assert.ok(materials.has('VegaBattery_Graphite'));
    assert.ok(materials.has('VegaBattery_Rubber'));
    assert.ok(materials.has('VegaBattery_LEDGreen'));
    assert.ok(materials.has('VegaBattery_LEDAmber'));
    assert.ok(materials.has('VegaBattery_Orange'));
    assert.equal([...materials].some((name) => /SmallQuad_|SmallBattery_/.test(name)), false);
    assert.equal(glb.nodes.some((node) => /SmallBattery|SmallQuad_Battery/.test(node.name)), false);
    const loaded = await new Promise((resolve, reject) => {
      new GLTFLoader().parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
        '', resolve, reject);
    });
    loaded.scene.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(loaded.scene);
    const size = box.getSize(new THREE.Vector3());
    assert.ok(Math.abs(box.min.y) < 1e-5, `${spec.file}: bottom sits at Y=0`);
    assert.ok(size.x <= 0.121 && size.z <= 0.247 && size.y <= 0.055,
      `${spec.file}: fits conceptual internal battery bay envelope`);
    summaries.push({ file: spec.file, x: size.x, y: size.y, z: size.z });
  }
  const [b6, b8, b12] = summaries;
  assert.ok(b6.z < b8.z && b8.z < b12.z, 'distinct length progression B6 < B8 < B12');
  assert.ok(b6.y < b8.y && b8.y < b12.y, 'distinct height progression B6 < B8 < B12');
  assert.ok(b6.x < b8.x, 'distinct width progression for compact B6 vs wider B8');
  const sources = await Promise.all([
    'b6-10000', 'b8-12000', 'b12-16000',
  ].map((stem) => readFile(
    `E:/Drone project/vega_medium/components/batteries/vega_battery_${stem}.blend`,
  )));
  assert.equal(sources.every((source) => source.length > 1000), true,
    'editable Blender sources saved for all three VEGA batteries');
});

test('VEGA dedicated propeller GLBs expose corrected large diameters, motor-adapted hubs, cap, blades and anchor', async () => {
  const specs = [
    ['v240_cw.glb', 'v240_ccw.glb', 'VegaProp_V240', 0.6096, 2, 0.0203],
    ['v280_cw.glb', 'v280_ccw.glb', 'VegaProp_V280', 0.7112, 2, 0.0216],
    ['v300_cw.glb', 'v300_ccw.glb', 'VegaProp_V300', 0.7620, 2, 0.0229],
  ];
  for (const [cwFile, ccwFile, prefix, diameter, bladeCount, height] of specs) {
    const summaries = [];
    for (const [filename, hand] of [[cwFile, 'CW'], [ccwFile, 'CCW']]) {
      const bytes = await readFile(new URL(`../public/models/propellers/vega/${filename}`, import.meta.url));
      const glb = parseGlb(bytes);
      const root = `${prefix}_${hand}`;
      const names = new Set(glb.nodes.map((node) => node.name));
      assert.ok(names.has(root), `${filename}: root`);
      for (const motor of ['M3508', 'M4012', 'M5010']) {
        assert.ok(names.has(`${root}_Hub_${motor}`), `${filename}: motor-adapted hub ${motor}`);
      }
      assert.ok(names.has(`${root}_RetainingCap`), `${filename}: retaining cap`);
      assert.ok(names.has(`${root}_PropellerMount`), `${filename}: mounting anchor`);
      for (let index = 1; index <= bladeCount; index += 1) {
        assert.ok(names.has(`${root}_Blade_${String(index).padStart(2, '0')}`),
          `${filename}: blade ${index}`);
      }
      assert.equal(glb.nodes.filter((node) => /_Blade_\d+$/.test(node.name)).length, bladeCount);
      assert.equal(glb.animations?.length ?? 0, 0);
      assert.deepEqual(
        glb.materials.map((material) => material.name).sort(),
        ['VegaProp_Carbon', 'VegaProp_Hub', 'VegaProp_Metal'],
      );
      const positions = glbPositions(bytes, glb);
      const radius = Math.max(...positions.map(([x, , z]) => Math.hypot(x, z)));
      const lowY = Math.min(...positions.map(([, y]) => y));
      const highY = Math.max(...positions.map(([, y]) => y));
      assert.ok(Math.abs(radius * 2 - diameter) < 1e-5,
        `${filename} true diameter ${(radius * 2).toFixed(4)}`);
      assert.ok(diameter >= 0.60, `${filename}: corrected large propeller span`);
      assert.ok(Math.abs(lowY + 0.0055) < 2e-4,
        `${filename} lower hub skirt extends below mounting plane`);
      assert.ok(Math.abs(highY - height) < 1e-4, `${filename} low-profile height`);
      const sumZ = positions.reduce((total, [, , z]) => total + z, 0);
      summaries.push({ filename, positions: positions.length, sumZ });
    }
    assert.equal(summaries[0].positions, summaries[1].positions,
      `${prefix}: CW/CCW share mesh topology`);
    assert.ok(Math.abs(summaries[0].sumZ + summaries[1].sumZ) < 1e-4,
      `${prefix}: CW and CCW blade geometry are mirrored handedness variants`);
  }
});

test('VEGA coaxial lower CCW propeller GLBs share diameters with open bore and motor-adapted hubs/bearings', async () => {
  const specs = [
    ['v240_lower_ccw.glb', 'VegaCoaxProp_V240_CCW', 0.6096, 0.0191],
    ['v280_lower_ccw.glb', 'VegaCoaxProp_V280_CCW', 0.7112, 0.0201],
    ['v300_lower_ccw.glb', 'VegaCoaxProp_V300_CCW', 0.7620, 0.0211],
  ];
  for (const [filename, root, diameter, height] of specs) {
    const bytes = await readFile(new URL(`../public/models/propellers/vega/coaxial/${filename}`, import.meta.url));
    const glb = parseGlb(bytes);
    const names = new Set(glb.nodes.map((node) => node.name));
    assert.ok(names.has(root), `${filename}: root`);
    assert.ok(names.has(`${root}_PropellerMount`), `${filename}: mounting anchor`);
    for (const motor of ['M3508', 'M4012', 'M5010']) {
      assert.ok(names.has(`${root}_Hub_${motor}`), `${filename}: hub ${motor}`);
      assert.ok(names.has(`${root}_Bearing_${motor}`), `${filename}: bearing ${motor}`);
    }
    assert.equal(names.has(`${root}_RetainingCap`), false, `${filename}: no top retaining cap`);
    assert.equal(glb.nodes.filter((node) => /_Blade_\d+$/.test(node.name)).length, 2,
      `${filename}: exactly two blades`);
    assert.equal(glb.animations?.length ?? 0, 0);
    assert.deepEqual(
      glb.materials.map((material) => material.name).sort(),
      ['VegaProp_Carbon', 'VegaProp_Hub', 'VegaProp_Metal'],
    );
    const positions = glbPositions(bytes, glb);
    const radius = Math.max(...positions.map(([x, , z]) => Math.hypot(x, z)));
    assert.ok(Math.abs(radius * 2 - diameter) < 1e-5, `${filename}: same diameter as standard model`);
    const minRadius = Math.min(...positions.map(([x, , z]) => Math.hypot(x, z)));
    assert.ok(Math.abs(minRadius - 0.0165) < 2e-4,
      `${filename}: open 16.5 mm hub bore for stationary mast`);
    const lowY = Math.min(...positions.map(([, y]) => y));
    const highY = Math.max(...positions.map(([, y]) => y));
    assert.ok(Math.abs(lowY + 0.0055) < 2e-4, `${filename}: lower skirt below mounting plane`);
    assert.ok(Math.abs(highY - height) < 2e-4, `${filename}: lower hub/bearing height`);
  }
});

test('central 4-in-1 ESC family exposes three roots, anchors, materials and seating planes', async () => {
  for (const [filename, expectedRoot] of [
    ['esc_v25_4in1.glb', 'SmallESC_V25'],
    ['esc_v35_4in1.glb', 'SmallESC_V35'],
    ['esc_v45_4in1.glb', 'SmallESC_V45'],
  ]) {
    const bytes = await readFile(new URL(`../public/models/escs/small/${filename}`, import.meta.url));
    const glb = parseGlb(bytes);
    const names = new Set(glb.nodes.map((node) => node.name));
    for (const name of [expectedRoot, 'SmallESC_Mount', 'SmallESC_Power_Positive',
      'SmallESC_Power_Negative',
      ...[1, 2, 3, 4].flatMap((motor) => ['A', 'B', 'C'].map((phase) =>
        `SmallESC_Motor${String(motor).padStart(2, '0')}_Phase_${phase}`))]) {
      assert.ok(names.has(name), `${filename}: ${name}`);
    }
    assert.equal(glb.nodes.filter((node) => node.name === expectedRoot).length, 1);
    assert.equal(glb.animations?.length ?? 0, 0);
    const materials = new Set(glb.materials?.map((material) => material.name));
    for (const material of ['SmallESC_BlackCable', 'SmallESC_BlackHousing', 'SmallESC_CopperPad',
      'SmallESC_DarkMetal', 'SmallESC_HeatSinkMetal', 'SmallESC_RedCable']) {
      assert.ok(materials.has(material), `${filename}: ${material}`);
    }
    let triangles = 0;
    for (const mesh of glb.meshes) {
      for (const primitive of mesh.primitives) {
        triangles += (glb.accessors[primitive.indices]?.count ?? 0) / 3;
      }
    }
    assert.ok(triangles > 5000, `${filename}: ${triangles} triangles`);
  }
});

test('wrapped battery GLB is one modular pack with connector and electrical anchors', async () => {
  const glb = parseGlb(await readFile(new URL('../public/models/batteries/small/small_battery.glb', import.meta.url)));
  const names = new Set(glb.nodes.map((node) => node.name));
  for (const name of ['SmallBattery_Assembly', 'SmallBattery_Body', 'SmallBattery_Top',
    'SmallBattery_EndCap', 'SmallBattery_Label', 'SmallBattery_LabelPrint',
    'SmallBattery_Cable_Positive', 'SmallBattery_Cable_Negative',
    'SmallBattery_Connector', 'SmallBattery_ConnectorPin_Positive',
    'SmallBattery_ConnectorPin_Negative', 'SmallBattery_Mount',
    'SmallBattery_Positive', 'SmallBattery_Negative']) assert.ok(names.has(name), name);
  assert.equal(glb.nodes.filter((node) => node.name === 'SmallBattery_Body').length, 1);
  assert.equal(glb.animations?.length ?? 0, 0);
});

test('battery motion GLB is a pack-agnostic top-approach clip', async () => {
  const glb = parseGlb(await readFile(new URL('../public/models/animations/aster-450/aster450_battery_assembly.glb', import.meta.url)));
  const names = new Set(glb.nodes.map((node) => node.name));
  assert.ok(names.has('SmallQuad_Battery'));
  assert.ok(names.has('BatteryMotionRoot'));
  assert.equal(glb.meshes?.length ?? 0, 0, 'motion asset carries no pack geometry');
  assert.ok(!names.has('SmallBattery_Body'));
  assert.ok(!names.has('SmallQuad_ESC_4in1'));
  assert.ok(!names.has('SmallQuad_TopPlate'));
  assert.ok(!names.has('SmallQuad_BottomPlate'));
  assert.equal(glb.animations.length, 1);
  assert.equal(glb.animations[0].name, 'SmallQuad_Battery');
  const channel = glb.animations[0].channels[0];
  const target = glb.nodes[channel.target.node].name;
  assert.equal(target, 'SmallQuad_Battery');
  assert.equal(channel.target.path, 'translation');
});

test('CW, CCW and retaining-cap GLBs remain separate approved components', async () => {
  for (const [filename, expected] of [
    ['small_propeller_cw.glb', 'SmallProp_CW'],
    ['small_propeller_ccw.glb', 'SmallProp_CCW'],
    ['small_prop_retaining_cap.glb', 'SmallProp_RetainingNut'],
  ]) {
    const glb = parseGlb(await readFile(new URL(`../public/models/propellers/small/${filename}`, import.meta.url)));
    assert.deepEqual(glb.nodes.map((node) => node.name), [expected]);
    assert.equal(glb.animations?.length ?? 0, 0);
  }
});

test('static frame has one central ESC mount, internal electronics mounts and top tray', async () => {
  const glb = parseGlb(await readFile(new URL('../public/models/frames/aster-450/aster_450_quad.glb', import.meta.url)));
  const names = new Set(glb.nodes.map((node) => node.name));
  for (let index = 1; index <= 4; index++) {
    assert.ok(names.has(`SmallQuad_MotorMount_${String(index).padStart(2, '0')}`));
    assert.ok(!names.has(`SmallQuad_ESCMount_${String(index).padStart(2, '0')}`));
    assert.ok(!names.has(`SmallQuad_ESC_${String(index).padStart(2, '0')}`));
  }
  const translation = (name) => glb.nodes.find((node) => node.name === name).translation
    .map((value) => Math.round(value * 1e6) / 1e6);
  assert.ok(names.has('SmallQuad_ESCMount'));
  assert.deepEqual(translation('SmallQuad_ESCMount'), [0, 0.012, 0.026]);
  assert.equal(glb.nodes.find((node) => node.name === 'SmallQuad_ESCMount').rotation, undefined,
    'ESC mount itself stays upright; the child model carries the quarter-turn');
  assert.deepEqual(translation('SmallQuad_FlightControllerMount'), [0, 0.012, -0.036]);
  assert.deepEqual(translation('SmallQuad_GNSSMount'), [0, 0.012, 0.068]);
  assert.deepEqual(translation('SmallQuad_RCReceiverMount'), [0, 0.012, -0.072]);
  assert.ok(names.has('SmallQuad_FlightControllerStandoffs'));
  assert.ok(names.has('SmallQuad_GNSSStandoffs'));
  assert.ok(names.has('SmallQuad_RCReceiverStandoffs'));
  assert.ok(!names.has('SmallQuad_Motor_01'));
  assert.ok(!names.has('SmallQuad_ESC_4in1'));
  assert.ok(!names.has('SmallQuad_FlightController'));
  assert.ok(!names.has('SmallQuad_GNSS'));
  assert.ok(!names.has('SmallQuad_RCReceiver'));
  assert.ok(names.has('SmallQuad_BatteryMount'));
  assert.ok(!names.has('SmallQuad_Battery'));
  const batteryMount = glb.nodes.find((node) => node.name === 'SmallQuad_BatteryMount');
  assert.deepEqual(batteryMount.translation.map((value) => Math.round(value * 1e6) / 1e6),
    [0, 0.00225, 0]);
  assert.ok(Math.abs(batteryMount.rotation[1] - Math.SQRT1_2) < 1e-6);
  assert.ok(Math.abs(batteryMount.rotation[3] - Math.SQRT1_2) < 1e-6);
  for (const name of ['SmallQuad_BatteryTrayMount', 'SmallQuad_BatteryTray',
    'BatteryTray_Base', 'BatteryTray_FrontStop', 'BatteryTray_RearStop',
    'BatteryTray_StrapFront', 'BatteryTray_StrapRear', 'BatteryTray_PowerLink']) {
    assert.ok(names.has(name), name);
  }
  const antennaMount = glb.nodes.find((node) => node.name === 'SmallQuad_AntennaMount');
  assert.ok(antennaMount);
  assert.deepEqual(antennaMount.translation.map((value) => Math.round(value * 1e6) / 1e6),
    [0.012, 0.0397, -0.005]);
  const parent = new Map();
  glb.nodes.forEach((node, index) => (node.children ?? []).forEach((child) => parent.set(child, index)));
  const antennaIndex = glb.nodes.findIndex((node) => node.name === 'SmallQuad_AntennaMount');
  assert.equal(glb.nodes[parent.get(antennaIndex)]?.name, 'SmallQuad_AntennaBase');
  assert.equal(glb.nodes.filter((node) => node.name === 'SmallQuad_AntennaMount').length, 1);
  assert.equal(glb.nodes.filter((node) => node.name === 'SmallQuad_BatteryMount').length, 1);
  assert.equal(glb.nodes.filter((node) => node.name === 'SmallQuad_ESCMount').length, 1);
  assert.ok(!names.has('SmallQuad_BatteryReservedVolume'));
  assert.ok(!names.has('SmallQuad_Arm01_Assembly'));
});

test('animated GLB contains arm, bolt, ESC, battery, motor, propeller, cap and camera tracks', async () => {
  const glb = parseGlb(await readFile(new URL('../public/models/animations/aster-450/aster450_full_assembly.glb', import.meta.url)));
  const names = new Set(glb.nodes.map((node) => node.name));
  for (let index = 1; index <= 4; index++) {
    const suffix = String(index).padStart(2, '0');
    assert.ok(names.has(`SmallQuad_MotorMount_${suffix}`));
    assert.ok(!names.has(`SmallQuad_ESCMount_${suffix}`));
    assert.ok(!names.has(`SmallQuad_ESC_${suffix}`));
    assert.ok(names.has(`SmallQuad_Motor_${suffix}`));
    assert.ok(names.has(`SmallQuad_Motor${suffix}_PropellerMount`));
    assert.ok(names.has(`SmallQuad_Arm${suffix}_Assembly`));
    assert.ok(names.has(`SmallQuad_Propeller_${suffix}`));
    assert.ok(names.has(`SmallQuad_PropNut_${suffix}`));
  }
  assert.ok(names.has('SmallQuad_ESCMount'));
  assert.ok(names.has('SmallQuad_ESC_4in1'));
  assert.ok(names.has('SmallQuad_BatteryMount'));
  assert.ok(names.has('SmallQuad_Battery'));
  assert.ok(names.has('SmallBattery_Connector'));
  assert.ok(names.has('SmallBattery_ConnectorPin_Positive'));
  assert.ok(names.has('SmallBattery_ConnectorPin_Negative'));
  assert.ok(!names.has('SmallQuad_BatteryReservedVolume'));
  const escMount = glb.nodes.find((node) => node.name === 'SmallQuad_ESCMount');
  const batteryMount = glb.nodes.find((node) => node.name === 'SmallQuad_BatteryMount');
  assert.deepEqual(escMount.translation.map((value) => Math.round(value * 1e6) / 1e6),
    [0.012, 0.014, 0.012]);
  assert.deepEqual(batteryMount.translation.map((value) => Math.round(value * 1e6) / 1e6),
    [0, 0.0114, -0.0488]);
  const parent = new Map();
  glb.nodes.forEach((node, index) => (node.children ?? []).forEach((child) => parent.set(child, index)));
  const connectorIndex = glb.nodes.findIndex((node) => node.name === 'SmallBattery_Connector');
  assert.equal(glb.nodes[parent.get(connectorIndex)]?.name, 'SmallBattery_Assembly');
  assert.ok(glb.animations.length > 0);
  const clipNames = new Set(glb.animations.map((clip) => clip.name));
  assert.ok(clipNames.has('SmallQuad_Motor_01'));
  assert.ok(clipNames.has('SmallQuad_ESC_4in1'));
  assert.ok(clipNames.has('SmallQuad_Battery'));
  assert.ok(clipNames.has('SmallQuad_Arm01_Assembly'));
  assert.ok(clipNames.has('SmallQuad_Arm04_Bolt_Top_04'));
  assert.ok(clipNames.has('SmallQuad_Propeller_01'));
  assert.ok(clipNames.has('SmallQuad_PropNut_04'));
  assert.ok(clipNames.has('SmallQuad_PropNut_04_Mesh'));
  const durations = glb.animations.map((clip) => Math.max(...clip.samplers.map((sampler) =>
    glb.accessors[sampler.input].max[0])));
  assert.ok(durations.every((duration) => duration > 48 && duration < 50));
});

test('dedicated presentation GLB keeps the reordered full assembly timeline', async () => {
  const glb = parseGlb(await readFile(new URL('../public/models/animations/aster-450/aster450_full_assembly_presentation.glb', import.meta.url)));
  const names = new Set(glb.nodes.map((node) => node.name));
  const clips = new Set(glb.animations.map((clip) => clip.name));
  assert.ok(names.has('SmallQuad_ESC_4in1'));
  assert.ok(names.has('SmallQuad_Battery'));
  assert.ok(names.has('SmallQuad_Arm01_Assembly'));
  assert.ok(names.has('SmallQuad_Motor_01'));
  assert.ok(names.has('SmallQuad_Propeller_01_Mesh'));
  for (const name of ['SmallQuad_FlightController', 'SmallQuad_GNSS',
    'SmallQuad_RCReceiver', 'SmallQuad_RCAntenna']) {
    assert.ok(names.has(name), name);
    assert.ok(clips.has(name), `${name} clip`);
  }
  for (const name of ['SmallFlightController_PCB', 'SmallGNSS_CeramicPatch',
    'SmallRCReceiver_PCB', 'SmallRCAntenna_Mast']) assert.ok(names.has(name), name);
  const parent = new Map();
  glb.nodes.forEach((node, index) => (node.children ?? []).forEach((child) => parent.set(child, index)));
  const parentName = (name) => {
    const index = glb.nodes.findIndex((node) => node.name === name);
    return glb.nodes[parent.get(index)]?.name;
  };
  assert.equal(parentName('SmallQuad_FlightController'), 'SmallQuad_FlightControllerMount');
  assert.equal(parentName('SmallQuad_GNSS'), 'SmallQuad_GNSSMount');
  assert.equal(parentName('SmallQuad_RCReceiver'), 'SmallQuad_RCReceiverMount');
  assert.equal(parentName('SmallQuad_RCAntenna'), 'SmallQuad_AntennaMount');
  assert.equal(parentName('SmallQuad_Battery'), 'SmallQuad_BatteryMount');
  assert.equal(parentName('SmallQuad_ESC_4in1'), 'SmallQuad_ESCMount');
  assert.equal(parentName('SmallBattery_Connector'), 'SmallBattery_Assembly');
  assert.equal(parentName('SmallRCAntenna_Tip'), 'SmallRCAntenna_Assembly');
  assert.ok(names.has('SmallBattery_ConnectorPin_Positive'));
  assert.ok(names.has('SmallBattery_ConnectorPin_Negative'));
  const escMount = glb.nodes.find((node) => node.name === 'SmallQuad_ESCMount');
  const batteryMount = glb.nodes.find((node) => node.name === 'SmallQuad_BatteryMount');
  const antennaMount = glb.nodes.find((node) => node.name === 'SmallQuad_AntennaMount');
  assert.deepEqual(escMount.translation.map((value) => Math.round(value * 1e6) / 1e6),
    [0.012, 0.014, 0.012]);
  assert.deepEqual(batteryMount.translation.map((value) => Math.round(value * 1e6) / 1e6),
    [0, 0.0114, -0.0488]);
  assert.deepEqual(antennaMount.translation.map((value) => Math.round(value * 1e6) / 1e6),
    [0.012, 0.0397, -0.005]);
  assert.equal(glb.nodes.filter((node) => node.name === 'SmallQuad_ESC_4in1').length, 1);
  assert.equal(glb.nodes.filter((node) => node.name === 'SmallQuad_Battery').length, 1);
  assert.ok(clips.has('SmallQuad_ESC_4in1'));
  assert.ok(clips.has('SmallQuad_Battery'));
  assert.ok(clips.has('SmallQuad_Arm01_Assembly'));
  assert.ok(clips.has('SmallQuad_Motor_01'));
  const durations = glb.animations.map((clip) => Math.max(...clip.samplers.map((sampler) =>
    glb.accessors[sampler.input].max[0])));
  assert.ok(durations.every((duration) => duration > 52 && duration < 53));
});
