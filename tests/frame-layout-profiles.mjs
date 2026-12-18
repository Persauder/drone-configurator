import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const bundle = await build({
  stdin: {
    contents: [
      "export * from './src/configurator/frameLayoutProfiles';",
      "export * from './src/configurator/frameSelection';",
      "export * from './src/configurator/calculator';",
      "export * from './src/configurator/validator';",
      "export * from './src/configurator/payloadMode';",
      "export * from './src/configurator/recommendations';",
      "export * from './src/configurator/configurationStatus';",
      "export * from './src/configurator/configurationStore';",
      "export * from './src/configurator/propulsionArchitecture';",
      "export * from './src/configurator/agriculturalModules';",
      "export * from './src/configurator/configuration';",
      "export { frames } from './src/data/frames';",
      "export { frameLayoutProfiles as catalogFrameLayoutProfiles, frameCatalogDefaults, FRAME_LAYOUT_OVERRIDES, frameLayoutProfileKey } from './src/data/frameLayoutProfiles';",
      "export { motors } from './src/data/motors';",
      "export { propellers } from './src/data/propellers';",
      "export { escs } from './src/data/escs';",
      "export { batteries } from './src/data/batteries';",
      "export { electronics } from './src/data/electronics';",
      "export { agriculturalModules } from './src/data/agriculturalModules';",
      "export * from './src/ui/contextualCatalogue';",
    ].join('\n'),
    resolveDir: fileURLToPath(new URL('../', import.meta.url)),
  },
  bundle: true,
  platform: 'node',
  format: 'esm',
  write: false,
});

