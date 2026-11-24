import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

const main = await readFile(new URL('../dist/main.js', import.meta.url), 'utf8');
const html = await readFile(new URL('../dist/ui.html', import.meta.url), 'utf8');
const ui = html.match(/<script>([\s\S]*?)<\/script>/)[1];

// Exercise both production bundles; only the DOM and native Figma APIs are mocks.
function harness(failure) {
  const elements = Object.fromEntries([...html.matchAll(/<\w+\b[^>]*\bid="([^"]+)"[^>]*>/g)].map(([tag, id]) => [id, {
    disabled: /\bdisabled\b/.test(tag), hidden: /\bhidden\b/.test(tag), checked: false,
    textContent: '', removeAttribute(name) { delete this[name]; },
  }]));
  const requests = [], pending = [], nodes = [], events = {};
  const deferredErrors = [];
  let holdErrors = false;
  let failOnce = true;
  function maybeFail(stage) {
    if (failOnce && stage === failure) {
      failOnce = false;
      throw new Error(`Transient ${stage} failure`);
    }
  }
  const figma = {
    showUI() {}, on(name, callback) { events[name] = callback; },
    currentPage: { id: 'page:1', selection: [] },
    viewport: { center: { x: 500, y: 500 } },
    ui: { postMessage(message) {
      if (holdErrors && message.type === 'error') deferredErrors.push(message);
      else receive(message);
    } },
    createImage() { maybeFail('image'); return { hash: 'demo-image' }; },
    createRectangle() {
      const node = {
        resize() { maybeFail('resize'); },
        set fills(value) { maybeFail('fill'); this.savedFills = value; },
        remove() { this.removed = true; },
      };
      nodes.push(node);
      return node;
    },
    commitUndo() {},
  };
  const parent = { postMessage({ pluginMessage }) {
    requests.push(structuredClone(pluginMessage));
    pending.push(figma.ui.onmessage(pluginMessage));
  } };
  const window = {};
  function receive(message) {
    window.onmessage({ source: parent, data: { pluginMessage: structuredClone(message) } });
  }
  runInNewContext(main, { figma, __html__: html, Uint8Array, DataView, Error });
  runInNewContext(ui, {
    document: { getElementById(id) { return elements[id]; } }, window, parent, Uint8Array, DataView, Blob,
    URL: { createObjectURL() { return 'blob:synthetic-preview'; }, revokeObjectURL() {} },
  });
  return {
    elements, nodes, requests, events, receive,
    holdErrors() { holdErrors = true; },
    flushErrors() { holdErrors = false; deferredErrors.splice(0).forEach(receive); },
    async click(id) {
      assert.equal(elements[id].disabled, false, `${id} must be available to click`);
      elements[id].onclick();
      await Promise.all(pending.splice(0));
    },
  };
}

for (const stage of ['image', 'resize', 'fill']) {
  test(`bundled UI restores Import after transient ${stage} failure and retries the same result`, async () => {
    const h = harness(stage);
    await h.click('standalone');
    await h.click('import');
    assert.match(h.elements.status.textContent, /Transient/);
    assert.equal(h.elements.import.disabled, false);
    assert.equal(h.nodes.filter(node => !node.removed).length, 0);
    const failed = h.requests.at(-1);
    await h.click('import');
    assert.deepEqual(h.requests.at(-1), failed);
    assert.equal(h.nodes.filter(node => !node.removed).length, 1);
    assert.match(h.elements.status.textContent, /DEMO rectangle added/);
    assert.equal(h.elements.import.disabled, true);
    h.receive({ type: 'error', message: 'Late error after success' });
    assert.equal(h.elements.import.disabled, true);
  });
}

test('selection invalidation prevents a late import error from restoring stale Import', async () => {
  const h = harness('image');
  await h.click('standalone');
  h.holdErrors();
  await h.click('import');
  assert.equal(h.elements.import.disabled, true);
  h.events.selectionchange();
  h.flushErrors();
  assert.equal(h.elements.import.disabled, true);
});

test('a failed export does not restore Import for the previous preview', async () => {
  const h = harness();
  await h.click('standalone');
  // A stale UI snapshot lets the export reach main, which correctly rejects it.
  h.receive({ type: 'selection', snapshotId: 999, name: 'Stale', box: { x: 0, y: 0, width: 100, height: 100 } });
  h.elements.consent.checked = true;
  h.elements.consent.onchange();
  await h.click('export');
  assert.match(h.elements.status.textContent, /Inspect the selection/);
  assert.equal(h.elements.import.disabled, true);
});
