import { isStepSpec } from '../../../src/core/validation/visualSpec/visualSpecKind.js';
import fs from 'fs/promises';
import fsSync from 'fs';
import path from 'path';
import { validateCatalogJson, validateSceneJson } from '../../../src/core/validation/topicJsonSchema.js';
import { validateBlocks } from '../../../src/core/validation/blocks/validateBlocks.js';
import { validateStoredScene } from '../../../src/core/validation/blocks/validateStoredScene.js';
import { applySingleSceneOp, pruneDanglingConnectorsEverywhere, type SceneMutationState } from '../../routes/sceneOpsApplier.js';
import { VISUAL_SPEC_DESCRIPTION } from '../../../src/core/aiTools/visualLectureGuide.js';
import { auditVisualSpec, buildVisualLectureSpec } from '../../../src/core/aiTools/visualLectureSpec.js';
import { readSceneOps, aiSceneOpsProblem, type AiSceneOp } from '../../../src/core/aiTools/sceneOpsInput.js';
import type { ManualSceneOp } from '../../../src/core/types/canvasScene.js';
import { compileTopology } from '../../../src/core/canvasBlocks/compileTopology.js';
import { sceneBlocks, scenePages } from '../../../src/core/canvasBlocks/sceneBlocks.js';
import { isEmptyPageBody, isPageBodyShape, pageBodyPlainText } from '../../../src/core/canvasBlocks/pageBody.js';
import { attachmentTypeOf } from '../../../src/core/shared/topicAttachment.js';
import {
  assertValidExtension,
  isDocumentExtension,
  safeDocumentName,
  sanitizeUploadFilename,
  validateSlug,
} from '../../../vite-plugins/uploadValidation.js';
import { createContentStore, type ContentStore } from '../../utils/contentStore.js';
import type { McpToolDefinition } from './BaseMcpServer.js';

type Args = Record<string, unknown>;
type Localized = { en: string } & Record<string, string>;
type CatalogEntry = {
  id: string;
  title: Localized;
  description: Localized;
  type?: string;
  attachments?: Array<Record<string, unknown>>;
};
type CatalogWeek = { title: Localized; lectures: CatalogEntry[]; practice: CatalogEntry[] };
type Catalog = Record<string, CatalogWeek>;

const LOCALIZED = {
  description: 'Plain string, or an object with an en text plus any other language codes',
  oneOf: [{ type: 'string' }, { type: 'object' }],
};

const attachmentSource = {
  type: 'object',
  description: 'For file-based writes, supply the verified source arguments from studyts_read.',
};

