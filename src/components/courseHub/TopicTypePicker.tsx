/** Segmented choice between a canvas topic and a step-player topic, shown while a topic is created. */
import React from 'react';
import { useTranslation, HUB_TEXT } from '@i18n';
import fields from './courseHubFields.module.css';
import styles from './TopicTypePicker.module.css';

import { Link2 } from 'lucide-react';
import { TOPIC_KINDS, topicKindEntry, type TopicKind } from '../ui/topicKinds';

export type TopicContentType = TopicKind;
/** What the picker shows: the topic kinds plus a link lesson, which is saved as a document lesson holding only a link. */
export type TopicPick = TopicKind | 'link';

interface TopicTypePickerProps {
  value: TopicPick;
  onChange: (value: TopicPick) => void;
}

/** An existing topic's type is derived from its content, so editing shows it rather than offering a switch. */
export const TopicTypeNote: React.FC<{ kind: string | undefined }> = ({ kind }) => {
  const { val } = useTranslation();
  const known = TOPIC_KINDS.some((entry) => entry.kind === kind);
  const label = topicKindEntry(known ? (kind as TopicKind) : 'canvas').label;
  return <p className={styles.note}>{val(HUB_TEXT.topicTypeLabel)}: {val(label)}</p>;
};

interface PickOption { kind: TopicPick; Icon: typeof Link2; label: typeof HUB_TEXT.topicKindFile; hint: typeof HUB_TEXT.topicKindFile }

export const TopicTypePicker: React.FC<TopicTypePickerProps> = ({ value, onChange }) => {
  const { val } = useTranslation();
  return (
    <>
      <span className={fields.label}>{val(HUB_TEXT.topicTypeLabel)}</span>
      <div role="radiogroup" aria-label={val(HUB_TEXT.topicTypeLabel)} className={styles.group}>
        {([...TOPIC_KINDS.filter((item) => item.kind !== 'stepPlayer'), { kind: 'link', Icon: Link2, label: HUB_TEXT.topicKindLink, hint: HUB_TEXT.topicTypeLinkHint }] as PickOption[]).map((option) => (
          <button
            key={option.kind}
            type="button"
            role="radio"
            aria-checked={value === option.kind}
            className={`${styles.option} ${value === option.kind ? styles.selected : ''}`}
            onClick={() => onChange(option.kind)}
          >
            <span className={styles.iconTile} aria-hidden="true">
              <option.Icon size={16} />
            </span>
            <span className={styles.text}>
              <span className={styles.name}>{val(option.label)}</span>
              <span className={styles.hint}>{val(option.hint)}</span>
            </span>
            <span className={styles.radio} aria-hidden="true" />
          </button>
        ))}
      </div>
    </>
  );
};
