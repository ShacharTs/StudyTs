/**
 * Patch Notes Modal component.
 * Displays version release highlights and platform updates.
 */

import React from 'react';
import { X, Sparkles, CheckCircle2 } from 'lucide-react';
import { useTranslation } from '../../i18n';
import { BUTTONS_TEXT, PATCH_NOTES_TEXT } from '../../i18n/dictionary';
import { AppDialog, AppDialogTitle } from '../designNext/ui/AppDialog';
import { Button } from '../designNext/ui/Button';
import { IconButton } from '../designNext/ui/IconButton';
import styles from './UpdatePrompt.module.css';

const ITEMS = [
  { id: 'installers', title: PATCH_NOTES_TEXT.patchNotesItem1Title, text: PATCH_NOTES_TEXT.patchNotesItem1Text },
  { id: 'connect', title: PATCH_NOTES_TEXT.patchNotesItem2Title, text: PATCH_NOTES_TEXT.patchNotesItem2Text },
  { id: 'lectures', title: PATCH_NOTES_TEXT.patchNotesItem3Title, text: PATCH_NOTES_TEXT.patchNotesItem3Text },
  { id: 'shutdown', title: PATCH_NOTES_TEXT.patchNotesItem4Title, text: PATCH_NOTES_TEXT.patchNotesItem4Text },
  { id: 'fixes', title: PATCH_NOTES_TEXT.patchNotesItem5Title, text: PATCH_NOTES_TEXT.patchNotesItem5Text },
];

interface PatchNotesModalProps {
  isOpen: boolean;
  onClose: () => void;
}

/** Figma 02 Lobby · Patch notes: small titled header with a close icon, version, one checked row per item, Close at the end. */
export const PatchNotesModal: React.FC<PatchNotesModalProps> = ({ isOpen, onClose }) => {
  const { val } = useTranslation();

  return (
    <AppDialog open={isOpen} onOpenChange={onClose} animated width={560} initialFocus="dialog">
      <div className={styles.patchHead}>
        <Sparkles size={16} aria-hidden="true" className={styles.patchHeadIcon} />
        <AppDialogTitle dir="auto" className={styles.title}>
          {val(PATCH_NOTES_TEXT.patchNotesTitle)}
        </AppDialogTitle>
        <IconButton icon={X} label={val(BUTTONS_TEXT.close)} onClick={onClose} />
      </div>

      <div className={styles.body}>
        <p dir="auto" className={styles.version}>{val(PATCH_NOTES_TEXT.patchNotesVersion)}</p>
        <p dir="auto" className={styles.para}>{val(PATCH_NOTES_TEXT.patchNotesDesc)}</p>
        <ul className={styles.list}>
          {ITEMS.map((item) => (
            <li key={item.id} className={styles.item}>
              <CheckCircle2 size={16} aria-hidden="true" className={styles.patchIcon} />
              <div dir="auto" className={styles.itemText}>
                <strong className={styles.itemStrong}>{val(item.title)}</strong>
                <span>{val(item.text)}</span>
              </div>
            </li>
          ))}
        </ul>
      </div>

      <div className={styles.foot}>
        <Button variant="primary" onClick={onClose}>{val(BUTTONS_TEXT.close)}</Button>
      </div>
    </AppDialog>
  );
};
