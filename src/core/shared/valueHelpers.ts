// Small value helpers shared by the client and the server, so each one has a single copy.

// The message of a thrown value: an Error's message, anything else as text.
export const errorMessage = (error: unknown): string => (error instanceof Error ? error.message : String(error));

// A plain object (not null, not an array), narrowed to a string-keyed record.
export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

// A plain string as-is, else its localized text through the caller's resolver (usually `val` from useTranslation).
export const textOf = (value: unknown, resolve: (value?: unknown) => string): string =>
  typeof value === 'string' ? value : resolve(value);
