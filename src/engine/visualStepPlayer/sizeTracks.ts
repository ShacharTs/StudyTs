type Params = Record<string, unknown>;

function mapTrack(value: unknown, convert: (value: number) => number): unknown {
  if (typeof value === 'number') return convert(value);
  if (Array.isArray(value)) return value.map((frame) => mapTrack(frame, convert));
  if (value && typeof value === 'object' && ('from' in value || 'to' in value)) {
    return Object.fromEntries(Object.entries(value).map(([key, part]) => [
      key, key === 'from' || key === 'to' ? mapTrack(part, convert) : part,
    ]));
  }
  return undefined;
}

function numericTrack(value: unknown): boolean {
  if (typeof value === 'number') return Number.isFinite(value);
  if (Array.isArray(value)) return value.length > 0 && value.every(numericTrack);
  if (!value || typeof value !== 'object' || !('to' in value)) return false;
  return numericTrack(value.to) && (!('from' in value) || numericTrack(value.from));
}

/** Size tracks use diameters, and a rect keeps its original center. */
export function sizeTracks(target: Element, params: Params): Params {
  const kind = target.localName;
  if (!['rect', 'circle', 'ellipse'].includes(kind)) return params;
  const result = { ...params };
  for (const [size, axis, radius] of [['width', 'x', 'rx'], ['height', 'y', 'ry']] as const) {
    const track = result[size];
    if (!numericTrack(track)) continue;
    if (kind === 'rect') {
      const center = Number(target.getAttribute(axis)) + Number(target.getAttribute(size)) / 2;
      if (result[axis] === undefined) result[axis] = mapTrack(track, (value) => center - value / 2);
    } else {
      const name = kind === 'circle' ? 'r' : radius;
      if (result[name] === undefined) result[name] = mapTrack(track, (value) => value / 2);
      delete result[size];
    }
  }
  return result;
}
