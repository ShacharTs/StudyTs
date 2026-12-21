// A scene keeps its blocks in one place: `pages[].blocks` when it has pages, else the flat `blocks` list.
// Files saved before this rule also carry a flat copy next to their pages; that copy can be stale and is ignored.

type BlockRecord = Record<string, unknown>;
type SceneLike = { blocks?: unknown; pages?: unknown } | null | undefined;

const listOf = (value: unknown): BlockRecord[] => (Array.isArray(value) ? (value as BlockRecord[]) : []);

/** The pages of a scene that has any, else null (a single-page scene stored flat). */
export function scenePages(scene: SceneLike): Array<{ blocks?: unknown }> | null {
  const pages = scene?.pages;
  return Array.isArray(pages) && pages.length > 0 ? (pages as Array<{ blocks?: unknown }>) : null;
}

/** Every block of a scene in page order: from its pages when it has them, else from the flat list. */
export function sceneBlocks(scene: SceneLike): BlockRecord[] {
  const pages = scenePages(scene);
  return pages ? pages.flatMap((page) => listOf(page?.blocks)) : listOf(scene?.blocks);
}

/** The scene as it is stored: a paged scene keeps an empty flat list, so no second copy of its blocks can go stale. */
export function withoutBlockMirror<T extends Record<string, unknown>>(scene: T): T {
  if (!scenePages(scene) || listOf(scene.blocks).length === 0) return scene;
  return { ...scene, blocks: [] };
}
