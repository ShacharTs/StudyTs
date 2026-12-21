import { AlignCenter, AlignLeft, AlignRight, Bold, Highlighter, Italic, ListChecks, ListOrdered, List, PaintBucket, RemoveFormatting, Strikethrough, Type, Underline } from 'lucide-react';
import { useTranslation } from '@i18n';
import { val as textOf } from '../../i18n/localizedValue';
import { IconButton } from '../../components/designNext/ui/IconButton';
import { Menu } from '../../components/designNext/ui/Menu';
import { Select } from '../../components/designNext/ui/Select';
import { ColourPaletteButton } from '../tabs/ColourPaletteButton';
import { HIGHLIGHT_COLOURS, STANDARD_COLOURS } from '../tabs/paletteColours';
import { applyBodyFontSize } from '../page/body/bodyFontSize';
import { refocusActiveBody } from '../page/body/pageBodyEditors';
import {
  BODY_FONT_FAMILIES,
  clearBodyColor,
  clearBodyFormatting,
  clearBodyHighlight,
  highlightNameFor,
  setBodyHighlight,
  setBodyBlock,
  setBodyColor,
  setBodyFontFamily,
  setBodyTextAlign,
  toggleBodyList,
  toggleBodyMark,
  type BodyAlign,
  type BodyBlock,
  type BodyMark,
  type HighlightName,
} from '../page/body/bodyFormat';
import { clampPt, useSelectKeyboardPick, useTextFormatState, writeTextProps } from './textFormatState';
import styles from './CanvasToolbar.module.css';

const SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48, 72];
const BLOCKS: { value: BodyBlock; key: string }[] = [
  { value: 'normal', key: 'normal' },
  { value: 'h1', key: 'heading' },
  { value: 'h2', key: 'heading2' },
  { value: 'quote', key: 'quote' },
];
const ALIGN_ICON = { left: AlignLeft, center: AlignCenter, right: AlignRight } as const;
const ALIGNS: BodyAlign[] = ['left', 'center', 'right'];

// The list plus the current value when it is not in it, so the select never falls back to a blank option.
function withCurrent<T extends string | number>(list: readonly T[], current: T | null): T[] {
  if (current === null || list.includes(current)) return [...list];
  return typeof current === 'number' ? ([...list, current] as number[]).sort((a, b) => a - b) as T[] : [current, ...list];
}