// MCP schemas of the course-authoring tools, served by studyTsServer (upsert_course, upsert_lecture, upsert_animated_lecture).
export const COURSE_AUTHOR_TOOLS: McpToolDefinition[] = [
  {
    name: 'upsert_course',
    description:
      'Creates a course. With lecture and weekKey, adds or replaces its catalog entry.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Lowercase kebab-case course id, e.g. computer-networking' },
        title: { type: 'string', description: 'Course title (required to create)' },
        code: { type: 'string' },
        subtitle: { type: 'string' },
        description: { type: 'string' },
        icon: { type: 'string' },
        color: { type: 'string' },
        accent: { type: 'string' },
        badge: { type: 'string' },
        weekKey: { type: 'string', description: 'With lecture: e.g. week-1' },
        weekTitle: LOCALIZED,
        section: { type: 'string', enum: ['lectures', 'practice'] },
        lecture: {
          type: 'object',
          properties: { id: { type: 'string' }, title: LOCALIZED, description: LOCALIZED },
          required: ['id', 'title', 'description'],
        },
      },
      required: ['id'],
    },
  },
  {
    name: 'upsert_lecture',
    description:
      'Creates or updates one lecture (notes, summaries, study guides, written decks/presentations, or Canvas pages — use this instead of upsert_animated_lecture unless the user wants a video/step-by-step animated explanation). Prefer Word-like `scene.pages[].body` (TipTap `doc` JSON with inline `$...$` LaTeX) for prose; reserve `pages[].blocks` for optional text boxes (non-empty `richText`), drawings (`shape`), UML/diagrams (`graph`, `automata`, `connector`), images, and embeds. A page is A4 (794x1123). Pass `title` to also list the lecture in the course.',
    inputSchema: {
      type: 'object',
      properties: {
        courseId: { type: 'string' },
        weekKey: { type: 'string', description: 'e.g. week-1' },
        topicId: { type: 'string', description: 'Lecture folder id, lowercase kebab-case' },
        section: { type: 'string', enum: ['lectures', 'practice'], description: "Defaults to 'lectures'" },
        sourceAttachment: attachmentSource,
        title: { type: 'string', description: 'Also lists the lecture in the course (no upsert_course call needed)' },
        description: { type: 'string', description: 'Optional description when title is provided' },
        weekTitle: LOCALIZED,
        content: {
          type: 'array', minItems: 1,
          items: {
            type: 'object',
            properties: { title: { type: 'string', pattern: '\\S' } },
            required: ['title', 'concept', 'whatChanged', 'why'],
          },
        },
        scene: {
          type: 'object',
          description:
            'Canvas scene. Put Word-like prose in `pages[].body` (TipTap `{ type: "doc", content: [...] }` with inline single-backslash `$...$` LaTeX; never embed raw `image` tags inside `body`). Always use native vector blocks in `pages[].blocks` for shapes, connectors, and diagrams (never Python/PIL PNGs by default); empty `richText` blocks are stripped. Minimal fields — `shape`: `{ id, kind: "shape", shape, label, x, y, width, height }`; `connector`: `{ id, kind: "connector", fromBlockId, toBlockId }`; `graph`: `{ id: "g1", kind: "graph", x: 60, y: 320, width: 520, height: 260, state: { nodes: [{ id: "a", label: "Start", x: 40, y: 40 }], edges: [{ id: "e1", from: "a", to: "b", label: "next" }] } }`. Fall back to `kind: "image"` only if native block validation or rendering actually fails.',
        },
        patch: {
          type: 'array',
          items: { type: 'object' },
          description: 'apply_scene_ops operations.',
        },
        topology: {
          type: 'object',
          properties: {
            devices: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string', description: 'Unique, e.g. r1' },
                  type: { type: 'string', enum: ['router', 'switch', 'firewall', 'server', 'pc', 'cloud', 'hub', 'database'] },
                  label: { type: 'string', description: 'Shown under the icon; defaults to id' },
                  zone: { type: 'string', description: 'Zone id this device sits in' },
                },
                required: ['id', 'type'],
              },
            },
            links: {
              type: 'array',
              items: {
                type: 'object',
                properties: { from: { type: 'string' }, to: { type: 'string' }, label: { type: 'string' } },
                required: ['from', 'to'],
              },
            },
            zones: {
              type: 'array',
              items: {
                type: 'object',
                properties: { id: { type: 'string' }, label: { type: 'string' } },
                required: ['id'],
              },
            },
          },
          required: ['devices'],
        },
        blockId: { type: 'string' },
        x: { type: 'number' },
        y: { type: 'number' },
      },
      required: ['courseId', 'weekKey', 'topicId'],
    },
  },
  {
    name: 'upsert_animated_lecture',
    description:
      'Writes a video/step-by-step animated lecture (model.json). Only use when the user asks for an animation or step-by-step visual explanation; for notes, summaries, study guides, or presentations use upsert_lecture. Read studyts_read what=guide first.',
    inputSchema: {
      type: 'object',
      properties: {
        courseId: { type: 'string' },
        weekKey: { type: 'string' },
        topicId: { type: 'string', description: 'Lecture folder id' },
        section: { type: 'string', enum: ['lectures', 'practice'] },
        title: { type: 'string', description: 'Also lists the lecture in the course (no upsert_course call needed)' },
        description: { type: 'string', description: 'Catalog line; defaults to title' },
        weekTitle: { type: 'string', description: 'Only for a new week; defaults to a title made from the week key' },
        sourceAttachment: attachmentSource,
        spec: { type: 'object', description: VISUAL_SPEC_DESCRIPTION },
      },
      required: ['courseId', 'weekKey', 'topicId', 'spec'],
    },
  },
  {
    name: 'import_course_file',
    description:
      'Copies or moves a local file (e.g., generated presentation, PDF, or image) into the course assets folder (DATA_ROOT/data/<courseId>/assets/<topicId>/) atomically and returns its asset URL for attaching to the topic.',
    inputSchema: {
      type: 'object',
      properties: {
        courseId: { type: 'string', description: 'Lowercase kebab-case course id' },
        topicId: { type: 'string', description: 'Lowercase kebab-case topic/lecture id' },
        sourcePath: { type: 'string', description: 'Absolute path to the source file on disk' },
        mode: { type: 'string', enum: ['copy', 'move'], description: "Defaults to 'copy'" },
        filename: { type: 'string', description: 'Optional target filename (defaults to sourcePath basename)' },
      },
      required: ['courseId', 'topicId', 'sourcePath'],
    },
  },
  {
    name: 'add_lesson',
    description:
      'Creates or updates a lesson entry in catalog.json (defaults to lessonType "document") and optionally attaches an imported asset path/filePath to it.',
    inputSchema: {
      type: 'object',
      properties: {
        courseId: { type: 'string' },
        weekKey: { type: 'string', description: 'e.g. week-1' },
        topicId: { type: 'string', description: 'Lowercase kebab-case lesson id' },
        section: { type: 'string', enum: ['lectures', 'practice'] },
        title: LOCALIZED,
        description: LOCALIZED,
        weekTitle: LOCALIZED,
        lessonType: { type: 'string', enum: ['document', 'lecture'], description: "Defaults to 'document'" },
        attachmentPath: { type: 'string', description: 'Asset URL returned by import_course_file (e.g. /assets/...)' },
        filePath: { type: 'string', description: 'Alias for attachmentPath' },
        attachmentName: { type: 'string', description: 'Display name for the attachment' },
        sizeBytes: { type: 'number' },
      },
      required: ['courseId', 'weekKey', 'topicId', 'title'],
    },
  },
];

