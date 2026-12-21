// A course as ordinary files for people: every uploaded document in its original format, in folders named after the
// course, section and lesson. No JSON. (Canvas lessons become PDFs and studio lessons MP4s from the app itself,
// since only the app can draw them.)
import { isTopicAttachmentList } from '../../src/core/shared/topicAttachment.js';
import { assetFileOfUrl } from '../utils/assetPaths.js';
import fs from 'fs';
import path from 'path';
import type { CourseWithTree } from './archiveWriter.js';
import { buildCourseZip, type CourseZipFile } from './buildCourseZip.js';

// A title may be plain text or { en, he }.
function plainTitle(value: unknown, fallback: string): string {
  if (typeof value === 'string' && value.trim()) return value.trim();
  if (value && typeof value === 'object') {
    const first = Object.values(value as Record<string, unknown>).find((v) => typeof v === 'string' && v.trim());
    if (typeof first === 'string') return first.trim();
  }
  return fallback;
}

// File-system safe on Windows, macOS and Linux.
function safeName(name: string): string {
  const cleaned = Array.from(name, (ch) => (ch.charCodeAt(0) < 32 || '<>:"/\\|?*'.includes(ch) ? '_' : ch)).join('').replace(/[. ]+$/, '').slice(0, 80);
  return cleaned || '_';
}

export function readableExportFiles(courses: CourseWithTree[]): CourseZipFile[] {
  const files: CourseZipFile[] = [];
  const seen = new Set<string>();
  const place = (dir: string, name: string): string => {
    const ext = path.extname(name);
    const stem = path.basename(name, ext);
    let candidate = `${dir}/${name}`;
    for (let n = 2; seen.has(candidate.toLowerCase()); n += 1) candidate = `${dir}/${stem} (${n})${ext}`;
    seen.add(candidate.toLowerCase());
    return candidate;
  };
  for (const course of courses) {
    const courseDir = safeName(plainTitle(course.title, course.id));
    const weeks = [...course.weeks].sort((a, b) => a.id - b.id);
    weeks.forEach((week, weekIndex) => {
      const weekDir = `${courseDir}/${String(weekIndex + 1).padStart(2, '0')} ${safeName(plainTitle(week.title, week.weekKey))}`;
      for (const topic of [...week.topics].sort((a, b) => a.position - b.position)) {
        if (!isTopicAttachmentList(topic.attachments)) continue;
        for (const item of topic.attachments) {
          const file = assetFileOfUrl(item.filePath);
          if (!file || !fs.existsSync(file)) continue;
          files.push({ path: place(weekDir, safeName(item.name)), content: new Uint8Array(fs.readFileSync(file)) });
        }
      }
    });
  }
  return files;
}

export function buildReadableExport(courses: CourseWithTree[]): Uint8Array {
  return buildCourseZip(readableExportFiles(courses));
}
