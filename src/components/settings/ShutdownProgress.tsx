/** Full-page progress while StudyTs closes: each step ticks off, and when the server is gone the window closes itself if it can. */
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check } from 'lucide-react';
import css from './ShutdownControl.module.css';

export type StepId = 'saving' | 'assistant' | 'database' | 'server';
type StepState = 'pending' | 'active' | 'done';
interface Status { started: boolean; steps: { id: StepId; state: StepState }[] }

export interface ShutdownProgressText {
  title: string;
  stopped: string;
  stoppedHint: string;
  steps: Record<StepId, string>;
}

const POLL_MS = 150;
const ORDER: StepId[] = ['saving', 'assistant', 'database', 'server'];

async function readStatus(): Promise<Status | null> {
  try {
    const res = await fetch('/api/system/shutdown-status', { cache: 'no-store' });
    return res.ok ? ((await res.json()) as Status) : null;
  } catch {
    return null; // the server is gone
  }
}

/** Polls the server's shutdown steps; `gone` turns true once it stops answering. */
function useShutdownStatus(): { status: Status | null; gone: boolean } {
  const [status, setStatus] = useState<Status | null>(null);
  const [gone, setGone] = useState(false);
  useEffect(() => {
    let alive = true;
    const tick = async () => {
      const next = await readStatus();
      if (!alive) return;
      if (next) setStatus(next);
      else setGone(true);
    };
    const timer = setInterval(() => void tick(), POLL_MS);
    return () => { alive = false; clearInterval(timer); };
  }, []);
  return { status, gone };
}

function StepRow({ label, state }: { label: string; state: StepState }) {
  return (
    <li className={css.step} data-state={state}>
      <span className={css.mark} aria-hidden="true">{state === 'done' ? <Check size={14} /> : state === 'active' ? <span className={css.spin} /> : null}</span>
      {label}
    </li>
  );
}

// The server can finish in a fraction of a second; each step stays on screen at least this long so it can be read.
const STEP_MIN_MS = 450;

/** How many steps to show as done: follows the server, but never faster than one per STEP_MIN_MS. */
function useShownSteps(doneOnServer: number): number {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (shown >= doneOnServer) return;
    const timer = setTimeout(() => setShown(shown + 1), STEP_MIN_MS);
    return () => clearTimeout(timer);
  }, [shown, doneOnServer]);
  return shown;
}

export function ShutdownProgress({ text }: { text: ShutdownProgressText }) {
  const { status, gone } = useShutdownStatus();
  const doneOnServer = gone ? ORDER.length : (status?.steps.filter((s) => s.state === 'done').length ?? 0);
  const shown = useShownSteps(doneOnServer);
  const finished = shown >= ORDER.length;
  useEffect(() => { if (finished) window.close(); }, [finished]);
  const stateOf = (id: StepId): StepState => {
    const index = ORDER.indexOf(id);
    if (index < shown) return 'done';
    return index === shown ? 'active' : 'pending';
  };
  const title = finished ? text.stopped : text.title;
  return createPortal(
    <div className={css.stopped} role="alertdialog" aria-modal="true" aria-live="polite" aria-label={title}>
      <h1>{title}</h1>
      <ul className={css.steps}>
        {ORDER.map((id) => <StepRow key={id} label={text.steps[id]} state={stateOf(id)} />)}
      </ul>
      {finished && <p>{text.stoppedHint}</p>}
    </div>,
    document.body,
  );
}
