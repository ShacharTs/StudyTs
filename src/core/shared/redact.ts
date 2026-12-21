// Keeps secrets out of logs and diagnostics: sensitive keys by name, and secret-looking text inside any string.

const SENSITIVE_KEY_RE = /apikey|api_key|authorization|token|secret|password|passphrase|bearer|cookie|credential|private_?key/i;

// Secret-looking text inside free text (error messages, stacks, URLs). Each pattern keeps its prefix so the reader
// still sees what kind of value was there.
const SECRET_TEXT: { re: RegExp; keep: string }[] = [
  { re: /\bsk-ant-[\w-]{8,}/g, keep: 'sk-ant-' },
  { re: /\bsk-(?:proj-)?[\w-]{16,}/g, keep: 'sk-' },
  { re: /\bAIza[\w-]{30,}/g, keep: 'AIza' },
  { re: /\bgh[pousr]_[A-Za-z0-9]{20,}/g, keep: 'gh_' },
  { re: /\bxox[abpr]-[\w-]{10,}/g, keep: 'xox-' },
  { re: /\b(Bearer|Basic)\s+[\w.~+/=-]{8,}/gi, keep: '$1 ' },
];
// key=value / key: value / "key":"value" pairs whose key looks sensitive (query strings, env dumps, JSON text).
const SECRET_PAIR = /(["']?)\b([\w-]*(?:api[_-]?key|apikey|token|secret|password|passphrase|authorization)[\w-]*)\1(\s*[=:]\s*)(["']?)([^\s"'&,;}]{4,})\4/gi;

export const REDACTED = '[REDACTED]';

// The text with secret-looking values replaced by [REDACTED].
export function redactText(text: string): string {
  let out = text;
  for (const { re, keep } of SECRET_TEXT) out = out.replace(re, `${keep}${REDACTED}`);
  return out.replace(SECRET_PAIR, (_m, q, key, sep, vq) => `${q}${key}${q}${sep}${vq}${REDACTED}${vq}`);
}

// A copy of the value with sensitive keys replaced by [REDACTED] and secrets inside strings masked.
export function redact(value: unknown): unknown {
  if (typeof value === 'string') return redactText(value);
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(redact);
  const result: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    result[k] = SENSITIVE_KEY_RE.test(k) ? REDACTED : redact(v);
  }
  return result;
}
