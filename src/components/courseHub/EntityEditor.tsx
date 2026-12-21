/**
 * Floating field panel for editing course/week/topic entities in the content
 * editor. Mirrors BlockContentEditor.tsx's contract: local field state, Apply
 * calls onSave with the accumulated diff, no network call here — the three
 * call sites (CourseHub.tsx, HomeDashboard.tsx) own persistence and reload.
 */

import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import fields from './courseHubFields.module.css';
import { Button } from '@components/designNext/ui/Button';
import { IconButton } from '@components/designNext/ui/IconButton';
import { validateSlugForCreate } from './entityEditorSlug';
import { slugInfo, fieldReader, deriveSlug, buildSave, type EntityKind, type FieldReader, type SlugInfo } from './entityEditorLogic';
import { useTranslation, HUB_TEXT, normalizeUserText } from '@i18n';
import styles from './EntityEditor.module.css';
import { detectDirectionFromText } from '@i18n/localizedValue';
import { TopicTypePicker, TopicTypeNote, type TopicContentType, type TopicPick } from './TopicTypePicker';
import { pickFunnyTopicTitle } from './funnyTopicTitle';
import { TopicAttachmentsField } from './TopicAttachmentsField';
import { linkUrlOf } from '@core/shared/topicAttachment';
import { TopicLinkInput } from './TopicLinkInput';
import { TopicFilePicker } from './TopicFilePicker';
import type { TopicAttachment } from '@core/shared/topicAttachment';

// A new topic saved without a title gets a joke title, so Apply never dead-ends on an empty name.
function withFunnyTopicTitle(
  kind: EntityKind,
  isCreating: boolean,
  fields: Record<string, unknown>,
  field: FieldReader,
  val: ReturnType<typeof useTranslation>['val']
): Record<string, unknown> {
  const hasTitle = normalizeUserText(String(field('title', ''))).trim().length > 0;
  if (kind !== 'topic' || !isCreating || hasTitle) return fields;
  return { ...fields, title: val(pickFunnyTopicTitle()) };
}

/** A labelled single-line or multi-line text input for the entity editor; text direction follows what is typed. */

interface TextFieldProps {
  field: FieldReader;
  setField: (key: string, value: unknown) => void;
  name: string;
  label: string;
  placeholder?: string;
  multiline?: boolean;
  // Only single-line inputs submit on Enter; a textarea keeps Enter for a newline.
  onEnter?: () => void;
}

function TextField({ field, setField, name, label, placeholder, multiline = false, onEnter }: TextFieldProps) {
  const val = normalizeUserText(field(name, ''));
  const dir = detectDirectionFromText(val);
  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    // IME composition also uses Enter to accept a candidate; that must not submit.
    if (e.key !== 'Enter' || e.nativeEvent.isComposing || !onEnter) return;
    e.preventDefault();
    onEnter();
  };
  return (
    <>
      <label className={fields.label}>{label}</label>
      {multiline ? (
        <textarea
          dir={dir}
          className={fields.field}
          value={val}
          placeholder={placeholder ?? `${label}...`}
          onChange={(e) => setField(name, e.target.value)}
        />
      ) : (
        <input dir={dir} className={fields.field} value={val} placeholder={placeholder ?? `${label}...`} onChange={(e) => setField(name, e.target.value)} onKeyDown={onKeyDown} />
      )}
    </>
  );
}

/** The fields after the title that depend on what is being edited: a course has a description and an icon, a topic a description. */

interface KindFieldsProps {
  kind: EntityKind;
  field: FieldReader;
  setField: (key: string, value: unknown) => void;
}

function KindFields({ kind, field, setField }: KindFieldsProps) {
  const { val } = useTranslation();
  if (kind === 'week') return null;
  return (
    <>
      {kind === 'course' && (
        <TextField field={field} setField={setField} name="subtitle" label={val(HUB_TEXT.fieldSubtitle)} placeholder={val(HUB_TEXT.subtitlePlaceholder)} />
      )}
      <TextField field={field} setField={setField} name="description" label={val(HUB_TEXT.fieldDescription)} placeholder={val(HUB_TEXT.descriptionPlaceholder)} multiline />
    </>
  );
}

/** The red message at the top of the entity editor when saving fails. */

function ErrorBanner({ error }: { error: string }) {
  return <div className={styles.errorBanner}>{error}</div>;
}

interface EntityEditorProps {
  kind: EntityKind;
  initial: Record<string, unknown>;
  // Needed to upload attachments to an existing topic; absent when no course is open.
  courseId?: string;
  onSave: (fields: Record<string, unknown>) => Promise<void>;
  onClose: () => void;
}

const EDIT_HEADING = { course: HUB_TEXT.editCourse, week: HUB_TEXT.editSection, topic: HUB_TEXT.editTopic } as const;
const NEW_HEADING = { course: HUB_TEXT.newCourse, week: HUB_TEXT.newSection, topic: HUB_TEXT.newTopic } as const;
const TITLE_PLACEHOLDER = { course: HUB_TEXT.titlePlaceholder, week: HUB_TEXT.placeholderSection, topic: HUB_TEXT.placeholderTopic } as const;
const ID_LABEL = { course: HUB_TEXT.courseIdLabel, week: HUB_TEXT.sectionIdLabel, topic: HUB_TEXT.topicIdLabel } as const;

interface TopicFieldsProps {
  isCreating: boolean;
  initial: Record<string, unknown>;
  courseId?: string;
  field: FieldReader;
  setField: (key: string, value: unknown) => void;
}

