import '@engine/latex/katexEager';
import { useMemo } from 'react';
import katex from 'katex';
import { useTranslation } from '@i18n';
import { toPreviewLatex, trustSlotClass, type EquationTemplate } from './equationTemplates';
import styles from './EquationTemplateTile.module.css';

function renderPreviewHtml(latex: string): string {
  return katex.renderToString(toPreviewLatex(latex), {
    throwOnError: false,
    strict: 'ignore',
    trust: trustSlotClass,
  });
}

export interface EquationTemplateTileProps {
  template: EquationTemplate;
  onSelect: () => void;
}

/** One visual gallery option: the rendered formula with dotted slots, and no visible text. */
export function EquationTemplateTile({ template, onSelect }: EquationTemplateTileProps) {
  const { val } = useTranslation();
  const name = val({ key: `canvasBlocks.ribbon.equation.templates.${template.id}` });
  const html = useMemo(() => renderPreviewHtml(template.previewLatex), [template.previewLatex]);

  return (
    <button
      type="button"
      className={styles.tile}
      aria-label={name}
      title={name}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onSelect}
    >
      {/* KaTeX escapes its own output and the input is static template data. */}
      <span className={styles.formula} aria-hidden="true" dangerouslySetInnerHTML={{ __html: html }} />
    </button>
  );
}
