import { validateBox, validatePng, type Request } from './protocol';

const button = (id: string) => document.getElementById(id) as HTMLButtonElement;
const consent = document.getElementById('consent') as HTMLInputElement;
const reference = document.getElementById('reference') as HTMLImageElement;
const demo = document.getElementById('demo') as HTMLImageElement;
const status = document.getElementById('status')!;
let snapshotId = 0, resultId = 0;
let referenceUrl = '', demoUrl = '';
let pendingAction: Request | undefined;

function clearImage(element: HTMLImageElement, url: string) {
  if (url) URL.revokeObjectURL(url);
  element.removeAttribute('src');
  element.hidden = true;
}
function reset() {
  pendingAction = undefined;
  snapshotId = resultId = 0;
  consent.checked = false;
  consent.disabled = true;
  button('export').disabled = button('with-reference').disabled = button('import').disabled = true;
  clearImage(reference, referenceUrl);
  clearImage(demo, demoUrl);
  referenceUrl = demoUrl = '';
  document.getElementById('selection')!.textContent = 'Optional: select one frame or image-filled rectangle.';
}
function send(message: Request) {
  pendingAction = message;
  status.textContent = 'Working locally…';
  // Figma's bundled UI uses an opaque iframe origin. No tokens cross this bridge.
  parent.postMessage({ pluginMessage: message }, '*');
}
function preview(element: HTMLImageElement, bytes: Uint8Array, oldUrl: string) {
  validatePng(bytes);
  clearImage(element, oldUrl);
  const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'image/png' }));
  element.src = url;
  element.hidden = false;
  return url;
}
button('inspect').onclick = () => send({ type: 'inspect' });
consent.onchange = () => { button('export').disabled = !consent.checked || !snapshotId; };
button('export').onclick = () => {
  if (consent.checked && snapshotId) {
    button('export').disabled = true;
    button('with-reference').disabled = button('import').disabled = true;
    send({ type: 'export', snapshotId, consent: true });
  }
};
button('with-reference').onclick = () => send({ type: 'demo', useReference: true });
button('standalone').onclick = () => send({ type: 'demo', useReference: false });
button('import').onclick = () => {
  if (resultId) {
    button('import').disabled = true;
    send({ type: 'import-demo', resultId });
  }
};
window.onmessage = (event: MessageEvent) => {
  if (event.source !== parent) return;
  const message = event.data?.pluginMessage;
  if (!message || typeof message !== 'object') return;
  try {
    if (message.type === 'invalidated') {
      reset();
      status.textContent = 'Selection context reset. Approve a new export if needed.';
    } else if (message.type === 'selection' && Number.isSafeInteger(message.snapshotId) && message.snapshotId > 0 && typeof message.name === 'string') {
      const box = validateBox(message.box);
      snapshotId = message.snapshotId;
      pendingAction = undefined;
      consent.disabled = false;
      document.getElementById('selection')!.textContent = `${message.name.slice(0, 160)} · ${Math.round(box.width)} × ${Math.round(box.height)}`;
      status.textContent = 'Review the selected layer, then approve a local export.';
    } else if (message.type === 'reference' && snapshotId > 0 && message.snapshotId === snapshotId) {
      referenceUrl = preview(reference, message.bytes, referenceUrl);
      pendingAction = undefined;
      consent.checked = false;
      button('with-reference').disabled = false;
      status.textContent = 'Reference exported locally. The synthetic demo will not use these pixels.';
    } else if (message.type === 'demo' && Number.isSafeInteger(message.resultId) && message.resultId > 0) {
      demoUrl = preview(demo, message.bytes, demoUrl);
      resultId = message.resultId;
      pendingAction = undefined;
      button('import').disabled = false;
      status.textContent = 'Synthetic preview ready. Import adds a DEMO image to your document.';
    } else if (message.type === 'imported') {
      pendingAction = undefined;
      resultId = 0;
      button('import').disabled = true;
      status.textContent = 'DEMO rectangle added. Use Figma Undo to remove it.';
    } else if (message.type === 'error' && typeof message.message === 'string') {
      if (pendingAction?.type === 'import-demo' && pendingAction.resultId === resultId) {
        button('import').disabled = false;
      }
      pendingAction = undefined;
      status.textContent = message.message.slice(0, 240);
      button('export').disabled = !consent.checked || !snapshotId;
    }
  } catch {
    reset();
    status.textContent = 'Invalid preview data. Inspect the selection again.';
  }
};
