/** One slide drawn at its own size from the parsed items; the caller scales it to fit. */
import React from 'react';
import type { Box, Paragraph, Slide, SlideItem, TextBody, TableCell } from './pptxTypes';

const GEOMETRY_RADIUS: Record<string, string> = { ellipse: '50%', roundRect: '8%', flowChartTerminator: '50%' };

function boxStyle(box: Box): React.CSSProperties {
  const flips = `${box.flipH ? ' scaleX(-1)' : ''}${box.flipV ? ' scaleY(-1)' : ''}`;
  return {
    position: 'absolute', left: box.x, top: box.y, width: box.w, height: box.h,
    transform: `${box.rotate ? `rotate(${box.rotate}deg)` : ''}${flips}` || undefined,
  };
}

function paragraphStyle(p: Paragraph): React.CSSProperties {
  const align = p.align === 'ctr' ? 'center' : p.align === 'r' ? 'right' : p.align === 'just' ? 'justify' : undefined;
  return { margin: 0, textAlign: align, paddingInlineStart: p.marginLeft, textIndent: p.indent || undefined, fontSize: p.size, lineHeight: 1.2, minHeight: p.size };
}

function ParagraphView({ p }: { p: Paragraph }) {
  return (
    <p style={paragraphStyle(p)} dir="auto">
      {p.bullet && <span style={{ display: 'inline-block', width: p.indent < 0 ? -p.indent : 18, textIndent: 0 }}>{p.bullet}</span>}
      {p.runs.map((run, i) =>
        run.text === '\n' ? <br key={i} /> : (
          <span key={i} style={{ fontSize: run.size, fontWeight: run.bold ? 700 : undefined, fontStyle: run.italic ? 'italic' : undefined, textDecoration: run.underline ? 'underline' : undefined, color: run.color, fontFamily: run.font && !run.font.startsWith('+') ? `"${run.font}", sans-serif` : undefined }}>{run.text}</span>
        ))}
    </p>
  );
}

const JUSTIFY = { top: 'flex-start', middle: 'center', bottom: 'flex-end' } as const;

function TextView({ text }: { text: TextBody }) {
  const [l, t, r, b] = text.inset;
  return (
    <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', justifyContent: JUSTIFY[text.anchor], padding: `${t}px ${r}px ${b}px ${l}px`, boxSizing: 'border-box', overflow: 'hidden' }}>
      {text.paragraphs.map((p, i) => <ParagraphView key={i} p={p} />)}
    </div>
  );
}

function TableView({ item }: { item: Extract<SlideItem, { kind: 'table' }> }) {
  return (
    <table style={{ ...boxStyle(item.box), height: undefined, borderCollapse: 'collapse', tableLayout: 'fixed' }}>
      <colgroup>{item.columns.map((w, i) => <col key={i} style={{ width: w }} />)}</colgroup>
      <tbody>
        {item.rows.map((row, r) => (
          <tr key={r} style={{ height: row.height }}>
            {row.cells.map((cell: TableCell, c) => (
              <td key={c} colSpan={cell.span} style={{ position: 'relative', border: '1px solid var(--color-hairline)', background: cell.fill && cell.fill !== 'none' ? cell.fill : undefined, verticalAlign: 'top', padding: 0 }}>
                <div style={{ position: 'relative', minHeight: row.height }}><TextView text={cell.text} /></div>
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function ItemView({ item }: { item: SlideItem }) {
  if (item.kind === 'table') return <TableView item={item} />;
  if (item.kind === 'image') return <img src={item.url} alt="" style={{ ...boxStyle(item.box), objectFit: 'fill' }} />;
  if (item.kind === 'line') {
    const { w, h } = item.box;
    return <svg style={{ ...boxStyle(item.box), overflow: 'visible' }}><line x1={0} y1={0} x2={w} y2={h} stroke={item.color} strokeWidth={item.width} /></svg>;
  }
  return (
    <div style={{ ...boxStyle(item.box), background: item.fill, border: item.line ? `${item.line.width}px solid ${item.line.color}` : undefined, borderRadius: GEOMETRY_RADIUS[item.geometry], boxSizing: 'border-box' }}>
      {item.text && <TextView text={item.text} />}
    </div>
  );
}

export const SlideView: React.FC<{ slide: Slide }> = ({ slide }) => (
  <div style={{ position: 'relative', width: slide.width, height: slide.height, background: slide.background || '#ffffff', color: '#111827', overflow: 'hidden', fontFamily: 'Calibri, "Segoe UI", Arial, sans-serif' }}>
    {slide.items.map((item, i) => <ItemView key={i} item={item} />)}
  </div>
);
