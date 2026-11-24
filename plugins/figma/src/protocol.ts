export const MAX_REFERENCE_BYTES = 4 * 1024 * 1024;
export const MAX_EXPORT_EDGE = 1024;
export const MAX_SOURCE_EDGE = 32768;
export type Box = { x: number; y: number; width: number; height: number };
export type Request =
  | { type: 'inspect' }
  | { type: 'export'; snapshotId: number; consent: true }
  | { type: 'demo'; useReference: boolean }
  | { type: 'import-demo'; resultId: number };

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function exact(value: Record<string, unknown>, keys: string[]) {
  return Object.keys(value).length === keys.length && keys.every(key => Object.prototype.hasOwnProperty.call(value, key));
}
function id(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}
export function parseRequest(value: unknown): Request {
  if (record(value)) {
    if (value.type === 'inspect' && exact(value, ['type'])) return { type: 'inspect' };
    if (value.type === 'export' && exact(value, ['type', 'snapshotId', 'consent']) && id(value.snapshotId) && value.consent === true)
      return { type: 'export', snapshotId: value.snapshotId, consent: true };
    if (value.type === 'demo' && exact(value, ['type', 'useReference']) && typeof value.useReference === 'boolean')
      return { type: 'demo', useReference: value.useReference };
    if (value.type === 'import-demo' && exact(value, ['type', 'resultId']) && id(value.resultId))
      return { type: 'import-demo', resultId: value.resultId };
  }
  throw new Error('Invalid plugin request. Reopen the demo and try again.');
}

export function validateBox(box: Box | null): Box {
  if (!box || ![box.x, box.y, box.width, box.height].every(Number.isFinite)
    || box.width < 1 || box.height < 1 || box.width > MAX_SOURCE_EDGE || box.height > MAX_SOURCE_EDGE
    || Math.abs(box.x) > 1e7 || Math.abs(box.y) > 1e7) {
    throw new Error('Choose a visible layer between 1 and 32,768 pixels on each side.');
  }
  return { ...box };
}

export function exportScale(box: Box): number {
  validateBox(box);
  return Math.min(1, MAX_EXPORT_EDGE / Math.max(box.width, box.height));
}

export function validatePng(bytes: Uint8Array, maxEdge = MAX_EXPORT_EDGE) {
  const signature = [137, 80, 78, 71, 13, 10, 26, 10];
  if (!(bytes instanceof Uint8Array) || bytes.length < 33 || bytes.length > MAX_REFERENCE_BYTES
    || !signature.every((byte, i) => bytes[i] === byte)
    || bytes[12] !== 73 || bytes[13] !== 72 || bytes[14] !== 68 || bytes[15] !== 82) {
    throw new Error('Expected a PNG of at most 4 MiB.');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = view.getUint32(16), height = view.getUint32(20);
  if (!width || !height || width > maxEdge || height > maxEdge) throw new Error('PNG dimensions exceed the demo limit.');
  return { width, height };
}

export function placement(source: Box | undefined, center: { x: number; y: number }, aspect: number): Box {
  const width = source ? Math.min(512, source.width) : 384;
  const height = width / aspect;
  return {
    x: source ? source.x + source.width + 24 : center.x - width / 2,
    y: source ? source.y : center.y - height / 2,
    width, height,
  };
}
