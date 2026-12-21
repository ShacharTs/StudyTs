// Uploaded media lives inside the course folder: data/<courseId>/assets/<topicId>/<name>. The URL stays
// /assets/<courseId>/<topicId>/<name>, so scenes that already point at it keep working, and an exported course folder
// carries its own files. Older installs kept everything in data/assets/<courseId>/...; migrateLegacyAssets moves it.
import fs from 'fs';
import path from 'path';
import type { RequestHandler } from 'express';
import express from 'express';
import { DATA_ROOT } from '../runtime/appPaths.js';
import { InvalidUploadError, validateSlug } from '../../vite-plugins/uploadValidation.js';
import { scopedLog } from './log.js';

const log = scopedLog('assets');
const DATA_DIR = path.resolve(DATA_ROOT, 'data');
export const LEGACY_ASSETS_ROOT = path.join(DATA_DIR, 'assets');

/** data/<courseId>/assets, after checking the id is a plain slug. */
export function courseAssetsDir(courseId: string): string {
  validateSlug(courseId);
  return path.join(DATA_DIR, courseId, 'assets');
}

/** The file behind "<courseId>/<rest>" of an /assets/ URL. Throws when the id is not a slug or the path leaves the folder. */
export function assetFileOf(tail: string): string {
  const [courseId, ...rest] = tail.split('/');
  const dir = courseAssetsDir(courseId);
  const file = path.resolve(dir, ...rest);
  if (!file.startsWith(dir + path.sep)) throw new InvalidUploadError('Asset path escapes the course assets folder');
  return file;
}

/** The file for a stored asset URL (/assets/<courseId>/...), or null when the URL is not one. */
export function assetFileOfUrl(src: string): string | null {
  if (!src.startsWith('/assets/')) return null;
  try {
    return assetFileOf(src.slice('/assets/'.length));
  } catch {
    return null;
  }
}

/** Removes the stored file an attachment path points at, and its folder when that leaves it empty. Never throws. */
export function removeStoredAsset(src: string): void {
  const file = assetFileOfUrl(src);
  if (!file) return;
  try {
    fs.rmSync(file, { force: true });
    const dir = path.dirname(file);
    if (fs.readdirSync(dir).length === 0) fs.rmdirSync(dir);
  } catch (error) {
    log.warn('Could not remove a stored file', { file }, error);
  }
}

/** Removes everything uploaded for one topic. */
export function removeTopicAssets(courseId: string, topicId: string): void {
  try {
    fs.rmSync(path.join(courseAssetsDir(courseId), topicId), { recursive: true, force: true });
  } catch (error) {
    log.warn('Could not remove the files of a topic', { courseId, topicId }, error);
  }
}

// Serves /assets/<courseId>/...: the course folder first, then the old shared folder for files not moved yet.
export function serveAssets(): RequestHandler {
  const legacy = express.static(LEGACY_ASSETS_ROOT);
  return (req, res, next) => {
    let decoded: string;
    try {
      decoded = decodeURIComponent(req.path.replace(/^\//, ''));
    } catch {
      return next();
    }
    const file = assetFileOfUrl(`/assets/${decoded}`);
    if (file === null) return next();
    if (fs.existsSync(file) && fs.statSync(file).isFile()) return void res.sendFile(file);
    return legacy(req, res, next);
  };
}

// Moves data/assets/<courseId>/<topicId> into data/<courseId>/assets/<topicId> for courses that exist. Nothing is
// overwritten: a file already at the target stays, and the old one stays where it was.
export function migrateLegacyAssets(): number {
  try {
    return moveLegacyAssets();
  } catch (err) {
    // A file another program holds open (common on Windows) must never stop StudyTs from starting; the next start retries.
    log.warn('Could not move older uploads into their course folders', undefined, err);
    return 0;
  }
}

function moveLegacyAssets(): number {
  if (!fs.existsSync(LEGACY_ASSETS_ROOT)) return 0;
  let moved = 0;
  for (const courseEntry of fs.readdirSync(LEGACY_ASSETS_ROOT, { withFileTypes: true })) {
    if (!courseEntry.isDirectory() || !fs.existsSync(path.join(DATA_DIR, courseEntry.name, 'course.json'))) continue;
    const from = path.join(LEGACY_ASSETS_ROOT, courseEntry.name);
    const to = path.join(DATA_DIR, courseEntry.name, 'assets');
    moved += moveTree(from, to);
    try {
      fs.rmSync(from, { recursive: false });
    } catch {
      // Left in place: something there was not moved (a name clash), or the folder is not empty.
    }
  }
  if (moved > 0) log.info(`Moved ${moved} uploaded file(s) into their course folders`);
  return moved;
}

function moveTree(from: string, to: string): number {
  fs.mkdirSync(to, { recursive: true });
  let moved = 0;
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    const source = path.join(from, entry.name);
    const target = path.join(to, entry.name);
    if (entry.isDirectory()) {
      moved += moveTree(source, target);
      try { fs.rmdirSync(source); } catch { /* not empty */ }
    } else if (!fs.existsSync(target)) {
      fs.renameSync(source, target);
      moved += 1;
    }
  }
  return moved;
}

/** Every uploaded file of a course as { path relative to its assets folder, bytes }, for the export archive. */
export function readCourseAssets(courseId: string): { path: string; content: Uint8Array }[] {
  const root = courseAssetsDir(courseId);
  const out: { path: string; content: Uint8Array }[] = [];
  const walk = (dir: string, prefix: string): void => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(path.join(dir, entry.name), rel);
      else out.push({ path: rel, content: new Uint8Array(fs.readFileSync(path.join(dir, entry.name))) });
    }
  };
  walk(root, '');
  return out;
}
