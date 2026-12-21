import { useEffect, useState } from 'react';
import { translateAppShell, useTranslation } from '@i18n';
import { Banner } from '../ui/Banner';

/** Inline replacement for the fixed top-right alert: sits above the builder, dismissible, and returns for a new message. */
export function AuthoringNotice({ message }: { message: string }) {
  const { lang } = useTranslation();
  const [dismissed, setDismissed] = useState<string | null>(null);
  useEffect(() => setDismissed(null), [message]);
  if (dismissed === message) return null;
  return (
    <div role="alert">
      <Banner
        tone="danger"
        actions={<button type="button" onClick={() => setDismissed(message)}>{translateAppShell('update.dismiss', lang)}</button>}
      >
        {message}
      </Banner>
    </div>
  );
}
