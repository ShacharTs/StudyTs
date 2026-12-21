// Turns a pasted list of questions into drafts. Pure and shared, so the preview in the browser and any later server
// import read text the same way. It never guesses an answer: a key comes only from what the text says.
import type { ExamBankQuestionType } from './examBank';

export type ParseError = 'oneOption' | 'tooMany' | 'badKey' | 'order' | 'shortText' | 'rubricNoAnswer';

export interface ParsedQuestion {
  number: number;
  type: ExamBankQuestionType;
  text: string;
  options: Record<string, string> | null;
  correctAnswer: string | string[] | null;
  explanation: string;
  idealAnswer: string;
  rubricPoints: string[];
  errors: ParseError[];
}

export interface PastedQuestions {
  questions: ParsedQuestion[];
  // Numbers an answer-key block named that no question has.
  unknownKeys: number[];
}

const LETTERS = 'ABCDEF';
const HEBREW = 'אבגדהו';
const MAX_OPTIONS = LETTERS.length;
const MIN_TEXT = 3;

const QUESTION_START = /^(?:(?:Question|שאלה|Q)\s*(\d{1,3})(?!\d)[.:)]?\s*|(\d{1,3})\s*[.:]\s+)(.*)$/i;
const LETTER_OPTION = new RegExp(`^\\(?([A-Ga-g]|[${HEBREW}])\\s*[.)]\\s+(.*)$`);
// A number option needs a closing bracket, which is what tells it apart from the next question number.
const NUMBER_OPTION = /^\(?([1-9])\)\s+(.*)$/;
// A star counts as the key mark only after a space, so a pointer type such as int* stays as written.
const KEY_MARK = /(?:\s\*|\s*\(correct\)|\s*✓)\s*$/i;
const KEY_BLOCK = /^(?:answer key|answers|solutions|תשובות|פתרון)\s*:?\s*$/i;
const KEY_PAIR = new RegExp(`(\\d{1,3})\\s*[.):\\-]\\s*([A-Fa-f]|[${HEBREW}])(?![\\p{L}])`, 'gu');
const ANSWER_LINE = /^(?:model answer|answer|תשובה)\s*:\s*(.*)$/i;
const RUBRIC_LINE = /^(?:rubric|מחוון)\s*:?\s*$/i;
const EXPLANATION_LINE = /^(?:explanation|הסבר)\s*:\s*(.*)$/i;
const RUBRIC_POINT = /^[-•*]\s*(.*?)(?:\s*\(\d+\))?$/;
const KEY_LETTERS = new RegExp(`^(?:[A-Fa-f1-6]|[${HEBREW}])(?:\\s*[,;]\\s*(?:[A-Fa-f1-6]|[${HEBREW}]))*$`);
const INLINE_SPLIT = /\s(?=[A-F]\)\s)/;

interface Option {
  letter: string;
  text: string;
  marked: boolean;
}

type Section = 'text' | 'answer' | 'rubric' | 'explanation';

interface Draft {
  number: number;
  text: string[];
  options: Option[];
  answer: string[];
  rubric: string[];
  explanation: string[];
  section: Section;
  // The number the next item of a numbered list inside this section would have; 0 when no list is open.
  listNext: number;
}

// Hebrew letters and numbers become A to G, so every option has one kind of label. G only exists to report too many.
function letterFor(label: string): string {
  const hebrew = HEBREW.indexOf(label);
  if (hebrew >= 0) return LETTERS[hebrew];
  if (/\d/.test(label)) return 'ABCDEFGHI'[Number(label) - 1];
  return label.toUpperCase();
}

function option(label: string, raw: string): Option {
  return { letter: letterFor(label), text: raw.replace(KEY_MARK, '').trim(), marked: KEY_MARK.test(raw) };
}

// A line that opens a part of the question, with any text on the same line as its first content.
function openSection(draft: Draft, line: string): boolean {
  if (RUBRIC_LINE.test(line)) {
    draft.section = 'rubric';
    return true;
  }
  const opening: ReadonlyArray<[RegExp, 'answer' | 'explanation']> = [[ANSWER_LINE, 'answer'], [EXPLANATION_LINE, 'explanation']];
  for (const [pattern, section] of opening) {
    const found = pattern.exec(line);
    if (!found) continue;
    draft.section = section;
    if (found[1]) draft[section].push(found[1]);
    return true;
  }
  return false;
}

// While still in the question: a labelled line is an option, and an unlabelled one after it continues that option.
function addToQuestion(draft: Draft, line: string): void {
  const found = LETTER_OPTION.exec(line) ?? NUMBER_OPTION.exec(line);
  if (found) {
    draft.options.push(option(found[1], found[2]));
    return;
  }
  const last = draft.options.at(-1);
  if (last) last.text = `${last.text} ${line}`;
  else draft.text.push(line);
}

function addLine(draft: Draft, line: string): void {
  if (openSection(draft, line)) return;
  if (draft.section === 'text') return addToQuestion(draft, line);
  const point = draft.section === 'rubric' ? RUBRIC_POINT.exec(line) : null;
  draft[draft.section].push(point ? point[1] : line);
}

