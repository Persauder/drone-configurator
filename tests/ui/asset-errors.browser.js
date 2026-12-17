const errors = [];
window.addEventListener('error', (event) => errors.push(event.message));
window.addEventListener('unhandledrejection', (event) => errors.push(String(event.reason)));

const blockedFragments = new Set();
const realFetch = window.fetch.bind(window);
window.fetch = (input, init) => {
  const url = typeof input === 'string' ? input : input.url;
  if ([...blockedFragments].some((fragment) => url.includes(fragment))) {
    return Promise.reject(new Error('Simulated asset request failure.'));
  }
  return realFetch(input, init);
};

const element = (id) => document.getElementById(id);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const check = (condition, message) => { if (!condition) throw new Error(message); };
const waitFor = async (predicate, message, timeout = 12000) => {
  const started = Date.now();
  while (!predicate()) {
    if (Date.now() - started > timeout) throw new Error(message);
    await wait(35);
  }
};
const select = (id, value) => {
  const control = element(id);
  control.value = value;
  control.dispatchEvent(new Event('change', { bubbles: true }));
};
const errorVisible = () => !element('asset-error').hidden;
const errorText = () => element('asset-error-text').textContent.trim();
const retry = () => element('asset-retry').click();
const dismiss = () => element('asset-dismiss').click();

