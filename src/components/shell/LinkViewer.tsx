/** A link lesson: the page inside the lesson like a small browser, with the address bar and a way to open it outside. */
import React, { useEffect, useRef, useState } from 'react';
import { ExternalLink, RotateCw } from 'lucide-react';
import { youtubeEmbedUrl } from '@core/shared/topicAttachment';
import styles from './LinkViewer.module.css';

interface LinkViewerProps {
  url: string;
  openLabel: string;
  reloadLabel: string;
  blockedHint: string;
}

interface LinkPreviewData {
  url: string;
  title: string;
  description?: string;
  siteName?: string;
  image?: string;
  favicon?: string;
}

export const LinkViewer: React.FC<LinkViewerProps> = ({ url, openLabel, reloadLabel, blockedHint }) => {
  const [reloads, setReloads] = useState(0);
  const [failed, setFailed] = useState(false);
  const [preview, setPreview] = useState<LinkPreviewData | null>(null);
  const webviewRef = useRef<HTMLElement | null>(null);
  const embed = youtubeEmbedUrl(url);
  const isDesktop = typeof window !== 'undefined' && Boolean(window.studytsDesktop?.isDesktop);
  const useWebview = isDesktop && !embed;
  const usePreviewCard = !isDesktop && !embed;

  useEffect(() => {
    setFailed(false);
  }, [url, reloads]);

  useEffect(() => {
    if (!usePreviewCard) return;
    let cancelled = false;
    setPreview(null);
    fetch(`/api/link-preview?url=${encodeURIComponent(url)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data?.ok) setPreview(data);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [usePreviewCard, url, reloads]);

  useEffect(() => {
    if (!useWebview) return;
    const el = webviewRef.current;
    if (!el) return;
    const onFail = (event: Event & { errorCode?: number; isMainFrame?: boolean }) => {
      if (event.errorCode === -3 || event.isMainFrame === false) return;
      setFailed(true);
      window.studytsDesktop?.openExternal?.(url);
    };
    el.addEventListener('did-fail-load', onFail);
    return () => el.removeEventListener('did-fail-load', onFail);
  }, [useWebview, url, reloads]);

  let fallbackHost = url;
  try {
    fallbackHost = new URL(url).hostname.replace(/^www\./, '');
  } catch {
    // Keep raw url if invalid.
  }

  return (
    <div className={styles.browser}>
      <div className={styles.bar}>
        <button type="button" className={styles.button} onClick={() => setReloads((n) => n + 1)} aria-label={reloadLabel} title={reloadLabel}>
          <RotateCw size={14} aria-hidden="true" />
        </button>
        <span className={styles.address} dir="ltr" title={url}>{url}</span>
        <a href={url} target="_blank" rel="noreferrer" className={styles.button} aria-label={openLabel} title={openLabel}>
          <ExternalLink size={14} aria-hidden="true" />
        </a>
      </div>
      {usePreviewCard ? (
        <div className={styles.previewWrap}>
          <div className={styles.previewCard}>
            {preview?.image && (
              <img src={preview.image} alt="" className={styles.previewImage} loading="lazy" />
            )}
            <div className={styles.previewBody}>
              <div className={styles.previewSite}>
                {preview?.favicon && (
                  <img
                    src={preview.favicon}
                    alt=""
                    className={styles.previewFavicon}
                    onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
                  />
                )}
                <span>{preview?.siteName || fallbackHost}</span>
              </div>
              <h3 className={styles.previewTitle}>{preview?.title || fallbackHost}</h3>
              {preview?.description && <p className={styles.previewDesc}>{preview.description}</p>}
              <a href={url} target="_blank" rel="noreferrer" className={styles.previewCta}>
                <span>{openLabel}</span>
                <ExternalLink size={14} aria-hidden="true" />
              </a>
            </div>
          </div>
        </div>
      ) : useWebview ? (
        failed ? (
          <div className={styles.hint} role="status">
            <span>{blockedHint}</span>{' '}
            <a href={url} target="_blank" rel="noreferrer">
              {openLabel}
            </a>
          </div>
        ) : (
          <webview
            key={reloads}
            ref={webviewRef}
            src={url}
            className={styles.frame}
            partition="persist:link-viewer"
            webpreferences="contextIsolation=yes,nodeIntegration=no,sandbox=yes"
          />
        )
      ) : (
        /* Sandboxed: the page runs, but cannot reach StudyTs or navigate it. */
        <iframe
          key={reloads}
          src={embed ?? url}
          title={url}
          className={styles.frame}
          sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-presentation"
          // YouTube refuses to play without a referrer; other pages get none.
          referrerPolicy={embed ? 'strict-origin-when-cross-origin' : 'no-referrer'}
          allow={embed ? 'fullscreen; picture-in-picture; encrypted-media' : undefined}
          allowFullScreen={Boolean(embed)}
        />
      )}
    </div>
  );
};
