// One client-side way to call the StudyTs /api routes: parse the JSON body, and turn a failed response into an Error.

// A failed /api response. `status` is the HTTP status and `body` the parsed reply (null when it was not JSON).
// `requestId` is the server's id for the request: the same id is on its entries in Settings → Logs.
export class ApiError extends Error {
  readonly status: number;
  readonly body: unknown;
  readonly requestId?: string;

  constructor(status: number, message: string, body: unknown, requestId?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.body = body;
    this.requestId = requestId;
  }
}

// The server's request id of a reply: the X-Request-Id header, else the `requestId` of an error body.
export function requestIdOf(res: Response, body: unknown): string | undefined {
  const header = typeof res.headers?.get === 'function' ? res.headers.get('X-Request-Id') : null;
  if (header) return header;
  const fromBody = typeof body === 'object' && body !== null ? (body as { requestId?: unknown }).requestId : undefined;
  return typeof fromBody === 'string' ? fromBody : undefined;
}

// The parsed JSON body, or null when it is empty or not JSON (a proxy page, crash output).
export async function readJsonBody(res: Response): Promise<unknown> {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

// The server's own `error` text, when the body carries one.
export function serverErrorOf(body: unknown): string | undefined {
  if (typeof body !== 'object' || body === null) return undefined;
  const error = (body as { error?: unknown }).error;
  return typeof error === 'string' ? error : undefined;
}

// "<action> failed (<status>): <server error or status text>", plus the server's validation problems when it lists any.
export function describeApiFailure(res: Response, body: unknown, action: string): string {
  const problems = typeof body === 'object' && body !== null ? (body as { problems?: unknown }).problems : undefined;
  const detail = Array.isArray(problems) && problems.length > 0 ? ` — ${problems.join('; ')}` : '';
  return `${action} failed (${res.status}): ${serverErrorOf(body) ?? res.statusText}${detail}`;
}

export interface ApiJsonOptions {
  // The message of a failed response. Default: the server's `error`, else "Request failed (<status>)".
  failure?: (res: Response, body: unknown) => string;
  // The message when the server cannot be reached at all; without it the browser's own error is rethrown.
  unreachable?: string;
}

const defaultFailure = (res: Response, body: unknown): string => serverErrorOf(body) ?? `Request failed (${res.status})`;

// Fetches an /api route and returns its parsed JSON body. A non-2xx response throws an ApiError.
export async function apiJson<T>(url: string, init?: RequestInit, options: ApiJsonOptions = {}): Promise<T> {
  let res: Response;
  try {
    res = await (init === undefined ? fetch(url) : fetch(url, init));
  } catch (error) {
    if (options.unreachable === undefined) throw error;
    throw new Error(options.unreachable, { cause: error });
  }
  const body = await readJsonBody(res);
  if (!res.ok) throw new ApiError(res.status, (options.failure ?? defaultFailure)(res, body), body, requestIdOf(res, body));
  return body as T;
}

// The init for a JSON POST/PUT: method, JSON content type and the stringified body.
export function jsonInit(method: 'POST' | 'PUT' | 'DELETE', body: unknown): RequestInit {
  return { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
}
