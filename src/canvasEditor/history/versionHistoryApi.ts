// The server's earlier versions of a lecture canvas (scene_history): list, read one for a preview, restore one.
import type { DocState } from '@canvasStore';

export type VersionSource = 'ai' | 'external' | 'manual' | 'restore';

export interface VersionSummary {
  id: number;
  createdAt: string;
  source: VersionSource;
  pages: number;
  objects: number;
}

export interface VersionWithDoc extends VersionSummary {
  doc: DocState;
}

const BASE = '/api/canvas-editor/history';

async function jsonOrThrow<T>(res: Response, what: string): Promise<T> {
  if (!res.ok) throw new Error(`${what} failed: ${res.status}`);
  return (await res.json()) as T;
}

export async function listVersions(sceneId: string): Promise<VersionSummary[]> {
  const res = await fetch(`${BASE}?sceneId=${encodeURIComponent(sceneId)}`);
  return (await jsonOrThrow<{ versions: VersionSummary[] }>(res, 'listVersions')).versions;
}

export async function readVersion(sceneId: string, id: number): Promise<VersionWithDoc> {
  const res = await fetch(`${BASE}/${id}?sceneId=${encodeURIComponent(sceneId)}`);
  return jsonOrThrow<VersionWithDoc>(res, 'readVersion');
}

export async function postRestore(sceneId: string, id: number): Promise<{ version: number }> {
  const res = await fetch(`${BASE}/${id}/restore`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sceneId }),
  });
  return jsonOrThrow<{ version: number }>(res, 'restoreVersion');
}
