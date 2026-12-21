import { useLayoutEffect, useRef, type ComponentPropsWithoutRef, type ReactNode } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { cssVariables } from '@core/theme/cssVariables';
import { Button } from './Button';
import styles from './AppDialog.module.css';

// A destructive yes/no step: the description is the question, Cancel comes first and takes the focus, so Enter never confirms by accident.
interface AppDialogConfirm {
  label: string;
  cancelLabel: string;
  onConfirm: () => void;
}

interface AppDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  // Shown as the heading. Omit it when the body renders its own heading with AppDialogTitle.
  title?: string;
  // Keep the title for screen readers only (the body shows its own heading or none).
  hideTitle?: boolean;
  description?: string;
  children?: ReactNode;
  /** Accessible name of the corner close button; omit for dialogs that close through their own actions. */
  closeLabel?: string;
  /** The palette variant has no padding and sits near the top; its title and description stay for screen readers only. */
  variant?: 'default' | 'palette';
  // Widest the card gets, in px (480 by default); it still fits a narrow window.
  width?: number;
  // 'first' focuses the first control; 'dialog' focuses the card itself unless the body already focused something.
  initialFocus?: 'first' | 'dialog';
  // Fade the scrim and card in and out.
  animated?: boolean;
  confirm?: AppDialogConfirm;
}

// The body's own heading, wired as the dialog's accessible name.
export function AppDialogTitle(props: ComponentPropsWithoutRef<typeof Dialog.Title>) {
  return <Dialog.Title {...props} />;
}

// Class names per part: the palette hides its heading, the confirm step uses the larger question style.
interface Look { palette: boolean; confirm: boolean; animated?: boolean; hideTitle?: boolean }
function frameClassesOf({ palette, confirm, animated }: Look) {
  const motion = animated ? styles.animated : '';
  return {
    scrim: [styles.scrim, motion].filter(Boolean).join(' '),
    card: [styles.card, palette && styles.palette, confirm && styles.confirm, motion].filter(Boolean).join(' '),
  };
}

function textClassesOf({ palette, confirm, hideTitle }: Look) {
  const titleLook = confirm ? styles.confirmTitle : styles.title;
  const textLook = confirm ? styles.confirmText : styles.description;
  return { title: hideTitle || palette ? styles.srOnly : titleLook, description: palette ? styles.srOnly : textLook };
}

function ConfirmFooter({ confirm, onCancel }: { confirm: AppDialogConfirm; onCancel: () => void }) {
  return (
    <div className={styles.footer}>
      <Button variant="secondary" onClick={onCancel}>{confirm.cancelLabel}</Button>
      <Button variant="danger" onClick={confirm.onConfirm}>{confirm.label}</Button>
    </div>
  );
}

// The content renders in a portal outside the app's direction context, so it reads the document direction itself.
function documentDirection(): 'rtl' | 'ltr' {
  return typeof document !== 'undefined' && document.documentElement.dir === 'rtl' ? 'rtl' : 'ltr';
}

const widthStyle = (width?: number) => (width ? cssVariables({ '--dialog-width': `${width}px` }) : undefined);

// Without a description, Radix would point aria-describedby at nothing and warn.
const describedByOf = (description: ReactNode) => (description ? {} : { 'aria-describedby': undefined });

/** The one app modal: focus trap, return focus, Escape closes only the top layer, title and description wired for screen readers. */
export function AppDialog({
  open,
  onOpenChange,
  title,
  hideTitle,
  description,
  children,
  closeLabel,
  variant = 'default',
  width,
  initialFocus = 'first',
  animated,
  confirm,
}: AppDialogProps) {
  // Radix only returns focus to a Dialog.Trigger; this dialog is opened by app state, so it remembers the opener itself.
  const opener = useRef<HTMLElement | null>(null);
  const card = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (open) opener.current = document.activeElement as HTMLElement | null;
  }, [open]);
  // The content renders in a portal outside the app's direction context, so it reads the document direction itself.
  const dir = documentDirection();
  const look = { palette: variant === 'palette', confirm: Boolean(confirm), animated, hideTitle };
  const classes = { ...frameClassesOf(look), ...textClassesOf(look) };
  // Radix calls this only when the body has not focused anything itself (autoFocus, an effect).
  const focusCard = (event: Event) => {
    event.preventDefault();
    card.current?.focus();
  };
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className={classes.scrim} data-testid="modal-scrim" />
        <Dialog.Content
          className={classes.card}
          dir={dir}
          aria-modal="true"
          style={widthStyle(width)}
          // Without a description, Radix would point aria-describedby at nothing and warn.
          {...describedByOf(description)}
          ref={card}
          onOpenAutoFocus={initialFocus === 'dialog' ? focusCard : undefined}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            opener.current?.focus();
          }}
        >
          {title && <Dialog.Title className={classes.title}>{title}</Dialog.Title>}
          {description && <Dialog.Description className={classes.description}>{description}</Dialog.Description>}
          {children}
          {confirm && <ConfirmFooter confirm={confirm} onCancel={() => onOpenChange(false)} />}
          {closeLabel && (
            <Dialog.Close className={styles.close} aria-label={closeLabel}>
              <X size={14} />
            </Dialog.Close>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
