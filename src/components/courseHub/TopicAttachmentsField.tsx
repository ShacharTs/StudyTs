/** Lecture documents on an existing topic: attach a file, review the list, download any of them. */
import React, { useState } from 'react';
import { useTranslation, HUB_TEXT } from '@i18n';
import { attachmentTypeOf, linkAttachment, linkUrlOf, type TopicAttachment } from '@core/shared/topicAttachment';
import { extensionOf, uploadTopicFile } from './topicFileUpload';
import fields from './courseHubFields.module.css';
import { Button } from '@components/designNext/ui/Button';
import { FileDropzone } from './FileDropzone';
import { TopicLinkInput } from './TopicLinkInput';
import styles from './TopicAttachmentsField.module.css';

const ACCEPT = '.pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.csv,.txt,.md,.mp4,.m4v,.webm,.mov';

interface TopicAttachmentsFieldProps {
  courseId: string;
  topicId: string;
  attachments: TopicAttachment[];
  onChange: (next: TopicAttachment[]) => void;
}

export const TopicAttachmentsField: React.FC<TopicAttachmentsFieldProps> = ({ courseId, topicId, attachments, onChange }) => {
  const { val } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [link, setLink] = useState('');
  const [linkName, setLinkName] = useState('');

  const handlePick = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!attachmentTypeOf(extensionOf(file.name))) {
      setError(val(HUB_TEXT.attachmentTypeRefused));
      return;
    }
    setBusy(true);
    setError(null);
    uploadTopicFile(file, courseId, topicId)
      .then((record) => onChange([...attachments, record]))
      .catch((err: Error) => setError(err.message))
      .finally(() => setBusy(false));
  };

  const handleAddLink = () => {
    const url = linkUrlOf(link);
    if (!url) return setError(val(HUB_TEXT.linkInvalid));
    setError(null);
    setLink('');
    setLinkName('');
    onChange([...attachments, linkAttachment(url, linkName)]);
  };

  const handleRename = (id: string, name: string) => onChange(attachments.map((item) => (item.id === id ? { ...item, name } : item)));

  const handleRemove = (id: string) => onChange(attachments.filter((item) => item.id !== id));

  return (
    <div className={styles.field}>
      <span className={fields.label}>{val(HUB_TEXT.attachmentsLabel)}</span>
      {attachments.length === 0 && <p className={styles.empty}>{val(HUB_TEXT.attachmentsEmpty)}</p>}
      <ul className={styles.list}>
        {attachments.map((item) => (
          <li key={item.id} className={styles.item}>
            <input
              className={`${fields.field} ${styles.name}`}
              value={item.name}
              aria-label={val(HUB_TEXT.attachmentNameLabel)}
              onChange={(event) => handleRename(item.id, event.target.value)}
            />
            {item.type === 'link'
              ? <a href={item.filePath} target="_blank" rel="noreferrer" className={styles.link}>{item.filePath}</a>
              : <a href={item.filePath} download={item.name} className={styles.link}>{item.filePath.split('/').pop()}</a>}
            <span className={styles.meta}>{(item.type ?? '').toUpperCase()}</span>
            <Button onClick={() => handleRemove(item.id)}>{val(HUB_TEXT.attachmentRemove)}</Button>
          </li>
        ))}
      </ul>
      <FileDropzone label={busy ? val(HUB_TEXT.saving) : val(HUB_TEXT.attachmentAdd)} accept={ACCEPT} disabled={busy} onPick={handlePick} />
      <TopicLinkInput value={link} onChange={setLink} onEnter={handleAddLink} />
      <label className={fields.label}>{val(HUB_TEXT.linkNameLabel)}</label>
      <input className={fields.field} value={linkName} onChange={(event) => setLinkName(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && handleAddLink()} />
      <Button onClick={handleAddLink} disabled={!link.trim()}>{val(HUB_TEXT.linkAdd)}</Button>
      {error && <p role="alert" className={styles.error}>{error}</p>}
    </div>
  );
};
