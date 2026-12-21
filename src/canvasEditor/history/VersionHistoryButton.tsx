import { useRef, useState } from 'react';
import { History } from 'lucide-react';
import { useCanvasStore } from '@canvasStore';
import { useTranslation } from '@i18n';
import { IconButton } from '../../components/designNext/ui/IconButton';
import { Button } from '../../components/designNext/ui/Button';
import { RibbonPopover } from '../tabs/RibbonPopover';
import { listVersions, type VersionSummary } from './versionHistoryApi';
import { previewVersion, restoreVersion } from './versionActions';
import { versionSource, versionStats, versionWhen } from './versionLabels';
import styles from './VersionHistory.module.css';

type ListState = { status: 'loading' } | { status: 'error' } | { status: 'ready'; versions: VersionSummary[] };

interface VersionRowProps {
  version: VersionSummary;
  onPreview: () => void;
  onRestore: () => void;
}

function VersionRow({ version, onPreview, onRestore }: VersionRowProps) {
  const { val, lang, direction } = useTranslation();
  const t = (key: string) => val({ key: `canvasBlocks.${key}` });
  return (
    <li className={styles.row} data-testid="version-row">
      <div className={styles.rowText}>
        <span className={styles.when}>{versionWhen(version.createdAt, lang, t)}</span>
        {/* Each part isolated in the app's direction, so a Latin word (MCP) in Hebrew does not reorder the numbers around it. */}
        <span className={styles.meta} dir={direction}>
          <bdi dir={direction}>{versionSource(version, t)}</bdi> · <bdi dir={direction}>{versionStats(version, t)}</bdi>
        </span>
      </div>
      <div className={styles.rowActions}>
        <Button variant="ghost" size="sm" onClick={onPreview}>{t('history.preview')}</Button>
        <Button variant="secondary" size="sm" onClick={onRestore}>{t('history.restore')}</Button>
      </div>
    </li>
  );
}

function VersionList({ list, onPick }: { list: ListState; onPick: (v: VersionSummary, restore: boolean) => void }) {
  const { val } = useTranslation();
  const t = (key: string) => val({ key: `canvasBlocks.${key}` });
  if (list.status !== 'ready') return <p className={styles.note}>{t(list.status === 'loading' ? 'history.loading' : 'history.loadError')}</p>;
  if (list.versions.length === 0) return <p className={styles.note}>{t('history.empty')}</p>;
  return (
    <ul className={styles.list}>
      {list.versions.map((v) => (
        <VersionRow key={v.id} version={v} onPreview={() => onPick(v, false)} onRestore={() => onPick(v, true)} />
      ))}
    </ul>
  );
}

// Toolbar button that lists the lecture's earlier versions (newest first) with Preview and Restore on each.
export function VersionHistoryButton() {
  const { val } = useTranslation();
  const label = val({ key: 'canvasBlocks.history.button' });
  const sceneId = useCanvasStore((s) => s.sceneId);
  const anchor = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<ListState>({ status: 'loading' });

  const toggle = () => {
    if (open || !sceneId) return setOpen(false);
    setOpen(true);
    setList({ status: 'loading' });
    listVersions(sceneId).then((versions) => setList({ status: 'ready', versions }), () => setList({ status: 'error' }));
  };
  const pick = (version: VersionSummary, restore: boolean) => {
    setOpen(false);
    if (sceneId) void (restore ? restoreVersion(sceneId, version) : previewVersion(sceneId, version).catch(() => undefined));
  };

  return (
    <>
      <IconButton ref={anchor} icon={History} label={label} active={open} disabled={!sceneId} data-testid="version-history-button" onClick={toggle} />
      <RibbonPopover anchorRef={anchor} open={open} onClose={() => setOpen(false)} label={label} role="group" className={styles.popover}>
        <div className={styles.title}>{label}</div>
        <VersionList list={list} onPick={pick} />
      </RibbonPopover>
    </>
  );
}
