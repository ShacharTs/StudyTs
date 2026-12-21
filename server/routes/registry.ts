/**
 * GET /api/registry — Returns full course catalog from SQLite.
 * Supports server-side localization via ?lang=he|en and caching via cacheService (Redis / in-memory).
 */

import { Router } from 'express';
import { Prisma, PrismaClient } from '@prisma/client';
import { route } from '../utils/routeHandler.js';
import { cacheService } from '../cache/cacheService.js';
import { courseCardFields, getCachedRegistry, setCachedRegistry, registryGeneration } from '../utils/registryCache.js';
import { bySectionOrder } from './topicOrder.js';
import { resolveLangFromRequest, localizePayload } from '../utils/i18nHelper.js';

export const registryRouter = Router();

type KindOf = (weekId: number, section: string, topicId: string) => 'canvas' | 'file' | 'stepPlayer';

// Which topics hold a canvas scene (the rest are step-player topics). The scenes themselves are not loaded here.
// A file topic is one that has an attachments list; its document is the content.
async function topicKindResolver(prisma: PrismaClient): Promise<KindOf> {
  const keysOf = async (where: Prisma.TopicWhereInput) => {
    const rows = await prisma.topic.findMany({ where, select: { weekId: true, section: true, topicId: true } });
    return new Set(rows.map((t) => `${t.weekId}/${t.section}/${t.topicId}`));
  };
  const canvasKeys = await keysOf({ NOT: { scene: { equals: Prisma.AnyNull } } });
  const fileKeys = await keysOf({ NOT: { attachments: { equals: Prisma.AnyNull } } });
  return (weekId, section, topicId) => {
    const key = `${weekId}/${section}/${topicId}`;
    if (canvasKeys.has(key)) return 'canvas';
    return fileKeys.has(key) ? 'file' : 'stepPlayer';
  };
}

interface WeekRow {
  id: number;
  weekKey: string;
  topics: { topicId: string; title: unknown; description: unknown; section: string; attachments?: unknown }[];
}

// The lecture or practice list of one week, in the shape the registry sends.
function sectionItems(week: WeekRow, courseId: string, section: 'lectures' | 'practice', kindOf: KindOf) {
  return week.topics
    .filter((t) => t.section === section)
    .map((t) => ({
      id: t.topicId,
      title: t.title,
      description: t.description,
      ...(t.attachments ? { attachments: t.attachments } : {}),
      contentUrl: `/api/content/${courseId}/${week.weekKey}/${section}/${t.topicId}`,
      kind: kindOf(week.id, section, t.topicId),
    }));
}

// Reads every course with its weeks and topics and shapes them like COURSE_REGISTRY.
async function buildRawRegistry(prisma: PrismaClient): Promise<Record<string, unknown>> {
  const courses = await prisma.course.findMany({
    include: {
      // Creation order: without it SQLite returns rows by its unique index (alphabetical), which put new sections first.
      weeks: {
        orderBy: { id: 'asc' },
        include: {
          topics: {
            orderBy: [...bySectionOrder],
            select: {
              topicId: true,
              title: true,
              description: true,
              section: true,
              attachments: true,
            },
          },
        },
      },
    },
  });

  const kindOf = await topicKindResolver(prisma);

  // Transform DB rows into the same shape as COURSE_REGISTRY
  const rawRegistry: Record<string, unknown> = {};
  for (const course of courses) {
    const catalog: Record<string, unknown> = {};
    for (const week of course.weeks) {
      catalog[week.weekKey] = {
        title: week.title,
        lectures: sectionItems(week, course.id, 'lectures', kindOf),
        practice: sectionItems(week, course.id, 'practice', kindOf),
      };
    }
    rawRegistry[course.id] = { ...courseCardFields(course), catalog };
  }
  return rawRegistry;
}

registryRouter.get('/registry', route(async (req, res) => {
  const isResolved = req.query.resolve === 'true' || Boolean(req.query.lang);
  const lang = resolveLangFromRequest(req);
  const cacheKey = `course_registry_${isResolved ? lang : 'raw'}`;

  if (!isResolved) {
    const memoryHit = getCachedRegistry();
    if (memoryHit) return void res.json(memoryHit);
  }

  const cached = await cacheService.get<Record<string, unknown>>(cacheKey);
  if (cached) {
    return void res.json(cached);
  }

  const readGeneration = registryGeneration();
  const prisma: PrismaClient = req.prisma;

  const rawRegistry = await buildRawRegistry(prisma);

  // Cache raw registry
  setCachedRegistry(rawRegistry, readGeneration);

  if (isResolved) {
    const localized = localizePayload(rawRegistry, lang);
    if (readGeneration === registryGeneration()) await cacheService.set(cacheKey, localized, 120);
    return void res.json(localized);
  }

  res.json(rawRegistry);
}));
