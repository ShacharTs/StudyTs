import { useTranslation } from '@i18n';
import { EquationTemplateTile } from './EquationTemplateTile';
import type { EquationTemplate, TemplateSection } from './equationTemplates';
import styles from './EquationTemplateGallery.module.css';

export interface EquationTemplateGalleryProps {
  sections: readonly TemplateSection[];
  onPick: (template: EquationTemplate) => void;
}

/** The body of a Structures dropdown: section headers over grids of visual tiles. */
export function EquationTemplateGallery({ sections, onPick }: EquationTemplateGalleryProps) {
  const { val } = useTranslation();

  return (
    <div className={styles.gallery} data-equation-template-gallery>
      {sections.map((section) => (
        <section key={section.id} className={styles.section}>
          <h3 className={styles.sectionHeader}>
            {val({ key: `canvasBlocks.ribbon.equation.templateSections.${section.id}` })}
          </h3>
          <div className={styles.tileGrid}>
            {section.templates.map((template) => (
              <EquationTemplateTile key={template.id} template={template} onSelect={() => onPick(template)} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