/** Figma CanvasToolbar Mode=Text: style, family, size, B / I / U / S, colour, highlight, clear formatting, alignment and lists. */
export function TextTools() {
  const { val } = useTranslation();
  const keyboardPick = useSelectKeyboardPick();
  const { textIds, bodyFocused, canSize, format, shownPt, shownAlign, shownColor } = useTextFormatState();
  const t = (key: string) => val({ key: `canvasBlocks.ribbon.home.${key}` });
  const undo = (key: string) => textOf({ key: `canvasBlocks.ribbon.home.${key}` });
  const bodyReason = t('font.bodyReason');
  const textReason = t('reason.needTextOrBody');

  const setSize = (pt: number) => {
    if (textIds.length === 0 && applyBodyFontSize(clampPt(pt))) return;
    writeTextProps(undo('font.size'), textIds, () => ({ fontSize: clampPt(pt) }));
  };
  const pickColor = (hex: string | null) => {
    if (textIds.length === 0 && (hex ? setBodyColor(hex) : clearBodyColor())) return;
    writeTextProps(undo('font.color'), textIds, () => ({ color: hex ?? undefined }));
  };
  const setAlign = (value: BodyAlign) => {
    if (textIds.length === 0 && setBodyTextAlign(value)) return;
    writeTextProps(undo(`paragraph.${value}`), textIds, () => ({ align: value }));
    refocusActiveBody();
  };
  const mark = (name: BodyMark, Icon: typeof Bold, pressed: boolean) => (
    <IconButton
      icon={Icon}
      label={bodyFocused ? t(`font.${name}`) : bodyReason}
      active={pressed}
      disabled={!bodyFocused}
      onClick={() => toggleBodyMark(name)}
    />
  );
  const sizes = withCurrent(SIZES, shownPt);
  // A family pasted in from outside the list must still show as selected.
  const familyOptions = withCurrent(BODY_FONT_FAMILIES, format.family);

  return (
    <>
      <Select
        icon={Type}
        className={styles.styleSelect}
        aria-label={val({ key: 'canvasBlocks.toolbar.textStyle' })}
        value={format.block}
        disabled={!bodyFocused}
        title={bodyFocused ? undefined : bodyReason}
        {...keyboardPick.props}
        onChange={(e) => {
          setBodyBlock(e.target.value as BodyBlock);
          keyboardPick.afterChange(e.currentTarget);
        }}
      >
        {BLOCKS.map((b) => <option key={b.value} value={b.value}>{t(`styles.${b.key}`)}</option>)}
      </Select>
      <Select
        className={styles.familySelect}
        aria-label={t('font.family')}
        value={format.family ?? ''}
        disabled={!bodyFocused}
        title={bodyFocused ? undefined : bodyReason}
        {...keyboardPick.props}
        onChange={(e) => {
          setBodyFontFamily(e.target.value || null);
          keyboardPick.afterChange(e.currentTarget);
        }}
      >
        <option value="">{t('font.defaultFamily')}</option>
        {familyOptions.map((family) => <option key={family} value={family}>{family}</option>)}
      </Select>
      <Select
        className={styles.sizeSelect}
        aria-label={t('font.size')}
        value={shownPt === null ? '' : String(shownPt)}
        disabled={!canSize}
        title={canSize ? undefined : textReason}
        {...keyboardPick.props}
        onChange={(e) => {
          setSize(Number(e.target.value));
          keyboardPick.afterChange(e.currentTarget);
        }}
      >
        {shownPt === null && <option value="" />}
        {sizes.map((pt) => <option key={pt} value={pt}>{pt}</option>)}
      </Select>
      <span className={styles.divider} aria-hidden="true" />
      {mark('bold', Bold, format.bold)}
      {mark('italic', Italic, format.italic)}
      {mark('underline', Underline, format.underline)}
      {mark('strike', Strikethrough, format.strike)}
      <ColourPaletteButton
        name={t('font.color')}
        menuLabel={t('color.text')}
        kind="text"
        clearLabel={t('color.automatic')}
        colours={STANDARD_COLOURS}
        current={shownColor}
        icon={<PaintBucket className={styles.paletteIcon} aria-hidden="true" />}
        disabled={!canSize}
        reason={textReason}
        onPick={pickColor}
      />
      {/* The old Home ribbon's highlight and clear formatting, so no page-text command was lost with the tabs (B7). */}
      <ColourPaletteButton
        name={t('font.highlight')}
        menuLabel={t('color.highlight')}
        kind="highlight"
        clearLabel={t('color.none')}
        colours={HIGHLIGHT_COLOURS}
        current={highlightNameFor(format.highlight)}
        icon={<Highlighter className={styles.paletteIcon} aria-hidden="true" />}
        disabled={!bodyFocused}
        reason={bodyReason}
        onPick={(name) => { if (name) setBodyHighlight(name as HighlightName); else clearBodyHighlight(); }}
      />
      <IconButton icon={RemoveFormatting} label={bodyFocused ? t('font.clearFormatting') : bodyReason} disabled={!bodyFocused} onClick={() => clearBodyFormatting()} />
      <span className={styles.divider} aria-hidden="true" />
      <Menu
        label={t('paragraph.alignGroup')}
        icon={ALIGN_ICON[shownAlign]}
        align="start"
        items={ALIGNS.map((a) => ({ label: t(`paragraph.${a}`), icon: ALIGN_ICON[a], checked: shownAlign === a, disabled: !canSize, onSelect: () => setAlign(a) }))}
      />
      <Menu
        label={val({ key: 'canvasBlocks.toolbar.lists' })}
        icon={ListChecks}
        align="start"
        items={[
          { label: t('paragraph.bulletList'), icon: List, checked: format.bullet, disabled: !bodyFocused, onSelect: () => { toggleBodyList('bullet'); refocusActiveBody(); } },
          { label: t('paragraph.numberedList'), icon: ListOrdered, checked: format.ordered, disabled: !bodyFocused, onSelect: () => { toggleBodyList('ordered'); refocusActiveBody(); } },
        ]}
      />
    </>
  );
}
