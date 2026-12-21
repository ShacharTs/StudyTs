import { AsyncLocalStorage } from 'node:async_hooks';

const held = new AsyncLocalStorage<ReadonlySet<string>>();
const pending = new Map<string, Promise<unknown>>();

// Serializes async read/write operations per bank slug in this process while staying re-entrant
// when a queued operation calls nested store helpers on the same slug.
export function inTurn<T>(slug: string, task: () => Promise<T>): Promise<T> {
  const current = held.getStore();
  if (current?.has(slug)) return task();
  const nextSet = new Set(current);
  nextSet.add(slug);
  const runTask = () => held.run(nextSet, task);
  const run = (pending.get(slug) ?? Promise.resolve()).then(runTask, runTask);
  pending.set(slug, run);
  const forget = () => { if (pending.get(slug) === run) pending.delete(slug); };
  run.then(forget, forget);
  return run;
}
