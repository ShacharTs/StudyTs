import React from 'react';
import { Check, FileDown, Pencil } from 'lucide-react';
import { useTranslation, HUB_TEXT } from '@i18n';
import { Button } from '../designNext/ui';

interface CourseHeaderActionsProps {
  editMode: boolean;
  onToggleEdit: () => void;
  /** Progress text while a PDF export runs, null when idle. */
  exportProgress: string | null;
  onExportPdf: () => void;
}

/** The course page's PageHeader actions (Figma Course Hub B): ghost Edit, then secondary "Export course as PDF". */
export const CourseHeaderActions: React.FC<CourseHeaderActionsProps> = ({ editMode, onToggleEdit, exportProgress, onExportPdf }) => {
  const { val } = useTranslation();
  return (
    <>
      <Button variant={editMode ? 'primary' : 'ghost'} icon={editMode ? Check : Pencil} onClick={onToggleEdit}>
        {editMode ? val(HUB_TEXT.doneEditing) : val(HUB_TEXT.edit)}
      </Button>
      {!editMode && (
        <Button variant="secondary" icon={FileDown} onClick={onExportPdf} disabled={Boolean(exportProgress)}>
          {exportProgress ?? val(HUB_TEXT.exportPdfCourse)}
        </Button>
      )}
    </>
  );
};
