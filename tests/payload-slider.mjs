import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('../', import.meta.url));
const modules = [
  'ui/payloadControl',
  'ui/payloadSliderView',
  'ui/payloadAccountingView',
  'configurator/payloadZones',
  'configurator/payloadAccounting',
  'configurator/payloadMode',
  'configurator/calculator',
  'configurator/validator',
  'configurator/configurationStatus',
  'configurator/configurationStore',
  'configurator/configuration',
  'configurator/massBreakdown',
  'configurator/frameLayoutProfiles',
  'configurator/frameMass',
  'configurator/agriculturalModules',
  'configurator/componentDependencies',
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
const frame450 = byId(api.frames, 'frame-aster-450');
const vegaFrame = byId(api.frames, 'frame-aster-680');
const tank5 = byId(api.agriculturalModules, 'tank-vega-5l');
const tank10 = byId(api.agriculturalModules, 'tank-vega-10l');
const tank15 = byId(api.agriculturalModules, 'tank-vega-15l');

function assertClose(actual, expected, tolerance = 1e-9, message) {
  if (typeof tolerance === 'string') {
    message = tolerance;
    tolerance = 1e-9;
  }
  assert.equal(typeof actual, 'number', message);
  assert.ok(Math.abs(actual - expected) < tolerance,
    `${message ?? 'value'}: expected ${expected}, received ${actual}`);
}

function makeConfig(overrides = {}) {
  return {
    mission: 'custom',
    frame: frame450,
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
const safeAster = (overrides = {}) => makeConfig(overrides);
const safeVega = (overrides = {}) => makeConfig({
  frame: vegaFrame,
  rotorCount: 4,
  motor: byId(api.motors, 'motor-m4012'),
  propeller: byId(api.propellers, 'propeller-vega-v280'),
  esc: byId(api.escs, 'esc-v55'),
  battery: byId(api.batteries, 'battery-b6-10000'),
  electronics: [...required, camera],
  ...overrides,
});

const SIMPLE_SELECTORS = [
  '.payload-control-inner',
  '.payload-label',
  '#workshop-payload',
  '.payload-unit',
  '#workshop-payload-slider',
  '#workshop-payload-track',
  '#workshop-payload-marker',
  '#workshop-payload-bubble',
  '#workshop-payload-marker-text',
  '#workshop-payload-zone-state',
  '#workshop-payload-quick-fill',
  '.payload-min',
  '.payload-max',
  '#workshop-payload-load',
  '#workshop-payload-remaining',
  '.payload-liquid-meta',
  '#workshop-payload-capacity',
  '#workshop-payload-fill',
  '#workshop-payload-liquid-mass',
  '#workshop-payload-max-fill',
  '#workshop-payload-available',
  '#workshop-payload-frame-limit',
  '#workshop-payload-mtow-margin',
  '#workshop-payload-limiting',
  '#workshop-payload-current-detail',
  '#workshop-payload-dry-mass',
  '#workshop-payload-excess',
  '#workshop-payload-frame-usage',
  '#workshop-payload-available-usage',
  '#workshop-payload-mtow-usage',
  '.payload-error',
];

function createFakeElement(tag = 'div') {
  const classSet = new Set();
  const attributes = new Map();
  const listeners = new Map();
  const styleProps = new Map();
  return {
    tagName: tag.toUpperCase(),
    innerHTML: '',
    textContent: '',
    hidden: false,
    disabled: false,
    title: '',
    value: '',
    min: '',
    max: '',
    step: '',
    dataset: {},
    classList: {
      add: (...names) => names.forEach((name) => classSet.add(name)),
      remove: (...names) => names.forEach((name) => classSet.delete(name)),
      toggle: (name, force) => {
        const active = force === undefined ? !classSet.has(name) : Boolean(force);
        if (active) classSet.add(name);
        else classSet.delete(name);
        return active;
      },
      contains: (name) => classSet.has(name),
    },
    style: {
      _props: styleProps,
      setProperty(name, value) { styleProps.set(name, String(value)); },
      getPropertyValue(name) { return styleProps.get(name) ?? ''; },
      background: '',
      left: '',
    },
    setAttribute(name, value) { attributes.set(name, String(value)); },
    getAttribute(name) { return attributes.get(name) ?? null; },
    removeAttribute(name) { attributes.delete(name); },
    addEventListener(type, listener) {
      const list = listeners.get(type) ?? [];
      list.push(listener);
      listeners.set(type, list);
    },
    removeEventListener(type, listener) {
      const list = listeners.get(type) ?? [];
      listeners.set(type, list.filter((item) => item !== listener));
    },
    dispatch(type, event = {}) {
      for (const listener of [...(listeners.get(type) ?? [])]) listener(event);
    },
    listenerCount(type) { return (listeners.get(type) ?? []).length; },
    replaceChildren() { this.innerHTML = ''; },
  };
}

function createFakeHost() {
  const elements = Object.fromEntries(
    SIMPLE_SELECTORS.map((selector) => [selector, createFakeElement()]),
  );
  const quickFillButtons = [0, 25, 50, 75, 100].map((percent) => {
    const button = createFakeElement('button');
    button.dataset.quickFill = String(percent);
    button.textContent = `${percent}%`;
    return button;
  });
  const host = createFakeElement('div');
  host.querySelector = (selector) => elements[selector] ?? null;
  host.querySelectorAll = (selector) => selector === '[data-quick-fill]' ? quickFillButtons : [];
  return { host, elements, quickFillButtons };
}

function createHarness(configuration) {
  globalThis.document = { activeElement: null };
  const store = api.createConfigurationStore(structuredClone(configuration), { confirm: () => true });
  const dom = createFakeHost();
  let calls = 0;
  let control;
  const handlers = {
    onPayloadChange: (payloadKg) => {
      calls++;
      store.setPayloadKg(payloadKg);
      control.update(store.configuration);
    },
  };
  control = api.createPayloadControl(dom.host, handlers);
  control.update(store.configuration);
  return {
    store,
    dom,
    control,
    handlers,
    get calls() { return calls; },
    elements: dom.elements,
    quickFillButtons: dom.quickFillButtons,
  };
}

test('pure slider presentation builds segmented gradient, marker, bubble and accessible text', () => {
  const vega = safeVega({ payloadKg: 2.8 });
  const zones = api.calculatePayloadZones(vega);
  const accounting = api.calculatePayloadAccounting(vega);
  const display = api.buildPayloadSliderDisplay(zones, accounting);
  assert.match(display.gradient, /#34D399/);
  assert.match(display.gradient, /#FBBF24/);
  assert.doesNotMatch(display.gradient, /#F87171/,
    'M4012 Quad 2.8 kg stays inside the recalibrated valid/warning range');
  assert.match(display.gradient, /58%|57\./);
  assert.equal(display.bubbleText, '2.8 kg');
  assertClose(display.thumbPercent, (2.8 / 5) * 100, 1e-9);
  assert.equal(display.state, 'valid');
  assert.equal(display.statusText, 'Status: Valid');
  assert.match(display.ariaValueText, /2\.8 kg/);
  assert.match(display.ariaValueText, /Valid/);
  assert.equal(display.feedbackMessage, '');
  assert.ok(display.marker);
  assertClose(display.marker.leftPercent, 100, 1e-9);
  assert.match(display.marker.label, /Mass limit: 5 kg/);
  assert.match(display.marker.tooltip, /not a guaranteed safe flight limit/i);

  // Quad M3508 with a 5 L tank retains a genuine green/yellow/red range.
  const heavyZones = api.calculatePayloadZones(safeVega({
    motor: byId(api.motors, 'motor-m3508'),
    propeller: byId(api.propellers, 'propeller-vega-v240'),
    esc: byId(api.escs, 'esc-v40'),
    agriculturalModule: tank5,
    payloadKg: 4.5,
  }));
  const heavyDisplay = api.buildPayloadSliderDisplay(
    heavyZones,
    api.calculatePayloadAccounting(safeVega({
      motor: byId(api.motors, 'motor-m3508'),
      propeller: byId(api.propellers, 'propeller-vega-v240'),
      esc: byId(api.escs, 'esc-v40'),
      agriculturalModule: tank5,
      payloadKg: 4.5,
    })),
  );
  assert.match(heavyDisplay.gradient, /#F87171/);
  assert.equal(heavyDisplay.state, 'invalid');
  assert.equal(heavyDisplay.statusText, 'Status: Invalid');
  assert.match(heavyDisplay.feedbackMessage, /thrust-to-weight-insufficient/);

  const tankConfig = safeVega({
    rotorCount: 4,
    motor: byId(api.motors, 'motor-m3508'),
    propeller: byId(api.propellers, 'propeller-vega-v240'),
    esc: byId(api.escs, 'esc-v40'),
    agriculturalModule: tank5,
    payloadKg: 1.25,
  });
  const tankZones = api.calculatePayloadZones(tankConfig);
  const tankDisplay = api.buildPayloadSliderDisplay(
    tankZones,
    api.calculatePayloadAccounting(tankConfig),
  );
  assert.match(tankDisplay.gradient, /#34D399/);
  assert.match(tankDisplay.gradient, /#FBBF24/);
  assert.match(tankDisplay.gradient, /#F87171/);
  assert.equal(tankDisplay.bubbleText, '1.25 L');
  assert.equal(tankDisplay.quickFillActivePercent, 25);
  assertClose(tankDisplay.thumbPercent, 25, 1e-9);

  const fixtureAster = api.calculatePayloadZones(safeAster());
  const fixtureDisplay = api.buildPayloadSliderDisplay(fixtureAster);
  assert.equal(fixtureDisplay.bubbleText, '0.0 kg');
  assert.equal(fixtureDisplay.thumbPercent, 0);
  assert.equal(fixtureDisplay.statusText, 'Status: Valid');
  assert.equal(fixtureDisplay.feedbackMessage, '');

  const unknownZones = api.calculatePayloadZones(safeAster({ motor: undefined }));
  const unknownDisplay = api.buildPayloadSliderDisplay(unknownZones);
  assert.equal(unknownDisplay.state, 'unknown');
  assert.match(unknownDisplay.feedbackMessage, /required selections|Motor/i);

  const invalidElectrical = api.calculatePayloadZones(safeAster({
    motor: byId(api.motors, 'motor-m2216'),
    esc: byId(api.escs, 'esc-v25'),
    battery: byId(api.batteries, 'battery-b6-5000'),
  }));
  const electricalDisplay = api.buildPayloadSliderDisplay(invalidElectrical);
  assert.match(electricalDisplay.feedbackMessage, /battery-voltage-too-high/);
  assert.match(electricalDisplay.feedbackMessage, /cannot resolve them/i);
});

test('slider control synchronizes native range, numeric input, bubble, marker and status', () => {
  const config = safeAster();
  const harness = createHarness(config);
  const { elements, store, dom, control } = harness;
  assert.match(dom.host.innerHTML, /type="range"/);
  assert.match(dom.host.innerHTML, /payload-slider-track/);
  assert.match(dom.host.innerHTML, /payload-slider-bubble/);
  assert.match(dom.host.innerHTML, /data-quick-fill="25"/);
  assert.match(dom.host.innerHTML, /data-quick-fill="100"/);

  const slider = elements['#workshop-payload-slider'];
  const numberInput = elements['#workshop-payload'];
  const wrapper = elements['.payload-control-inner'];
  const track = elements['#workshop-payload-track'];
  const bubble = elements['#workshop-payload-bubble'];
  const marker = elements['#workshop-payload-marker'];
  const markerText = elements['#workshop-payload-marker-text'];
  const zoneState = elements['#workshop-payload-zone-state'];
  const quickFill = elements['#workshop-payload-quick-fill'];
  const error = elements['.payload-error'];

  assert.equal(slider.min, '0');
  assert.equal(slider.max, '1');
  assert.equal(slider.step, '0.1');
  assert.equal(slider.value, '0');
  assert.equal(numberInput.value, '0');
  assert.equal(numberInput.step, '0.1');
  assert.equal(bubble.textContent, '0.0 kg');
  assert.equal(zoneState.textContent, 'Status: Valid');
  assert.equal(zoneState.dataset.state, 'valid');
  assert.equal(wrapper.style.getPropertyValue('--payload-thumb-position'), '0%');
  assert.match(track.style.background, /#34D399/);
  assert.equal(marker.hidden, false);
  assert.equal(marker.style.left, '100%');
  assert.equal(markerText.hidden, false);
  assert.equal(markerText.textContent, 'Mass limit: 1 kg');
  assert.match(marker.getAttribute('aria-label'), /Mass limit: 1 kg/);
  assert.match(marker.getAttribute('aria-label'), /not a guaranteed safe flight limit/i);
  assert.equal(marker.title, markerText.title);
  assert.equal(quickFill.hidden, true);
  assert.equal(error.hidden, true);
  assert.match(slider.getAttribute('aria-valuetext'), /0\.0 kg.*Valid/);
  assert.match(slider.getAttribute('aria-label'), /Payload slider \(kg\)/);
  assert.equal(slider.listenerCount('input'), 1);

  // Native range drag/value change.
  slider.value = '0.5';
  slider.dispatch('input');
  assertClose(store.configuration.payloadKg, 0.5);
  assert.equal(numberInput.value, '0.5');
  assert.equal(bubble.textContent, '0.5 kg');
  assert.equal(zoneState.dataset.state, 'valid');
  assert.equal(wrapper.style.getPropertyValue('--payload-thumb-position'), '50%');
  assert.match(slider.getAttribute('aria-valuetext'), /0\.5 kg.*Valid/);
  assert.equal(error.hidden, true);

  // Numeric input synchronization (no circular update loop).
  const callsBeforeInput = harness.calls;
  globalThis.document.activeElement = numberInput;
  numberInput.value = '0.75';
  numberInput.dispatch('input');
  assertClose(store.configuration.payloadKg, 0.75);
  assert.equal(slider.value, '0.75');
  assert.equal(bubble.textContent, '0.75 kg');
  assert.equal(harness.calls, callsBeforeInput + 1);
  globalThis.document.activeElement = null;
  numberInput.dispatch('blur');

  // End keyboard-equivalent max value and manual overload beyond slider max.
  slider.value = '1';
  slider.dispatch('input');
  assertClose(store.configuration.payloadKg, 1);
  assert.equal(bubble.textContent, '1.0 kg');
  assert.equal(zoneState.dataset.state, 'valid');
  assert.equal(wrapper.style.getPropertyValue('--payload-thumb-position'), '100%');

  numberInput.value = '1.25';
  numberInput.dispatch('input');
  assertClose(store.configuration.payloadKg, 1.25);
  assert.equal(slider.value, '1', 'standard slider thumb clamps at frame limit while input can show overload');
  assert.equal(bubble.textContent, '1.25 kg');
  assert.equal(zoneState.dataset.state, 'invalid');
  assert.equal(zoneState.textContent, 'Status: Invalid');
  assert.match(error.textContent, /Payload exceeds mass budget by 0\.25 kg\./);
  assert.equal(error.hidden, false);
  assert.equal(numberInput.getAttribute('aria-invalid'), 'true');
  assert.match(slider.getAttribute('aria-valuetext'), /1\.25 kg.*Invalid/);

  // Invalid manual text preserves the last valid store value and reports locally.
  numberInput.value = 'not-a-number';
  numberInput.dispatch('input');
  assertClose(store.configuration.payloadKg, 1.25);
  assert.match(error.textContent, /finite numeric value/i);
  numberInput.value = '1';
  numberInput.dispatch('change');
  assertClose(store.configuration.payloadKg, 1);
  assert.equal(error.hidden, true);
  numberInput.dispatch('blur');

  // Home-style minimum restores valid state and marker labels remain visible.
  slider.value = '0';
  slider.dispatch('input');
  assertClose(store.configuration.payloadKg, 0);
  assert.equal(bubble.textContent, '0.0 kg');
  assert.equal(zoneState.dataset.state, 'valid');
  assert.equal(marker.hidden, false);
  control.destroy();
  assert.equal(slider.listenerCount('input'), 0);
});

test('tank quick-fill controls set exact quarter values and synchronize all inputs', () => {
  const cases = [
    [5, tank5, 4, [0, 1.25, 2.5, 3.75, 5]],
    [10, tank10, 6, [0, 2.5, 5, 7.5, 10]],
    [15, tank15, 6, [0, 3.75, 7.5, 11.25, 15]],
  ];
  for (const [capacity, tank, rotorCount, expectedValues] of cases) {
    const config = safeVega({
      mission: 'agriculture',
      rotorCount,
      motor: byId(api.motors, 'motor-m4012'),
      propeller: byId(api.propellers, 'propeller-vega-v280'),
      esc: byId(api.escs, 'esc-v70'),
      battery: byId(api.batteries, 'battery-b8-12000'),
      agriculturalModule: tank,
      payloadKg: 0,
    });
    const harness = createHarness(config);
    const { elements, quickFillButtons, store, control } = harness;
    const slider = elements['#workshop-payload-slider'];
    const numberInput = elements['#workshop-payload'];
    const bubble = elements['#workshop-payload-bubble'];
    const quickFill = elements['#workshop-payload-quick-fill'];
    const markerText = elements['#workshop-payload-marker-text'];
    const capacityLabel = elements['#workshop-payload-capacity'];
    const fillLabel = elements['#workshop-payload-fill'];

    assert.equal(quickFill.hidden, false);
    assert.equal(slider.min, '0');
    assert.equal(slider.max, String(capacity));
    assert.equal(slider.step, '0.05');
    assert.equal(numberInput.step, '0.05');
    assert.equal(elements['.payload-max'].textContent, `${capacity} L`);
    assert.equal(elements['.payload-unit'].textContent, 'L');
    assert.match(capacityLabel.textContent, new RegExp(`Tank capacity: ${capacity} L`));
    assert.ok(markerText.hidden || /Mass limit:/.test(markerText.textContent));
    assert.equal(api.getPayloadQuickFillValues(capacity).join(','), expectedValues.join(','));
    const snapshotNonPayload = JSON.stringify({
      ...store.configuration,
      payloadKg: undefined,
    });

    const clickSequence = [25, 50, 75, 100, 0];
    let callCount = harness.calls;
    for (const percent of clickSequence) {
      const button = quickFillButtons.find((item) => Number(item.dataset.quickFill) === percent);
      assert.ok(button);
      const expected = expectedValues[percent === 0 ? 0 : percent / 25];
      button.dispatch('click');
      callCount++;
      assert.equal(harness.calls, callCount, 'one store update per quick-fill click');
      assertClose(store.configuration.payloadKg, expected, 1e-12);
      assert.equal(slider.value, String(expected));
      assert.equal(numberInput.value, String(expected));
      assert.equal(bubble.textContent, `${Number(expected.toFixed(2)) === expected && Number.isInteger(expected) ? expected.toFixed(1) : expected} L`);
      assert.match(fillLabel.textContent, new RegExp(`Tank fill: ${percent}%`));
      for (const candidate of quickFillButtons) {
        const candidatePercent = Number(candidate.dataset.quickFill);
        const active = candidatePercent === percent;
        assert.equal(candidate.classList.contains('is-active'), active);
        assert.equal(candidate.getAttribute('aria-pressed'), String(active));
        assert.equal(candidate.dataset.active, String(active));
        assert.match(candidate.getAttribute('aria-label'), new RegExp(`${candidatePercent}%`));
      }
      assert.equal(JSON.stringify({ ...store.configuration, payloadKg: undefined }), snapshotNonPayload,
        'quick-fill must not install or change components');
    }
    control.destroy();
  }
});

test('slider cache is reused during payload dragging and refreshed after component changes', () => {
  api.clearPayloadZoneCache();
  const config = safeVega();
  const harness = createHarness(config);
  const { elements, store, control } = harness;
  const slider = elements['#workshop-payload-slider'];
  const marker = elements['#workshop-payload-marker'];
  const zoneState = elements['#workshop-payload-zone-state'];
  const initialStats = api.getPayloadZoneCacheStats();
  assert.equal(initialStats.misses, 1);
  assert.equal(initialStats.hits, 0);

  for (const value of [0.25, 0.75, 1.25, 2]) {
    slider.value = String(value);
    slider.dispatch('input');
    assertClose(store.configuration.payloadKg, value);
  }
  const afterDrag = api.getPayloadZoneCacheStats();
  assert.equal(afterDrag.misses, 1, 'payload dragging must not rebuild cached zones');
  assert.equal(afterDrag.hits, 4, 'each payload update reuses the cached zone map');
  assert.equal(zoneState.dataset.state, 'valid');

  // Component change invalidates cache and refreshes the cached zone map.
  store.setBattery('battery-b8-12000');
  control.update(store.configuration);
  const afterBattery = api.getPayloadZoneCacheStats();
  assert.equal(afterBattery.misses, 2);
  const accounting = api.calculatePayloadAccounting(store.configuration);
  assertClose(parseFloat(marker.style.left), (accounting.availablePayloadKg / 5) * 100, 1e-6);
  slider.value = '3';
  slider.dispatch('input');
  assert.equal(zoneState.dataset.state, 'warning');
  slider.value = '5';
  slider.dispatch('input');
  assert.equal(zoneState.dataset.state, 'warning');
  assert.equal(elements['#workshop-payload-slider'].max, '5');

  // Frame switch refreshes range, marker availability and current state.
  store.setFrame('frame-aster-450');
  control.update(store.configuration);
  assert.equal(elements['#workshop-payload-slider'].max, '1');
  assert.equal(api.getPayloadZoneCacheStats().misses, 3);
  assert.equal(elements['#workshop-payload-quick-fill'].hidden, true);
  control.destroy();
});
