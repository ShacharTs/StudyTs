import { cacheService } from '../cache/cacheService.js';

const CONTENT_LANGUAGES = ['en', 'he'];

export async function forgetTopicContent(courseId: string, weekKey: string, section: string, topicId: string): Promise<void> {
  const base = `content_${courseId}_${weekKey}_${section}_${topicId}`;
  const keys = [`${base}_raw`, ...CONTENT_LANGUAGES.map((lang) => `${base}_${lang}`)];
  await Promise.all(keys.map((key) => cacheService.delete(key)));
}
