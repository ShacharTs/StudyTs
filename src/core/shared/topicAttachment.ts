/** Lecture documents attached to a topic. Shared by the server (the authority) and the course editor (UX). */

// The formats a file topic accepts. The server checks the same list before storing anything.
const TOPIC_ATTACHMENT_TYPES = ['pdf', 'doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx', 'csv', 'txt', 'md', 'mp4', 'm4v', 'webm', 'mov'] as const;
export type TopicAttachmentType = (typeof TOPIC_ATTACHMENT_TYPES)[number] | 'link';

export interface TopicAttachment {
  id: string;
  name: string;
  type: TopicAttachmentType;
  filePath: string;
  uploadedAt: string;
  sizeBytes: number;
}

const VIDEO_TYPES: readonly string[] = ['mp4', 'm4v', 'webm', 'mov'];

/** True for a recording the lesson plays in a video player. */
export const isVideoType = (type: string): boolean => VIDEO_TYPES.includes(type);

/** The attachment type for a file extension, or null when the format is not accepted. */
export function attachmentTypeOf(extension: string): TopicAttachmentType | null {
  const lower = extension.toLowerCase();
  return (TOPIC_ATTACHMENT_TYPES as readonly string[]).includes(lower) ? (lower as TopicAttachmentType) : null;
}

function isKnownType(type: unknown): boolean {
  return type === 'link' || (TOPIC_ATTACHMENT_TYPES as readonly string[]).includes(type as string);
}

// A link must point at a web address; any other type points at a stored file.
function hasValidPath(item: Record<string, unknown>): boolean {
  return typeof item.filePath === 'string' && (item.type !== 'link' || /^https?:\/\//i.test(item.filePath));
}

function isAttachmentRecord(value: unknown): value is TopicAttachment {
  if (typeof value !== 'object' || value === null) return false;
  const item = value as Record<string, unknown>;
  return (
    typeof item.id === 'string' &&
    typeof item.name === 'string' &&
    isKnownType(item.type) &&
    hasValidPath(item) &&
    typeof item.uploadedAt === 'string' &&
    typeof item.sizeBytes === 'number'
  );
}

export function isTopicAttachmentList(value: unknown): value is TopicAttachment[] {
  return Array.isArray(value) && value.every(isAttachmentRecord);
}

/** A web address a link lesson can open: http or https only. Returns the cleaned address, or null. */
export function linkUrlOf(input: string): string | null {
  const text = input.trim();
  if (!text) return null;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}

const YOUTUBE_ID = /^[\w-]{11}$/;

function youtubeIdOf(parsed: URL): string | undefined {
  const host = parsed.hostname.replace(/^(www|m)\./, '');
  const parts = parsed.pathname.split('/').filter(Boolean);
  if (host === 'youtu.be') return parts[0];
  if (host !== 'youtube.com' && host !== 'youtube-nocookie.com') return undefined;
  return parts[0] === 'watch' ? (parsed.searchParams.get('v') ?? undefined) : parts[1];
}

/** The embeddable player address for a YouTube watch, share, shorts or embed link, or null for any other address. */
export function youtubeEmbedUrl(url: string): string | null {
  const parsed = URL.canParse(url) ? new URL(url) : null;
  const id = parsed && youtubeIdOf(parsed);
  if (!parsed || !id || !YOUTUBE_ID.test(id)) return null;
  const start = Number.parseInt(parsed.searchParams.get('t') ?? parsed.searchParams.get('start') ?? '', 10);
  return `https://www.youtube-nocookie.com/embed/${id}${start > 0 ? `?start=${start}` : ''}`;
}

/** The attachment record of a link lesson; the web address is its filePath, the label defaults to the site name. */
export function linkAttachment(url: string, label = ''): TopicAttachment {
  return {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    name: label.trim() || new URL(url).hostname.replace(/^www\./, ''),
    type: 'link',
    filePath: url,
    uploadedAt: new Date().toISOString(),
    sizeBytes: 0,
  };
}