// Lowercase kebab only: this is what keeps every path the tools build inside data/.
const SEGMENT = /^[a-z0-9][a-z0-9-]{0,63}$/;
const MAX_PATCH_OPS = 1000;
const SECTIONS = ['lectures', 'practice'];
const CONTENT_FIELDS = ['title', 'concept', 'whatChanged', 'why'];
const COURSE_DEFAULTS = { icon: 'BookOpen', color: 'rgba(99, 102, 241, 0.15)', accent: '#6366f1', badge: 'Course', subtitle: '' };

function segment(label: string, value: unknown): string {
  if (typeof value !== 'string' || !SEGMENT.test(value)) {
    throw new Error(`${label} must be lowercase letters, digits and hyphens, got ${JSON.stringify(value)}`);
  }
  return value;
}

function sectionOf(value: unknown): string {
  const section = value ?? 'lectures';
  if (typeof section !== 'string' || !SECTIONS.includes(section)) throw new Error("section must be 'lectures' or 'practice'");
  return section;
}

function localized(label: string, value: unknown): Localized {
  if (typeof value === 'string' && value.trim()) return { en: value };
  const record = value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  const texts = Object.entries(record).filter((entry): entry is [string, string] => typeof entry[1] === 'string');
  if (typeof record.en !== 'string') throw new Error(`${label} must be a non-empty string or an object with an en text`);
  return { ...Object.fromEntries(texts), en: record.en };
}

function receivedKeys(value: unknown): string {
  return value && typeof value === 'object' ? Object.keys(value).slice(0, 20).join(', ') || '(none)' : '(none)';
}

function assertContent(content: unknown): void {
  if (!Array.isArray(content) || content.length === 0) {
    throw new Error(`content must be a non-empty array of steps (received keys: ${receivedKeys(content)})`);
  }
  for (const [index, step] of content.entries()) {
    const record: Args = step && typeof step === 'object' && !Array.isArray(step) ? step : {};
    const missing = CONTENT_FIELDS.find((field) => !Object.hasOwn(record, field) ||
      typeof record[field] !== 'string' || !record[field].trim());
    if (missing) {
      throw new Error(`content[${index}] is missing a non-empty "${missing}" (received keys: ${receivedKeys(step)})`);
    }
  }
}

