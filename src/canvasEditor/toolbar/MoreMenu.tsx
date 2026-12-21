import { useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { FileDown, FileText, FileUp, Plus } from 'lucide-react';
import {
  useCanvasStore,
  createDoc,
  isValidDocShape,
  patchPage,
  setPageMargin,
  setPagePaperSize,
  bringToFront,
  sendToBack,
  toggleLock,
  toggleHide,
  ungroupSelection,
  PAPER_SIZES_MM,
  type PaperSize,
} from '@canvasStore';
import { useTranslation } from '@i18n';
import { Menu } from '../../components/designNext/ui/Menu';
import { exportDocAsJson } from '../shell/exportDocAsJson';
import { requestPrint } from '../shell/requestPrint';
import { useGuidesVisibility } from '../view/viewPreferences';
import { useRulerVisibility } from '../ruler/rulerVisibility';
import styles from './CanvasToolbar.module.css';

const MARGINS = [
  { key: 'none', mm: 0 },
  { key: 'narrow', mm: 10 },
  { key: 'normal', mm: 20 },
  { key: 'wide', mm: 30 },
];

type CanvasSnapshot = ReturnType<typeof useCanvasStore.getState>;

// The page the menu edits: its id, margin, orientation and paper.
function pageFacts(st: CanvasSnapshot) {
  const page = st.doc.pages.find((p) => p.id === st.currentPageId) ?? st.doc.pages[0];
  return { pageId: page?.id ?? st.currentPageId, margin: page?.margin, orientation: page?.orientation ?? 'portrait', paperSize: page?.paperSize };
}

// What the selection allows: lock, hide and ungroup.
function selectionFacts(st: CanvasSnapshot) {
  const first = st.doc.objects[st.selectedIds[0]];
  return {
    hasSelection: st.selectedIds.length > 0,
    firstLocked: !!first?.locked,
    firstHidden: !!first?.hidden,
    canUngroup: st.selectedIds.some((id) => !!st.doc.objects[id]?.groupId),
  };
}

// Only the fields the menu shows, so dragging or typing (which replaces doc objects) does not re-render it.
function menuState(st: CanvasSnapshot) {
  return {
    ...pageFacts(st),
    ...selectionFacts(st),
    showGrid: st.showGrid,
    snapEnabled: st.snapEnabled,
    showPrintMargins: st.showPrintMargins,
    saveError: st.saveError,
    loadDoc: st.loadDoc,
    toggleGrid: st.toggleGrid,
    toggleSnap: st.toggleSnap,
    togglePrintMargins: st.togglePrintMargins,
  };
}

/** Figma "More (File, Layout, Arrange)": the commands the old File and Layout tabs held, plus the rarer arrange actions. */
export function MoreMenu() {
  const { val } = useTranslation();
  const t = (key: string) => val({ key: `canvasBlocks.${key}` });
  const s = useCanvasStore(
    useShallow(menuState),
  );
  const { pageId, hasSelection } = s;
  const guides = useGuidesVisibility();
  const ruler = useRulerVisibility();
  const fileInput = useRef<HTMLInputElement>(null);
  const [importError, setImportError] = useState<string | null>(null);

  const onImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportError(null);
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed: unknown = JSON.parse(String(reader.result));
        if (isValidDocShape(parsed)) useCanvasStore.getState().loadDoc(parsed);
        else setImportError(t('toolbar.importInvalid'));
      } catch {
        setImportError(t('toolbar.importInvalid'));
      }
    };
    reader.readAsText(file);
  };

  return (
    <>
      <Menu
        label={t('toolbar.more')}
        align="start"
        sections={[
          {
            title: t('ribbon.tabs.file'),
            items: [
              { label: t('ribbon.file.new'), icon: Plus, onSelect: () => { if (window.confirm(t('toolbar.newConfirm'))) s.loadDoc(createDoc()); } },
              { label: t('ribbon.file.import'), icon: FileUp, onSelect: () => fileInput.current?.click() },
              { label: t('ribbon.file.export'), icon: FileDown, onSelect: () => { const st = useCanvasStore.getState(); exportDocAsJson(st.doc, st.sceneId ?? 'canvas-document'); } },
              { label: t('toolbar.exportPdf'), icon: FileText, hint: 'Ctrl+P', onSelect: requestPrint },
            ],
          },
          {
            title: t('ribbon.tabs.layout'),
            items: [
              { label: t('ribbon.layout.margins.label'), children: MARGINS.map((m) => ({ label: t(`ribbon.layout.margins.${m.key}`), checked: s.margin === m.mm, onSelect: () => setPageMargin(pageId, m.mm) })) },
              { label: t('ribbon.layout.orientation.label'), children: (['portrait', 'landscape'] as const).map((o) => ({ label: t(`ribbon.layout.orientation.${o}`), checked: s.orientation === o, onSelect: () => patchPage(pageId, { orientation: o }, 'Set orientation') })) },
              // Paper names are proper nouns (A4, Letter), so they are shown as they are.
              { label: t('ribbon.layout.size.label'), children: (Object.keys(PAPER_SIZES_MM) as PaperSize[]).map((name) => ({ label: name, checked: s.paperSize === name, onSelect: () => setPagePaperSize(pageId, name) })) },
              { label: t('toolbar.showRuler'), checked: ruler.visible, onSelect: ruler.toggle },
              { label: t('toolbar.showGrid'), checked: s.showGrid, onSelect: s.toggleGrid },
              { label: t('toolbar.showGuides'), checked: guides.showGuides, onSelect: guides.toggleGuides },
              { label: t('ribbon.layout.snap.title'), checked: s.snapEnabled, onSelect: s.toggleSnap },
              { label: t('toolbar.showPrintArea'), checked: s.showPrintMargins, onSelect: s.togglePrintMargins },
            ],
          },
          {
            title: t('ribbon.groups.arrange'),
            items: [
              { label: t('ribbon.arrange.toFront.title'), disabled: !hasSelection, onSelect: bringToFront },
              { label: t('ribbon.arrange.toBack.title'), disabled: !hasSelection, onSelect: sendToBack },
              { label: t('ribbon.arrange.lock.label'), checked: s.firstLocked, disabled: !hasSelection, onSelect: toggleLock },
              { label: t('ribbon.arrange.hide.label'), checked: s.firstHidden, disabled: !hasSelection, onSelect: toggleHide },
              { label: t('ribbon.arrange.ungroup.title'), disabled: !s.canUngroup, onSelect: ungroupSelection },
            ],
          },
        ]}
      />
      <input ref={fileInput} type="file" accept="application/json" data-testid="file-import-input" aria-label={t('ribbon.file.importInput')} className={styles.hiddenInput} onChange={onImport} />
      {(importError ?? s.saveError) && <span role="alert" className={styles.error}>{importError ?? s.saveError}</span>}
    </>
  );
}
