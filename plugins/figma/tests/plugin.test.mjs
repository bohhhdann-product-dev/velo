import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { exportScale, parseRequest, placement, validatePng, MAX_REFERENCE_BYTES } from '../dist/protocol.mjs';

const code = await readFile(new URL('../dist/main.js', import.meta.url), 'utf8');
function harness() {
  const messages = [], events = {}, rectangles = [], images = [];
  const source = {
    id: '1:1', type: 'FRAME', name: '<b>Reference</b>', visible: true, removed: false,
    absoluteBoundingBox: { x: 210, y: -40, width: 2048, height: 1024 },
    async exportAsync(settings) { source.exportSettings = settings; return png; },
  };
  const figma = {
    showUI() {}, on(name, fn) { events[name] = fn; },
    ui: { postMessage(message) { messages.push(structuredClone(message)); } },
    currentPage: { id: 'page:1', selection: [source] },
    viewport: { center: { x: 500, y: 500 } },
    createImage(bytes) { images.push(bytes); return { hash: 'fixture-hash' }; },
    createRectangle() {
      const node = { resize(width, height) { this.width = width; this.height = height; }, remove() { this.removed = true; } };
      rectangles.push(node); return node;
    },
    commitUndo() { figma.undoCount = (figma.undoCount || 0) + 1; },
  };
  runInNewContext(code, { figma, __html__: '<html></html>', Uint8Array, DataView });
  const send = message => figma.ui.onmessage(message);
  const last = type => messages.filter(message => message.type === type).at(-1);
  let png;
  return {
    figma, source, messages, events, rectangles, images, send, last,
    async fixture() {
      await send({ type: 'demo', useReference: false });
      png = last('demo').bytes;
      return png;
    },
    async inspect() { await send({ type: 'inspect' }); return last('selection').snapshotId; },
  };
}

test('bridge accepts only exact, typed actions; export requires explicit true', () => {
  assert.deepEqual(parseRequest({ type: 'export', snapshotId: 1, consent: true }), { type: 'export', snapshotId: 1, consent: true });
  for (const value of [null, [], 'inspect', { type: 'inspect', extra: true },
    { type: 'export', snapshotId: 1 }, { type: 'export', snapshotId: 1, consent: false },
    { type: 'export', snapshotId: '1', consent: true }, { type: 'export', snapshotId: Infinity, consent: true },
    { type: 'import-demo', resultId: -1 }, { type: 'import-demo', resultId: 1, bytes: [1] },
    { type: 'demo', useReference: 'false' }]) assert.throws(() => parseRequest(value));
});

test('export scaling and geometry reject unbounded or empty selections', () => {
  assert.equal(exportScale({ x: 0, y: 0, width: 2048, height: 512 }), .5);
  assert.equal(exportScale({ x: 0, y: 0, width: 100, height: 200 }), 1);
  for (const width of [0, -1, NaN, Infinity, 32769]) assert.throws(() => exportScale({ x: 0, y: 0, width, height: 100 }));
  assert.deepEqual(placement({ x: 30, y: -50, width: 100, height: 200 }, { x: 0, y: 0 }, 1.5),
    { x: 154, y: -50, width: 100, height: 100 / 1.5 });
});

test('fixture is a bounded PNG; malformed, oversized and spoofed headers fail', async () => {
  const h = harness();
  const png = await h.fixture();
  assert.deepEqual(validatePng(png), { width: 96, height: 64 });
  assert.throws(() => validatePng([...png]));
  assert.throws(() => validatePng(new Uint8Array(MAX_REFERENCE_BYTES + 1)));
  const corrupt = png.slice(); corrupt[0] = 0;
  assert.throws(() => validatePng(corrupt));
  const giant = png.slice(); new DataView(giant.buffer).setUint32(16, 4097);
  assert.throws(() => validatePng(giant));
});

test('opening the plugin does not inspect/export a selection', () => {
  const h = harness();
  assert.equal(h.messages.length, 0);
  assert.equal(h.source.exportSettings, undefined);
  assert.equal(h.rectangles.length, 0);
});

test('empty, multiple, unsupported and invisible selections are rejected', async () => {
  const h = harness();
  for (const selection of [[], [h.source, h.source], [{ ...h.source, type: 'TEXT' }], [{ ...h.source, visible: false }],
    [{ ...h.source, type: 'RECTANGLE', fills: [{ type: 'SOLID' }] }]]) {
    h.figma.currentPage.selection = selection;
    await h.send({ type: 'inspect' });
    assert.equal(h.messages.at(-1).type, 'error');
  }
  h.figma.currentPage.selection = [{ ...h.source, type: 'RECTANGLE', fills: [{ type: 'IMAGE', imageHash: 'image' }] }];
  await h.send({ type: 'inspect' });
  assert.equal(h.messages.at(-1).type, 'selection');
});

test('no export without consent or a matching inspected selection', async () => {
  const h = harness();
  const id = await h.inspect();
  for (const message of [{ type: 'export', snapshotId: id, consent: false }, { type: 'export', snapshotId: id + 1, consent: true }]) {
    await h.send(message);
    assert.equal(h.messages.at(-1).type, 'error');
    assert.equal(h.source.exportSettings, undefined);
  }
  await h.send({ type: 'demo', useReference: true });
  assert.equal(h.messages.at(-1).type, 'error');
});

