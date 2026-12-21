import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import { Check, ChevronRight, Ellipsis, type LucideIcon } from 'lucide-react';
import { IconButton } from './IconButton';
import styles from './Menu.module.css';
import { menuPlacement } from './menuPlacement';

export interface MenuItemSpec {
  label: string;
  icon?: LucideIcon;
  /** Figma MenuItem `Tone=Danger`. */
  danger?: boolean;
  disabled?: boolean;
  /** Figma MenuItem `Checked`: a toggle or one-of choice; the row becomes a menuitemcheckbox. */
  checked?: boolean;
  /** Trailing hint, e.g. a keyboard shortcut. */
  hint?: string;
  // Tooltip for the row.
  title?: string;
  /** A nested choice list (Figma MenuItem `Show submenu`); opens inline under the row instead of running onSelect. */
  children?: MenuItemSpec[];
  onSelect?: () => void;
}

// A titled run of items, Figma MenuSection (e.g. FILE, LAYOUT in the canvas More menu).
interface MenuSectionSpec {
  title: string;
  items: MenuItemSpec[];
}

interface MenuProps {
  /** Accessible name of the trigger, e.g. "More actions for C++ Programming". */
  label: string;
  /** Plain items, or `sections` for a menu with titled groups. */
  items?: MenuItemSpec[];
  sections?: MenuSectionSpec[];
  /** Trigger icon; the Figma rows use ellipsis. */
  icon?: LucideIcon;
  /** Which edge of the trigger the menu lines up with. Toolbars open from the start edge. */
  align?: 'start' | 'end';
}

interface MenuRowProps {
  item: MenuItemSpec;
  nested: boolean;
  expanded: boolean;
  onToggle: () => void;
  onDone: () => void;
  renderChild: (child: MenuItemSpec) => ReactNode;
}

function RowContent({ item, expanded }: { item: MenuItemSpec; expanded: boolean }) {
  const { label, icon: ItemIcon, checked, hint, children } = item;
  const lead =
    checked === undefined
      ? ItemIcon && <ItemIcon className={styles.icon} aria-hidden="true" />
      : <Check className={`${styles.icon} ${checked ? '' : styles.unchecked}`} aria-hidden="true" />;
  return (
    <>
      {lead}
      <span dir="auto" className={styles.label}>{label}</span>
      {hint && <span className={styles.hint}>{hint}</span>}
      {children && <ChevronRight className={`${styles.icon} ${expanded ? styles.turned : ''}`} aria-hidden="true" />}
    </>
  );
}

// One row: a plain item, a checkable item (menuitemcheckbox), or a row that opens its sub-list inline.
function MenuRow({ item, nested, expanded, onToggle, onDone, renderChild }: MenuRowProps) {
  const { label, title, danger, disabled, checked, children, onSelect } = item;
  const checkable = checked !== undefined;
  return (
    <div className={nested ? styles.nested : undefined}>
      <button
        type="button"
        role={checkable ? 'menuitemcheckbox' : 'menuitem'}
        aria-checked={checked}
        aria-expanded={children ? expanded : undefined}
        className={`${styles.item} ${danger ? styles.danger : ''}`}
        disabled={disabled}
        title={title}
        onClick={(event) => {
          event.stopPropagation();
          if (children) return onToggle();
          onDone();
          onSelect?.();
        }}
      >
        <RowContent item={item} expanded={expanded} />
      </button>
      {children && expanded && <div role="group" aria-label={label}>{children.map(renderChild)}</div>}
    </div>
  );
}

/**
 * An IconButton that opens a short action menu below it. Figma: ListCard Style=Menu with MenuItem rows.
 * Arrow keys move, Escape closes and returns focus to the trigger, a press outside closes.
 */
const isArrowKey = (key: string): boolean => key === 'ArrowDown' || key === 'ArrowUp';

export function Menu({ label, items = [], sections, icon = Ellipsis, align = 'end' }: MenuProps) {
  const menuId = useId();
  const [open, setOpen] = useState(false);
  // Fixed to the viewport, under the trigger: a scrolling or clipped parent (the canvas toolbar scrolls sideways) cannot cut it off.
  const [place, setPlace] = useState<CSSProperties | undefined>(undefined);
  const wrapRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    menuRef.current?.querySelector<HTMLButtonElement>('[role^="menuitem"]:not(:disabled)')?.focus();
    const onPointer = (event: PointerEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const close = () => setOpen(false);
    // The menu is fixed, so it would float away from its trigger when the page under it scrolls; it closes instead.
    const onScroll = (event: Event) => {
      const target = event.target;
      if (!(target instanceof Node && menuRef.current?.contains(target))) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    window.addEventListener('resize', close);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      window.removeEventListener('resize', close);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [open]);

  const groups: MenuSectionSpec[] = sections ?? [{ title: '', items }];
  const [expanded, setExpanded] = useState<string | null>(null);

  const renderItem = (item: MenuItemSpec, nested = false) => (
    <MenuRow
      key={item.label}
      item={item}
      nested={nested}
      expanded={expanded === item.label}
      onToggle={() => setExpanded(expanded === item.label ? null : item.label)}
      onDone={() => setOpen(false)}
      renderChild={(child) => renderItem(child, true)}
    />
  );
  const trigger = () => wrapRef.current?.querySelector<HTMLButtonElement>('[aria-haspopup]');

  useLayoutEffect(() => {
    if (!open) return;
    const trig = trigger();
    const menuEl = menuRef.current;
    if (!trig || !menuEl) return;
    const box = menuEl.getBoundingClientRect();
    const width = box.width || menuEl.offsetWidth;
    const height = box.height || menuEl.offsetHeight;
    if (width > 0 || height > 0) {
      setPlace(menuPlacement(trig, align, { width, height }));
    }
  }, [open, align, expanded, items, sections]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const list = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>('[role^="menuitem"]:not(:disabled)') ?? []);
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      trigger()?.focus();
    } else if (event.key === 'Tab') {
      setOpen(false);
    } else if (isArrowKey(event.key) && list.length > 0) {
      event.preventDefault();
      const index = list.indexOf(document.activeElement as HTMLButtonElement);
      list[(index + (event.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length].focus();
    }
  };

  return (
    <div className={styles.wrap} ref={wrapRef}>
      <IconButton
        icon={icon}
        label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={(event) => {
          event.stopPropagation();
          setPlace(menuPlacement(event.currentTarget, align));
          setOpen((value) => !value);
        }}
      />
      {open && (
        <div id={menuId} ref={menuRef} role="menu" aria-label={label} className={styles.menu} style={place} onKeyDown={onKeyDown}>
          {groups.map((group) => (
            <div key={group.title || 'items'} role={group.title ? 'group' : undefined} aria-label={group.title || undefined} className={styles.section}>
              {group.title && <div className={styles.sectionTitle} aria-hidden="true">{group.title}</div>}
              {group.items.map((item) => renderItem(item))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
