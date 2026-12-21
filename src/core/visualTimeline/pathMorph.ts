// Morphs one SVG path into another that has the same command sequence: every number moves the same share of the way.
// Two paths with different commands cannot be blended, so they switch at the halfway point instead.
const TOKEN = /[MLHVCSQTAZ]|-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?/gi;

const isCommand = (token: string): boolean => /^[a-z]$/i.test(token);

export function morphPath(from: string, to: string, progress: number): string {
  const a = from.match(TOKEN) ?? [];
  const b = to.match(TOKEN) ?? [];
  const t = Math.min(1, Math.max(0, progress));
  if (a.length === 0) return to;
  const sameShape = a.length === b.length && a.every((token, index) => (isCommand(token) ? token === b[index] : !isCommand(b[index])));
  if (!sameShape) return t < 0.5 ? from : to;
  return a.map((token, index) => (isCommand(token) ? token : String(Number(token) + (Number(b[index]) - Number(token)) * t))).join(' ');
}
