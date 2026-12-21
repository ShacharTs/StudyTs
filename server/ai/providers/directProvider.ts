import { AiProviderError, type DirectProvider, type AiResponse, type AiMessage, type AiTool } from '../aiProviderContracts.js';
import { PROVIDER_KEYS, PROVIDER_ENDPOINTS } from '../../../src/core/shared/aiProviders.js';
import { log } from '../../utils/log.js';
import { sendOpenAICompatibleMessage } from './openAiProvider.js';
import { sendAnthropicMessage } from './anthropicProvider.js';
import { sendGeminiDirectMessage } from './geminiDirectProvider.js';

type ProviderSender = (
  apiKey: string,
  model: string,
  input: string | AiMessage[],
  tools?: AiTool[],
  customBaseUrl?: string,
  fetchFn?: typeof fetch
) => Promise<AiResponse>;

const PROVIDER_DISPATCH: Record<DirectProvider, ProviderSender> = {
  [PROVIDER_KEYS.ANTHROPIC]: (apiKey, model, input, tools, customBaseUrl, fetchFn) =>
    sendAnthropicMessage(apiKey, model, input, tools, customBaseUrl || PROVIDER_ENDPOINTS[PROVIDER_KEYS.ANTHROPIC], fetchFn),

  [PROVIDER_KEYS.OPENAI]: (apiKey, model, input, tools, customBaseUrl, fetchFn) =>
    sendOpenAICompatibleMessage(customBaseUrl || PROVIDER_ENDPOINTS[PROVIDER_KEYS.OPENAI], apiKey, model, input, tools, fetchFn),

  [PROVIDER_KEYS.GEMINI]: (apiKey, model, input, tools, customBaseUrl, fetchFn) =>
    sendGeminiDirectMessage(apiKey, model, input, tools, customBaseUrl || PROVIDER_ENDPOINTS[PROVIDER_KEYS.GEMINI], fetchFn),

  [PROVIDER_KEYS.DEEPSEEK]: (apiKey, model, input, tools, customBaseUrl, fetchFn) =>
    sendOpenAICompatibleMessage(customBaseUrl || PROVIDER_ENDPOINTS[PROVIDER_KEYS.DEEPSEEK], apiKey, model, input, tools, fetchFn),

  [PROVIDER_KEYS.XAI]: (apiKey, model, input, tools, customBaseUrl, fetchFn) =>
    sendOpenAICompatibleMessage(customBaseUrl || PROVIDER_ENDPOINTS[PROVIDER_KEYS.XAI], apiKey, model, input, tools, fetchFn),

  [PROVIDER_KEYS.MISTRAL]: (apiKey, model, input, tools, customBaseUrl, fetchFn) =>
    sendOpenAICompatibleMessage(customBaseUrl || PROVIDER_ENDPOINTS[PROVIDER_KEYS.MISTRAL], apiKey, model, input, tools, fetchFn),

  [PROVIDER_KEYS.GROQ]: (apiKey, model, input, tools, customBaseUrl, fetchFn) =>
    sendOpenAICompatibleMessage(customBaseUrl || PROVIDER_ENDPOINTS[PROVIDER_KEYS.GROQ], apiKey, model, input, tools, fetchFn),

  [PROVIDER_KEYS.COHERE]: (apiKey, model, input, tools, customBaseUrl, fetchFn) =>
    sendOpenAICompatibleMessage(customBaseUrl || PROVIDER_ENDPOINTS[PROVIDER_KEYS.COHERE], apiKey, model, input, tools, fetchFn),

  [PROVIDER_KEYS.META]: (apiKey, model, input, tools, customBaseUrl, fetchFn) =>
    sendOpenAICompatibleMessage(customBaseUrl || PROVIDER_ENDPOINTS[PROVIDER_KEYS.META], apiKey, model, input, tools, fetchFn),

  [PROVIDER_KEYS.PERPLEXITY]: (apiKey, model, input, tools, customBaseUrl, fetchFn) =>
    sendOpenAICompatibleMessage(customBaseUrl || PROVIDER_ENDPOINTS[PROVIDER_KEYS.PERPLEXITY], apiKey, model, input, tools, fetchFn),
};

// The 6th argument is either a custom base URL (then fetchFn may follow) or the fetch itself.
function resolveFetchArgs(
  customBaseUrlOrFetch: string | typeof fetch | undefined,
  fetchFn: typeof fetch | undefined,
): { customBaseUrl?: string; fetchImpl: typeof fetch } {
  if (typeof customBaseUrlOrFetch === 'function') return { fetchImpl: customBaseUrlOrFetch };
  if (typeof customBaseUrlOrFetch === 'string') return { customBaseUrl: customBaseUrlOrFetch, fetchImpl: fetchFn ?? fetch };
  return { fetchImpl: fetch };
}

function withSignal(baseFetch: typeof fetch, signal: AbortSignal): typeof fetch {
  return ((url: Parameters<typeof fetch>[0], opts?: Parameters<typeof fetch>[1]) =>
    baseFetch(url, { ...opts, signal })) as typeof fetch;
}

function logComplete(provider: string, model: string, durationMs: number, result: AiResponse): void {
  log.info(`Direct AI call complete (${durationMs}ms)`, {
    provider,
    model,
    durationMs,
    tokensIn: result.usage?.inputTokens,
    tokensOut: result.usage?.outputTokens,
    toolCallsCount: result.toolCalls?.length || 0,
  });
}

export async function sendDirectMessage(
  provider: DirectProvider,
  apiKey: string,
  model: string,
  input: string | AiMessage[],
  tools?: AiTool[],
  customBaseUrlOrFetch?: string | typeof fetch,
  fetchFn?: typeof fetch,
  signal?: AbortSignal
): Promise<AiResponse> {
  const startedAt = Date.now();
  log.info(`Direct AI call: provider=${provider}, model=${model}`, { provider, model, hasTools: !!(tools && tools.length > 0) });

  const { customBaseUrl, fetchImpl } = resolveFetchArgs(customBaseUrlOrFetch, fetchFn);
  const effectiveFetch = signal ? withSignal(fetchImpl, signal) : fetchImpl;

  const sender = PROVIDER_DISPATCH[provider];
  if (!sender) {
    throw new AiProviderError(400, `Unsupported direct provider: ${provider}`);
  }

  try {
    const result = await sender(apiKey, model, input, tools, customBaseUrl, effectiveFetch);
    logComplete(provider, model, Date.now() - startedAt, result);

    return result;
  } catch (err) {
    const durationMs = Date.now() - startedAt;
    log.error(`Direct AI call failed (${durationMs}ms)`, {
      provider,
      model,
      durationMs,
    }, err);
    throw err;
  }
}