test('consented reference export is bounded and remains local', async () => {
  const h = harness(); await h.fixture();
  const id = await h.inspect();
  await h.send({ type: 'export', snapshotId: id, consent: true });
  assert.equal(h.last('reference').snapshotId, id);
  assert.deepEqual({ ...h.source.exportSettings.constraint }, { type: 'SCALE', value: .5 });
  assert.equal(h.source.exportSettings.useAbsoluteBounds, true);
  assert.equal(h.images.length, 0);
});

test('selection change during export discards bytes and blocks stale result import', async () => {
  const h = harness(); const png = await h.fixture();
  const id = await h.inspect();
  let finish;
  h.source.exportAsync = () => new Promise(resolve => { finish = resolve; });
  const exporting = h.send({ type: 'export', snapshotId: id, consent: true });
  h.figma.currentPage.selection = [];
  h.events.selectionchange();
  finish(png);
  await exporting;
  assert.equal(h.last('reference'), undefined);
  assert.equal(h.messages.at(-1).type, 'error');
  await h.send({ type: 'demo', useReference: true });
  assert.equal(h.messages.at(-1).type, 'error');
});

test('busy export rejects duplicate work and unlocks after failure', async () => {
  const h = harness(); await h.fixture();
  const id = await h.inspect();
  let fail;
  h.source.exportAsync = () => new Promise((_, reject) => { fail = reject; });
  const pending = h.send({ type: 'export', snapshotId: id, consent: true });
  await h.send({ type: 'demo', useReference: false });
  assert.match(h.last('error').message, /Wait/);
  fail(new Error('Synthetic export failure'));
  await pending;
  await h.send({ type: 'demo', useReference: false });
  assert.equal(h.messages.at(-1).type, 'demo');
});

test('source movement or removal invalidates approval before export', async () => {
  for (const mutate of [h => { h.source.absoluteBoundingBox.x += 10; }, h => { h.source.removed = true; }]) {
    const h = harness(); const id = await h.inspect(); mutate(h);
    await h.send({ type: 'export', snapshotId: id, consent: true });
    assert.equal(h.messages.at(-1).type, 'error');
    assert.equal(h.source.exportSettings, undefined);
  }
});

test('reference import adds an image fill beside absolute bounds and preserves source/selection', async () => {
  const h = harness(); await h.fixture();
  const original = structuredClone(h.source.absoluteBoundingBox);
  const id = await h.inspect();
  await h.send({ type: 'export', snapshotId: id, consent: true });
  await h.send({ type: 'demo', useReference: true });
  const resultId = h.last('demo').resultId;
  await h.send({ type: 'import-demo', resultId });
  assert.equal(h.messages.at(-1).type, 'imported');
  const node = h.rectangles[0];
  assert.equal(node.x, 210 + 2048 + 24);
  assert.equal(node.y, -40);
  assert.equal(node.width, 512);
  assert.equal(node.height, 512 / 1.5);
  assert.match(node.name, /DEMO/);
  assert.deepEqual([...node.fills].map(fill => ({ ...fill })), [{ type: 'IMAGE', imageHash: 'fixture-hash', scaleMode: 'FILL' }]);
  assert.equal(h.figma.currentPage.selection[0], h.source);
  assert.deepEqual(h.source.absoluteBoundingBox, original);
  assert.equal(h.figma.undoCount, 1);
  await h.send({ type: 'import-demo', resultId });
  assert.equal(h.rectangles.length, 1);
  assert.equal(h.messages.at(-1).type, 'error');
});

test('standalone demo requires no export and inserts at the view center', async () => {
  const h = harness();
  await h.fixture();
  await h.send({ type: 'import-demo', resultId: h.last('demo').resultId });
  assert.equal(h.source.exportSettings, undefined);
  assert.equal(h.rectangles[0].x, 500 - 192);
  assert.equal(h.rectangles[0].y, 500 - 128);
});

test('changing pages prevents importing a result into an unintended page', async () => {
  const h = harness(); await h.fixture(); const resultId = h.last('demo').resultId;
  h.figma.currentPage = { id: 'page:2', selection: [] };
  h.events.currentpagechange();
  await h.send({ type: 'import-demo', resultId });
  assert.equal(h.rectangles.length, 0);
  assert.equal(h.messages.at(-1).type, 'error');
});

test('failed insertion removes the partial rectangle and keeps selection', async () => {
  const h = harness(); await h.fixture();
  const create = h.figma.createRectangle;
  h.figma.createRectangle = () => {
    const node = create();
    Object.defineProperty(node, 'fills', { set() { throw new Error('Synthetic fill failure'); } });
    return node;
  };
  await h.send({ type: 'import-demo', resultId: h.last('demo').resultId });
  assert.equal(h.rectangles[0].removed, true);
  assert.equal(h.figma.currentPage.selection[0], h.source);
  assert.equal(h.messages.at(-1).type, 'error');
});

test('manifest and bundled UI remain offline and contain no external resource tags', async () => {
  const manifest = JSON.parse(await readFile(new URL('../manifest.json', import.meta.url), 'utf8'));
  assert.deepEqual(manifest.networkAccess.allowedDomains, ['none']);
  assert.equal(manifest.documentAccess, 'dynamic-page');
  assert.equal(manifest.permissions, undefined);
  assert.equal(manifest.enableProposedApi, undefined);
  const ui = await readFile(new URL('../dist/ui.html', import.meta.url), 'utf8');
  assert.match(ui, /DEMO ONLY/);
  assert.doesNotMatch(ui, /<(script|link|iframe)[^>]+(?:src|href)=/i);
  assert.doesNotMatch(code + ui, /\b(?:fetch|XMLHttpRequest|WebSocket)\s*\(/);
});
