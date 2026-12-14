const test = require('node:test');
const assert = require('node:assert/strict');
const { applyTransparentWindowRegion } = require('../src/window-layer');
const { mainHarness } = require('./main-harness');

const contains = (rectangles, x, y) => rectangles.some(rect =>
  x >= rect.x && y >= rect.y && x < rect.x + rect.width && y < rect.y + rect.height);

test('the native transparent region excludes only the empty corner and preserves content at each screen edge', () => {
  for (const [width, height] of [[1536, 960], [1920, 1080], [320, 240]]) {
    let region;
    applyTransparentWindowRegion({ isDestroyed: () => false, getBounds: () => ({ width, height }), setShape: value => { region = value; } }, { platform: 'win32' });
    assert.equal(contains(region, 0, 0), false);
    for (const [x, y] of [[1, 0], [0, 1], [0, height - 1], [width - 1, 0], [width - 1, height - 1], [width / 2, height / 2]]) {
      assert.equal(contains(region, x, y), true, `${width}x${height} preserves ${x},${y}`);
    }
    assert.ok(region.every(rect => Object.values(rect).every(Number.isInteger) && rect.width > 0 && rect.height > 0));
  }
});

test('unsupported, destroyed and invalid-sized windows are never reshaped', () => {
  let calls = 0;
  const window = { isDestroyed: () => false, getBounds: () => ({ width: 100, height: 100 }), setShape: () => { calls++; } };
  for (const platform of ['darwin', 'linux']) applyTransparentWindowRegion(window, { platform });
  applyTransparentWindowRegion(null, { platform: 'win32' });
  applyTransparentWindowRegion({ ...window, isDestroyed: () => true }, { platform: 'win32' });
  for (const width of [0, 1, NaN, Infinity, 1.5]) {
    applyTransparentWindowRegion({ ...window, getBounds: () => ({ width, height: 100 }) }, { platform: 'win32' });
  }
  assert.equal(calls, 0);
});

test('startup installs the region before topmost/display and chat input does not restore a rectangular overlay', async t => {
  const harness = await mainHarness(t, { platform: 'win32' });
  harness.createWindow();
  const shape = harness.windowCalls.findIndex(([name]) => name === 'setShape');
  const layer = harness.windowCalls.findIndex(([name]) => name === 'setAlwaysOnTop');
  assert.ok(shape >= 0 && shape < layer);
  harness.emitWindow('ready-to-show');
  assert.ok(harness.windowCalls.findIndex(([name]) => name === 'showInactive') > shape);
  const initialShapes = harness.windowCalls.filter(([name]) => name === 'setShape').length;
  for (const ignore of [false, true, false]) harness.emit('window:set-ignore-mouse', ignore);
  assert.equal(harness.windowCalls.filter(([name]) => name === 'setShape').length, initialShapes);
  assert.equal(harness.boundsChanges.length, 0);
});

test('cross-monitor layout rebuilds the native region while in-monitor dragging keeps a stable surface', async t => {
  const first = { workArea: { x: 0, y: 0, width: 1536, height: 960 } };
  const second = { workArea: { x: -1920, y: 0, width: 1920, height: 1080 } };
  const harness = await mainHarness(t, { platform: 'win32', displays: [first, second], saved: { petPosition: { x: 1000, y: 800 } } });
  harness.createWindow();
  harness.windowCalls.length = 0;
  for (let i = 0; i < 100; i++) harness.emit('window:move-by', { x: -1, y: 0 });
  assert.equal(harness.windowCalls.some(([name]) => name === 'setShape'), false);
  assert.equal(harness.boundsChanges.length, 0);
  harness.setCursor({ x: -700, y: 800 });
  harness.emit('window:move-by', { x: -1700, y: 0 });
  assert.equal(harness.boundsChanges.length, 1);
  const region = harness.windowCalls.filter(([name]) => name === 'setShape').at(-1)[1];
  assert.equal(contains(region, 0, 0), false);
  assert.equal(contains(region, second.workArea.width - 1, second.workArea.height - 1), true);
  assert.ok(region.every(rect => rect.x >= 0 && rect.y >= 0 && rect.x + rect.width <= second.workArea.width && rect.y + rect.height <= second.workArea.height));
});

test('display scale changes rebuild the physical region even when logical bounds are unchanged', async t => {
  const harness = await mainHarness(t, { platform: 'win32' });
  await harness.startApp();
  harness.windowCalls.length = 0;
  harness.emitScreen('display-metrics-changed');
  assert.equal(harness.boundsChanges.length, 0);
  assert.equal(harness.windowCalls.filter(([name]) => name === 'setShape').length, 1);
});