try {
  const { droneView } = await import('/src/main.ts');
  const { configuration } = await import('/src/configurator/configuration.ts');
  await droneView.modelReady;
  const count = (name) => droneView.scene.getObjectsByProperty('name', name).length;
  const countPrefix = (prefix) => {
    let total = 0;
    droneView.scene.traverse((object) => { if (object.name.startsWith(prefix)) total += 1; });
    return total;
  };
  const motorCount = () => countPrefix('SmallQuad_Motor_');
  const propellerCount = () => countPrefix('SmallQuad_Propeller_');
  const guardCount = () => [1, 2, 3, 4]
    .filter((index) => count(`SmallQuad_PropGuard_0${index}`) === 1).length;

  select('frame', 'frame-aster-450');
  await droneView.modelReady;
  if (droneView.selectionAnimationPhase === 'frame') {
    droneView.seekSelectionAnimation(droneView.frameSelectionDuration);
  }
  await droneView.requiredElectronicsReady;
  await wait(80);

  const settleSelection = async () => {
    for (let attempt = 0; attempt < 40 && droneView.selectionAnimationPhase !== 'idle'; attempt++) {
      droneView.seekSelectionAnimation(100);
      await wait(10);
    }
    await wait(60);
  };

  const expectFailureAndRetry = async ({ value, fragment, label, sceneCount, expectedCount, selectId = 'motor' }) => {
    blockedFragments.add(fragment);
    select(selectId, value);
    await waitFor(errorVisible, `error notification missing for ${label}`);
    check(errorText().includes(label), `error text mentions ${label}: ${errorText()}`);
    check(errorText().includes('Unable to load'), 'error text is user-facing');
    check(!/error:|at\s+\w+|failed to load drone model/i.test(errorText()), 'technical trace is not shown');
    check(sceneCount() === 0, `${label} is not rendered while failed`);
    blockedFragments.clear();
    retry();
    await waitFor(() => sceneCount() === expectedCount && !errorVisible(),
      `${label} did not recover after retry`);
    await settleSelection();
  };

  await expectFailureAndRetry({
    value: 'motor-m2814', fragment: 'm2814_700kv.glb', label: 'M2814 700KV',
    sceneCount: motorCount, expectedCount: 4,
  });
  check(configuration.motor.id === 'motor-m2814', 'motor selection remains in configuration');

  await expectFailureAndRetry({
    value: 'propeller-p9045', fragment: 'small_propeller_cw.glb', label: '9" Two-Blade P9045',
    sceneCount: propellerCount, expectedCount: 4, selectId: 'propeller',
  });
  check(configuration.propeller.id === 'propeller-p9045', 'propeller selection remains in configuration');

  // A missing guard must not crash the propeller sequence; retry installs four guards.
  blockedFragments.add('compact_prop_guard_8in.glb');
  select('propeller', 'propeller-p8038-3-guarded');
  await waitFor(errorVisible, 'guard error notification missing');
  check(errorText().includes('propeller guard'), `guard error text: ${errorText()}`);
  await waitFor(() => propellerCount() === 4, 'propellers should not be left in a broken state');
  blockedFragments.clear();
  retry();
  await waitFor(() => guardCount() === 4 && !errorVisible(), 'guards did not recover after retry');
  check(propellerCount() === 4, 'guarded retry still has four propellers');

  await expectFailureAndRetry({
    value: 'esc-v35', fragment: 'esc_v35_4in1.glb', label: 'V35',
    sceneCount: () => count('SmallQuad_ESC_4in1'), expectedCount: 1, selectId: 'esc',
  });
  check(configuration.esc.id === 'esc-v35', 'ESC selection remains in configuration');

  await expectFailureAndRetry({
    value: 'battery-b4-6000', fragment: 'battery_balanced_b4-6000.glb', label: 'Balanced B4 6000',
    sceneCount: () => count('SmallQuad_Battery'), expectedCount: 1, selectId: 'battery',
  });
  check(configuration.battery.id === 'battery-b4-6000', 'battery selection remains in configuration');

  const cameraToggle = document.querySelector('input[name="optional-electronics"][value="electronics-camera"]');
  const gimbalToggle = document.querySelector('input[name="optional-electronics"][value="electronics-gimbal"]');
  blockedFragments.add('small_rgb_camera.glb');
  cameraToggle.checked = true;
  cameraToggle.dispatchEvent(new Event('change', { bubbles: true }));
  await waitFor(errorVisible, 'camera error notification missing');
  check(errorText().includes('RGB camera'), `camera error text: ${errorText()}`);
  check(count('SmallQuad_Camera') === 0, 'failed camera is not rendered');
  blockedFragments.clear();
  retry();
  await waitFor(() => count('SmallQuad_Camera') === 1 && !errorVisible(), 'camera did not recover after retry');
  await settleSelection();
  check(droneView.cameraAssembled, 'camera is assembled after retry');

  blockedFragments.add('small_gimbal_camera.glb');
  gimbalToggle.click();
  await waitFor(errorVisible, 'gimbal error notification missing');
  check(errorText().includes('gimbal camera'), `gimbal error text: ${errorText()}`);
  check(count('SmallQuad_Gimbal') === 0, 'failed gimbal is not rendered');
  blockedFragments.clear();
  retry();
  await waitFor(() => count('SmallQuad_Gimbal') === 1 && !errorVisible(), 'gimbal did not recover after retry');
  await settleSelection();
  check(droneView.cameraAssembled && droneView.gimbalAssembled, 'gimbal camera is assembled after retry');
  check(count('SmallQuad_Camera') === 0, 'gimbal mode does not leave a direct camera');

  // A retry that finishes after the user changes component must not win.
  blockedFragments.add('m3110_650kv.glb');
  select('motor', 'motor-m3110');
  await waitFor(errorVisible, 'M3110 retry-race error notification missing');
  blockedFragments.clear();
  retry();
  select('motor', 'motor-m2814');
  await wait(500);
  await settleSelection();
  check(configuration.motor.id === 'motor-m2814', 'late retry does not override the latest motor selection');
  check(motorCount() === 4, 'latest motor retry race leaves four motors');
  check(!errorVisible(), 'latest selection clears the obsolete notice');
  check(droneView.scene.getObjectsByProperty('name', 'SelectedMotorVisual_01')
    .every((object) => object.userData.motorId === 'motor-m2814'), 'no stale retry visual remains');

  // Dismissal hides the notice without pretending the missing model was rendered.
  blockedFragments.add('m2216_12n.glb');
  blockedFragments.add('small_motor_open.glb');
  select('motor', 'motor-m2216');
  await waitFor(errorVisible, 'M2216 error notification missing');
  dismiss();
  check(!errorVisible(), 'dismiss hides the error notification');
  check(configuration.motor.id === 'motor-m2216', 'dismiss does not change configuration');
  select('motor', 'motor-m2814');
  await waitFor(() => motorCount() === 4, 'recovery after dismissal failed');
  await settleSelection();

  check(motorCount() === 4, 'exactly four motors after all retries');
  check(propellerCount() === 4, 'exactly four propellers after all retries');
  check(guardCount() === 4, 'exactly four guards after all retries');
  check(count('SmallQuad_ESC_4in1') === 1, 'exactly one ESC after all retries');
  check(count('SmallQuad_Battery') === 1, 'exactly one battery after all retries');
  check(count('SmallQuad_Gimbal') === 1, 'exactly one gimbal after all retries');
  check(count('SmallQuad_Camera') === 0, 'gimbal mode has no direct camera duplicate');
  check(errors.length === 0, `browser errors: ${errors.join('; ')}`);

  document.querySelector('#smoke-result').textContent =
    'PASS: motor, propeller, guard, ESC, battery and camera failures show user-facing notices; retry clears the notice and installs the exact count; component switching and dismissal recover safely; no stale geometry or unhandled errors';
} catch (error) {
  document.querySelector('#smoke-result').textContent = `FAIL: ${error.stack ?? error}`;
}
