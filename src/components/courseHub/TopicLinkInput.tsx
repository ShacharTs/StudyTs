/** A web address for a link lesson: pasted here, shown later as a page inside the lesson. */
import React from 'react';
import { useTranslation, HUB_TEXT } from '@i18n';
import fields from './courseHubFields.module.css';

interface TopicLinkInputProps {
  value: string;
  onChange: (value: string) => void;
  onEnter?: () => void;
  invalid?: boolean;
}

export const TopicLinkInput: React.FC<TopicLinkInputProps> = ({ value, onChange, onEnter, invalid }) => {
  const { val } = useTranslation();
  return (
    <>
      <label className={fields.label}>{val(HUB_TEXT.linkLabel)}</label>
      <input
        dir="ltr"
        className={fields.field}
        value={value}
        aria-invalid={invalid || undefined}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => event.key === 'Enter' && onEnter?.()}
      />
    </>
  );
};
