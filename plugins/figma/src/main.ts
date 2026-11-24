import { fixture } from './fixture';
import { exportScale, parseRequest, placement, validateBox, validatePng, type Box } from './protocol';

figma.showUI(__html__, { width: 380, height: 640, themeColors: true });

type Snapshot = { id: number; node: FrameNode | RectangleNode; pageId: string; box: Box; exported: boolean };
let sequence = 0;
let snapshot: Snapshot | undefined;
let result: { id: number; pageId: string; source?: Snapshot } | undefined;
let busy = false;

function invalidate() {
  snapshot = undefined;
  result = undefined;
  figma.ui.postMessage({ type: 'invalidated' });
}
figma.on('selectionchange', invalidate);
figma.on('currentpagechange', invalidate);

function current(candidate: Snapshot) {
  if (snapshot !== candidate || candidate.node.removed || candidate.pageId !== figma.currentPage.id
    || figma.currentPage.selection.length !== 1 || figma.currentPage.selection[0].id !== candidate.node.id) {
    throw new Error('Selection changed. Inspect and approve export again.');
  }
  const box = validateBox(candidate.node.absoluteBoundingBox);
  if (Object.keys(box).some(key => box[key as keyof Box] !== candidate.box[key as keyof Box])) {
    throw new Error('Layer geometry changed. Inspect and approve export again.');
  }
}

figma.ui.onmessage = async (raw: unknown) => {
  try {
    const message = parseRequest(raw);
    if (busy) throw new Error('Wait for the current export to finish.');
    if (message.type === 'inspect') {
      invalidate();
      const nodes = figma.currentPage.selection;
      if (nodes.length !== 1) throw new Error('Select exactly one frame or image-filled rectangle.');
      const node = nodes[0];
      if (node.type !== 'FRAME' && !(node.type === 'RECTANGLE' && Array.isArray(node.fills)
        && node.fills.some(paint => paint.type === 'IMAGE' && paint.visible !== false))) {
        throw new Error('Select a frame or an image-filled rectangle.');
      }
      if (!node.visible) throw new Error('Select a visible layer.');
      snapshot = { id: ++sequence, node, pageId: figma.currentPage.id, box: validateBox(node.absoluteBoundingBox), exported: false };
      figma.ui.postMessage({ type: 'selection', snapshotId: snapshot.id, name: node.name.slice(0, 160), box: snapshot.box });
    } else if (message.type === 'export') {
      const source = snapshot;
      if (!source || source.id !== message.snapshotId) throw new Error('Inspect the selection before approving export.');
      current(source);
      busy = true;
      result = undefined;
      source.exported = false;
      try {
        const bytes = await source.node.exportAsync({
          format: 'PNG', constraint: { type: 'SCALE', value: exportScale(source.box) }, useAbsoluteBounds: true,
        });
        current(source); // Discard a completed export if the user changed selection/page while it ran.
        validatePng(bytes);
        source.exported = true;
        figma.ui.postMessage({ type: 'reference', snapshotId: source.id, bytes });
      } finally { busy = false; }
    } else if (message.type === 'demo') {
      if (message.useReference) {
        if (!snapshot?.exported) throw new Error('Approve a local reference export first.');
        current(snapshot);
      } else {
        invalidate();
      }
      result = { id: ++sequence, pageId: figma.currentPage.id, source: message.useReference ? snapshot : undefined };
      figma.ui.postMessage({ type: 'demo', resultId: result.id, bytes: fixture });
    } else if (message.type === 'import-demo') {
      const ready = result;
      if (!ready || ready.id !== message.resultId || ready.pageId !== figma.currentPage.id) {
        throw new Error('Create a fresh demo preview before importing.');
      }
      if (ready.source) current(ready.source);
      const dimensions = validatePng(fixture);
      const box = placement(ready.source?.box, figma.viewport.center, dimensions.width / dimensions.height);
      const image = figma.createImage(fixture);
      const selected = [...figma.currentPage.selection];
      const node = figma.createRectangle();
      try {
        node.name = 'Vela DEMO — synthetic raster (not generated)';
        node.resize(box.width, box.height);
        node.x = box.x;
        node.y = box.y;
        node.fills = [{ type: 'IMAGE', imageHash: image.hash, scaleMode: 'FILL' }];
        // The new node stays on the page, outside source auto-layout/instances.
        figma.currentPage.selection = selected;
        result = undefined; // A preview can only be imported once.
        figma.commitUndo();
        figma.ui.postMessage({ type: 'imported' });
      } catch (error) {
        node.remove();
        figma.currentPage.selection = selected.filter(item => !item.removed);
        throw error;
      }
    }
  } catch (error) {
    figma.ui.postMessage({ type: 'error', message: error instanceof Error ? error.message : 'The demo action failed. Try again.' });
  }
};
