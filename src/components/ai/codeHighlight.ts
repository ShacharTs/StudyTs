// Small regex tokenizer for code previews. It is not a parser: it colours keywords,
// strings, comments and numbers and leaves everything else plain.

type CodeTokenKind = 'plain' | 'keyword' | 'string' | 'comment' | 'number';

export interface CodeToken {
  kind: CodeTokenKind;
  text: string;
}

interface LanguageRules {
  keywords: Set<string>;
  lineComment: string;
  blockComment: boolean;
  quotes: string;
  caseInsensitive?: boolean;
}

const C_KEYWORDS = `auto break case char const continue default do double else enum extern float for goto if
  inline int long register restrict return short signed sizeof static struct switch typedef union unsigned
  void volatile while bool true false NULL`;

const CPP_KEYWORDS = `${C_KEYWORDS} class namespace template typename public private protected virtual override
  new delete this try catch throw using constexpr nullptr operator friend explicit mutable noexcept`;

const JAVA_KEYWORDS = `abstract assert boolean break byte case catch char class const continue default do double
  else enum extends final finally float for goto if implements import instanceof int interface long native new
  package private protected public return short static strictfp super switch synchronized this throw throws
  transient try void volatile while true false null var record yield`;

const PYTHON_KEYWORDS = `and as assert async await break class continue def del elif else except False finally
  for from global if import in is lambda None nonlocal not or pass raise return True try while with yield self`;

const JS_KEYWORDS = `break case catch class const continue debugger default delete do else enum export extends
  false finally for function if import in instanceof let new null return super switch this throw true try
  typeof var void while with yield async await of type interface implements readonly as from undefined`;

const SQL_KEYWORDS = `select from where insert into values update set delete create table alter drop join left
  right inner outer on group by order having limit offset and or not null is as distinct union all primary key
  foreign references index view with case when then else end like in exists between default`;

const RULES: Record<string, LanguageRules> = {
  c: { keywords: new Set(C_KEYWORDS.split(/\s+/)), lineComment: '//', blockComment: true, quotes: '"\'' },
  cpp: { keywords: new Set(CPP_KEYWORDS.split(/\s+/)), lineComment: '//', blockComment: true, quotes: '"\'' },
  java: { keywords: new Set(JAVA_KEYWORDS.split(/\s+/)), lineComment: '//', blockComment: true, quotes: '"\'' },
  python: { keywords: new Set(PYTHON_KEYWORDS.split(/\s+/)), lineComment: '#', blockComment: false, quotes: '"\'' },
  js: { keywords: new Set(JS_KEYWORDS.split(/\s+/)), lineComment: '//', blockComment: true, quotes: '"\'`' },
  sql: {
    keywords: new Set(SQL_KEYWORDS.split(/\s+/)),
    lineComment: '--',
    blockComment: true,
    quotes: '\'"',
    caseInsensitive: true,
  },
};

const LANGUAGE_ALIASES: Record<string, string> = {
  c: 'c',
  h: 'c',
  cpp: 'cpp',
  'c++': 'cpp',
  cc: 'cpp',
  java: 'java',
  python: 'python',
  py: 'python',
  js: 'js',
  javascript: 'js',
  jsx: 'js',
  ts: 'js',
  typescript: 'js',
  tsx: 'js',
  sql: 'sql',
};

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&');

// Strings stop at the end of the line so one unclosed quote cannot colour the rest of a block.
function buildPattern(rules: LanguageRules): RegExp {
  const parts: string[] = [];
  const lineComment = escapeRegExp(rules.lineComment);
  parts.push(`${lineComment}[^\\n]*`);
  if (rules.blockComment) parts.push('/\\*[\\s\\S]*?(?:\\*/|$)');
  for (const quote of rules.quotes) {
    const q = escapeRegExp(quote);
    parts.push(`${q}(?:\\\\.|[^${q}\\\\\\n])*${q}?`);
  }
  parts.push('\\b(?:0[xX][\\da-fA-F]+|\\d+(?:\\.\\d+)?)\\b');
  parts.push('[A-Za-z_]\\w*');
  return new RegExp(parts.join('|'), 'g');
}

// Keyword sets are stored lowercase so SQL can match case-insensitively with one lookup.
const isComment = (match: string, rules: LanguageRules) => match.startsWith(rules.lineComment) || match.startsWith('/*');

function classify(match: string, rules: LanguageRules): CodeTokenKind {
  if (isComment(match, rules)) return 'comment';
  if (rules.quotes.includes(match[0])) return 'string';
  if (/^\d|^0[xX]/.test(match)) return 'number';
  const word = rules.caseInsensitive ? match.toLowerCase() : match;
  return rules.keywords.has(word) ? 'keyword' : 'plain';
}

function rulesFor(language: string): LanguageRules | undefined {
  const key = LANGUAGE_ALIASES[language.trim().toLowerCase()];
  return key ? RULES[key] : undefined;
}

export function highlightCode(code: string, language: string): CodeToken[] {
  const rules = rulesFor(language);
  if (!rules) return [{ kind: 'plain', text: code }];

  const pattern = buildPattern(rules);
  const tokens: CodeToken[] = [];
  let cursor = 0;

  for (const match of code.matchAll(pattern)) {
    const start = match.index ?? 0;
    if (start > cursor) tokens.push({ kind: 'plain', text: code.slice(cursor, start) });
    const text = match[0];
    tokens.push({ kind: classify(text, rules), text });
    cursor = start + text.length;
  }
  if (cursor < code.length) tokens.push({ kind: 'plain', text: code.slice(cursor) });
  return tokens;
}
