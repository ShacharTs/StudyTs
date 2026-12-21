import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

// A temp file is written next to the target and renamed over it, so readers see the old or the new file, never a mix.
// The name ends in .tmp, which the data/ watcher ignores, so a half-written file never triggers a reseed.
const tempOf = (file: string): string => `${file}.${randomUUID()}.tmp`;

export async function writeAtomic(file: string, contents: string | Buffer): Promise<void> {
  await fsp.mkdir(path.dirname(file), { recursive: true });
  const temp = tempOf(file);
  try {
    await fsp.writeFile(temp, contents);
    await fsp.rename(temp, file);
  } catch (error) {
    // Removing the temp file keeps the folder clean; the original error is what the caller needs.
    await fsp.rm(temp, { force: true });
    throw error;
  }
}

export function writeAtomicSync(file: string, contents: string | Buffer): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = tempOf(file);
  try {
    fs.writeFileSync(temp, contents);
    fs.renameSync(temp, file);
  } catch (error) {
    fs.rmSync(temp, { force: true });
    throw error;
  }
}