// The topic-only controls: the type choice on create, the type and attachments on edit.
function TopicFields({ isCreating, initial, courseId, field, setField }: TopicFieldsProps) {
  if (isCreating) {
    const linkOnly = field('linkOnly', false) === true;
    const type = field('contentType', 'canvas') as TopicContentType;
    // The document's own name becomes the topic title, so no second name is needed; it can be renamed later.
    const chooseFile = (file: File | null) => {
      setField('pendingFile', file);
      if (file && normalizeUserText(String(field('title', ''))).trim() === '') setField('title', fileTitleOf(file.name));
    };
    // A link names the lesson after its site, unless a name was already typed.
    const chooseLink = (value: string) => {
      setField('pendingLink', value);
      const url = linkUrlOf(value);
      if (url && normalizeUserText(String(field('title', ''))).trim() === '') setField('title', new URL(url).hostname.replace(/^www\./, ''));
    };
    // A link lesson is saved as a document lesson that holds only a web page or video link.
    const chooseType = (next: TopicPick) => {
      setField('linkOnly', next === 'link');
      setField('contentType', next === 'link' ? 'file' : next);
      if (next !== 'file') setField('pendingFile', null);
      if (next !== 'file' && next !== 'link') setField('pendingLink', '');
    };
    return (
      <>
        <TopicTypePicker value={linkOnly ? 'link' : type} onChange={chooseType} />
        {type === 'file' && !linkOnly && <TopicFilePicker file={field('pendingFile', null) as File | null} onPick={(file) => chooseFile(file)} />}
        {type === 'file' && <TopicLinkInput value={String(field('pendingLink', ''))} onChange={chooseLink} />}
      </>
    );
  }
  return (
    <>
      <TopicTypeNote kind={initial.kind as string | undefined} />
      {courseId && initial.kind === 'file' && (
        <TopicAttachmentsField
          courseId={courseId}
          topicId={String(initial.id)}
          attachments={field('attachments', []) as TopicAttachment[]}
          onChange={(next) => setField('attachments', next)}
        />
      )}
    </>
  );
}

function fileTitleOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(0, dot) : name;
}

// Derives the id from the title that will actually be saved, which may be the joke title.
function buildNamedSave(kind: EntityKind, info: SlugInfo, fields: Record<string, unknown>, initial: Record<string, unknown>) {
  const field = fieldReader(fields, initial);
  const slug = deriveSlug(info, field, normalizeUserText(field('title', '')));
  return buildSave(kind, info, fields, field, slug);
}

export const EntityEditor: React.FC<EntityEditorProps> = ({ kind, initial, courseId, onSave, onClose }) => {
  const { val } = useTranslation();
  const [fields, setFields] = useState<Record<string, unknown>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const field = fieldReader(fields, initial);
  const setField = (key: string, value: unknown) => setFields((prev) => ({ ...prev, [key]: value }));
  const panelRef = useRef<HTMLDivElement>(null);
  // Held in a ref so a parent that passes a new onClose each render does not re-run the focus effect and steal focus from the inputs.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    // Focus the first input so typing right away lands in the title; the panel is the fallback.
    const firstInput = panelRef.current?.querySelector<HTMLInputElement>('input');
    (firstInput ?? panelRef.current)?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeRef.current(); };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      previous?.focus?.();
    };
  }, []);

  const info = slugInfo(kind, initial);
  const { isCreating } = info;
  const derivedSlug = deriveSlug(info, field, normalizeUserText(field('title', '')));
  const heading = val(isCreating ? NEW_HEADING[kind] : EDIT_HEADING[kind]);
  const primaryLabel = val(isCreating ? HUB_TEXT.create : HUB_TEXT.save);

  const handleApply = () => {
    // A second Enter while the first save is in flight must not save again.
    if (saving) return;
    const named = withFunnyTopicTitle(kind, isCreating, fields, field, val);
    const { effectiveFields, slugValue } = buildNamedSave(kind, info, named, initial);

    const problem = isCreating ? validateSlugForCreate(slugValue) : null;
    if (problem) {
      setError(problem === 'empty' ? val(HUB_TEXT.idCannotDerive) : val(HUB_TEXT.idInvalid).replace('{id}', slugValue));
      return;
    }

    setSaving(true);
    setError(null);
    onSave(effectiveFields)
      .then(() => onClose())
      .catch((err: Error) => setError(err.message))
      .finally(() => setSaving(false));
  };

  return (
    <div className={styles.scrim}>
    <div
      ref={panelRef}
      role="dialog"
      aria-modal="true"
      aria-label={heading}
      tabIndex={-1}
      className={styles.panel}
    >
      <div className={styles.header}>
        <span className={styles.heading}>{heading}</span>
        <IconButton icon={X} label={val(HUB_TEXT.close)} onClick={onClose} />
      </div>
      {error && <ErrorBanner error={error} />}
      <div className={styles.fields}>
        <TextField field={field} setField={setField} name="title" label={val(HUB_TEXT.fieldTitle)} placeholder={val(TITLE_PLACEHOLDER[kind])} onEnter={handleApply} />
        {isCreating && (
          <p className={styles.hint}>
            {val(ID_LABEL[kind])}: <code>{derivedSlug || val(HUB_TEXT.idWaitingForTitle)}</code> — {val(HUB_TEXT.idDerivedNote)}
          </p>
        )}
        <KindFields kind={kind} field={field} setField={setField} />
        {kind === 'topic' && (
          <TopicFields isCreating={isCreating} initial={initial} courseId={courseId} field={field} setField={setField} />
        )}
      </div>
      <div className={styles.footer}>
        {/* Cancel, then the action, at the end: the order every other dialog uses (Figma 02 Lobby · New course). */}
        <Button onClick={onClose} disabled={saving}>{val(HUB_TEXT.cancel)}</Button>
        <Button variant="accent" onClick={handleApply} disabled={saving}>
          {saving ? val(HUB_TEXT.saving) : primaryLabel}
        </Button>
      </div>
    </div>
    </div>
  );
};
