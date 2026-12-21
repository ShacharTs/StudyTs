import { addObject, pxToMm } from '@canvasStore';
import { apiJson, serverErrorOf } from '@core/apiClient';
import { API_PATHS } from '@core/shared/apiPaths';
import { areaLog } from '../../core/logger';

const canvasLog = areaLog('canvas');

const MAX_W_MM = 90;
const MAX_BYTES = 10 * 1024 * 1024;

// SVG is left out on purpose: the server validator has no signature check for it.
const EXT_BY_MIME: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
};

async function sha256Hex(bytes: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

// Content-hash names mean two different pictures with the same file name never overwrite each other.
async function uploadPicture(file: File, ext: string): Promise<string> {
  const name = `${await sha256Hex(await file.arrayBuffer())}.${ext}`;
  const body = await apiJson<{ path?: string; error?: string } | null>(
    `${API_PATHS.canvasEditor}/upload`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/octet-stream',
        'x-upload-course': 'canvas',
        'x-upload-topic': 'pictures',
        'x-upload-filename': name,
      },
      body: file,
    },
    { failure: (res, data) => serverErrorOf(data) ?? `Picture upload failed (${res.status})` },
  );
  if (!body?.path) throw new Error(body?.error ?? `Picture upload failed (no path returned)`);
  return body.path;
}

function placeImage(file: File, src: string): void {
  const url = URL.createObjectURL(file);
  const probe = new Image();
  probe.onload = () => {
    const ratio = probe.naturalHeight / (probe.naturalWidth || 1) || 0.75;
    const w = Math.min(MAX_W_MM, pxToMm(probe.naturalWidth || 300));
    URL.revokeObjectURL(url);
    addObject('image', { w, h: w * ratio, props: { src } });
  };
  probe.src = url;
}

export function importImage(): void {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = Object.keys(EXT_BY_MIME).join(',');
  input.onchange = () => {
    const file = input.files?.[0];
    if (!file) return;
    const ext = EXT_BY_MIME[file.type];
    if (!ext) return;
    if (file.size > MAX_BYTES) {
      canvasLog.error(`Picture is larger than ${MAX_BYTES / (1024 * 1024)} MB: ${file.name}`);
      return;
    }
    uploadPicture(file, ext)
      .then((src) => placeImage(file, src))
      .catch((err: unknown) => canvasLog.error('Picture import failed', undefined, err));
  };
  input.click();
}