// "A) 4  B) 8  C) 16" on the question line. Three or more labels in order, so a stray "A)" in a sentence is left alone.
function splitInline(draft: Draft): void {
  if (draft.options.length > 0 || draft.text.length === 0) return;
  const parts = draft.text[0].split(INLINE_SPLIT);
  const found = parts.slice(1);
  if (found.length < 3 || found.some((part, index) => part[0] !== LETTERS[index])) return;
  draft.text[0] = parts[0];
  draft.options = found.map((part) => option(part[0], part.slice(2).trim()));
}

// The key comes from an Answer line, else from the marked options, else from the answer-key block.
function keyOf(draft: Draft, answerText: string, keyBlock: string[] | undefined): string[] {
  if (KEY_LETTERS.test(answerText)) return answerText.split(/\s*[,;]\s*/).map(letterFor);
  const marked = draft.options.filter((entry) => entry.marked).map((entry) => entry.letter);
  return marked.length > 0 ? marked : keyBlock ?? [];
}

function choiceErrors(options: Option[], correct: string[]): ParseError[] {
  const errors: ParseError[] = [];
  if (options.length === 1) errors.push('oneOption');
  if (options.length > MAX_OPTIONS) errors.push('tooMany');
  else if (options.some((entry, index) => entry.letter !== LETTERS[index])) errors.push('order');
  if (correct.some((letter) => !options.some((entry) => entry.letter === letter))) errors.push('badKey');
  return errors;
}

type Answers = Pick<ParsedQuestion, 'type' | 'options' | 'correctAnswer' | 'idealAnswer' | 'rubricPoints' | 'errors'>;

function choiceAnswers(draft: Draft, answerText: string, keyBlock: string[] | undefined): Answers {
  const correct = keyOf(draft, answerText, keyBlock);
  return {
    type: 'multipleChoice',
    options: Object.fromEntries(draft.options.map((entry) => [entry.letter, entry.text])),
    correctAnswer: correct.length > 1 ? correct : correct[0] ?? null,
    idealAnswer: '',
    rubricPoints: [],
    errors: choiceErrors(draft.options, correct),
  };
}

function openAnswers(draft: Draft, answerText: string): Answers {
  const errors: ParseError[] = draft.rubric.length > 0 && !answerText ? ['rubricNoAnswer'] : [];
  return { type: 'openEnded', options: null, correctAnswer: null, idealAnswer: answerText, rubricPoints: draft.rubric, errors };
}

function finish(draft: Draft, keyBlock: string[] | undefined): ParsedQuestion {
  splitInline(draft);
  const text = draft.text.join('\n').trim();
  const answerText = draft.answer.join('\n').trim();
  const answers = draft.options.length > 0 ? choiceAnswers(draft, answerText, keyBlock) : openAnswers(draft, answerText);
  const errors: ParseError[] = text.length < MIN_TEXT ? ['shortText', ...answers.errors] : answers.errors;
  return { ...answers, number: draft.number, text, explanation: draft.explanation.join('\n').trim(), errors };
}

function startDraft(start: RegExpExecArray): Draft {
  const first = start[3]?.trim();
  return { number: Number(start[1] ?? start[2]), text: first ? [first] : [], options: [], answer: [], rubric: [], explanation: [], section: 'text', listNext: 0 };
}

interface Reading {
  drafts: Draft[];
  keys: Map<number, string[]>;
  inKeyBlock: boolean;
  // Inside a code fence every line belongs to the question, exactly as written.
  inFence: boolean;
}

// A list opens with 1 directly under its section and runs on without a gap; any other numbered line is a new question.
function isListItem(draft: Draft | undefined, start: RegExpExecArray): boolean {
  if (!draft || draft.section === 'text') return false;
  const number = Number(start[1] ?? start[2]);
  if (number !== 1 && number !== draft.listNext) return false;
  draft.listNext = number + 1;
  return true;
}

function readLine(reading: Reading, raw: string): void {
  const line = raw.trim();
  const current = reading.drafts.at(-1);
  const fence = line.startsWith('```');
  if (current && (reading.inFence || fence)) {
    if (fence) reading.inFence = !reading.inFence;
    current[current.section].push(raw.trimEnd());
  } else if (line) {
    readText(reading, line, current);
  } else if (current) {
    current.listNext = 0;
  }
}

// A line outside any code fence.
function readText(reading: Reading, line: string, current: Draft | undefined): void {
  if (KEY_BLOCK.test(line)) {
    reading.inKeyBlock = true;
  } else if (reading.inKeyBlock) {
    for (const pair of line.matchAll(KEY_PAIR)) reading.keys.set(Number(pair[1]), [letterFor(pair[2])]);
  } else {
    const start = QUESTION_START.exec(line);
    if (start && !isListItem(current, start)) reading.drafts.push(startDraft(start));
    else if (current) addLine(current, line);
  }
}

export function parseQuestions(source: string): PastedQuestions {
  const reading: Reading = { drafts: [], keys: new Map(), inKeyBlock: false, inFence: false };
  for (const raw of source.split(/\r?\n/)) readLine(reading, raw);
  const { drafts, keys } = reading;
  return {
    questions: drafts.map((draft) => finish(draft, keys.get(draft.number))),
    unknownKeys: [...keys.keys()].filter((number) => !drafts.some((draft) => draft.number === number)),
  };
}