type Placed = { y?: number; height?: number };

// Appends the block `make` builds (from the blocks it goes under) to the last page of a paged scene, else to the flat list.
function withNetworkBlock(scene: Record<string, unknown>, make: (blocks: Placed[]) => Placed): Record<string, unknown> {
  const pages = scenePages(scene) as Array<Record<string, unknown>> | null;
  if (!pages) {
    const blocks = sceneBlocks(scene) as Placed[];
    return { ...scene, blocks: [...blocks, make(blocks)] };
  }
  const last = pages[pages.length - 1];
  const blocks = (Array.isArray(last.blocks) ? last.blocks : []) as Placed[];
  return { ...scene, blocks: [], pages: [...pages.slice(0, -1), { ...last, blocks: [...blocks, make(blocks)] }] };
}

function sceneWithId(scene: unknown, fallbackId: string): unknown {
  if (scene && typeof scene === 'object' && !Array.isArray(scene) && !('id' in scene)) return { ...scene, id: fallbackId };
  return scene;
}

// The graph block for a compiled topology: the caller's id and position, else a fresh id placed under the existing blocks.
function networkBlock(args: Args, compiled: Exclude<ReturnType<typeof compileTopology>, { error: string }>, blocks: Array<{ y?: number; height?: number }>) {
  const below = Math.max(0, ...blocks.map((b) => (b.y ?? 0) + (b.height ?? 0)));
  return {
    id: typeof args.blockId === 'string' && args.blockId ? args.blockId : `network-${Date.now()}`,
    kind: 'graph' as const,
    x: typeof args.x === 'number' ? args.x : 40,
    y: typeof args.y === 'number' ? args.y : below > 0 ? below + 40 : 40,
    width: compiled.width,
    height: compiled.height,
    state: compiled.state,
  };
}

/** The course-authoring tools, bound to a data folder (injectable so tests can use a temp dir).
 *  Every result carries the absolute dataDir, so a caller can see which copy of StudyTs it wrote to. */
