/** The shape the add screens send, and the checks they share. No React. */
import type { ExamBankSolution, ExamDifficulty, ExamBankQuestionType, ExamFigure } from '@core/shared/examBank';
import type { ParsedQuestion } from '@core/shared/questionParser';

export interface TypedQuestion {
  type: ExamBankQuestionType;
  text: string;
  options?: Record<string, string>;
  correctAnswer?: string | string[];
  solution?: ExamBankSolution;
  explanation?: string;
  marks?: { difficulty: ExamDifficulty };
  figures?: ExamFigure[];
  answerFigures?: ExamFigure[];
}

// Only the sides that have pictures are sent.
export function withPictures(figures: ExamFigure[], answerFigures: ExamFigure[]): Pick<TypedQuestion, 'figures' | 'answerFigures'> {
  return { ...(figures.length > 0 ? { figures } : {}), ...(answerFigures.length > 0 ? { answerFigures } : {}) };
}

// Capitals, punctuation and spacing do not make a new question. Letters of every script are kept.
export function sameQuestionKey(text: string): string {
  return text.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, '').replace(/\s+/g, ' ').trim();
}

export function fromParsed(question: ParsedQuestion): TypedQuestion {
  if (question.type === 'multipleChoice') {
    return {
      type: question.type,
      text: question.text,
      options: question.options ?? {},
      ...(question.correctAnswer !== null ? { correctAnswer: question.correctAnswer } : {}),
      explanation: question.explanation,
    };
  }
  return {
    type: question.type,
    text: question.text,
    ...(question.idealAnswer ? { solution: { idealAnswer: question.idealAnswer, rubricPoints: question.rubricPoints } } : {}),
  };
}
