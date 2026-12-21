import { useEffect } from 'react';
import { useCanvasStore } from '@canvasStore';
import { useTranslation } from '@i18n';
import { Banner } from '../../components/designNext/ui/Banner';
import { Button } from '../../components/designNext/ui/Button';
import { closeVersionPreview } from '../saving/sceneSaving';
import { dismissRestoreNotice, restoreVersion } from './versionActions';
import { useVersionPreview } from './versionPreviewStore';
import { versionSource, versionWhen } from './versionLabels';

const NOTICE_MS = 8000;

// Under the toolbar: while an earlier version is shown, what it is and the way back; after a restore, how to undo it.
export function VersionPreviewBar() {
  const { val, lang } = useTranslation();
  const t = (key: string) => val({ key: `canvasBlocks.${key}` });
  const version = useVersionPreview((s) => s.version);
  const notice = useVersionPreview((s) => s.notice);
  const sceneId = useCanvasStore((s) => s.sceneId);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(dismissRestoreNotice, NOTICE_MS);
    return () => window.clearTimeout(timer);
  }, [notice]);

  if (version && sceneId) {
    const text = t('history.previewing').replace('{when}', versionWhen(version.createdAt, lang, t)).replace('{source}', versionSource(version, t));
    return (
      <Banner
        tone="info"
        actions={(
          <>
            <Button variant="ghost" size="sm" onClick={closeVersionPreview}>{t('history.back')}</Button>
            <Button variant="primary" size="sm" onClick={() => void restoreVersion(sceneId, version)}>{t('history.restoreThis')}</Button>
          </>
        )}
      >
        {text}
      </Banner>
    );
  }
  if (!notice) return null;
  return <Banner tone={notice === 'restored' ? 'success' : 'danger'} alert={notice === 'restoreError'}>{t(`history.${notice}`)}</Banner>;
}
