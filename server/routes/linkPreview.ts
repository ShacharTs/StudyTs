/** Fetches Open Graph / meta preview data for external link references. */
import { Router } from 'express';

export const linkPreviewRouter = Router();

const MAX_BYTES = 200_000;
const FETCH_TIMEOUT_MS = 5_000;

function isPrivateHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (host === 'localhost' || host === '::1' || host === '[::1]' || host.endsWith('.local')) return true;
  if (/^127\./.test(host) || /^10\./.test(host) || /^192\.168\./.test(host) || /^169\.254\./.test(host)) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(host)) return true;
  if (/^(fc|fd|fe80)/i.test(host)) return true;
  return false;
}

function decodeHtml(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .trim();
}

function extractMeta(html: string, attr: string, name: string): string | undefined {
  const re1 = new RegExp(`<meta[^>]+${attr}=["']${name}["'][^>]+content=["']([^"']+)["']`, 'i');
  const re2 = new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+${attr}=["']${name}["']`, 'i');
  const match = html.match(re1) || html.match(re2);
  return match?.[1] ? decodeHtml(match[1]) : undefined;
}

function resolveUrl(raw: string | undefined, base: string): string | undefined {
  if (!raw) return undefined;
  try {
    const resolved = new URL(raw, base);
    if (resolved.protocol === 'http:' || resolved.protocol === 'https:') return resolved.href;
  } catch {
    // Ignore invalid URLs.
  }
  return undefined;
}

linkPreviewRouter.get('/link-preview', async (req, res) => {
  const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return res.status(400).json({ ok: false, error: 'Invalid URL' });
  }
  if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') || isPrivateHost(parsed.hostname)) {
    return res.status(400).json({ ok: false, error: 'Unsupported URL' });
  }

  const fallback = {
    ok: true,
    url: parsed.href,
    siteName: parsed.hostname.replace(/^www\./, ''),
    title: parsed.hostname.replace(/^www\./, ''),
    description: undefined as string | undefined,
    image: undefined as string | undefined,
    favicon: `${parsed.origin}/favicon.ico`,
  };

  try {
    const response = await fetch(parsed.href, {
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: {
        'User-Agent': 'StudyTs/1.0 (LinkPreview)',
        Accept: 'text/html,application/xhtml+xml',
      },
      redirect: 'follow',
    });
    const contentType = response.headers.get('content-type') || '';
    if (!response.ok || !contentType.includes('text/html')) {
      return res.json(fallback);
    }

    const reader = response.body?.getReader();
    let html = '';
    if (reader) {
      const decoder = new TextDecoder();
      let total = 0;
      while (total < MAX_BYTES) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        html += decoder.decode(value, { stream: true });
        if (html.includes('</head>')) break;
      }
      reader.cancel().catch(() => {});
    }

    const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
    const title =
      extractMeta(html, 'property', 'og:title') ||
      extractMeta(html, 'name', 'twitter:title') ||
      (titleMatch?.[1] ? decodeHtml(titleMatch[1]) : undefined) ||
      fallback.title;
    const description =
      extractMeta(html, 'property', 'og:description') ||
      extractMeta(html, 'name', 'twitter:description') ||
      extractMeta(html, 'name', 'description');
    const siteName = extractMeta(html, 'property', 'og:site_name') || fallback.siteName;
    const image = resolveUrl(
      extractMeta(html, 'property', 'og:image') || extractMeta(html, 'name', 'twitter:image'),
      parsed.href,
    );

    return res.json({
      ok: true,
      url: parsed.href,
      title,
      description,
      siteName,
      image,
      favicon: fallback.favicon,
    });
  } catch {
    return res.json(fallback);
  }
});
