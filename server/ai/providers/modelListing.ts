import { AiProviderError } from '../aiProviderContracts.js';
import { trimTrailingSlashes } from './providerCommon.js';

export interface ListedModelInfo { id: string; label: string }

const MODELS_TIMEOUT_MS = 8000;
const NON_CHAT_MODEL_PATTERN = /embed|whisper|tts|dall-e|moderation|rerank|transcribe|image|audio/i;

// The caller's signal (if any) and the timeout both cancel the request.
function withTimeout(signal?: AbortSignal): AbortSignal {
  const timeout = AbortSignal.timeout(MODELS_TIMEOUT_MS);
  return signal ? AbortSignal.any([signal, timeout]) : timeout;
}

async function getJson(url: string, headers: Record<string, string>, fetchFn: typeof fetch, signal?: AbortSignal): Promise<unknown> {
  const response = await fetchFn(url, { method: 'GET', headers, signal: withTimeout(signal) });
  const data = await response.json().catch(() => ({})) as { error?: { message?: string }; message?: string };
  if (!response.ok) throw new AiProviderError(response.status, data?.error?.message ?? data?.message ?? 'Model list request failed');
  return data;
}

const byId = (a: ListedModelInfo, b: ListedModelInfo) => a.id.localeCompare(b.id);

function readArray(data: unknown, field: string): Record<string, unknown>[] {
  const value = (data as Record<string, unknown>)?.[field];
  return Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
}

export async function listOpenAiStyleModels(baseUrl: string, apiKey: string, fetchFn: typeof fetch = fetch, signal?: AbortSignal): Promise<ListedModelInfo[]> {
  const data = await getJson(`${trimTrailingSlashes(baseUrl)}/models`, { Authorization: `Bearer ${apiKey}` }, fetchFn, signal);
  return readArray(data, 'data')
    .map((m) => String(m.id ?? ''))
    .filter((id) => id && !NON_CHAT_MODEL_PATTERN.test(id))
    .map((id) => ({ id, label: id }))
    .sort(byId);
}
