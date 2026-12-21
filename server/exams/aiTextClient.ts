/** Gives the exam service the app's configured AI provider, with no extra key handling of its own. */
import { resolveCredentials } from '../ai/requestCredentials.js';
import { sendDirectMessage } from '../ai/providers/directProvider.js';
import { readRuntimePorts, type RuntimePorts } from '../runtime/runtimePorts.js';
import { DEFAULT_MODEL_BY_PROVIDER } from '../../src/core/shared/aiProviders.js';

/** The one text call the bank extract and generate code needs from the AI provider. */
export interface AiTextClient {
  complete(prompt: string): Promise<string>;
}

export type SuppliedAiCredentials = { provider?: string; apiKey?: string; model?: string };

/** No usable key or provider; routes map this to a 401 rather than a provider failure. */
export class MissingAiCredentialsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MissingAiCredentialsError';
  }
}

const OMNIROUTE_PROVIDER = 'omniroute';
// Exam calls are one non-streaming answer; a router that stalls longer than this is treated as down.
const OMNIROUTE_TIMEOUT_MS = 60_000;
let omniRouteChatUrl: string | undefined;

// The sidecar's port comes from config, so it is read once, not on every exam call.
function omniRouteUrl(): string {
  if (!omniRouteChatUrl) {
    const ports = readRuntimePorts() as RuntimePorts & { omniRoutePort?: number };
    if (!Number.isInteger(ports.omniRoutePort)) throw new Error('runtimePorts.omniRoutePort must be an integer');
    omniRouteChatUrl = `http://${ports.loopbackHost}:${ports.omniRoutePort}/v1/chat/completions`;
  }
  return omniRouteChatUrl;
}

// A router may send the reply as a plain string or as typed parts; only the text parts count.
function replyText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.map((part) => (typeof (part as { text?: unknown } | null)?.text === 'string' ? (part as { text: string }).text : '')).join('');
}

// Non-streaming, like the other exam calls. The key only ever travels as the Bearer header, never into an error message.
// Reasoning models put their thinking in <think> blocks ahead of the answer; the JSON parsers downstream need only the answer.
function answerOf(data: { choices?: { message?: { content?: unknown } }[] } | null): string {
  return replyText(data?.choices?.[0]?.message?.content).replace(/<think>[\s\S]*?<\/think>/g, '').trim();
}

function omniRouteFailure(error: unknown): Error {
  if (error instanceof Error && error.name === 'TimeoutError') {
    return new Error(`OmniRoute did not answer within ${OMNIROUTE_TIMEOUT_MS / 1000}s`, { cause: error });
  }
  return new Error('OmniRoute is not reachable', { cause: error });
}

async function postOmniRoute(prompt: string, supplied: SuppliedAiCredentials): Promise<Response> {
  try {
    return await fetch(omniRouteUrl(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${supplied.apiKey}` },
      body: JSON.stringify({ model: supplied.model || 'auto', messages: [{ role: 'user', content: prompt }] }),
      signal: AbortSignal.timeout(OMNIROUTE_TIMEOUT_MS),
    });
  } catch (error) {
    throw omniRouteFailure(error);
  }
}

// Non-streaming, like the other exam calls. The key only ever travels as the Bearer header, never into an error message.
async function completeWithOmniRoute(prompt: string, supplied: SuppliedAiCredentials): Promise<string> {
  // The sidecar answers 401 without a key, so a missing key takes the same path as an upstream 401 and skips the call.
  if (!supplied.apiKey) throw new MissingAiCredentialsError('No OmniRoute key was sent with the request');
  const response = await postOmniRoute(prompt, supplied);
  if (response.status === 401) throw new MissingAiCredentialsError('OmniRoute rejected the key');
  if (!response.ok) throw new Error(`OmniRoute request failed (HTTP ${response.status})`);
  const data = (await response.json().catch(() => null)) as { choices?: { message?: { content?: unknown } }[] } | null;
  const text = answerOf(data);
  if (!text) throw new Error('OmniRoute returned no text');
  return text;
}

// Reuses the chat proxy's credential rules. A key sent with the request wins; without one, the vault and env are used as before.
export function createServerAiClient(supplied: SuppliedAiCredentials = {}): AiTextClient {
  return {
    async complete(prompt: string): Promise<string> {
      // OmniRoute is a local router with its own key, so the direct-provider rules do not apply to it.
      if (supplied.provider === OMNIROUTE_PROVIDER) return completeWithOmniRoute(prompt, supplied);
      const credentials = resolveCredentials(supplied.provider ?? 'auto', supplied.apiKey ?? '');
      if ('error' in credentials) throw new MissingAiCredentialsError(credentials.error);
      const response = await sendDirectMessage(
        credentials.provider,
        credentials.key,
        DEFAULT_MODEL_BY_PROVIDER[credentials.provider],
        prompt
      );
      return response.text;
    },
  };
}
