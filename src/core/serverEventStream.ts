/**
 * Reads a server-sent event stream with fetch, which works on the installed app's app:// origin where
 * EventSource may not. Calls onEvent with each event's data and reconnects after a drop.
 */

const RETRY_START_MS = 1_000;
const RETRY_MAX_MS = 15_000;

export interface ServerEventStreamOptions {
  fetchImpl?: typeof fetch;
  retryStartMs?: number;
  retryMaxMs?: number;
}

// Splits buffered text into whole events; returns their data and the unfinished tail.
export function parseEventChunk(buffer: string): { events: string[]; rest: string } {
  const normalized = buffer.replace(/\r\n?/g, '\n');
  const blocks = normalized.split('\n\n');
  const rest = blocks.pop() ?? '';
  const events: string[] = [];
  for (const block of blocks) {
    const data = block.split('\n').filter((line) => line.startsWith('data:')).map((line) => line.slice(5).replace(/^ /, ''));
    if (data.length > 0) events.push(data.join('\n'));
  }
  return { events, rest };
}

async function readStream(body: ReadableStream<Uint8Array>, onEvent: (data: string) => void, onOpen: () => void): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  onOpen();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    buffer += decoder.decode(value, { stream: true });
    const parsed = parseEventChunk(buffer);
    buffer = parsed.rest;
    for (const data of parsed.events) onEvent(data);
  }
}

/** Opens the stream and keeps it open until the returned function is called. */
export function subscribeServerEvents(url: string, onEvent: (data: string) => void, options: ServerEventStreamOptions = {}): () => void {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch?.bind(globalThis);
  const retryStart = options.retryStartMs ?? RETRY_START_MS;
  const retryMax = options.retryMaxMs ?? RETRY_MAX_MS;
  let stopped = false;
  let controller: AbortController | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let delay = retryStart;

  const scheduleRetry = () => {
    if (stopped) return;
    timer = setTimeout(connect, delay);
    delay = Math.min(delay * 2, retryMax);
  };

  async function connect(): Promise<void> {
    timer = null;
    if (stopped || !fetchImpl) return;
    controller = new AbortController();
    try {
      const res = await fetchImpl(url, { headers: { Accept: 'text/event-stream' }, cache: 'no-store', signal: controller.signal });
      if (res.ok && res.body) await readStream(res.body, onEvent, () => { delay = retryStart; });
    } catch {
      // Dropped or refused (server restarting, app shutting down); retried below unless stopped.
    }
    scheduleRetry();
  }

  void connect();
  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
    controller?.abort();
  };
}
