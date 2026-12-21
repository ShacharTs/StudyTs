import { useState, useCallback, useEffect, useRef } from 'react';
import {
  ATTACHMENT_POLICY,
  validateAttachmentBatch,
  type AttachmentRejection,
  type AttachmentCandidate,
} from '../../core/shared/attachmentPolicy';
import { extractPdfMarkdown } from '../../ai/context/extractPdfMarkdown';

import type { CourseFileRef, CourseFileSelection } from '@core/shared/courseFiles';
import { courseFilesChanged, onCourseFilesChanged } from '../../ai/chat/courseFileEvents';

export interface AiAttachment {
  id: string;
  name: string;
  size: number;
  content: string;
  reference?: CourseFileRef;
}

export interface AttachmentRejectionItem {
  id: string;
  name: string;
  reason: AttachmentRejection | 'server-unavailable';
  detail?: string;
}

type IngestResult =
  | { ok: true; attachment: AiAttachment }
  | { ok: false; reason: AttachmentRejection | 'server-unavailable'; detail?: string };

function bufferToBase64(bytes: Uint8Array): string {
  let binary = '';
  const len = bytes.byteLength;
  for (let i = 0; i < len; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

async function requestServerValidation(
  name: string,
  mime: string,
  bytes: Uint8Array,
  courseId?: string,
): Promise<{ ok: true; text?: string | null; reference?: CourseFileRef } | { ok: false; reason: AttachmentRejection | 'server-unavailable'; detail?: string }> {
  try {
    const base64 = bufferToBase64(bytes);
    const response = await fetch('/api/ai/attachments/validate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        files: [{ name, mime, base64 }],
        courseId,
      }),
    });

    if (!response.ok) return { ok: false, reason: 'server-unavailable' };
    const data = (await response.json()) as {
      results: Array<{ name: string; ok: boolean; text?: string | null; reference?: CourseFileRef; reason?: AttachmentRejection; detail?: string }>;
    };
    const result = data.results?.[0];
    if (!result || !result.ok) return { ok: false, reason: result?.reason || 'server-unavailable', detail: result?.detail };
    return { ok: true, text: result.text, reference: result.reference };
  } catch {
    return { ok: false, reason: 'server-unavailable' };
  }
}

async function processSingleFile(
  file: File,
  existingList: { name: string; size: number }[],
  courseId?: string,
): Promise<IngestResult> {
  const headerSlice = file.slice(0, 8192);
  const headerBuffer = await headerSlice.arrayBuffer();
  const headerBytes = new Uint8Array(headerBuffer);
  const candidate: AttachmentCandidate = {
    name: file.name,
    mime: file.type || '',
    bytes: headerBytes,
    size: file.size,
  };

  const clientVerdict = validateAttachmentBatch(existingList, candidate);
  if (!clientVerdict.ok) {
    return { ok: false, reason: clientVerdict.reason };
  }

  const fullBuffer = await file.arrayBuffer();
  const bytes = new Uint8Array(fullBuffer);

  const serverResult = await requestServerValidation(file.name, file.type || '', bytes, courseId);
  if (!serverResult.ok) {
    return { ok: false, reason: serverResult.reason, detail: serverResult.detail };
  }

  let contentText = serverResult.text || '';
  if (!serverResult.reference && file.name.toLowerCase().endsWith('.pdf')) {
    const pdfMd = await extractPdfMarkdown(file);
    if (!pdfMd) return { ok: false, reason: 'pdf-signature' };
    contentText = pdfMd;
  }

  return {
    ok: true,
    attachment: {
      id: serverResult.reference?.id ?? crypto.randomUUID(),
      reference: serverResult.reference,
      name: file.name,
      size: file.size,
      content: serverResult.reference ? '' : contentText,
    },
  };
}

export function useAiAttachments(courseId?: string) {
  const [attachments, setAttachments] = useState<AiAttachment[]>([]);
  const [rejections, setRejections] = useState<AttachmentRejectionItem[]>([]);
  const [pending, setPending] = useState(0);
  const activeCourse = useRef(courseId);
  activeCourse.current = courseId;
  const queue = useRef(Promise.resolve());
  const visibleAttachments = attachments.filter((file) => file.reference?.courseId === courseId);

  const remove = useCallback((id: string) => {
    setAttachments((current) => current.filter((file) => file.id !== id));
  }, []);

  useEffect(() => onCourseFilesChanged(({ deleted }) => {
    if (deleted) setAttachments((current) => current.filter((file) =>
      file.id !== deleted.id || file.reference?.courseId !== deleted.courseId));
  }), []);

  const addSaved = useCallback((file: CourseFileSelection) => {
    if (file.courseId !== activeCourse.current) return;
    setAttachments((current) => {
      const scoped = current.filter((item) => item.reference?.courseId === file.courseId);
      if (scoped.some((item) => item.id === file.id)) return current;
      if (scoped.length >= ATTACHMENT_POLICY.maxCount) return current;
      return [...current, { id: file.id, name: file.name, size: file.size, content: '', reference: file }];
    });
  }, []);

  const currentFiles = useRef(visibleAttachments);
  currentFiles.current = visibleAttachments;
  const addFiles = useCallback(async (files: File[]) => {
    if (!files.length) return;
    setPending((count) => count + 1);
    const work = queue.current.then(async () => {
      const working = [...currentFiles.current];
      for (const file of files) {
        if (activeCourse.current !== courseId) return;
        const result = await processSingleFile(file, working, courseId)
          .catch((error: unknown): IngestResult => ({ ok: false, reason: 'server-unavailable', detail: error instanceof Error ? error.message : undefined }));
        if (activeCourse.current !== courseId) return;
        if (!result.ok) {
          setRejections((current) => [...current, { id: crypto.randomUUID(), name: file.name, reason: result.reason, detail: result.detail }]);
          continue;
        }
        const item = result.attachment;
        if (working.some((entry) => entry.id === item.id)) continue;
        working.push(item);
        currentFiles.current = working;
        setAttachments((current) => current.some((entry) => entry.id === item.id && entry.reference?.courseId === courseId)
          ? current : [...current, item]);
        if (courseId) courseFilesChanged({ courseId });
      }
    });
    queue.current = work.catch(() => {});
    await work.finally(() => setPending((count) => count - 1));
  }, [courseId]);

  const clear = useCallback(() => {
    setAttachments([]);
    setRejections([]);
  }, []);

  const dismissRejection = useCallback((id: string) => {
    setRejections((current) => current.filter((rej) => rej.id !== id));
  }, []);

  return {
    attachments: visibleAttachments,
    pending,
    rejections,
    addFiles,
    addSaved,
    remove,
    clear,
    dismissRejection,
  };
}
