import { AiProviderError, type AiResponse, type AiMessage, type AiTool, type AiToolCall } from '../aiProviderContracts.js';
import { trimTrailingSlashes } from './providerCommon.js';

function chatEndpoint(baseUrl: string): string {
  const base = trimTrailingSlashes(baseUrl);
  return base.endsWith('/chat/completions') ? base : `${base}/chat/completions`;
}

interface OpenAiCompletion {
  choices?: { message?: AiMessage & { tool_calls?: AiToolCall[] } }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

function toolCallsOf(message: { tool_calls?: AiToolCall[] } | undefined): AiToolCall[] | undefined {
  const calls = message?.tool_calls;
  return Array.isArray(calls) && calls.length > 0 ? calls : undefined;
}

function messageOf(data: OpenAiCompletion | undefined) {
  return data?.choices?.[0]?.message;
}

function textOf(message: { content?: unknown } | undefined): string {
  return (message?.content ?? '') as string;
}

function tokenCount(value: number | undefined): number {
  return value ?? 0;
}

function usageOf(data: OpenAiCompletion | undefined): AiResponse['usage'] {
  const usage = data?.usage;
  return { inputTokens: tokenCount(usage?.prompt_tokens), outputTokens: tokenCount(usage?.completion_tokens) };
}

function errorMessageOf(data: { error?: { message?: string }; message?: string } | undefined): string {
  return data?.error?.message ?? data?.message ?? 'Unknown error';
}

function toAiResponse(data: OpenAiCompletion): AiResponse {
  const message = messageOf(data);
  return {
    text: textOf(message),
    toolCalls: toolCallsOf(message),
    rawMessage: message,
    usage: usageOf(data),
  };
}

function requestBodyOf(model: string, input: string | AiMessage[], tools?: AiTool[]): Record<string, unknown> {
  const messages: AiMessage[] = typeof input === 'string' ? [{ role: 'user', content: input }] : input;
  const requestBody: Record<string, unknown> = { model, messages };
  if (tools && tools.length > 0) {
    requestBody.tools = tools;
    requestBody.temperature = 0.2;
  }
  return requestBody;
}

export async function sendOpenAICompatibleMessage(
  baseUrl: string,
  apiKey: string,
  model: string,
  input: string | AiMessage[],
  tools?: AiTool[],
  fetchFn: typeof fetch = fetch
): Promise<AiResponse> {
  const response = await fetchFn(chatEndpoint(baseUrl), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(requestBodyOf(model, input, tools)),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new AiProviderError(response.status, errorMessageOf(data));
  }
  return toAiResponse(data);
}
