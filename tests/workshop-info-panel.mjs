import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('../', import.meta.url));
const modules = [
  'ui/validationFeedback',
  'ui/workshopInfoView',
  'ui/workshopInfoMarkup',
  'ui/payloadControl',
  'ui/payloadAccountingView',
  'ui/payloadSliderView',
  'configurator/calculator',
  'configurator/validator',
  'configurator/configurationStatus',
  'configurator/payloadAccounting',
  'configurator/payloadZones',
  'configurator/payloadMode',
  'configurator/frameLayoutProfiles',
  'configurator/frameMass',
  'configurator/agriculturalModules',
  'configurator/massBreakdown',
  'configurator/propulsionArchitecture',
  'data/frames',
  'data/frameLayoutProfiles',
  'data/frameMassProfiles',
  'data/motors',
  'data/propellers',
  'data/propellerGuards',
  'data/escs',
  'data/batteries',
  'data/electronics',
  'data/agriculturalModules',
  'data/specificationProvenance',
  'data/massAccountingProvenance',
];
const bundle = await build({
  stdin: {
    contents: modules.map((module) => `export * from './src/${module}';`).join('\n'),
    resolveDir: root,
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
const camera = byId(api.electronics, 'electronics-camera');
const multispectral = byId(api.electronics, 'electronics-multispectral-camera');
const vegaFrame = byId(api.frames, 'frame-aster-680');
const tank5 = byId(api.agriculturalModules, 'tank-vega-5l');
const tank10 = byId(api.agriculturalModules, 'tank-vega-10l');
const tank15 = byId(api.agriculturalModules, 'tank-vega-15l');

function safeAster(overrides = {}) {
  return {
    mission: 'custom',
    frame: byId(api.frames, 'frame-aster-450'),
    rotorCount: 4,
    motor: byId(api.motors, 'motor-m2814'),
    propeller: byId(api.propellers, 'propeller-p9045'),
    esc: byId(api.escs, 'esc-v35'),
    battery: byId(api.batteries, 'battery-b4-4000'),
    electronics: [...required],
    payloadKg: 0,
    ...overrides,
  };
}

function safeVega(overrides = {}) {
  return {
    mission: 'custom',
    frame: vegaFrame,
    rotorCount: 4,
    motor: byId(api.motors, 'motor-m4012'),
    propeller: byId(api.propellers, 'propeller-vega-v280'),
    esc: byId(api.escs, 'esc-v55'),
    battery: byId(api.batteries, 'battery-b6-10000'),
    electronics: [...required, camera],
    payloadKg: 0,
    ...overrides,
  };
}

function hexaConfig(overrides = {}) {
  return {
    mission: 'agriculture',
    frame: vegaFrame,
    rotorCount: 6,
    motor: byId(api.motors, 'motor-m5010'),
    propeller: byId(api.propellers, 'propeller-vega-v300'),
    esc: byId(api.escs, 'esc-v70'),
    battery: byId(api.batteries, 'battery-b12-16000'),
    electronics: [...required, camera, multispectral],
    agriculturalModule: tank10,
    savedPayloadKg: 0,
    payloadKg: 7.3,
    ...overrides,
  };
}

function feedbackFor(configuration) {
  return api.buildValidationFeedback(
    api.validateConfiguration(configuration),
    api.calculatePayloadAccounting(configuration),
  );
}

test('validation feedback maps codes to short human explanations without exposing raw codes', () => {
  assert.ok(Object.keys(api.VALIDATION_CODE_FEEDBACK).length >= 17);
  for (const [code, expected] of Object.entries(api.VALIDATION_CODE_FEEDBACK)) {
    const level = code.startsWith('thrust-reserve') || code === 'propeller-three-blade-load'
      || code === 'coaxial-concept-unavailable' || code === 'calculation-data-missing'
      ? 'warning' : 'error';
    const feedback = api.buildValidationFeedback([{ code, level, message: `raw ${code}` }]);
    assert.equal(feedback.items.length, 1, code);
    assert.equal(feedback.items[0].text, expected, code);
    assert.equal(feedback.items[0].text.includes(code), false, `${code} leaked into feedback`);
    assert.equal(feedback.compactText, expected);
  }

  const unknown = api.buildValidationFeedback([{
    code: 'synthetic-internal-code', level: 'warning', message: 'synthetic-internal-code failed',
  }]);
  assert.equal(unknown.items.length, 1);
  assert.equal(unknown.items[0].text, 'Review configuration details.');
  assert.equal(unknown.items[0].text.includes('synthetic-internal-code'), false);

  const duplicate = api.buildValidationFeedback([
    { code: 'thrust-reserve-moderate', level: 'warning', message: 'Moderate thrust reserve.' },
    { code: 'thrust-reserve-moderate', level: 'warning', message: 'Moderate thrust reserve.' },
  ]);
  assert.equal(duplicate.items.length, 1);
  assert.equal(duplicate.items[0].text, 'Low thrust reserve.');

  const empty = api.buildValidationFeedback([]);
  assert.deepEqual(empty.items, []);
  assert.equal(empty.primary, undefined);
  assert.equal(empty.compactText, '');
});

test('liquid reduction guidance is only shown when it resolves the corresponding error', () => {
  // Payload exceeds both the synthetic 3 kg frame payload rating and 5 L tank capacity.
  const frameLimited = safeVega({
    frame: { ...vegaFrame, maxPayloadKg: 3 },
    agriculturalModule: tank5,
    payloadKg: 6,
  });
  const frameFeedback = feedbackFor(frameLimited);
  const reductionItems = frameFeedback.items.filter((item) => /Reduce liquid volume/.test(item.text));
  assert.equal(reductionItems.length, 1, 'combined frame/tank errors produce one reduction message');
  assert.equal(reductionItems[0].text, 'Reduce liquid volume by 3 L.');
  assert.equal(frameFeedback.liquidReductionL, 3);
  assert.equal(frameFeedback.items.some((item) => item.text.includes('frame-payload-exceeded')), false);

  // Liquid MTOW overload that can be solved by reducing liquid.
  const mtowConfig = hexaConfig({
    electronics: [...required, camera],
    agriculturalModule: tank15,
    payloadKg: 13.6,
  });
  const mtowAccounting = api.calculatePayloadAccounting(mtowConfig);
  const mtowFeedback = feedbackFor(mtowConfig);
  const expectedReduction = Number(Math.abs(mtowAccounting.mtowMarginKg).toFixed(2));
  assert.equal(mtowFeedback.items[0].text, `Reduce liquid volume by ${expectedReduction} L.`);
  assert.ok(mtowFeedback.items[0].text.startsWith('Reduce liquid volume by '));
  assert.equal(mtowFeedback.items.some((item) => item.text.includes('frame-mtow-exceeded')), false);

  // Installed components already exceed MTOW: reducing liquid cannot fix it.
  const installedOver = safeVega({
    frame: { ...vegaFrame, maxTakeoffWeightKg: 5 },
    agriculturalModule: tank5,
    payloadKg: 1,
  });
  const installedFeedback = feedbackFor(installedOver);
  assert.deepEqual(installedFeedback.items.map((item) => item.text),
    ['Installed components already exceed the frame mass limit.']);
  assert.equal(installedFeedback.liquidReductionL, undefined);

  // Electrical errors never recommend reducing liquid/payload.
  const batteryLimited = hexaConfig({
    battery: byId(api.batteries, 'battery-b6-10000'),
    electronics: [...required, camera],
    payloadKg: 10,
  });
  const electricalFeedback = feedbackFor(batteryLimited);
  assert.ok(electricalFeedback.items.some((item) =>
    item.text === 'Selected battery cannot supply the required current.'));
  assert.equal(electricalFeedback.items.some((item) => /Reduce liquid|Reduce payload/.test(item.text)), false);
  assert.equal(electricalFeedback.items.some((item) => /battery-continuous-current-too-low/.test(item.text)), false);

  const minimal = safeVega({ payloadKg: 2.8 });
  assert.deepEqual(feedbackFor(minimal).items.map((item) => item.text), []);
  const thrustWarning = feedbackFor(hexaConfig());
  assert.deepEqual(thrustWarning.items.map((item) => item.text), ['Low thrust reserve.']);

  const standardOverload = safeAster({ payloadKg: 1.25 });
  const standardFeedback = feedbackFor(standardOverload);
  assert.deepEqual(standardFeedback.items.map((item) => item.text), ['Reduce payload by 0.25 kg.']);
  assert.equal(/Reduce liquid volume/.test(standardFeedback.compactText), false);
  assert.equal(standardFeedback.liquidReductionL, undefined);
});

test('workshop info view keeps compact values visible, marks estimates with ~ and tooltips, and preserves states', () => {
  const screenshot = api.buildWorkshopInfoView(hexaConfig(), true);
  assert.equal(screenshot.propulsionArchitecture, 'standard');
  assert.equal(screenshot.missionName, 'Agriculture');
  assert.equal(screenshot.frameName, 'VEGA');
  assert.equal(screenshot.selectedCount, 6);
  assert.equal(screenshot.totalComponents, 6);
  assert.equal(screenshot.progressPercent, 100);
  assert.equal(screenshot.totalMass.text, '~17.86 kg');
  assert.equal(screenshot.totalMass.estimated, true);
  assert.match(screenshot.totalMass.title, /simulated estimates/i);
  assert.equal(screenshot.massMtow.text, '~17.86 / 24 kg (74.4%)');
  assert.equal(screenshot.massMtow.estimated, true);
  assert.match(screenshot.massMtow.title, /simulated estimates/i);
  assert.equal(screenshot.flightTime.text, '~4.0 min');
  assert.equal(screenshot.flightTime.estimated, true);
  assert.match(screenshot.flightTime.title, /estimated simulation results/i);
  assert.equal(screenshot.thrustToWeight.text, '~1.51');
  assert.equal(screenshot.thrustToWeight.estimated, true);
  assert.match(screenshot.thrustToWeight.title, /estimated simulation results/i);
  assert.equal(screenshot.status.state, 'warning');
  assert.equal(screenshot.status.label, 'Warning');
  assert.equal(screenshot.status.text, 'Low thrust reserve.');
  assert.equal(screenshot.validationCount, 1);
  assert.deepEqual(screenshot.validationItems.map((item) => item.text), ['Low thrust reserve.']);

  const performance = Object.fromEntries(screenshot.performanceDetails.map((row) => [row.id, row]));
  assert.equal(performance['average-current'].text, '~120.3 A');
  assert.equal(performance['maximum-current'].text, '~360.3 A');
  assert.equal(performance['average-power'].text, '~8.61 kW');
  assert.equal(performance['total-thrust'].text, '~27.00 kgf');
  assert.equal(performance['battery-energy'].text, '710.4 Wh');
  assert.equal(performance['usable-battery-energy'].text, '568.3 Wh');
  assert.equal(performance['required-voltage'].text, '22.2-50.4 V');
  assert.equal(performance.provenance.text, 'Catalogue rating (estimated)');
  assert.equal(performance.provenance.provenanceStatus, 'estimated');
  assert.equal(performance.provenance.estimated, false);
  for (const row of screenshot.performanceDetails) {
    if (row.estimated) {
      assert.ok(row.text.startsWith('~'), `${row.id} estimated value must use ~`);
      assert.ok(row.title.length > 0, `${row.id} estimated value must have a tooltip`);
    }
  }
  for (const value of [
    screenshot.totalMass, screenshot.massMtow, screenshot.flightTime, screenshot.thrustToWeight,
  ]) {
    if (value.estimated) {
      assert.ok(value.text.startsWith('~'));
      assert.ok(value.title.length > 0);
    }
  }

  const coaxial = api.buildWorkshopInfoView(hexaConfig({
    motor: byId(api.motors, 'motor-vega-coaxial-reinforced'),
    payloadKg: 5,
  }), true);
  assert.equal(coaxial.propulsionArchitecture, 'coaxial');
  assert.match(coaxial.propulsionLabel, /non-operational concept/);
  assert.equal(coaxial.totalMass.text, 'Unavailable');
  assert.equal(coaxial.totalMass.estimated, false);
  assert.equal(coaxial.totalMass.unavailable, true);
  assert.equal(coaxial.massMtow.text, 'Unavailable / 24 kg');
  assert.equal(coaxial.flightTime.text, 'Unavailable');
  assert.equal(coaxial.flightTime.unavailable, true);
  assert.equal(coaxial.thrustToWeight.text, 'Unavailable');
  assert.equal(coaxial.status.state, 'warning');
  assert.equal(coaxial.status.text,
    'Coaxial configuration is conceptual only; performance is unavailable.');
  assert.equal(coaxial.performanceDetails.every((row) => row.text === 'Unavailable'), true);
  assert.equal(coaxial.performanceDetails.every((row) => row.estimated === false), true);

  const incomplete = api.buildWorkshopInfoView({
    mission: 'custom', electronics: [...required], payloadKg: 0,
  }, true);
  assert.equal(incomplete.selectedCount, 0);
  assert.equal(incomplete.totalMass.text, '--');
  assert.equal(incomplete.totalMass.estimated, false);
  assert.equal(incomplete.massMtow.text, '--');
  assert.equal(incomplete.flightTime.text, '--');
  assert.equal(incomplete.thrustToWeight.text, '--');
  assert.equal(incomplete.status.state, 'incomplete');
  assert.equal(incomplete.status.label, 'Incomplete');
  assert.equal(incomplete.status.text, 'Select the frame ghost or open the catalogue to install a frame.');
  assert.equal(incomplete.performanceAvailable, false);
  assert.equal(incomplete.performanceDetails.find((row) => row.id === 'provenance').hidden, true);
  assert.ok(incomplete.validationItems.some((item) => /Configuration incomplete/.test(item.text)));
  assert.ok(incomplete.validationItems.every((item) => !/configuration-incomplete/.test(item.text)));

  const validAster = api.buildWorkshopInfoView(safeAster(), true);
  assert.equal(validAster.status.state, 'valid');
  assert.equal(validAster.status.label, 'Valid');
  assert.equal(validAster.status.text, 'Configuration complete and valid.');
  assert.equal(validAster.validationCount, 0);
  assert.equal(validAster.totalMass.text.includes('~'), validAster.totalMass.estimated);
});

test('panel and payload markup keep summary controls visible and all details collapsed by default', () => {
  const info = api.WORKSHOP_INFO_CARD_MARKUP;
  const payload = api.PAYLOAD_CONTROL_MARKUP;
  const requiredVisibleIds = [
    'workshop-mission-name', 'workshop-frame-name', 'workshop-propulsion-label',
    'workshop-progress-label', 'workshop-mass', 'workshop-mtow', 'workshop-flight-time',
    'workshop-thrust-to-weight', 'workshop-payload-control', 'workshop-status-badge',
    'workshop-status-line',
  ];
  const detailsIndex = info.indexOf('workshop-details-stack');
  assert.ok(detailsIndex > 0);
  for (const id of requiredVisibleIds) {
    const index = info.indexOf(`id="${id}"`);
    assert.ok(index >= 0, `${id} must exist`);
    assert.ok(index < detailsIndex, `${id} must remain outside collapsed details`);
  }
  assert.equal((info.match(/<details\b/g) ?? []).length, 3);
  assert.equal((info.match(/<details\b[^>]*\sopen(?:\s|>|=)/g) ?? []).length, 0);
  assert.match(info, /<summary>Mass breakdown<\/summary>/);
  assert.match(info, /<summary>Electrical and performance details<\/summary>/);
  assert.match(info, /<summary>Detailed validation messages/);
  assert.equal(info.includes('workshop-performance-provenance-row'), true);
  assert.equal(info.includes('workshop-validation-messages'), true);
  assert.equal(info.includes('workshop-performance-average-current'), true);

  const payloadDetailsIndex = payload.indexOf('<details');
  assert.ok(payloadDetailsIndex > 0);
  assert.match(payload, /<details class="payload-accounting-details">\s*<summary>Payload and MTOW details<\/summary>/);
  assert.equal((payload.match(/<details\b[^>]*\sopen(?:\s|>|=)/g) ?? []).length, 0);
  assert.ok(payload.indexOf('id="workshop-payload-remaining-tank"') < payloadDetailsIndex,
    'remaining tank volume stays visible outside details');
  assert.ok(payload.indexOf('id="workshop-payload-slider"') < payloadDetailsIndex);
  assert.ok(payload.indexOf('payload-slider-rail') < payloadDetailsIndex);
  for (const id of [
    'workshop-payload-capacity', 'workshop-payload-fill', 'workshop-payload-liquid-mass',
    'workshop-payload-max-fill', 'workshop-payload-available', 'workshop-payload-frame-limit',
    'workshop-payload-mtow-margin', 'workshop-payload-limiting', 'workshop-payload-current-detail',
    'workshop-payload-dry-mass', 'workshop-payload-excess', 'workshop-payload-frame-usage',
    'workshop-payload-available-usage', 'workshop-payload-mtow-usage',
  ]) {
    assert.ok(payload.indexOf(`id="${id}"`) > payloadDetailsIndex, `${id} moved into details`);
  }

  const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
  assert.match(css, /\.workshop-info-card\s*\{[^}]*width:\s*clamp\(280px,\s*23vw,\s*310px\);[^}]*max-height:\s*calc\(100dvh - 64px\);[^}]*overflow-y:\s*auto;/s);
  assert.match(css, /@media \(max-height: 780px\)\s*\{/);
  assert.match(css, /@media \(max-width: 760px\)\s*\{/);
  assert.match(css, /--payload-thumb-size:\s*16px;[\s\S]*?--payload-thumb-radius:\s*8px;/);
  assert.match(css, /\.payload-slider-rail\s*\{[^}]*left:\s*var\(--payload-thumb-radius\);[^}]*right:\s*var\(--payload-thumb-radius\);/s);
  assert.match(css, /\.payload-slider-bubble\s*\{[^}]*left:\s*var\(--payload-thumb-position,\s*0%\);/s);
  assert.doesNotMatch(css, /\.payload-slider-bubble\s*\{[^}]*clamp\(18px,\s*var\(--payload-thumb-position/s);
  assert.match(css, /\.payload-slider::-webkit-slider-thumb\s*\{[^}]*width:\s*16px;[^}]*height:\s*16px;[^}]*margin-top:\s*-4px;/s);
  assert.match(css, /\.payload-slider::-moz-range-thumb\s*\{[^}]*width:\s*16px;[^}]*height:\s*16px;/s);
  for (const selector of [
    '.payload-accounting-details', '.payload-detail-content', '.payload-accounting-meta',
    '.workshop-mass-breakdown-content', '.workshop-performance-grid',
  ]) {
    const escaped = selector.replace('.', '\\.');
    const match = css.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`));
    assert.ok(match, `${selector} rules should exist`);
    assert.equal(/overflow(?:-y)?:\s*(?:auto|scroll)/.test(match[1]), false,
      `${selector} must not create nested scrolling`);
  }

  // Responsive geometry budget for the four target desktop viewports.
  const viewports = [[1920, 1080], [1600, 900], [1366, 768], [1280, 720]];
  for (const [width, height] of viewports) {
    const compactHeight = height <= 780;
    const cardWidth = compactHeight
      ? Math.min(300, Math.max(276, 0.23 * width))
      : Math.min(310, Math.max(280, 0.23 * width));
    const cardLeft = compactHeight ? 12 : 16;
    const cardTop = compactHeight ? 12 : 16;
    const cardMaxHeight = height - (compactHeight ? 60 : 64);
    const rightRailWidth = Math.min(360, width - 32);
    const rightRailLeft = width - 16 - rightRailWidth;
    assert.ok(cardLeft + cardWidth < rightRailLeft - 300,
      `${width}x${height}: center workspace must remain clear between panels`);
    assert.ok(cardTop + cardMaxHeight <= height - 44,
      `${width}x${height}: card must leave space for bottom controls`);
    assert.ok(cardMaxHeight >= 620, `${width}x${height}: compact collapsed card should fit without scroll`);
  }
});
