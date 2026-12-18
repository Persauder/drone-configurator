import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('../', import.meta.url));
const bundle = await build({
  stdin: {
    contents: [
      "export { frames } from './src/data/frames';",
      "export { electronics } from './src/data/electronics';",
      "export { escs } from './src/data/escs';",
      "export { motors } from './src/data/motors';",
      "export { propellers } from './src/data/propellers';",
      "export { batteries } from './src/data/batteries';",
      "export { resolveFrameModel } from './src/three/frameModels';",
      "export { resolveRotorCount } from './src/configurator/frameSelection';",
      "export { calculateEscQuantity, calculateTotalMass, calculateTotalThrustKg, calculateCurrentAndPower } from './src/configurator/calculator';",
    ].join('\n'),
    resolveDir: root,
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
});
const {
  frames, electronics, escs, motors, propellers, batteries,
  resolveFrameModel, resolveRotorCount,
  calculateEscQuantity, calculateTotalMass, calculateTotalThrustKg, calculateCurrentAndPower,
} = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`
);

function parseGlb(buffer, name) {
  assert.equal(buffer.toString('ascii', 0, 4), 'glTF', `${name}: GLB magic`);
  assert.equal(buffer.readUInt32LE(4), 2, `${name}: GLB version 2`);
  assert.equal(buffer.readUInt32LE(8), buffer.length, `${name}: GLB length matches file`);
  const jsonLength = buffer.readUInt32LE(12);
  assert.equal(buffer.readUInt32LE(16), 0x4e4f534a, `${name}: JSON chunk`);
  return JSON.parse(buffer.subarray(20, 20 + jsonLength).toString('utf8'));
}

function glbBinaryStart(buffer) {
  const jsonLength = buffer.readUInt32LE(12);
  const binHeader = 20 + jsonLength;
  assert.equal(buffer.readUInt32LE(binHeader + 4), 0x004e4942, 'GLB binary chunk');
  return binHeader + 8;
}

function nodeByName(glb, name) {
  const node = glb.nodes.find((item) => item.name === name);
  assert.ok(node, `missing node ${name}`);
  return node;
}

function readAccessorFloats(buffer, glb, accessorIndex) {
  const accessor = glb.accessors[accessorIndex];
  const view = glb.bufferViews[accessor.bufferView];
  const binStart = glbBinaryStart(buffer);
  const components = accessor.type === 'VEC3' ? 3 : accessor.type === 'VEC2' ? 2 : 1;
  const stride = view.byteStride ?? components * 4;
  const start = binStart + (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
  const values = [];
  for (let index = 0; index < accessor.count; index++) {
    for (let axis = 0; axis < components; axis++) {
      values.push(buffer.readFloatLE(start + index * stride + axis * 4));
    }
  }
  return { accessor, components, values };
}

function nodePositionSignature(buffer, glb, nodeName) {
  const node = nodeByName(glb, nodeName);
  assert.notEqual(node.mesh, undefined, `${nodeName}: mesh node`);
  const mesh = glb.meshes[node.mesh];
  const parts = [];
  for (const primitive of mesh.primitives) {
    const { accessor, components, values } = readAccessorFloats(
      buffer, glb, primitive.attributes.POSITION,
    );
    assert.equal(accessor.componentType, 5126, `${nodeName}: float positions`);
    assert.equal(components, 3, `${nodeName}: VEC3 positions`);
    parts.push(values.map((value) => Number(value.toPrecision(7))).join(','));
  }
  return parts.join('|');
}

function nodePositions(buffer, glb, nodeName) {
  const node = nodeByName(glb, nodeName);
  assert.notEqual(node.mesh, undefined, `${nodeName}: mesh node`);
  const points = [];
  for (const primitive of glb.meshes[node.mesh].primitives) {
    const { components, values } = readAccessorFloats(buffer, glb, primitive.attributes.POSITION);
    for (let index = 0; index < values.length; index += components) {
      points.push([values[index], values[index + 1], values[index + 2]]);
    }
  }
  return points;
}

function nodeTransformSignature(node) {
  return JSON.stringify({
    translation: node.translation ?? null,
    rotation: node.rotation ?? null,
    scale: node.scale ?? null,
    matrix: node.matrix ?? null,
  });
}

function nodeMaterialNames(glb, nodeName) {
  const node = nodeByName(glb, nodeName);
  const mesh = glb.meshes[node.mesh];
  return new Set(mesh.primitives.map((primitive) => glb.materials[primitive.material].name));
}

function materialLuminance(glb, materialName) {
  const material = glb.materials.find((item) => item.name === materialName);
  assert.ok(material, `missing material ${materialName}`);
  const [r, g, b] = material.pbrMetallicRoughness.baseColorFactor;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function assertNoOptionalEquipment(nodeNames, label) {
  const forbidden = nodeNames.filter((name) =>
    /preview|propeller|spray|boom|nozzle|tank|battery|camera|lidar|thermal|esc|antenna|template/i.test(name)
    || /(?:^|_)Motor(?!Mount)/i.test(name));
  assert.deepEqual(forbidden, [], `${label}: no motors, propellers, batteries, tanks, ESCs, cameras or antennas`);
}

function directionalRadius(points, angleDeg, toleranceDeg = 6) {
  const target = angleDeg * Math.PI / 180;
  let maximum = 0;
  for (const [x, , z] of points) {
    const radius = Math.hypot(x, z);
    if (radius <= 0) continue;
    const angle = Math.atan2(z, x);
    const difference = Math.abs(Math.atan2(
      Math.sin(angle - target), Math.cos(angle - target),
    ));
    if (difference <= toleranceDeg * Math.PI / 180) {
      maximum = Math.max(maximum, radius);
    }
  }
  return maximum;
}

function assertLobedShell(points, lobeCount, label) {
  const step = 360 / lobeCount;
  const offset = lobeCount === 4 ? 45 : 0;
  const lobeRadii = [];
  for (let index = 0; index < lobeCount; index++) {
    const lobeAngle = offset + index * step;
    const lobeRadius = directionalRadius(points, lobeAngle);
    const valleyA = directionalRadius(points, lobeAngle - step / 2);
    const valleyB = directionalRadius(points, lobeAngle + step / 2);
    assert.ok(lobeRadius > 0.30, `${label}: lobe ${index + 1} extends to arm root`);
    assert.ok(lobeRadius - valleyA > 0.055,
      `${label}: lobe ${index + 1} is pronounced above valley`);
    assert.ok(lobeRadius - valleyB > 0.055,
      `${label}: lobe ${index + 1} is pronounced above valley`);
    lobeRadii.push(lobeRadius);
  }
  const average = lobeRadii.reduce((sum, value) => sum + value, 0) / lobeRadii.length;
  assert.ok(lobeRadii.every((radius) => Math.abs(radius - average) < 0.025),
    `${label}: ${lobeCount} lobes are evenly distributed`);
}

const vega = frames.find((frame) => frame.id === 'frame-aster-680');
const vegaCorePath = '/models/frames/vega/vega_core.glb';
const vegaQuadPath = '/models/frames/vega/vega_quad.glb';
const vegaHexaPath = '/models/frames/vega/vega_hexa.glb';
const vegaCoreFile = 'public/models/frames/vega/vega_core.glb';
const vegaQuadFile = 'public/models/frames/vega/vega_quad.glb';
const vegaHexaFile = 'public/models/frames/vega/vega_hexa.glb';
const shellNeutralFile = 'public/models/frames/vega/vega_shell_neutral.glb';
const shellQuadFile = 'public/models/frames/vega/vega_shell_quad.glb';
const shellHexaFile = 'public/models/frames/vega/vega_shell_hexa.glb';
const armFile = 'public/models/frames/vega/vega_arm.glb';
const mountFile = 'public/models/frames/vega/vega_motor_mount.glb';
const landingFile = 'public/models/frames/vega/vega_landing_supports.glb';
const accessoryBracketFile = 'public/models/frames/vega/vega_accessory_bracket.glb';
const statePaletteBase = [
  'Vega_BodyWhite', 'Vega_Carbon', 'Vega_Graphite', 'Vega_Green',
  'Vega_Metal', 'Vega_Metal_Light', 'Vega_Seam',
];
const armStatePalette = [...statePaletteBase, 'Vega_Copper'].sort();

async function loadRuntimeGlb(file) {
  const bytes = await readFile(new URL(`../${file}`, import.meta.url));
  const glb = parseGlb(bytes, file);
  return { file, bytes, glb, nodeNames: glb.nodes.map((node) => node.name ?? '') };
}

test('VEGA runtime states: zero-arm core, four-arm Quad and six-arm Hexa share one platform', async () => {
  const core = await loadRuntimeGlb(vegaCoreFile);
  const quad = await loadRuntimeGlb(vegaQuadFile);
  const hexa = await loadRuntimeGlb(vegaHexaFile);
  const states = [
    { data: core, arms: 0, mounts: 0, shell: 'VegaShell_Neutral', variant: 'Neutral' },
    { data: quad, arms: 4, mounts: 4, shell: 'VegaShell_Quad', variant: 'Quad' },
    { data: hexa, arms: 6, mounts: 6, shell: 'VegaShell_Hexa', variant: 'Hexa' },
  ];

  for (const { data, arms, mounts, shell, variant } of states) {
    const { file, glb, nodeNames } = data;
    assert.equal(nodeNames.includes('Vega_Root'), true, `${file}: single product root`);
    assert.equal(glb.scenes.length, 1, `${file}: single scene`);
    assert.equal(glb.scenes[0].nodes.length, 1, `${file}: one scene root`);
    assert.equal(glb.nodes[glb.scenes[0].nodes[0]].name, 'Vega_Root', `${file}: scene root`);
    assert.equal(new Set(nodeNames).size, nodeNames.length, `${file}: no duplicate node names`);
    assert.equal((glb.animations ?? []).length, 0, `${file}: no animations`);
    assert.equal((glb.cameras ?? []).length, 0, `${file}: no cameras`);
    assert.equal(glb.extensions?.KHR_lights_punctual?.lights?.length ?? 0, 0, `${file}: no lights`);
    assertNoOptionalEquipment(nodeNames, file);
    for (const name of nodeNames) {
      assert.match(name, /^(?:Vega_Root|VegaCore_|VegaLanding_|VegaShell_|VegaArm_|VegaMotorMount_)/,
        `${file}: unexpected or obsolete node ${name}`);
    }

    const materialNames = glb.materials.map((material) => material.name).sort();
    assert.deepEqual(materialNames, arms > 0 ? armStatePalette : [...statePaletteBase].sort(),
      `${file}: shared VEGA palette (plus copper clamp accent on arm states)`);
    assert.ok(materialLuminance(glb, 'Vega_BodyWhite') > 0.8, `${file}: white industrial enclosure`);
    assert.ok(materialLuminance(glb, 'Vega_Carbon') < 0.05, `${file}: black arms`);
    assert.ok(materialLuminance(glb, 'Vega_Graphite') < 0.06, `${file}: dark structural section`);
    assert.deepEqual([...nodeMaterialNames(glb, shell)], ['Vega_BodyWhite'],
      `${file}: enclosure uses white shell material`);
    const shellPoints = nodePositions(data.bytes, glb, shell);
    const shellHeight = Math.max(...shellPoints.map((point) => point[1]))
      - Math.min(...shellPoints.map((point) => point[1]));
    const shellWidth = Math.max(...shellPoints.map((point) => point[0]))
      - Math.min(...shellPoints.map((point) => point[0]));
    assert.ok(shellHeight < 0.11, `${file}: low-profile upper shell height ${shellHeight.toFixed(3)} m`);
    assert.ok(shellHeight / shellWidth < 0.22,
      `${file}: flatter shell aspect ${(shellHeight / shellWidth).toFixed(3)}`);

    const shellNodes = nodeNames.filter((name) => /^VegaShell_[^_]+$/.test(name));
    assert.deepEqual(shellNodes, [shell], `${file}: correct enclosure variant`);

    const armNodes = nodeNames.filter((name) => /^VegaArm_\d+$/.test(name));
    const mountNodes = nodeNames.filter((name) => /^VegaMotorMount_\d+$/.test(name));
    assert.equal(armNodes.length, arms, `${file}: exactly ${arms} arms`);
    assert.equal(mountNodes.length, mounts, `${file}: exactly ${mounts} motor mounts`);
    assert.deepEqual(
      nodeNames.filter((name) => /^VegaLanding_Skid_[LR]$/.test(name)).sort(),
      ['VegaLanding_Skid_L', 'VegaLanding_Skid_R'],
      `${file}: exactly two U-shaped landing skids`,
    );
    assert.deepEqual(
      nodeNames.filter((name) => /^VegaLanding_(?:Leg|Foot|FootRing|Joint|Collar)_/.test(name)),
      [],
      `${file}: obsolete leg/round-foot landing geometry removed`,
    );
    for (let index = 1; index <= 4; index++) {
      const suffix = String(index).padStart(2, '0');
      assert.ok(nodeNames.includes(`VegaLanding_MountCollar_${suffix}`),
        `${file}: landing skid upper collar ${suffix}`);
      assert.ok(nodeNames.includes(`VegaLanding_MountBlock_${suffix}`),
        `${file}: landing skid chassis mount ${suffix}`);
    }
    assert.equal(nodeNames.some((name) => /AccessoryBracket/i.test(name)), false,
      `${file}: optional accessory bracket is not installed automatically`);
    if (arms === 0) {
      assert.deepEqual(armNodes, [], `${file}: zero arms before rotor selection`);
      assert.deepEqual(mountNodes, [], `${file}: zero motor mounts before rotor selection`);
    } else {
      const shellNames = nodeNames.filter((name) => name.startsWith(shell));
      assert.deepEqual(shellNames.sort(), [
        shell, `${shell}_BaseTrim`, `${shell}_PanelSeam`,
      ].sort(), `${file}: shell variant pieces`);
      if (arms > 0) {
        assert.ok([...nodeMaterialNames(glb, 'VegaArm_01')].includes('Vega_Carbon'),
          `${file}: arms use black material`);
        assert.ok([...nodeMaterialNames(glb, 'VegaArm_01')].includes('Vega_Copper'),
          `${file}: arm root clamp includes copper accent ring`);
        const arm01 = glb.nodes.find((node) => node.name === 'VegaArm_01');
        const latchName = `VegaArm_01_ClampLatch`;
        const latch = glb.nodes.find((node) => node.name === latchName);
        assert.ok(arm01 && latch, `${file}: arm 01 exposes animated clamp latch`);
        assert.ok(arm01.children?.includes(glb.nodes.indexOf(latch)),
          `${file}: clamp latch is parented to arm 01`);
        assert.ok(Math.abs(latch.translation[0] - 0.026) < 1e-5, `${file}: latch hinge x`);
        assert.equal(latch.translation[1], 0, `${file}: latch hinge y-up`);
        assert.ok(Math.abs(latch.translation[2] - 0.043) < 1e-5, `${file}: latch hinge z`);
      }
    }

    if (variant === 'Quad' || variant === 'Hexa') {
      const points = nodePositions(data.bytes, glb, shell);
      assertLobedShell(points, variant === 'Quad' ? 4 : 6, `${file}: ${shell}`);
    }
  }

  // Shared central structure and landing supports are geometrically identical.
  const sharedName = (name) => name.startsWith('VegaCore_') || name.startsWith('VegaLanding_');
  const sharedNames = {
    core: core.nodeNames.filter(sharedName).sort(),
    quad: quad.nodeNames.filter(sharedName).sort(),
    hexa: hexa.nodeNames.filter(sharedName).sort(),
  };
  assert.deepEqual(sharedNames.quad, sharedNames.core, 'Quad reuses the exact shared core/landing');
  assert.deepEqual(sharedNames.hexa, sharedNames.core, 'Hexa reuses the exact shared core/landing');
  for (const name of sharedNames.core) {
    const coreNode = nodeByName(core.glb, name);
    assert.equal(nodeTransformSignature(nodeByName(quad.glb, name)), nodeTransformSignature(coreNode),
      `${name}: Quad shared transform`);
    assert.equal(nodeTransformSignature(nodeByName(hexa.glb, name)), nodeTransformSignature(coreNode),
      `${name}: Hexa shared transform`);
    assert.equal(nodePositionSignature(quad.bytes, quad.glb, name),
      nodePositionSignature(core.bytes, core.glb, name), `${name}: Quad shared geometry`);
    assert.equal(nodePositionSignature(hexa.bytes, hexa.glb, name),
      nodePositionSignature(core.bytes, core.glb, name), `${name}: Hexa shared geometry`);
  }
  for (const name of ['VegaCore_LowerChassis', 'VegaCore_ArmHubRing', 'VegaCore_PayloadMountPlate',
    'VegaCore_PayloadRail_L', 'VegaCore_PayloadRail_R', 'VegaLanding_Skid_L',
    'VegaLanding_Skid_R', 'VegaLanding_MountCollar_01', 'VegaLanding_MountCollar_02',
    'VegaLanding_MountCollar_03', 'VegaLanding_MountCollar_04']) {
    assert.ok(sharedNames.core.includes(name), `shared core keeps ${name}`);
  }

  // Quad and Hexa reuse the exact same arm and motor-mount visual asset.
  for (let index = 1; index <= 4; index++) {
    const armName = `VegaArm_${String(index).padStart(2, '0')}`;
    const mountName = `VegaMotorMount_${String(index).padStart(2, '0')}`;
    assert.equal(nodePositionSignature(quad.bytes, quad.glb, armName),
      nodePositionSignature(hexa.bytes, hexa.glb, armName), `${armName}: shared reusable arm geometry`);
    assert.equal(nodePositionSignature(quad.bytes, quad.glb, mountName),
      nodePositionSignature(hexa.bytes, hexa.glb, mountName), `${mountName}: shared reusable mount geometry`);
  }
});

test('VEGA component GLBs expose reusable shell, arm, mount and landing assets', async () => {
  const neutral = await loadRuntimeGlb(shellNeutralFile);
  const quadShell = await loadRuntimeGlb(shellQuadFile);
  const hexaShell = await loadRuntimeGlb(shellHexaFile);
  const arm = await loadRuntimeGlb(armFile);
  const mount = await loadRuntimeGlb(mountFile);
  const landing = await loadRuntimeGlb(landingFile);
  const all = [neutral, quadShell, hexaShell, arm, mount, landing];
  for (const data of all) {
    assert.equal(data.glb.scenes.length, 1, `${data.file}: single scene`);
    assert.equal(data.glb.nodes[data.glb.scenes[0].nodes[0]].name, 'Vega_Root', `${data.file}: root`);
    assertNoOptionalEquipment(data.nodeNames, data.file);
    assert.equal(new Set(data.nodeNames).size, data.nodeNames.length, `${data.file}: unique nodes`);
  }
  for (const data of [neutral, quadShell, hexaShell]) {
    assert.ok(data.nodeNames.includes('Vega_Root'));
    const shellName = data === neutral ? 'VegaShell_Neutral'
      : data === quadShell ? 'VegaShell_Quad' : 'VegaShell_Hexa';
    assert.ok(data.nodeNames.includes(shellName), `${data.file}: ${shellName}`);
    assert.ok(data.nodeNames.includes(`${shellName}_BaseTrim`), `${data.file}: base trim`);
    assert.ok(data.nodeNames.includes(`${shellName}_PanelSeam`), `${data.file}: panel seam`);
  }
  assertLobedShell(nodePositions(quadShell.bytes, quadShell.glb, 'VegaShell_Quad'), 4, 'vega_shell_quad.glb');
  assertLobedShell(nodePositions(hexaShell.bytes, hexaShell.glb, 'VegaShell_Hexa'), 6, 'vega_shell_hexa.glb');
  assert.deepEqual(arm.nodeNames.slice().sort(),
    ['VegaArm', 'VegaArm_ClampLatch', 'Vega_Root']);
  assert.deepEqual(mount.nodeNames.slice().sort(), ['VegaMotorMount', 'Vega_Root']);
  assert.ok([...nodeMaterialNames(arm.glb, 'VegaArm')].includes('Vega_Carbon'));
  assert.ok([...nodeMaterialNames(arm.glb, 'VegaArm')].includes('Vega_Copper'),
    'arm root clamp includes the copper accent ring');
  assert.deepEqual([...nodeMaterialNames(arm.glb, 'VegaArm_ClampLatch')].includes('Vega_Copper'),
    true, 'clamp latch grip uses the copper accent material');
  assert.ok([...nodeMaterialNames(mount.glb, 'VegaMotorMount')].includes('Vega_Graphite'));
  assert.deepEqual(
    landing.nodeNames.filter((name) => /^VegaLanding_Skid_[LR]$/.test(name)).sort(),
    ['VegaLanding_Skid_L', 'VegaLanding_Skid_R'],
    'landing component exposes exactly two skids',
  );
  assert.deepEqual(
    landing.nodeNames.filter((name) => /^VegaLanding_(?:Leg|Foot|FootRing|Joint|Collar)_/.test(name)),
    [],
    'landing component removes obsolete leg and round-foot nodes',
  );
  for (let index = 1; index <= 4; index++) {
    const suffix = String(index).padStart(2, '0');
    assert.ok(landing.nodeNames.includes(`VegaLanding_MountCollar_${suffix}`),
      `landing upper collar ${suffix}`);
    assert.ok(landing.nodeNames.includes(`VegaLanding_MountBand_${suffix}`),
      `landing upper band ${suffix}`);
    assert.ok(landing.nodeNames.includes(`VegaLanding_MountBlock_${suffix}`),
      `landing chassis mount ${suffix}`);
    assert.ok(landing.nodeNames.includes(`VegaLanding_MountBolt_${suffix}`),
      `landing mount bolt ${suffix}`);
  }
  assert.equal([...nodeMaterialNames(landing.glb, 'VegaLanding_Skid_L')].includes('Vega_Carbon'),
    true, 'landing skids use matte dark material');
  assert.ok([...nodeMaterialNames(landing.glb, 'VegaLanding_MountBand_01')].includes('Vega_Metal'),
    'landing skid uses subtle metallic hardware');
  const quadState = await loadRuntimeGlb(vegaQuadFile);
  assert.equal(nodePositionSignature(arm.bytes, arm.glb, 'VegaArm'),
    nodePositionSignature(quadState.bytes, quadState.glb, 'VegaArm_01'),
    'state arm reuses the component arm geometry');
  assert.equal(nodePositionSignature(arm.bytes, arm.glb, 'VegaArm_ClampLatch'),
    nodePositionSignature(quadState.bytes, quadState.glb, 'VegaArm_01_ClampLatch'),
    'state arm reuses the component clamp latch geometry');
  assert.equal(nodePositionSignature(mount.bytes, mount.glb, 'VegaMotorMount'),
    nodePositionSignature(quadState.bytes, quadState.glb, 'VegaMotorMount_01'),
    'state motor mount reuses the component mount geometry');
});

test('VEGA arm-to-base attachments expose redesign clamp hardware and animated latch on every arm', async () => {
  const quad = await loadRuntimeGlb(vegaQuadFile);
  const hexa = await loadRuntimeGlb(vegaHexaFile);
  const arm = await loadRuntimeGlb(armFile);
  const armNode = arm.glb.nodes.find((node) => node.name === 'VegaArm');
  assert.ok(armNode);
  assert.deepEqual([...nodeMaterialNames(arm.glb, 'VegaArm')].sort(), [
    'Vega_Carbon', 'Vega_Copper', 'Vega_Graphite', 'Vega_Metal', 'Vega_Metal_Light',
  ], 'arm root clamp hardware uses graphite, carbon, metal and copper accent materials');
  const latchNode = arm.glb.nodes.find((node) => node.name === 'VegaArm_ClampLatch');
  assert.ok(latchNode);
  assert.deepEqual([...nodeMaterialNames(arm.glb, 'VegaArm_ClampLatch')].sort(), [
    'Vega_Copper', 'Vega_Graphite', 'Vega_Metal', 'Vega_Metal_Light',
  ], 'separate clamp latch uses copper grip and metallic hinge hardware');
  const points = nodePositions(arm.bytes, arm.glb, 'VegaArm');
  const minX = Math.min(...points.map(([x]) => x));
  const maxX = Math.max(...points.map(([x]) => x));
  const rootPoints = points.filter(([x]) => x >= -0.02 && x <= 0.13);
  const rootRadius = Math.max(...rootPoints.map(([x, y, z]) => Math.hypot(y, z)));
  const rootZMin = Math.min(...rootPoints.map(([, y]) => y));
  const rootZMax = Math.max(...rootPoints.map(([, y]) => y));
  assert.ok(minX < -0.07,
    'inboard mounting bridge reaches from the clamp into the central arm hub ring');
  assert.ok(0.300 + minX <= 0.236,
    'inboard bridge overlaps the VegaCore_ArmHubRing outer radius for a visible body connection');
  assert.ok(minX >= -0.085, 'inboard bridge stays within the arm-root attachment footprint');
  assert.ok(Math.abs(maxX - 0.64) < 0.002, 'approved arm tip length/location unchanged');
  assert.ok(rootRadius > 0.045, 'bracket/clamp assembly increases root hardware girth');
  assert.ok(rootZMax - rootZMin > 0.12, 'vertical mounting bracket wraps shell edge');
  for (const data of [quad, hexa]) {
    const armCount = data === quad ? 4 : 6;
    for (let index = 1; index <= armCount; index += 1) {
      const suffix = String(index).padStart(2, '0');
      const armName = `VegaArm_${suffix}`;
      const latchName = `VegaArm_${suffix}_ClampLatch`;
      const node = data.glb.nodes.find((item) => item.name === armName);
      const latch = data.glb.nodes.find((item) => item.name === latchName);
      assert.ok(node && latch, `${data.file}: ${armName} clamp latch`);
      assert.ok(node.children?.includes(data.glb.nodes.indexOf(latch)),
        `${data.file}: ${latchName} child of ${armName}`);
      assert.ok(Math.abs(latch.translation[0] - 0.026) < 1e-5);
      assert.equal(latch.translation[1], 0);
      assert.ok(Math.abs(latch.translation[2] - 0.043) < 1e-5);
    }
  }
});

test('VEGA optional accessory bracket stays isolated from the base frame states', async () => {
  const bracket = await loadRuntimeGlb(accessoryBracketFile);
  assert.equal(bracket.glb.scenes.length, 1, 'bracket: single scene');
  assert.equal(bracket.glb.nodes[bracket.glb.scenes[0].nodes[0]].name, 'Vega_Root', 'bracket root');
  assert.deepEqual(bracket.nodeNames.slice().sort(), ['VegaAccessoryBracket', 'Vega_Root']);
  assert.equal(new Set(bracket.nodeNames).size, bracket.nodeNames.length, 'bracket unique nodes');
  assert.equal((bracket.glb.cameras ?? []).length, 0, 'bracket: no cameras');
  assertNoOptionalEquipment(bracket.nodeNames, accessoryBracketFile);
  const materials = bracket.glb.materials.map((material) => material.name).sort();
  assert.deepEqual(materials, ['Vega_Carbon', 'Vega_Graphite', 'Vega_Metal', 'Vega_Metal_Light']);
  const points = nodePositions(bracket.bytes, bracket.glb, 'VegaAccessoryBracket');
  const height = Math.max(...points.map((point) => point[1]))
    - Math.min(...points.map((point) => point[1]));
  assert.ok(height > 0.14, `bracket is a vertical under-arm attachment (${height.toFixed(3)} m)`);
  for (const file of [vegaCoreFile, vegaQuadFile, vegaHexaFile, landingFile]) {
    const data = await loadRuntimeGlb(file);
    assert.equal(data.nodeNames.some((name) => /AccessoryBracket/i.test(name)), false,
      `${file}: optional accessory bracket is not auto-installed`);
  }
});

test('VEGA catalog, base-core preview and model mappings stay one modular family', () => {
  assert.equal(frames.filter((frame) => frame.name === 'VEGA').length, 1);
  assert.equal(frames.filter((frame) => frame.id === 'frame-aster-680').length, 1);
  assert.equal(vega.allowedRotorCounts.length, 2);
  assert.deepEqual([...vega.allowedRotorCounts].sort((a, b) => a - b), [4, 6]);
  assert.equal(resolveRotorCount(vega, undefined), undefined);
  assert.equal(resolveRotorCount(vega, 4), 4);
  assert.equal(resolveRotorCount(vega, 6), 6);

  const preview = resolveFrameModel('frame-aster-680');
  assert.deepEqual({ path: preview.path, rotorCount: preview.rotorCount },
    { path: vegaCorePath, rotorCount: undefined });
  assert.deepEqual(
    (({ path, rotorCount }) => ({ path, rotorCount }))(resolveFrameModel('frame-aster-680', 4)),
    { path: vegaQuadPath, rotorCount: 4 },
  );
  assert.deepEqual(
    (({ path, rotorCount }) => ({ path, rotorCount }))(resolveFrameModel('frame-aster-680', 6)),
    { path: vegaHexaPath, rotorCount: 6 },
  );
  assert.equal(resolveFrameModel('frame-aster-680', 8).path, vegaCorePath);
  assert.equal(resolveFrameModel('frame-aster-680', 8).rotorCount, undefined);

  assert.equal(resolveFrameModel('frame-aster-450', 4).path,
    '/models/frames/aster-450/aster_450_quad.glb');
  assert.equal(resolveFrameModel('frame-aster-450', undefined).path,
    '/models/frames/aster-450/aster_450_base.glb');
});

test('VEGA rotor count drives motor, propeller and individual ESC quantities and keeps central electronics single', () => {
  const frame = vega;
  const motor = motors.find((item) => item.id === 'motor-m3508');
  const propeller = propellers.find((item) => item.id === 'propeller-p1555');
  const battery = batteries.find((item) => item.id === 'battery-b6-10000');
  const individualEsc = escs.find((item) => item.id === 'esc-v40');
  const centralEsc = escs.find((item) => item.id === 'esc-v25');
  const requiredElectronics = electronics.filter((item) => item.required);
  assert.ok(motor && propeller && battery && individualEsc && centralEsc);
  assert.equal(individualEsc.topology, 'individual');
  assert.equal(centralEsc.topology, '4in1');

  const configuration = (rotorCount, esc) => ({
    mission: 'custom',
    frame,
    rotorCount,
    motor,
    propeller,
    esc,
    battery,
    electronics: requiredElectronics,
    payloadKg: 0,
  });
  const quad = configuration(4, individualEsc);
  const hexa = configuration(6, individualEsc);
  const quadCentral = configuration(4, centralEsc);
  const hexaCentral = configuration(6, centralEsc);

  assert.equal(calculateEscQuantity(individualEsc, 4), 4);
  assert.equal(calculateEscQuantity(individualEsc, 6), 6);
  assert.equal(calculateEscQuantity(centralEsc, 4), 1);
  assert.equal(calculateEscQuantity(centralEsc, 6), 1);
  assert.equal(calculateEscQuantity(individualEsc, undefined), 0);

  const perRotorMass = motor.weightKg + propeller.weightKg + individualEsc.weightKg;
  const vegaStructuralMassDifference = 1.95 - 1.5;
  assert.ok(Math.abs(calculateTotalMass(hexa) - calculateTotalMass(quad)
    - (2 * perRotorMass + vegaStructuralMassDifference)) < 1e-12,
    'Hexa adds structural mass plus two motor + propeller + individual ESC masses');
  const perRotorCentralMass = motor.weightKg + propeller.weightKg;
  assert.ok(Math.abs(calculateTotalMass(hexaCentral) - calculateTotalMass(quadCentral)
    - (2 * perRotorCentralMass + vegaStructuralMassDifference)) < 1e-12,
    '4-in-1 mass is single-instance, structural mass follows the Hexa profile, while motors and propellers scale');
  assert.ok(Math.abs(
    calculateTotalMass(quadCentral) - calculateTotalMass({ ...quadCentral, electronics: [] })
    - requiredElectronics.reduce((total, item) => total + item.weightKg, 0),
  ) < 1e-12, 'required electronics are counted once regardless of rotor count');

  assert.equal(calculateTotalThrustKg(quad), motor.maxThrustKg * 4);
  assert.equal(calculateTotalThrustKg(hexa), motor.maxThrustKg * 6);

  const quadCurrent = calculateCurrentAndPower(quad);
  const hexaCurrent = calculateCurrentAndPower(hexa);
  assert.equal(quadCurrent.motorAverageCurrent, motor.averageCurrent * 4);
  assert.equal(hexaCurrent.motorAverageCurrent, motor.averageCurrent * 6);
  assert.equal(quadCurrent.motorMaxCurrent, motor.maxCurrent * 4);
  assert.equal(hexaCurrent.motorMaxCurrent, motor.maxCurrent * 6);
  assert.equal(quadCurrent.electronicsCurrent, hexaCurrent.electronicsCurrent,
    'required central electronics current is single-instance');
  assert.equal(
    Math.round((hexaCurrent.totalMaxCurrent - quadCurrent.totalMaxCurrent) * 1e6) / 1e6,
    motor.maxCurrent * 2,
    'Hexa adds two motor max-current branches',
  );
});
