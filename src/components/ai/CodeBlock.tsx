import { useState, useEffect, useMemo } from 'react';
import { Copy, Check, AlertCircle } from 'lucide-react';
import { AI_TEXT } from '../../i18n/dictionary';
import styles from './CodeBlock.module.css';
import { highlightCode } from './codeHighlight';

const COPY_FEEDBACK_MS = 2000;

interface CodeBlockProps {
  code: string;
  language?: string;
  val: (input?: unknown) => string;
}

export function CodeBlock({ code, language = '', val }: CodeBlockProps) {
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'error'>('idle');

  const tokens = useMemo(() => highlightCode(code, language), [code, language]);

  useEffect(() => {
    if (copyState === 'idle') return;
    const timer = setTimeout(() => setCopyState('idle'), COPY_FEEDBACK_MS);
    return () => clearTimeout(timer);
  }, [copyState]);

  const handleCopy = async () => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(code);
        setCopyState('copied');
      } else {
        setCopyState('error');
      }
    } catch {
      setCopyState('error');
    }
  };

  const copyLabel =
    copyState === 'copied'
      ? val(AI_TEXT.copied)
      : copyState === 'error'
        ? val(AI_TEXT.copyFailed)
        : val(AI_TEXT.copyCode);

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <span className={styles.language}>{language || 'CODE'}</span>
        <button
          type="button"
          className={styles.copyBtn}
          onClick={handleCopy}
          aria-label={copyLabel}
          aria-live="polite"
        >
          {copyState === 'copied' ? (
            <Check size={12} color="var(--color-success)" />
          ) : copyState === 'error' ? (
            <AlertCircle size={12} color="var(--color-danger)" />
          ) : (
            <Copy size={12} />
          )}
          <span>{copyLabel}</span>
        </button>
      </div>

      <pre className={styles.pre} dir="ltr">
        <code className={styles.code} dir="ltr">
          {tokens.map((token, index) =>
            token.kind === 'plain' ? (
              token.text
            ) : (
              <span key={index} className={styles[token.kind]}>
                {token.text}
              </span>
            ),
          )}
        </code>
      </pre>
    </div>
  );
}
