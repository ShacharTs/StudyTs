import { PROVIDER_KEYS, PROVIDER_ENDPOINTS, type DirectProvider } from '@core/shared/aiProviders';
export type { DirectProvider } from '@core/shared/aiProviders';
import { FALLBACK_MODELS } from '@core/shared/aiModelFallbacks';

// Model lists come from FALLBACK_MODELS (the server uses the same list when a live listing fails), so they are written once.

export interface DirectProviderConfig {
  id: DirectProvider;
  name: string;
  baseUrl: string;
  keyPrefix?: string;
  placeholder: string;
  models: Array<{ id: string; label: string }>;
  supportsCustomUrl?: boolean;
}

export const DIRECT_PROVIDERS: DirectProviderConfig[] = [
  {
    id: PROVIDER_KEYS.ANTHROPIC,
    name: 'Anthropic (Claude)',
    baseUrl: PROVIDER_ENDPOINTS[PROVIDER_KEYS.ANTHROPIC],
    keyPrefix: 'sk-ant-',
    placeholder: 'sk-ant-...',
    models: FALLBACK_MODELS[PROVIDER_KEYS.ANTHROPIC],
  },
  {
    id: PROVIDER_KEYS.OPENAI,
    name: 'OpenAI',
    baseUrl: PROVIDER_ENDPOINTS[PROVIDER_KEYS.OPENAI],
    keyPrefix: 'sk-',
    placeholder: 'sk-...',
    models: FALLBACK_MODELS[PROVIDER_KEYS.OPENAI],
  },
  {
    id: PROVIDER_KEYS.DEEPSEEK,
    name: 'DeepSeek',
    baseUrl: PROVIDER_ENDPOINTS[PROVIDER_KEYS.DEEPSEEK],
    keyPrefix: 'sk-',
    placeholder: 'sk-...',
    models: FALLBACK_MODELS[PROVIDER_KEYS.DEEPSEEK],
  },
  {
    id: PROVIDER_KEYS.GEMINI,
    name: 'Google Gemini',
    baseUrl: PROVIDER_ENDPOINTS[PROVIDER_KEYS.GEMINI],
    placeholder: 'AIzaSy...',
    models: FALLBACK_MODELS[PROVIDER_KEYS.GEMINI],
  },
  {
    id: PROVIDER_KEYS.XAI,
    name: 'xAI (Grok)',
    baseUrl: PROVIDER_ENDPOINTS[PROVIDER_KEYS.XAI],
    keyPrefix: 'xai-',
    placeholder: 'xai-...',
    models: FALLBACK_MODELS[PROVIDER_KEYS.XAI],
  },
  {
    id: PROVIDER_KEYS.MISTRAL,
    name: 'Mistral',
    baseUrl: PROVIDER_ENDPOINTS[PROVIDER_KEYS.MISTRAL],
    placeholder: 'API key...',
    models: FALLBACK_MODELS[PROVIDER_KEYS.MISTRAL],
  },
  {
    id: PROVIDER_KEYS.GROQ,
    name: 'Groq',
    baseUrl: PROVIDER_ENDPOINTS[PROVIDER_KEYS.GROQ],
    keyPrefix: 'gsk_',
    placeholder: 'gsk_...',
    models: FALLBACK_MODELS[PROVIDER_KEYS.GROQ],
  },
  {
    id: PROVIDER_KEYS.COHERE,
    name: 'Cohere',
    baseUrl: PROVIDER_ENDPOINTS[PROVIDER_KEYS.COHERE],
    placeholder: 'API key...',
    models: FALLBACK_MODELS[PROVIDER_KEYS.COHERE],
  },
  {
    id: PROVIDER_KEYS.META,
    name: 'Meta (Llama API)',
    baseUrl: PROVIDER_ENDPOINTS[PROVIDER_KEYS.META],
    placeholder: 'API key...',
    models: FALLBACK_MODELS[PROVIDER_KEYS.META],
  },
  {
    id: PROVIDER_KEYS.PERPLEXITY,
    name: 'Perplexity',
    baseUrl: PROVIDER_ENDPOINTS[PROVIDER_KEYS.PERPLEXITY],
    keyPrefix: 'pplx-',
    placeholder: 'pplx-...',
    models: FALLBACK_MODELS[PROVIDER_KEYS.PERPLEXITY],
  },
];
