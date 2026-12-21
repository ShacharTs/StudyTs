import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';

function isExpectedInside(realRoot: string, realTarget: string, root: string, target: string): boolean {
  return (
    realTarget.startsWith(realRoot + path.sep) &&
    path.relative(realRoot, realTarget) === path.relative(path.resolve(root), path.resolve(target))
  );
}

function isMissingPath(error: unknown): boolean {
  const code = (error as NodeJS.ErrnoException).code;
  return code === 'ENOENT' || code === 'ENOTDIR';
}

export async function verifiedInside(root: string, target: string): Promise<string | null> {
  try {
    if ((await fs.lstat(target)).isSymbolicLink()) return null;
    const [realRoot, realTarget] = await Promise.all([fs.realpath(root), fs.realpath(target)]);
    return isExpectedInside(realRoot, realTarget, root, target) ? realTarget : null;
  } catch (error) {
    if (isMissingPath(error)) return null;
    throw error;
  }
}

export async function removeInside(root: string, target: string): Promise<boolean> {
  const verified = await verifiedInside(root, target);
  if (!verified) return false;
  await fs.rm(verified, { recursive: true, force: true });
  return true;
}

export function verifiedInsideSync(root: string, target: string): string | null {
  try {
    if (fsSync.lstatSync(target).isSymbolicLink()) return null;
    const realRoot = fsSync.realpathSync(root);
    const realTarget = fsSync.realpathSync(target);
    return isExpectedInside(realRoot, realTarget, root, target) ? realTarget : null;
  } catch (error) {
    if (isMissingPath(error)) return null;
    throw error;
  }
}

export function removeInsideSync(root: string, target: string): boolean {
  const verified = verifiedInsideSync(root, target);
  if (!verified) return false;
  fsSync.rmSync(verified, { recursive: true, force: true });
  return true;
}
