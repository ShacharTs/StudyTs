import { useEffect, useRef, type CSSProperties, type ReactElement } from 'react';
import { X } from 'lucide-react';
import { useTranslation } from '../../../i18n';
import { GUIDE_TEXT } from './guideText';
import { IconButton } from '../ui/IconButton';

type GuideKey = keyof typeof GUIDE_TEXT;

const SHORTCUT_KEYS: GuideKey[] = ['shortcut1', 'shortcut2', 'shortcut3', 'shortcut4', 'shortcut5', 'shortcut6', 'shortcut7', 'shortcut8', 'shortcut9', 'shortcut10', 'shortcut11', 'shortcut12', 'shortcut13'];
const MATH_KEYS: GuideKey[] = ['math1', 'math2', 'math3', 'math4', 'math5'];
const SIZE_KEYS: GuideKey[] = ['size1', 'size2', 'size3'];

interface GuideDialogProps {
  open: boolean;
  onClose: () => void;
}

// Diagrams use only shapes and currentColor so they follow the theme; they carry no text, so the figcaption is the label.
const FORMULA_SVG = (
  <svg viewBox="0 0 96 40" width={96} height={40} aria-hidden="true" focusable="false">
    <rect x="2" y="8" width="70" height="24" rx="4" fill="none" stroke="currentColor" strokeWidth="1.5" />
    <rect x="10" y="16" width="14" height="8" rx="2" fill="currentColor" opacity="0.5" />
    <rect x="28" y="16" width="10" height="8" rx="2" fill="currentColor" opacity="0.5" />
    <line x1="48" y1="13" x2="48" y2="27" stroke="currentColor" strokeWidth="2" />
  </svg>
);

const FRACTION_SVG = (
  <svg viewBox="0 0 96 40" width={96} height={40} aria-hidden="true" focusable="false">
    <rect x="36" y="4" width="24" height="8" rx="2" fill="currentColor" opacity="0.5" />
    <line x1="28" y1="20" x2="68" y2="20" stroke="currentColor" strokeWidth="1.5" />
    <rect x="36" y="28" width="24" height="8" rx="2" fill="currentColor" opacity="0.5" />
  </svg>
);

const SUPERSCRIPT_SVG = (
  <svg viewBox="0 0 96 40" width={96} height={40} aria-hidden="true" focusable="false">
    <path d="M14 18 L28 36 M28 18 L14 36" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    <path d="M36 12 L44 12 L36 22 L44 22" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const titleStyle: CSSProperties = { fontSize: 18, fontWeight: 700, margin: 0 };

const overlayStyle: CSSProperties = {
  position: 'fixed',
  inset: 0,
  zIndex: 1000,
  background: 'var(--overlay-scrim)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: 16,
};

// Theme tokens, not system colours: the panel follows the app's dark and light mode like the rest of the shell.
const panelStyle: CSSProperties = {
  background: 'var(--color-surface-2)',
  color: 'var(--color-ink)',
  border: '1px solid var(--color-hairline)',
  borderRadius: 12,
  width: 'min(560px, 100%)',
  maxHeight: '85vh',
  overflowY: 'auto',
  padding: 20,
  boxShadow: 'var(--shadow-overlay)',
};

const headerStyle: CSSProperties = { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 };
const headingStyle: CSSProperties = { fontSize: 15, fontWeight: 600, margin: '16px 0 6px' };
const listStyle: CSSProperties = { margin: 0, paddingInlineStart: 20, fontSize: 13, lineHeight: 1.6 };
const figureRowStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 16, marginTop: 10 };
const figureStyle: CSSProperties = { margin: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, fontSize: 12 };
export function GuideDialog({ open, onClose }: GuideDialogProps) {
  const { val } = useTranslation();
  const closeRef = useRef<HTMLButtonElement>(null);
  // Kept in a ref so a parent re-render with a new onClose does not re-run the focus effect.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    // Focus moves into the dialog on open; Escape closes it.
    const previous = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCloseRef.current();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      previous?.focus?.();
    };
  }, [open]);

  if (!open) return null;

  const diagrams: { svg: ReactElement; label: GuideKey }[] = [
    { svg: FORMULA_SVG, label: 'diagramFormula' },
    { svg: FRACTION_SVG, label: 'diagramFraction' },
    { svg: SUPERSCRIPT_SVG, label: 'diagramSuperscript' },
  ];

  return (
    <div style={overlayStyle} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-labelledby="guide-dialog-title" style={panelStyle}>
        <div style={headerStyle}>
          <h2 id="guide-dialog-title" style={titleStyle}>{val(GUIDE_TEXT.title)}</h2>
          <IconButton ref={closeRef} icon={X} label={val(GUIDE_TEXT.close)} onClick={onClose} />
        </div>

        <h3 style={headingStyle}>{val(GUIDE_TEXT.shortcutsTitle)}</h3>
        <ul style={listStyle}>
          {SHORTCUT_KEYS.map((key) => <li key={key}>{val(GUIDE_TEXT[key])}</li>)}
        </ul>

        <h3 style={headingStyle}>{val(GUIDE_TEXT.mathTitle)}</h3>
        <ul style={listStyle}>
          {MATH_KEYS.map((key) => <li key={key}>{val(GUIDE_TEXT[key])}</li>)}
        </ul>
        <div style={figureRowStyle}>
          {diagrams.map(({ svg, label }) => (
            <figure key={label} style={figureStyle}>
              {svg}
              <figcaption>{val(GUIDE_TEXT[label])}</figcaption>
            </figure>
          ))}
        </div>

        <h3 style={headingStyle}>{val(GUIDE_TEXT.sizeTitle)}</h3>
        <ul style={listStyle}>
          {SIZE_KEYS.map((key) => <li key={key}>{val(GUIDE_TEXT[key])}</li>)}
        </ul>
      </div>
    </div>
  );
}
