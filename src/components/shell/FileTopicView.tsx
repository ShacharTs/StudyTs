/** A file topic: its document is the lesson. PDFs and .pptx presentations are shown in the page; Word, Excel and old .ppt files are downloaded. */
import React, { lazy, Suspense } from 'react';
import { Download } from 'lucide-react';
import { useTranslation, HUB_TEXT } from '@i18n';
import { Latex } from '@engine/latex';
import { isVideoType, type TopicAttachment } from '@core/shared/topicAttachment';
import styles from './FileTopicView.module.css';

const LinkViewer = lazy(() => import('./LinkViewer').then((m) => ({ default: m.LinkViewer })));
const PptxViewer = lazy(() => import('./PptxViewer').then((m) => ({ default: m.PptxViewer })));

interface FileTopicViewProps {
  title: string;
  attachments: TopicAttachment[];
}

export const FileTopicView: React.FC<FileTopicViewProps> = ({ title, attachments }) => {
  const { val } = useTranslation();
  if (attachments.length === 0) {
    return <p className={styles.empty}>{val(HUB_TEXT.fileTopicEmpty)}</p>;
  }
  return (
    <div className={styles.page}>
      <h1 className={styles.title}>
        <Latex text={title} />
      </h1>
      {attachments.map((item) =>
        item.type === 'link' ? (
          <section key={item.id} className={styles.ref}>
            {attachments.length > 1 && <h2 className={styles.refTitle}>{item.name}</h2>}
            <Suspense fallback={null}>
              <LinkViewer url={item.filePath} openLabel={val(HUB_TEXT.linkOpen)} reloadLabel={val(HUB_TEXT.linkReload)} blockedHint={val(HUB_TEXT.linkBlockedHint)} />
            </Suspense>
          </section>
        ) : isVideoType(item.type) ? (
          <section key={item.id} className={styles.ref}>
            {attachments.length > 1 && <h2 className={styles.refTitle}>{item.name}</h2>}
            <video src={item.filePath} controls preload="metadata" className={styles.video} aria-label={item.name} />
          </section>
        ) : item.type === 'pdf' ? (
          <iframe key={item.id} src={item.filePath} title={item.name} className={styles.viewer} />
        ) : item.type === 'pptx' ? (
          <React.Fragment key={item.id}>
            <Suspense fallback={null}>
              <PptxViewer src={item.filePath} title={item.name} loadingText={val(HUB_TEXT.fileTopicLoading)} failedText={val(HUB_TEXT.fileTopicFailed)} previousLabel={val(HUB_TEXT.slidePrevious)} nextLabel={val(HUB_TEXT.slideNext)} countLabel={val(HUB_TEXT.slideCount)} />
            </Suspense>
            <a href={item.filePath} download={item.name} className={styles.download}>
              <Download size={16} /> {item.name}
            </a>
          </React.Fragment>
        ) : (
          <a key={item.id} href={item.filePath} download={item.name} className={styles.download}>
            <Download size={16} /> {item.name}
          </a>
        ),
      )}
    </div>
  );
};
