type RulerTickKind = 'minor' | 'mid' | 'major';

interface RulerTick {
  mm: number;
  kind: RulerTickKind;
  label: string | null;
}

export interface RulerModel {
  widthMm: number;
  marginStartMm: number;
  marginEndMm: number;
  ticks: RulerTick[];
}

const positiveOrZero = (value: number): number => (Number.isFinite(value) && value > 0 ? value : 0);
const tickKindAt = (mm: number): RulerTickKind => (mm % 10 === 0 ? 'major' : mm % 5 === 0 ? 'mid' : 'minor');

/**
 * Pure model for the read-only page ruler. Ticks sit on whole millimetres because
 * the page itself is stored in mm; labels stay on 10 mm steps so the strip never
 * gets crowded at A3 width.
 */
export function buildRulerTicks(input: { widthMm: number; marginMm: number }): RulerModel {
  const widthMm = positiveOrZero(input.widthMm);
  if (widthMm === 0) return { widthMm: 0, marginStartMm: 0, marginEndMm: 0, ticks: [] };

  // A margin larger than half the page would cross the other margin; clamp it instead of drawing nonsense.
  const marginMm = Math.min(positiveOrZero(input.marginMm), widthMm / 2);

  const ticks: RulerTick[] = [];
  const last = Math.floor(widthMm);
  for (let mm = 0; mm <= last; mm++) {
    const kind = tickKindAt(mm);
    ticks.push({ mm, kind, label: kind === 'major' ? String(mm) : null });
  }

  return { widthMm, marginStartMm: marginMm, marginEndMm: widthMm - marginMm, ticks };
}
