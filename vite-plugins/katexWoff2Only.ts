import type { Plugin } from 'vite';

// Chromium (Electron) loads only the .woff2 KaTeX fonts; dropping the .woff/.ttf fallbacks from
// katex.min.css keeps ~800 KB of unused font copies out of dist.
const FALLBACK_SRC = /,url\(fonts\/[^)]+\.(?:woff|ttf)\) format\("(?:woff|truetype)"\)/g;

export function katexWoff2Only(): Plugin {
  return {
    name: 'studyts:katex-woff2-only',
    enforce: 'pre',
    transform(code, id) {
      if (!id.replace(/\\/g, '/').includes('/katex/dist/katex') || !id.split('?')[0].endsWith('.css')) return null;
      return { code: code.replace(FALLBACK_SRC, ''), map: null };
    },
  };
}
