import assert from 'node:assert/strict';
import test from 'node:test';
import { access, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createServer } from 'vite';

for (const [name, page] of [
  ['configuration controls, summary and validation statuses', 'index.html'],
  ['GLB switching, caching, async races, controls, resize and fallback', 'model-loading.html'],
  ['Small Quad frame mapping, anchors, caching and async races', 'small-quad.html'],
  ['Aster 450 modular motors and assembly playback', 'assembly.html'],
  ['Aster 450 automatic selection animations', 'selection-animation.html'],
  ['Aster 450 modular propeller installation', 'propeller-selection.html'],
  ['Aster 450 modular ESC installation', 'esc-selection.html'],
  ['Aster 450 modular battery installation', 'battery-selection.html'],
  ['Aster 450 required electronics automation', 'required-electronics.html'],
  ['Aster 450 optional RGB camera installation', 'camera-selection.html'],
  ['Aster 450 optional gimbal and gimbal camera installation', 'gimbal-selection.html'],
  ['Aster 450 shared flight demos for gimbal, thermal and LiDAR', 'flight-demos.html'],
  ['Aster frame motor compatibility and dropdown filtering', 'motor-frame-compatibility.html'],
  ['Aster 450 M2216/M2814/M3110 motor variants and propeller anchors', 'motor-variants.html'],
  ['Aster 450 two- and three-blade propeller variants', 'propeller-variants.html'],
  ['Aster 450 guarded propeller variants and compact guards', 'prop-guard.html'],
  ['Aster 450 incomplete/valid/invalid configuration states', 'configuration-status.html'],
  ['Aster 450 asset load failures, notices and retry', 'asset-errors.html'],
]) {
const heavy = ['assembly.html', 'selection-animation.html', 'propeller-selection.html', 'esc-selection.html', 'battery-selection.html', 'required-electronics.html', 'camera-selection.html', 'gimbal-selection.html', 'flight-demos.html', 'motor-frame-compatibility.html', 'motor-variants.html', 'propeller-variants.html', 'prop-guard.html', 'configuration-status.html', 'asset-errors.html'].includes(page);
const flight = page === 'flight-demos.html';
const guard = page === 'prop-guard.html';
test(`real browser: ${name}`, { timeout: flight ? 150000 : heavy ? 90000 : 45000 }, async () => {
  const candidates = process.env.CHROME_PATH ? [process.env.CHROME_PATH] : [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ];
  let browser;
  for (const candidate of candidates) {
    try { await access(candidate); browser = candidate; break; } catch { /* Try the next installed browser. */ }
  }
  assert.ok(browser, 'Chrome/Edge/Chromium not found; set CHROME_PATH to its executable.');
  const profile = await mkdtemp(join(tmpdir(), 'drone-ui-smoke-'));
  const server = await createServer({
    root: fileURLToPath(new URL('../../', import.meta.url)),
    server: { host: '127.0.0.1', port: 0, open: false },
    logLevel: 'error',
  });
  try {
    await server.listen();
    const address = server.httpServer.address();
    const { stdout } = await promisify(execFile)(browser, [
      '--headless=new', '--no-first-run', '--no-default-browser-check',
      '--disable-background-networking', '--disable-component-update',
      '--enable-unsafe-swiftshader', '--window-size=1440,1100',
      '--run-all-compositor-stages-before-draw', '--disable-renderer-backgrounding',
      `--user-data-dir=${profile}`, '--dump-dom',
      `--timeout=${flight ? 120000 : heavy ? 70000 : 15000}`,
      `--virtual-time-budget=${flight ? 90000 : guard ? 60000 : page === 'assembly.html' ? 50000 : ['gimbal-selection.html', 'motor-frame-compatibility.html', 'motor-variants.html', 'propeller-variants.html', 'asset-errors.html'].includes(page) ? 30000 : ['selection-animation.html', 'propeller-selection.html', 'esc-selection.html', 'battery-selection.html', 'required-electronics.html', 'camera-selection.html', 'configuration-status.html'].includes(page) ? 15000 : 5000}`,
      `http://127.0.0.1:${address.port}/tests/ui/${page}`,
    ], { windowsHide: true, timeout: flight ? 130000 : heavy ? 80000 : 30000, maxBuffer: 2 * 1024 * 1024 });
    const result = stdout.match(/<pre id="smoke-result">([\s\S]*?)<\/pre>/)?.[1];
    assert.ok(result?.startsWith('PASS:'), result ?? 'Browser did not return a smoke-test result.');
    console.log(result);
  } finally {
    await server.close();
    const resolvedProfile = resolve(profile);
    assert.ok(resolvedProfile.startsWith(resolve(tmpdir()) + sep)
      && basename(resolvedProfile).startsWith('drone-ui-smoke-'));
    await rm(resolvedProfile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});
}