const api = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`
);

const byId = (items, id) => items.find((item) => item.id === id);
const required = api.electronics.filter((item) => item.required);
const vegaFrame = byId(api.frames, 'frame-aster-680');
const aster450 = byId(api.frames, 'frame-aster-450');
const aster960 = byId(api.frames, 'frame-aster-960');

const expectedProfiles = [
  { frameId: 'frame-aster-450', armCount: 4, frameMassKg: 0.45, maxPayloadKg: 1, maxTakeoffWeightKg: 3.2, maxPropellerDiameterInch: 12, estimated: false },
  { frameId: 'frame-aster-680', armCount: 4, frameMassKg: 1.5, maxPayloadKg: 5, maxTakeoffWeightKg: 12, maxPropellerDiameterInch: 30, estimated: true },
  { frameId: 'frame-aster-680', armCount: 6, frameMassKg: 1.95, maxPayloadKg: 15, maxTakeoffWeightKg: 24, maxPropellerDiameterInch: 30, estimated: true },
  { frameId: 'frame-aster-960', armCount: 4, frameMassKg: 2.8, maxPayloadKg: 8, maxTakeoffWeightKg: 18, maxPropellerDiameterInch: 24, estimated: false },
  { frameId: 'frame-aster-960', armCount: 6, frameMassKg: 2.8, maxPayloadKg: 8, maxTakeoffWeightKg: 18, maxPropellerDiameterInch: 24, estimated: false },
  { frameId: 'frame-aster-960', armCount: 8, frameMassKg: 2.8, maxPayloadKg: 8, maxTakeoffWeightKg: 18, maxPropellerDiameterInch: 24, estimated: false },
];

function makeCompleteVega(arms) {
  return {
    mission: 'custom',
    frame: vegaFrame,
    rotorCount: arms,
    motor: byId(api.motors, arms === 4 ? 'motor-m4012' : 'motor-m5010'),
    propeller: byId(api.propellers, arms === 4 ? 'propeller-vega-v300' : 'propeller-vega-v280'),
    esc: byId(api.escs, arms === 4 ? 'esc-v55' : 'esc-v70'),
    battery: byId(api.batteries, 'battery-b8-12000'),
    electronics: [...required],
    payloadKg: 0,
  };
}

function syntheticProfiles(hexa) {
  const productionQuad = api.frameLayoutProfiles.find(
    (profile) => profile.frameId === 'frame-aster-680' && profile.armCount === 4,
  );
  const productionHexa = api.frameLayoutProfiles.find(
    (profile) => profile.frameId === 'frame-aster-680' && profile.armCount === 6,
  );
  assert.ok(productionQuad && productionHexa);
  return [
    {
      ...productionQuad,
      frameMassKg: 0.9,
      maxPayloadKg: 2.5,
      maxTakeoffWeightKg: 6.5,
    },
    {
      ...productionHexa,
      ...hexa,
    },
  ];
}

test('supported frame layout profiles inherit legacy defaults, apply VEGA provisional overrides and never fabricate wheelbases', () => {
  assert.equal(api.frames.filter((frame) => frame.name === 'VEGA').length, 1);
  assert.equal(vegaFrame.id, 'frame-aster-680');
  assert.equal(api.frameLayoutProfiles.length, expectedProfiles.length);

  for (const [index, expected] of expectedProfiles.entries()) {
    const profile = api.frameLayoutProfiles[index];
    assert.equal(profile.frameId, expected.frameId);
    assert.equal(profile.armCount, expected.armCount);
    assert.equal(profile.frameMassKg, expected.frameMassKg);
    assert.equal(profile.maxPayloadKg, expected.maxPayloadKg);
    assert.equal(profile.maxTakeoffWeightKg, expected.maxTakeoffWeightKg);
    assert.equal(profile.maxPropellerDiameterInch, expected.maxPropellerDiameterInch);
    assert.equal(typeof profile.specificationSource, 'string');
    assert.ok(profile.specificationSource.length > 0);
    assert.equal(profile.estimated, expected.estimated);
    assert.equal(profile.wheelbaseMm, undefined);
    assert.equal(Object.hasOwn(profile, 'wheelbaseMm'), false,
      'no wheelbase is fabricated from a frame name or model number');
    assert.deepEqual(
      api.resolveFrameLayoutProfile(profile.frameId, profile.armCount),
      profile,
    );
    assert.equal(
      api.frameLayoutProfileKey(profile.frameId, profile.armCount),
      `${profile.frameId}:${profile.armCount}`,
    );
  }

  for (const frame of api.frames) {
    const profiles = api.frameLayoutProfiles.filter((profile) => profile.frameId === frame.id);
    assert.deepEqual(
      profiles.map((profile) => profile.armCount),
      frame.allowedRotorCounts,
      `${frame.id}: layout profiles follow catalogue arm counts`,
    );
    if (frame.id === 'frame-aster-680') {
      assert.equal(profiles[0].frameMassKg, 1.5,
        'VEGA Quad uses the Phase 2.4.4 1.50 kg provisional structural mass');
      assert.equal(profiles[1].frameMassKg, 1.95,
        'VEGA Hexa uses its independent Phase 2.4.4 1.95 kg provisional structural mass');
      assert.equal(profiles.every((profile) => profile.estimated), true);
      assert.equal(profiles[0].maxPayloadKg, 5);
      assert.equal(profiles[0].maxTakeoffWeightKg, 12);
      assert.equal(profiles[1].maxPayloadKg, 15);
      assert.equal(profiles[1].maxTakeoffWeightKg, 24);
      assert.equal(profiles.every((profile) => profile.maxPropellerDiameterInch === frame.maxPropellerDiameterInch), true);
      assert.equal(profiles[0].maxPayloadKg === frame.maxPayloadKg && profiles[0].maxTakeoffWeightKg === frame.maxTakeoffWeightKg, true);
    } else {
      assert.equal(profiles.every((profile) => profile.frameMassKg === frame.weightKg
        && profile.maxPayloadKg === frame.maxPayloadKg
        && profile.maxTakeoffWeightKg === frame.maxTakeoffWeightKg
        && profile.maxPropellerDiameterInch === frame.maxPropellerDiameterInch), true);
      assert.equal(profiles.every((profile) => profile.estimated === false), true);
    }
  }

  assert.deepEqual(Object.keys(api.FRAME_LAYOUT_OVERRIDES).sort(),
    ['frame-aster-680:4', 'frame-aster-680:6']);
  assert.equal(api.frameCatalogDefaults.size, api.frames.length);
});

test('centralized resolver rejects missing frames, unknown frames and invalid arm counts', () => {
  assert.equal(api.resolveFrameLayoutProfile(undefined, 4), undefined);
  assert.equal(api.resolveFrameLayoutProfile('frame-unknown', 4), undefined);
  assert.equal(api.resolveFrameLayoutProfile('frame-aster-450', 6), undefined);
  assert.equal(api.resolveFrameLayoutProfile('frame-aster-960', 5), undefined);
  for (const invalid of [undefined, 0, -4, 2, 3, 5, 7, 8, 4.5, NaN, Infinity]) {
    assert.equal(api.resolveFrameLayoutProfile('frame-aster-680', invalid), undefined,
      `VEGA arm count ${String(invalid)} is not a supported layout`);
    assert.equal(api.resolveFrameLayoutProfileForConfiguration({
      frame: vegaFrame,
      rotorCount: invalid,
    }), undefined);
  }

  assert.deepEqual(api.resolveFrameArmCounts(undefined), []);
  assert.deepEqual(api.resolveFrameArmCounts(aster450), [4]);
  assert.deepEqual(api.resolveFrameArmCounts(vegaFrame), [4, 6]);
  assert.deepEqual(api.resolveFrameArmCounts(aster960), [4, 6, 8]);

  for (const requested of [undefined, 4, 6, 8, 0, NaN, Infinity]) {
    assert.equal(api.resolveRotorCount(aster450, requested), 4,
      'Aster 450 retains automatic four-arm selection');
  }
  assert.equal(api.resolveRotorCount(vegaFrame, undefined), undefined);
  assert.equal(api.resolveRotorCount(vegaFrame, 4), 4);
  assert.equal(api.resolveRotorCount(vegaFrame, 6), 6);
  for (const invalid of [8, 0, 3, -4, NaN, Infinity]) {
    assert.equal(api.resolveRotorCount(vegaFrame, invalid), undefined);
  }

  assert.equal(api.resolveFrameSpecificationForConfiguration({
    frame: undefined,
    rotorCount: 4,
  }), undefined);
});

test('VEGA Core has no assumed layout or fabricated quantities and remains incomplete', () => {
  const config = {
    mission: 'agriculture',
    frame: vegaFrame,
    electronics: [...required],
    payloadKg: 0,
  };
  assert.equal(api.resolveFrameLayoutProfileForConfiguration(config), undefined);
  const specification = api.resolveFrameSpecificationForConfiguration(config);
  assert.ok(specification);
  assert.equal(specification.armCount, undefined);
  assert.equal(specification.frameMassKg, 0.58,
    'Core exposes only the shared provisional structural subtotal');
  assert.equal(specification.estimated, true);
  assert.match(specification.specificationSource, /shared structural subtotal/i);
  assert.equal(specification.maxPayloadKg, 5);
  assert.equal(specification.maxTakeoffWeightKg, 12);
  assert.equal(specification.maxPropellerDiameterInch, 30);
  assert.equal(api.getArmCount(config), undefined);
  assert.equal(api.getRepresentedRotorCount(config), undefined);
  assert.deepEqual(api.getPropulsionQuantities(config), {
    armCount: undefined,
    motorBlockCount: undefined,
    motorCount: undefined,
    representedRotorCount: undefined,
    propellerCount: undefined,
  });
  assert.equal(api.calculateTotalThrustKg(config), undefined);
  assert.equal(api.calculateEstimatedFlightTimeMinutes(config), undefined);
  assert.equal(api.getConfigurationStatus(config).state, 'incomplete');
  assert.ok(api.getConfigurationStatus(config).missing.some((item) => item.key === 'rotorCount'));
  assert.equal(api.getConfigurationStatus(config).missing.some((item) => item.key === 'frame'), false);

  const store = api.createConfigurationStore({
    mission: 'custom',
    electronics: [...required],
    payloadKg: 0,
  }, { missionSelected: true, confirm: () => true });
  assert.equal(store.setFrame('frame-aster-450').ok, true);
  assert.equal(store.configuration.rotorCount, 4, 'Aster 450 still auto-selects Quad');
  assert.equal(api.resolveFrameLayoutProfileForConfiguration(store.configuration).armCount, 4);
});

test('synthetic Quad and Hexa profiles are independent and do not mutate production catalogue data', () => {
  const quadConfig = makeCompleteVega(4);
  const hexaConfig = makeCompleteVega(6);
  const productionSnapshot = JSON.stringify({
    frames: api.frames,
    profiles: api.frameLayoutProfiles,
    catalogProfiles: api.catalogFrameLayoutProfiles,
  });

  const hexaV1 = { frameMassKg: 1.8, maxPayloadKg: 4, maxTakeoffWeightKg: 7.5 };
  const hexaV2 = { frameMassKg: 2.4, maxPayloadKg: 5, maxTakeoffWeightKg: 10 };
  const optionsV1 = { profiles: syntheticProfiles(hexaV1) };
  const optionsV2 = { profiles: syntheticProfiles(hexaV2) };

  // Resolver uses synthetic profiles only when supplied.
  const resolvedHexaV1 = api.resolveFrameLayoutProfileForConfiguration(hexaConfig, optionsV1);
  const resolvedHexaV2 = api.resolveFrameLayoutProfileForConfiguration(hexaConfig, optionsV2);
  assert.equal(resolvedHexaV1.frameMassKg, 1.8);
  assert.equal(resolvedHexaV2.frameMassKg, 2.4);
  assert.equal(resolvedHexaV1.maxPayloadKg, 4);
  assert.equal(resolvedHexaV2.maxPayloadKg, 5);
  assert.equal(api.resolveFrameLayoutProfileForConfiguration(hexaConfig).frameMassKg, 1.95);

  // Production baseline: Quad 5.853 kg, Hexa 7.883 kg (1.50/1.95 kg structural).
  assert.ok(Math.abs(api.calculateTotalMass(quadConfig) - 5.853) < 1e-9);
  assert.ok(Math.abs(api.calculateTotalMass(hexaConfig) - 7.883) < 1e-9);

  // Changing synthetic Hexa frame mass changes Hexa mass only.
  const quadMassV1 = api.calculateTotalMass(quadConfig, optionsV1);
  const quadMassV2 = api.calculateTotalMass(quadConfig, optionsV2);
  const hexaMassV1 = api.calculateTotalMass(hexaConfig, optionsV1);
  const hexaMassV2 = api.calculateTotalMass(hexaConfig, optionsV2);
  assert.ok(Math.abs(quadMassV1 - 5.253) < 1e-9, 'synthetic Quad mass is used');
  assert.equal(quadMassV1, quadMassV2, 'synthetic Hexa changes do not affect Quad mass');
  assert.ok(Math.abs(hexaMassV1 - 7.733) < 1e-9);
  assert.ok(Math.abs((hexaMassV2 - hexaMassV1) - 0.6) < 1e-9,
    'Hexa mass follows the synthetic Hexa profile frameMassKg');

  // Payload validation follows each layout's independent synthetic limit.
  const hexaOverPayload = { ...hexaConfig, payloadKg: 4.5 };
  const hexaPayloadCodesV1 = api.validateFrameLimits(hexaOverPayload, optionsV1)
    .map((message) => message.code);
  const hexaPayloadCodesV2 = api.validateFrameLimits(hexaOverPayload, optionsV2)
    .map((message) => message.code);
  assert.ok(hexaPayloadCodesV1.includes('frame-payload-exceeded'));
  assert.equal(hexaPayloadCodesV2.includes('frame-payload-exceeded'), false);

  const quadOverPayload = { ...quadConfig, payloadKg: 2.6 };
  const quadValidationV1 = api.validateFrameLimits(quadOverPayload, optionsV1);
  const quadValidationV2 = api.validateFrameLimits(quadOverPayload, optionsV2);
  assert.ok(quadValidationV1.some((message) => message.code === 'frame-payload-exceeded'));
  assert.deepEqual(quadValidationV1, quadValidationV2,
    'synthetic Hexa changes do not affect Quad payload validation');

  // MTOW validation follows the synthetic Hexa limit while Quad stays unchanged.
  assert.ok(api.validateFrameLimits(hexaConfig, optionsV1)
    .some((message) => message.code === 'frame-mtow-exceeded'));
  assert.equal(api.validateFrameLimits(hexaConfig, optionsV2)
    .some((message) => message.code === 'frame-mtow-exceeded'), false);
  assert.deepEqual(
    api.validateConfiguration(quadConfig, optionsV1),
    api.validateConfiguration(quadConfig, optionsV2),
    'synthetic Hexa changes do not affect Quad full validation',
  );
  assert.ok(api.validateConfiguration(hexaConfig, optionsV1)
    .some((message) => message.code === 'frame-mtow-exceeded'));
  assert.equal(api.validateConfiguration(hexaConfig, optionsV2)
    .some((message) => message.code === 'frame-mtow-exceeded'), false);

  // Payload slider/percent use the resolved layout limit.
  const hexaModelV1 = api.buildPayloadControlModel(hexaOverPayload, optionsV1);
  const hexaModelV2 = api.buildPayloadControlModel(hexaOverPayload, optionsV2);
  assert.equal(hexaModelV1.max, 4);
  assert.equal(hexaModelV2.max, 5);
  assert.equal(hexaModelV1.overloaded, true);
  assert.equal(hexaModelV2.overloaded, false);
  assert.ok(Math.abs(hexaModelV1.frameLoadPercent - 112.5) < 1e-9);
  assert.ok(Math.abs(hexaModelV2.frameLoadPercent - 90) < 1e-9);
  const quadPayload = { ...quadConfig, payloadKg: 2 };
  assert.deepEqual(
    api.buildPayloadControlModel(quadPayload, optionsV1),
    api.buildPayloadControlModel(quadPayload, optionsV2),
  );

  // Production catalogue values and default calculations remain untouched.
  assert.equal(JSON.stringify({
    frames: api.frames,
    profiles: api.frameLayoutProfiles,
    catalogProfiles: api.catalogFrameLayoutProfiles,
  }), productionSnapshot);
  assert.ok(Math.abs(api.calculateTotalMass(quadConfig) - 5.853) < 1e-9);
  assert.ok(Math.abs(api.calculateTotalMass(hexaConfig) - 7.883) < 1e-9);
  assert.equal(api.frameLayoutProfiles.find((profile) => profile.frameId === 'frame-aster-680'
    && profile.armCount === 6).maxPayloadKg, 15);
});
