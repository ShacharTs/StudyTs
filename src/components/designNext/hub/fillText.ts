/** Replaces {name} placeholders in a translated string. */
export const fillText = (template: string, values: Record<string, string | number>): string =>
  Object.entries(values).reduce((text, [key, value]) => text.split(`{${key}}`).join(String(value)), template);

/** Two-digit counter the design uses for counts and positions: 3 → "03". */
export const twoDigits = (n: number): string => String(n).padStart(2, '0');
