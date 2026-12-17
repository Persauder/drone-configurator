const errors = [];
window.addEventListener('error', (event) => errors.push(event.message));
window.addEventListener('unhandledrejection', (event) => errors.push(String(event.reason)));

const element = (id) => document.getElementById(id);
const text = (id) => element(id).textContent.trim();
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const check = (condition, message) => { if (!condition) throw new Error(message); };
const select = (id, value) => {
  const control = element(id);
  control.value = value;
  control.dispatchEvent(new Event('change', { bubbles: true }));
};
const status = (expected) => {
  check(text('validation-status') === expected, `expected ${expected}, got ${text('validation-status')}`);
  for (const state of ['valid', 'warning', 'invalid', 'incomplete']) {
    check(element('status-dot').classList.contains(state) === (state === expected.toLowerCase()),
      `status dot ${state}`);
  }
};
const messages = () => [...document.querySelectorAll('#validation-messages li')]
  .map((item) => ({ level: item.className, text: item.textContent.trim() }));
const incompleteMessage = () => messages().find((item) => item.text.includes('Configuration incomplete'));

try {
  await import('/src/main.ts');
  const { configuration } = await import('/src/configurator/configuration.ts');
  await wait(120);

  status('Incomplete');
  check(text('total-mass') === '--', 'empty mass is unavailable');
  check(text('estimated-flight-time') === '--', 'empty flight time is unavailable');
  const empty = incompleteMessage();
  check(empty, 'empty configuration has an incomplete message');
  for (const phrase of ['a frame', 'a motor', 'a propeller', 'an ESC', 'a battery']) {
    check(empty.text.includes(phrase), `empty missing list includes ${phrase}`);
  }

  select('frame', 'frame-aster-450');
  await wait(100);
  status('Incomplete');
  check(text('total-mass') === '--', 'frame-only mass is not presented as complete');
  const frameOnly = incompleteMessage();
  check(frameOnly && frameOnly.text.includes('a motor') && frameOnly.text.includes('a battery'),
    'frame-only missing list is specific');
  check(!frameOnly.text.includes('a frame'), 'selected frame is not listed missing');

  select('motor', 'motor-m2814');
  await wait(100);
  status('Incomplete');
  const partial = incompleteMessage();
  check(partial && !partial.text.includes('a motor') && partial.text.includes('a propeller'),
    'partial missing list updates');
  check(text('total-mass') === '--', 'partial mass remains unavailable');

  select('esc', 'esc-v25');
  select('battery', 'battery-b6-5000');
  select('motor', 'motor-m2216');
  await wait(100);
  status('Invalid');
  check(text('total-mass') === '--', 'partial invalid mass remains unavailable');
  check(messages().some((item) => item.level === 'error' && item.text.includes('Battery voltage is too high')),
    'partial incompatibility remains visible');
  check(Boolean(incompleteMessage()), 'partial invalid still reports the missing propeller');

  select('propeller', 'propeller-p9045');
  select('motor', 'motor-m2814');
  select('esc', 'esc-v35');
  select('battery', 'battery-b4-6000');
  await wait(120);
  status('Valid');
  check(/^\d+\.\d{2} kg$/.test(text('total-mass')), 'complete mass is numeric');
  check(!incompleteMessage(), 'complete configuration has no incomplete message');

  select('motor', 'motor-m2216');
  select('esc', 'esc-v25');
  select('battery', 'battery-b6-5000');
  await wait(100);
  status('Invalid');
  check(messages().some((item) => item.level === 'error' && item.text.includes('Battery voltage is too high')),
    'complete invalid keeps the specific error');
  check(/^\d+\.\d{2} kg$/.test(text('total-mass')), 'complete invalid mass stays available');

  select('motor', 'motor-m2814');
  select('esc', 'esc-v35');
  select('battery', 'battery-b4-6000');
  select('propeller', 'propeller-p8038-3');
  await wait(120);
  status('Warning');
  check(messages().some((item) => item.level === 'warning' && item.text.includes('Three-blade')),
    'complete warning is shown');
  check(/^\d+\.\d{2} kg$/.test(text('total-mass')), 'warning mass stays available');
  check(configuration.propeller.id === 'propeller-p8038-3', 'state remains authoritative');

  check(errors.length === 0, `browser errors: ${errors.join('; ')}`);
  document.querySelector('#smoke-result').textContent =
    'PASS: empty, frame-only, partial, partial-invalid, complete valid, complete invalid and warning states; missing lists; unavailable results; specific errors preserved';
} catch (error) {
  document.querySelector('#smoke-result').textContent = `FAIL: ${error.stack ?? error}`;
}
