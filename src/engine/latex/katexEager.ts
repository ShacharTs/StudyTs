import katex from 'katex';
import 'katex/dist/katex.min.css';
import { registerKatex } from './katexLoader';

// Imported by code that renders LaTeX synchronously (canvas editor views): it lives in a lazy chunk, so KaTeX stays out of startup.
registerKatex(katex);
