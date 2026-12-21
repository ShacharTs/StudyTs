// Question files for the student to keep or edit elsewhere, in the columns and shape the file import reads
// (spec F5 and F6). Content only: study history stays in the bank. Pure: no imports from server/ or components/.
import type { ExamBankQuestion, ExamBankQuestionType } from './examBank';

const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];
const CHOICE_COLUMNS = ['type', 'question', 'option_a', 'option_b', 'option_c', 'option_d', 'option_e', 'option_f', 'correct', 'explanation', 'topic', 'difficulty', 'points'];
const OPEN_COLUMNS = ['type', 'question', 'model_answer', 'rubric', 'points', 'topic', 'difficulty'];

// A spreadsheet runs a cell that starts like this as a formula; a leading apostrophe makes it plain text.
const FORMULA_START = /^[=+\-@\t\r]/;

function cell(value: string): string {
  const safe = FORMULA_START.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

// "superHard" has no value in the spec's list; it is written as it is rather than lowered to "hard".
const difficultyOf = (question: ExamBankQuestion): string => question.marks?.difficulty ?? '';

// A bank may hold any number of options; one with more than the columns would lose some, so it is left to JSON.
export const fitsCsv = (question: ExamBankQuestion): boolean => Object.keys(question.options ?? {}).length <= OPTION_LETTERS.length;

// The data has no points yet, so that column stays empty and the import reads it as the default.
function choiceRow(question: ExamBankQuestion): string[] {
  // The file fills its columns from A without gaps, so each key letter becomes the letter of its column.
  const letters = Object.keys(question.options ?? {}).sort();
  const options = OPTION_LETTERS.map((_, at) => question.options?.[letters[at]] ?? '');
  const correct = question.correctAnswer === null ? '' : [question.correctAnswer].flat().map((letter) => OPTION_LETTERS[letters.indexOf(letter)]).join(';');
  return ['mcq', question.text, ...options, correct, question.explanation, question.topic, difficultyOf(question), ''];
}

function openRow(question: ExamBankQuestion): string[] {
  // A semicolon separates rubric points in the file, so one inside a point would split it in two.
  const rubric = (question.solution?.rubricPoints ?? []).map((point) => point.replaceAll(';', ',')).join('; ');
  return ['open', question.text, question.solution?.idealAnswer ?? '', rubric, '', question.topic, difficultyOf(question)];
}

// One type per file, since the two have different columns. The byte order mark makes Excel read the file as UTF-8.
export function toQuestionsCsv(questions: ExamBankQuestion[], type: ExamBankQuestionType): string {
  const [columns, row] = type === 'multipleChoice' ? [CHOICE_COLUMNS, choiceRow] as const : [OPEN_COLUMNS, openRow] as const;
  const table = [columns, ...questions.filter((question) => question.type === type && fitsCsv(question)).map(row)];
  return `\uFEFF${table.map((cells) => cells.map(cell).join(',')).join('\r\n')}\r\n`;
}

function jsonQuestion(question: ExamBankQuestion): Record<string, unknown> {
  const { type, text, options, correctAnswer, solution, explanation, topic, figures, answerFigures } = question;
  const difficulty = question.marks?.difficulty;
  return {
    type,
    text,
    ...(type === 'multipleChoice' ? { options, correctAnswer } : { solution }),
    explanation,
    topic,
    ...(difficulty ? { difficulty } : {}),
    // Pictures are links into this computer's data folder; the files themselves are not part of the export.
    ...(figures?.length ? { figures } : {}),
    ...(answerFigures?.length ? { answerFigures } : {}),
  };
}

export function toQuestionsJson(questions: ExamBankQuestion[]): string {
  return `${JSON.stringify({ questions: questions.map(jsonQuestion) }, null, 2)}\n`;
}
