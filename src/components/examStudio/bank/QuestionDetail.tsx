/** The opened question: rendered text and figures, options with the key marked, and one state box for the answer: no key, AI working, AI suggestion, or AI failed. */
import { useState } from 'react';
import { Check, Eye, EyeOff, Pencil } from 'lucide-react';
import { Button, KbdBadge } from '@components/designNext/ui';
import { QuestionContent } from '../shared/QuestionContent';
import { fill, isAiUnchecked, isAnswered, type StudyItem } from '../shared/studyModel';
import type { AnswerFillState } from './answerFill';
import type { StudyLabels } from '../shared/studyLabels';
import css from '../StudyTab.module.css';

export interface QuestionDetailProps {
  labels: StudyLabels;
  item: StudyItem;
  saved: boolean;
  // The fill run for the whole course; a question shows "Finding the answer" while a run is going and it has no answer yet.
  fill: AnswerFillState;
  // True when the last AI attempt on this question gave an unusable reply.
  failed: boolean;
  // False when no AI connection is set up, so the card does not offer a button that cannot work.
  canAsk: boolean;
  onAccept: () => void;
  onEdit: () => void;
  onAsk: () => void;
  // The study view shows this suggestion as a banner above the question, so the card leaves its own box out.
  hideAiBox?: boolean;
  // Set where the question text is already on screen, so it is not printed twice.
  hideText?: boolean;
  // Set where the options are already on screen as buttons.
  hideOptions?: boolean;
  // Optional notification when the local reveal toggle changes.
  onRevealChange?: (revealed: boolean) => void;
}

// A multiple-choice key is one letter or a list of letters; either way the option is marked.
function isKey(correct: string | string[] | null, letter: string): boolean {
  if (correct === null) return false;
  return Array.isArray(correct) ? correct.includes(letter) : correct === letter;
}

function keyCount(correct: string | string[] | null): number {
  if (correct === null) return 0;
  return Array.isArray(correct) ? correct.length : 1;
}

// The question's figures, with its text unless the caller already shows it.
function AboveAnswer({ question, hideText, labels }: { question: StudyItem['question']; hideText?: boolean; labels: { code: string; figure: string } }) {
  return <QuestionContent text={hideText ? '' : question.text} figures={question.figures} labels={labels} />;
}

// The options, with the key marked only after the user explicitly reveals the answer.
function KeyedOptions({ question, reveal, labels, contentLabels }: { question: StudyItem['question']; reveal: boolean; labels: StudyLabels; contentLabels: { code: string; figure: string } }) {
  if (question.type !== 'multipleChoice' || !question.options) return null;
  return (
    <>
      {Array.isArray(question.correctAnswer) && <p className={css.hint}>{fill(labels.multiHint, { count: keyCount(question.correctAnswer) })}</p>}
      <div className={css.options}>
        {Object.entries(question.options).map(([letter, text], position) => {
          const key = reveal && isKey(question.correctAnswer, letter);
          // Figma OptionRow: the key number, the text, and a tick on the answer once revealed.
          return (
            <div key={letter} className={`${css.option} ${key ? css.optionKey : ''}`}>
              <KbdBadge>{position + 1}</KbdBadge>
              <QuestionContent text={text} inline labels={contentLabels} />
              {key ? <span className={css.optionBadge}><Check aria-hidden="true" /><span className={css.srOnly}>{labels.answerTag}</span></span> : <span />}
            </div>
          );
        })}
      </div>
    </>
  );
}

type ContentLabels = { code: string; figure: string };

// Why the key is right, once there is a key.
function Explanation({ question, labels, contentLabels }: { question: StudyItem['question']; labels: StudyLabels; contentLabels: ContentLabels }) {
  if (!isAnswered(question) || !question.explanation) return null;
  return (
    <div className={css.sub}>
      <h4 className={css.subHeading}>{labels.why}</h4>
      <QuestionContent text={question.explanation} labels={contentLabels} />
    </div>
  );
}

// An open question's ideal answer and its rubric, hidden until asked for so the reader can try first (B17). The parent
// keys this on the question, so moving to another question hides it again.
function OpenSolution({ question, labels, contentLabels, onRevealChange }: { question: StudyItem['question']; labels: StudyLabels; contentLabels: ContentLabels; onRevealChange?: (shown: boolean) => void }) {
  const [shown, setShown] = useState(false);
  if (question.type !== 'openEnded' || !question.solution) return null;
  const toggleShown = () => {
    const next = !shown;
    setShown(next);
    onRevealChange?.(next);
  };
  const toggle = <Button variant="secondary" size="sm" icon={shown ? EyeOff : Eye} aria-expanded={shown} onClick={toggleShown}>{shown ? labels.hideAnswer : labels.showAnswer}</Button>;
  if (!shown) return <div className={css.reveal}>{toggle}</div>;
  return (
    <div className={css.sub}>
      <div className={css.reveal}>{toggle}</div>
      <h4 className={css.subHeading}>{labels.idealAnswer}</h4>
      <QuestionContent text={question.solution.idealAnswer} labels={contentLabels} />
      <h4 className={css.subHeading}>{labels.rubric}</h4>
      <ul>
        {question.solution.rubricPoints.map((point) => (
          <li key={point}>
            <QuestionContent text={point} inline labels={contentLabels} />
          </li>
        ))}
      </ul>
      <QuestionContent text="" figures={question.answerFigures} labels={contentLabels} />
    </div>
  );
}