// Writes go through the content store; with a database it re-imports the course, so reads see the change at once.
export function createCourseAuthorTools(dataDir: string, store: ContentStore = createContentStore(dataDir)) {
  const courseDir = (courseId: string) => path.join(dataDir, courseId);
  const relative = (file: string) => path.relative(dataDir, file).split(path.sep).join('/');

  const writeJson = (courseId: string, file: string, value: unknown): Promise<void> => store.save(courseId, [{ file, value }]);

  function requireCourse(courseId: string): string {
    const dir = courseDir(courseId);
    if (!fsSync.existsSync(path.join(dir, 'course.json'))) {
      throw new Error(`Course '${courseId}' does not exist; create it with upsert_course first`);
    }
    return dir;
  }

  async function readCatalog(dir: string): Promise<Catalog> {
    const file = path.join(dir, 'catalog.json');
    if (!fsSync.existsSync(file)) return {};
    return JSON.parse(await fs.readFile(file, 'utf-8')) as Catalog;
  }

  async function listCourses() {
    const entries = await fs.readdir(dataDir, { withFileTypes: true });
    const courses = [];
    for (const entry of entries) {
      if (!entry.isDirectory() || !fsSync.existsSync(path.join(courseDir(entry.name), 'course.json'))) continue;
      const catalog = await readCatalog(courseDir(entry.name));
      const weeks = Object.fromEntries(Object.entries(catalog).map(([key, week]) => [key, week.lectures.map((l) => l.id)]));
      courses.push({ id: entry.name, weeks });
    }
    return { dataDir, courses };
  }

  async function createCourse(args: Args) {
    const id = segment('id', args.id);
    const file = path.join(courseDir(id), 'course.json');
    if (fsSync.existsSync(file)) throw new Error(`Course '${id}' already exists`);
    const fields = { code: id.toUpperCase(), description: '', ...COURSE_DEFAULTS };
    const course = { id, title: String(args.title ?? ''), ...fields };
    for (const key of Object.keys(fields) as (keyof typeof fields)[]) {
      if (args[key] !== undefined) course[key] = String(args[key]);
    }
    if (!course.title.trim()) throw new Error('title is required');
    await writeJson(id, file, course);
    return { dataDir, written: [relative(file)] };
  }

  function isEmptyRichTextBlock(block: unknown): boolean {
    if (!block || typeof block !== 'object') return false;
    const b = block as Record<string, unknown>;
    if (b.kind !== 'richText') return false;
    if (typeof b.body === 'string') return b.body.trim().length === 0;
    if (b.body && typeof b.body === 'object') {
      return Object.values(b.body as Record<string, unknown>).every((v) => typeof v !== 'string' || v.trim().length === 0);
    }
    return true;
  }

  function normalizeSceneForSave(rawScene: Record<string, unknown>): Record<string, unknown> {
    const next: Record<string, unknown> = { ...rawScene };
    if (Array.isArray(next.blocks)) {
      next.blocks = next.blocks.filter((b) => !isEmptyRichTextBlock(b));
    }
    if (Array.isArray(next.pages)) {
      next.pages = next.pages.map((p) => {
        if (!p || typeof p !== 'object') return p;
        const page = { ...(p as Record<string, unknown>) };
        if (Array.isArray(page.blocks)) {
          page.blocks = page.blocks.filter((b) => !isEmptyRichTextBlock(b));
        }
        if (isPageBodyShape(page.body) && !isEmptyPageBody(page.body) && page.plainText === undefined) {
          page.plainText = pageBodyPlainText(page.body);
        }
        return page;
      });
    }
    return next;
  }

  function validateLectureScene(args: Args, topicId: string) {
    const rawScene = sceneWithId(args.scene, topicId);
    const check = validateSceneJson(rawScene);
    if (!check.valid) throw new Error(`Invalid scene: ${check.error}`);
    const scene = normalizeSceneForSave(rawScene as Record<string, unknown>);
    const pages = Array.isArray(scene.pages) ? (scene.pages as Array<Record<string, unknown>>) : [];
    const hasBlocks = sceneBlocks(scene).length > 0
      || pages.some((page) => Array.isArray(page.blocks) && page.blocks.length > 0);
    const hasBody = pages.some((page) => isPageBodyShape(page.body) && !isEmptyPageBody(page.body));
    if (args.content === undefined && args.topology === undefined && !hasBlocks && !hasBody) {
      throw new Error('Invalid scene: scene must include at least one block or non-empty page body');
    }
    const allBlocks = [
      ...(Array.isArray(scene.blocks) ? scene.blocks : []),
      ...pages.flatMap((page) => (Array.isArray(page.blocks) ? page.blocks : [])),
    ];
    if (allBlocks.length > 0) {
      const blockErr = validateBlocks(allBlocks as never);
      if (blockErr) throw new Error(`Invalid scene block: ${blockErr}`);
    }
    return scene;
  }

  async function writeLecture(args: Args) {
    const dir = requireCourse(segment('courseId', args.courseId));
    const topicId = segment('topicId', args.topicId);
    const topicDir = path.join(dir, segment('weekKey', args.weekKey), sectionOf(args.section), topicId);
    if (args.content === undefined && args.scene === undefined) throw new Error('Provide content, scene, or both');

    const files = [];
    if (args.content !== undefined) {
      assertContent(args.content);
      files.push({ file: path.join(topicDir, 'content.json'), value: args.content });
    }
    if (args.scene !== undefined) {
      files.push({ file: path.join(topicDir, 'scene.json'), value: validateLectureScene(args, topicId) });
    }
    await store.save(String(args.courseId), files);
    const written = files.map((f) => relative(f.file));
    if (args.title !== undefined) {
      const listed = await listInCatalog(args);
      written.push(listed);
      return { dataDir, written, next: 'Confirm with studyts_read with what=lectures.' };
    }
    return { dataDir, written, next: 'Call upsert_course (with a lecture entry) so the lecture gets a proper title and description, then confirm with studyts_read with what=lectures.' };
  }

  async function writeVisualLecture(args: Args) {
    const dir = requireCourse(segment('courseId', args.courseId));
    const topicDir = path.join(dir, segment('weekKey', args.weekKey), sectionOf(args.section), segment('topicId', args.topicId));
    const checked = buildVisualLectureSpec(args);
    if ('error' in checked) throw new Error(checked.error);
    const file = path.join(topicDir, 'model.json');
    await writeJson(String(args.courseId), file, checked.spec);
    const stats = isStepSpec(checked.spec) ? { elements: checked.spec.elements.length, steps: checked.spec.steps.length } : { elements: checked.spec.elements.length, motions: checked.spec.motions.length, narrations: checked.spec.narrations.length };
    const audit = auditVisualSpec(checked.spec);
    if (args.title === undefined) return { dataDir, written: [relative(file)], ...stats, audit, next: 'Call upsert_course (with a lecture entry) so the lecture gets a proper title and description, then confirm with studyts_read with what=lectures.' };
    const listed = await listInCatalog(args);
    return { dataDir, written: [relative(file), listed], ...stats, audit, next: 'Confirm with studyts_read with what=lectures.' };
  }

  /** One call instead of two: a title on a saved lecture lists it in the course. */
  async function listInCatalog(args: Args): Promise<string> {
    const weekKey = segment('weekKey', args.weekKey);
    const lecture = { id: args.topicId, title: args.title, description: args.description ?? args.title };
    const done = await updateCatalog({ courseId: args.courseId, weekKey, section: args.section, weekTitle: args.weekTitle, lecture });
    return done.written[0];
  }

  function titleFromKey(weekKey: string): string {
    return weekKey.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase());
  }

  async function updateCatalog(args: Args) {
    const dir = requireCourse(segment('courseId', args.courseId));
    const weekKey = segment('weekKey', args.weekKey);
    const section = sectionOf(args.section) as 'lectures' | 'practice';
    const lecture = (args.lecture ?? {}) as Args;
    const entry: CatalogEntry = {
      id: segment('lecture.id', lecture.id),
      title: localized('lecture.title', lecture.title),
      description: localized('lecture.description', lecture.description),
    };

    const catalog = await readCatalog(dir);
    // A new week without weekTitle is titled from its key ("week-2" becomes "Week 2").
    const week = catalog[weekKey] ?? { title: localized('weekTitle', args.weekTitle ?? titleFromKey(weekKey)), lectures: [], practice: [] };
    if (args.weekTitle !== undefined) week.title = localized('weekTitle', args.weekTitle);
    week[section] = [...week[section].filter((e) => e.id !== entry.id), entry];
    catalog[weekKey] = week;

    const check = validateCatalogJson(catalog);
    if (!check.valid) throw new Error(`Invalid catalog: ${check.error}`);
    const file = path.join(dir, 'catalog.json');
    await writeJson(String(args.courseId), file, catalog);
    return { dataDir, written: [relative(file)], next: 'Confirm with studyts_read with what=lectures that the lecture appears.' };
  }

  /** Adds one network diagram (devices, links, zones) as a graph block under the existing blocks (of the last page, if paged). */
  async function addNetworkDiagram(args: Args) {
    const dir = requireCourse(segment('courseId', args.courseId));
    const topicId = segment('topicId', args.topicId);
    const sceneFile = path.join(dir, segment('weekKey', args.weekKey), sectionOf(args.section), topicId, 'scene.json');
    const compiled = compileTopology(args.topology);
    if ('error' in compiled) throw new Error(compiled.error);

    const scene = (fsSync.existsSync(sceneFile) ? JSON.parse(await fs.readFile(sceneFile, 'utf-8')) : { id: topicId, blocks: [] }) as Record<string, unknown>;
    const next = sceneWithId(withNetworkBlock(scene, (blocks) => {
      const block = networkBlock(args, compiled, blocks);
      const invalid = validateBlocks([block as never]);
      if (invalid) throw new Error(`Compiled diagram failed validation: ${invalid}`);
      return block;
    }), topicId);
    const check = validateSceneJson(next);
    if (!check.valid) throw new Error(`Invalid scene: ${check.error}`);
    await writeJson(String(args.courseId), sceneFile, next);
    return { dataDir, written: [relative(sceneFile)], devices: compiled.state.nodes.length, links: compiled.state.edges.length, merged: compiled.merged };
  }

  // upsert_course: a lecture entry edits the lecture list, otherwise the course is created.
  async function saveCourse(args: Args) {
    if (args.lecture !== undefined) return updateCatalog({ ...args, courseId: args.id });
    return createCourse(args);
  }

  // Applies scene ops to the saved scene.json with the same applier and checks as the app's canvas save route.
  // Read and checked like the app's apply_scene_ops (shared layer), then capped.
  function patchOps(raw: unknown): ManualSceneOp[] {
    const ops: AiSceneOp[] = readSceneOps(raw);
    if (ops.length === 0 || ops.length > MAX_PATCH_OPS) throw new Error(`patch limit: send 1–${MAX_PATCH_OPS} scene ops`);
    const problem = aiSceneOpsProblem(ops, 'patch');
    if (problem) throw new Error(problem);
    return ops as ManualSceneOp[];
  }

  function applyPatch(scene: Record<string, unknown>, ops: ManualSceneOp[]): Record<string, unknown> {
    const state: SceneMutationState = {
      // A paged scene keeps its blocks only in its pages; an old flat copy next to them is dropped.
      blocks: (scenePages(scene) ? [] : sceneBlocks(scene)).map((block) => ({ ...block })),
      sceneNodes: { ...(scene.nodes as SceneMutationState['sceneNodes']) },
      pages: scene.pages as SceneMutationState['pages'],
    };
    ops.forEach((op, index) => {
      const problem = applySingleSceneOp(op, state);
      if (problem) throw new Error(`Op ${index}: ${problem}`);
    });
    pruneDanglingConnectorsEverywhere(state);
    const blocks = state.blocks;
    const invalid = validateStoredScene({ blocks, pages: state.pages, nodes: state.sceneNodes });
    if (invalid) throw new Error(`Invalid scene after patch: ${invalid}`);
    return { ...scene, nodes: state.sceneNodes, blocks, ...(state.pages?.length ? { pages: state.pages } : {}) };
  }

  async function patchScene(args: Args) {
    const dir = requireCourse(segment('courseId', args.courseId));
    const sceneFile = path.join(dir, segment('weekKey', args.weekKey), sectionOf(args.section), segment('topicId', args.topicId), 'scene.json');
    if (!fsSync.existsSync(sceneFile)) throw new Error('This lecture has no scene.json to patch; send `scene` first');
    const ops = patchOps(args.patch);
    const next = applyPatch(JSON.parse(await fs.readFile(sceneFile, 'utf-8')), ops);
    const check = validateSceneJson(next);
    if (!check.valid) throw new Error(`Invalid scene: ${check.error}`);
    await writeJson(String(args.courseId), sceneFile, next);
    return { dataDir, written: [relative(sceneFile)], patched: ops.length };
  }

  // upsert_lecture: content/scene first, then the diagram, so a diagram lands in the scene just written.
  async function saveLecture(args: Args) {
    const steps = [
      { keys: ['content', 'scene'], run: writeLecture },
      { keys: ['patch'], run: patchScene },
      { keys: ['topology'], run: addNetworkDiagram },
    ].filter(({ keys }) => keys.some((key) => args[key] !== undefined));
    if (steps.length === 0) throw new Error('Provide content, scene, patch, topology, or a mix');
    const results: Array<{ written?: string[]; next?: string; devices?: number; links?: number; merged?: unknown }> = [];
    for (const { run } of steps) results.push(await run(args));
    const written = new Set(results.flatMap((result) => result.written ?? []));
    return { dataDir, ...results[results.length - 1], written: [...written], next: results.find((result) => result.next)?.next ?? 'Confirm with studyts_read with what=lectures.' };
  }

  async function importCourseFile(args: Args) {
    const courseId = segment('courseId', args.courseId);
    const topicId = segment('topicId', args.topicId);
    validateSlug(courseId);
    validateSlug(topicId);
    requireCourse(courseId);

    const sourcePath = typeof args.sourcePath === 'string' ? args.sourcePath.trim() : '';
    if (!sourcePath || !path.isAbsolute(sourcePath)) {
      throw new Error('Please provide the absolute local disk path to the file you want to import.');
    }
    const stat = await fs.stat(sourcePath).catch(() => null);
    if (!stat || !stat.isFile()) {
      throw new Error(`Source file does not exist or is not a regular file: ${sourcePath}`);
    }

    const mode = args.mode === 'move' ? 'move' : 'copy';
    const rawFilename = typeof args.filename === 'string' && args.filename.trim() ? args.filename.trim() : path.basename(sourcePath);
    const extension = assertValidExtension(rawFilename);
    const generatedName = isDocumentExtension(extension)
      ? safeDocumentName(rawFilename)
      : sanitizeUploadFilename(rawFilename);

    const destDir = path.join(courseDir(courseId), 'assets', topicId);
    await fs.mkdir(destDir, { recursive: true });
    const destPath = path.join(destDir, generatedName);
    const tmpPath = path.join(destDir, `.tmp-${process.pid}-${Date.now()}-${generatedName}`);

    await fs.copyFile(sourcePath, tmpPath);
    try {
      await fs.rename(tmpPath, destPath);
    } catch (err) {
      await fs.rm(tmpPath, { force: true }).catch(() => {});
      throw err;
    }
    if (mode === 'move') {
      await fs.unlink(sourcePath);
    }

    const assetUrl = `/assets/${courseId}/${topicId}/${generatedName}`;
    return {
      dataDir,
      courseId,
      topicId,
      mode,
      path: assetUrl,
      destPath: relative(destPath),
      sizeBytes: stat.size,
      attachment: {
        name: rawFilename,
        filePath: assetUrl,
        sizeBytes: stat.size,
        uploadedAt: new Date().toISOString(),
      },
    };
  }

  async function addLesson(args: Args) {
    const courseId = segment('courseId', args.courseId);
    const weekKey = segment('weekKey', args.weekKey);
    const topicId = segment('topicId', args.topicId);
    const section = sectionOf(args.section) as 'lectures' | 'practice';
    const dir = requireCourse(courseId);
    const lessonType = args.lessonType === 'lecture' ? 'lecture' : 'document';
    const filePath = typeof args.attachmentPath === 'string' && args.attachmentPath.trim()
      ? args.attachmentPath.trim()
      : typeof args.filePath === 'string' && args.filePath.trim()
        ? args.filePath.trim()
        : undefined;

    const entry: CatalogEntry = {
      id: topicId,
      title: localized('title', args.title),
      description: localized('description', args.description ?? args.title),
      ...(lessonType === 'document' ? { type: 'file' } : {}),
    };

    if (filePath) {
      const name = typeof args.attachmentName === 'string' && args.attachmentName.trim()
        ? args.attachmentName.trim()
        : path.basename(filePath);
      const ext = path.extname(name || filePath).replace(/^\./, '').toLowerCase();
      const type = attachmentTypeOf(ext) ?? (ext || 'file');
      entry.attachments = [
        {
          id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
          name,
          type,
          filePath,
          uploadedAt: new Date().toISOString(),
          sizeBytes: typeof args.sizeBytes === 'number' ? args.sizeBytes : 0,
        },
      ];
    }

    const catalog = await readCatalog(dir);
    const week = catalog[weekKey] ?? { title: localized('weekTitle', args.weekTitle ?? titleFromKey(weekKey)), lectures: [], practice: [] };
    if (args.weekTitle !== undefined) week.title = localized('weekTitle', args.weekTitle);
    week[section] = [...week[section].filter((e) => e.id !== entry.id), entry];
    catalog[weekKey] = week;

    const check = validateCatalogJson(catalog);
    if (!check.valid) throw new Error(`Invalid catalog: ${check.error}`);
    const file = path.join(dir, 'catalog.json');
    await writeJson(courseId, file, catalog);
    return { dataDir, written: [relative(file)], lesson: entry };
  }

  return { listCourses, saveCourse, saveLecture, writeLecture, writeVisualLecture, importCourseFile, addLesson };
}
