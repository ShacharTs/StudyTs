import { API_VERSIONS } from '../apiVersions.js';
import { AiProviderError, type AiResponse, type AiMessage, type AiTool, type AiToolCall } from '../aiProviderContracts.js';
import { parseToolArguments, trimTrailingSlashes } from './providerCommon.js';

type AnthropicMessage = { role: 'user' | 'assistant'; content: unknown };
interface AnthropicBlock {
  type: string;
  text?: string;
  id?: string;
  name?: string;
  input?: unknown;
}

const toolUseBlock = (tc: AiToolCall) => ({
  type: 'tool_use',
  id: tc.id,
  name: tc.function.name,
  input: parseToolArguments(tc.function.arguments),
});

// A tool result goes back to Anthropic as a user turn.
function toolResultMessage(msg: AiMessage): AnthropicMessage {
  return {
    role: 'user',
    content: [{ type: 'tool_result', tool_use_id: msg.tool_call_id || 'unknown_tool_call', content: msg.content || '' }],
  };
}

// An assistant turn with tool calls is text (if any) followed by tool_use blocks.
function assistantToolMessage(msg: AiMessage, toolCalls: NonNullable<AiMessage['tool_calls']>): AnthropicMessage {
  const text: unknown[] = msg.content ? [{ type: 'text', text: msg.content }] : [];
  return { role: 'assistant', content: [...text, ...toolCalls.map(toolUseBlock)] };
}

function toAnthropicMessage(msg: AiMessage): AnthropicMessage {
  if (msg.role === 'tool') return toolResultMessage(msg);
  if (msg.role === 'assistant' && msg.tool_calls && msg.tool_calls.length > 0) return assistantToolMessage(msg, msg.tool_calls);
  return { role: msg.role === 'assistant' ? 'assistant' : 'user', content: msg.content || '' };
}

function toConversation(input: string | AiMessage[]): { system?: string; messages: AnthropicMessage[] } {
  if (typeof input === 'string') return { messages: [{ role: 'user', content: input }] };
  let system: string | undefined;
  const messages: AnthropicMessage[] = [];
  for (const msg of input) {
    if (msg.role === 'system') system = msg.content || '';
    else messages.push(toAnthropicMessage(msg));
  }
  return { system, messages };
}

function buildRequestBody(model: string, input: string | AiMessage[], tools?: AiTool[]): Record<string, unknown> {
  const { system, messages } = toConversation(input);
  const body: Record<string, unknown> = { model, messages, max_tokens: 8192 };
  if (system) body.system = system;
  if (tools && tools.length > 0) {
    body.tools = tools.map((t) => ({
      name: t.function.name,
      description: t.function.description,
      input_schema: t.function.parameters,
    }));
    body.temperature = 0.2;
  }
  return body;
}

function messagesEndpoint(baseUrl: string): string {
  const base = trimTrailingSlashes(baseUrl);
  return base.endsWith('/messages') ? base : `${base}/messages`;
}

function toToolCalls(blocks: AnthropicBlock[]): AiResponse['toolCalls'] {
  const toolUse = blocks.filter((c) => c.type === 'tool_use');
  if (toolUse.length === 0) return undefined;
  return toolUse.map((b) => ({
    id: b.id as string,
    type: 'function' as const,
    function: { name: b.name as string, arguments: JSON.stringify(b.input) },
  }));
}

function toUsage(usage?: { input_tokens?: number; output_tokens?: number }): AiResponse['usage'] {
  return { inputTokens: usage?.input_tokens ?? 0, outputTokens: usage?.output_tokens ?? 0 };
}

function toAiResponse(data: { content?: AnthropicBlock[]; usage?: { input_tokens?: number; output_tokens?: number } }): AiResponse {
  const blocks = data?.content ?? [];
  return {
    text: blocks.find((c) => c.type === 'text')?.text ?? '',
    toolCalls: toToolCalls(blocks),
    usage: toUsage(data?.usage),
  };
}

function errorText(data: { error?: { message?: string }; message?: string } | undefined): string {
  return data?.error?.message ?? data?.message ?? 'Unknown error';
}

export async function sendAnthropicMessage(
  apiKey: string,
  model: string,
  input: string | AiMessage[],
  tools?: AiTool[],
  baseUrl: string = 'https://api.anthropic.com/v1',
  fetchFn: typeof fetch = fetch
): Promise<AiResponse> {
  const response = await fetchFn(messagesEndpoint(baseUrl), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      [API_VERSIONS.anthropic.headerName]: API_VERSIONS.anthropic.version,
    },
    body: JSON.stringify(buildRequestBody(model, input, tools)),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new AiProviderError(response.status, errorText(data));
  }
  return toAiResponse(data);
}