// An AI answer nobody has checked yet: accept it or change it.
function AiSuggestionBox({ question, labels, onAccept, onEdit }: { question: StudyItem['question']; labels: StudyLabels; onAccept: () => void; onEdit: () => void }) {
  const suggestion = Array.isArray(question.correctAnswer) ? question.correctAnswer.join(', ') : question.correctAnswer;
  return (
    <div className={`${css.box} ${css.boxAi}`}>
      <span>
        <strong>
          {question.type === 'multipleChoice' ? fill(labels.aiSuggests, { answer: suggestion ?? '' }) : labels.aiWroteIdeal}
        </strong>{' '}
        <span className={css.hint}>{labels.aiSuggestHint}</span>
      </span>
      <Button size="sm" onClick={onAccept}>{labels.accept}</Button>
      <Button size="sm" onClick={onEdit}>{labels.change}</Button>
    </div>
  );
}

interface MissingKeyProps {
  labels: StudyLabels;
  fillState: AnswerFillState;
  failed: boolean;
  canAsk: boolean;
  onAsk: () => void;
  onEdit: () => void;
}

// A question without a key: the AI is finding it, the AI failed, or nobody asked yet.
// A question that already failed keeps its failure state even while a run is going on the others.
function MissingKey({ labels, fillState, failed, canAsk, onAsk, onEdit }: MissingKeyProps) {
  if (!failed && fillState.kind === 'running') {
    return (
      <div className={`${css.box} ${css.boxWarn}`}>
        <span>
          <strong>{labels.finding}</strong>{' '}
          <span className={css.hint}>{fill(labels.findingProgress, { done: fillState.done, total: fillState.total })}</span>
        </span>
      </div>
    );
  }
  return (
    <div className={`${css.box} ${css.boxWarn}`}>
      <span>
        <strong>{failed ? labels.aiFailed : labels.noKey}</strong> <span className={css.hint}>{failed ? labels.aiFailedHint : labels.noKeyHint}</span>
      </span>
      {canAsk && <Button size="sm" onClick={onAsk}>{failed ? labels.tryAgain : labels.askAi}</Button>}
      <Button size="sm" onClick={onEdit}>{labels.setAnswer}</Button>
    </div>
  );
}

export function QuestionDetail({ labels, item, saved, fill: fillState, failed, canAsk, onAccept, onEdit, onAsk, hideAiBox, hideText, hideOptions, onRevealChange }: QuestionDetailProps) {
  const { question } = item;
  const contentLabels = { code: labels.contentCode, figure: labels.contentFigure };
  const [shownForId, setShownForId] = useState<string | null>(null);
  const mcShown = shownForId === question.id;
  const canRevealChoice = !hideOptions && question.type === 'multipleChoice' && isAnswered(question);
  const choiceRevealed = Boolean(hideOptions) || mcShown;
  const showFigures = question.type === 'multipleChoice' ? choiceRevealed : !question.solution;

  const toggleChoice = () => {
    const next = !mcShown;
    setShownForId(next ? question.id : null);
    onRevealChange?.(next);
  };

  return (
    <div className={css.detail}>
      <AboveAnswer question={question} hideText={hideText} labels={contentLabels} />
      {!hideOptions && <KeyedOptions question={question} reveal={choiceRevealed} labels={labels} contentLabels={contentLabels} />}
      {canRevealChoice && (
        <div className={css.reveal}>
          <Button variant="secondary" size="sm" icon={mcShown ? EyeOff : Eye} aria-expanded={mcShown} onClick={toggleChoice}>
            {mcShown ? labels.hideAnswer : labels.showAnswer}
          </Button>
        </div>
      )}
      {choiceRevealed && <Explanation question={question} labels={labels} contentLabels={contentLabels} />}
      <OpenSolution key={question.id} question={question} labels={labels} contentLabels={contentLabels} onRevealChange={onRevealChange} />
      {showFigures && <QuestionContent text="" figures={question.answerFigures} labels={contentLabels} />}
      {isAiUnchecked(question) && !hideAiBox && <AiSuggestionBox question={question} labels={labels} onAccept={onAccept} onEdit={onEdit} />}
      {!isAnswered(question) && <MissingKey labels={labels} fillState={fillState} failed={failed} canAsk={canAsk} onAsk={onAsk} onEdit={onEdit} />}
      <div className={css.foot}>
        <Button size="sm" icon={Pencil} onClick={onEdit}>{labels.editQuestion}</Button>
        <span className={css.prov}>{item.bankFilename}</span>
        {saved && <span className={css.saved}>{labels.saved}</span>}
      </div>
    </div>
  );
}
