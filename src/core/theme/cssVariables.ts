import type { CSSProperties } from 'react';

// Dynamic values reach a CSS module through custom properties; the module's rules decide what they style.
export const cssVariables = (vars: Record<`--${string}`, string | number | undefined>): CSSProperties => vars as CSSProperties;
