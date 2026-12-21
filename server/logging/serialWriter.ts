import fs from 'fs';
import { appendFile } from 'fs/promises';
import { errorMessage } from '../../src/core/shared/valueHelpers.js';
import { writeAtomic } from '../utils/atomicWrite.js';

type FailureHandler = (file: string, err: unknown) => void;

const queues = new Map<string, Promise<void>>();
let failureHandler: FailureHandler = (file, err) => {
  process.stderr.write(`[logging] could not write ${file}: ${errorMessage(err)}\n`);
};

export function onWriteFailure(handler: FailureHandler): void {
  failureHandler = handler;
}

function enqueue(file: string, job: () => Promise<void>): Promise<void> {
  const previous = queues.get(file) ?? Promise.resolve();
  const next = previous.then(job).catch((err) => failureHandler(file, err));
  queues.set(file, next);
  void next.then(() => {
    if (queues.get(file) === next) queues.delete(file);
  });
  return next;
}

// Resolves once every queued write has landed; a process that is about to exit awaits this.
export async function flushWrites(): Promise<void> {
  await Promise.all([...queues.values()]);
}

export function appendSerial(file: string, text: string): Promise<void> {
  return enqueue(file, () => appendFile(file, text, 'utf8'));
}

export function rewriteAtomic(file: string, text: string): Promise<void> {
  return enqueue(file, () => writeAtomic(file, text));
}

// Synchronous on purpose: process may exit immediately after crash, so write cannot be deferred.
export function appendSync(file: string, text: string): void {
  fs.appendFileSync(file, text, 'utf8');
}
