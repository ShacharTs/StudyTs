// Which stage of shutting down the server is at, so the page can show a progress screen until the app closes.
export const SHUTDOWN_STEPS = ['saving', 'assistant', 'database', 'server'] as const;
export type ShutdownStep = (typeof SHUTDOWN_STEPS)[number];
export type StepState = 'pending' | 'active' | 'done';

const states = new Map<ShutdownStep, StepState>(SHUTDOWN_STEPS.map((id) => [id, 'pending']));
let started = false;

export function beginStep(id: ShutdownStep): void {
  started = true;
  states.set(id, 'active');
}

export function finishStep(id: ShutdownStep): void {
  states.set(id, 'done');
}

export function shutdownStatus(): { started: boolean; steps: { id: ShutdownStep; state: StepState }[] } {
  return { started, steps: SHUTDOWN_STEPS.map((id) => ({ id, state: states.get(id) ?? 'pending' })) };
}

/** Runs one step of the shutdown and records it, whether it works or throws. */
export async function runStep(id: ShutdownStep, work: () => void | Promise<void>): Promise<void> {
  beginStep(id);
  try {
    await work();
  } finally {
    finishStep(id);
  }
}
