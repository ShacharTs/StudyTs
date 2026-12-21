/** Translated strings for the Study tab, resolved once in the tab. The child components take these as props, so only this file and the tab read the i18n tables. */
import { useTranslation, EXAM_STUDIO_TEXT } from '@i18n';
import type { TrackingLevel } from '@core/shared/examBank';
import { fill } from './studyModel';

export interface StudyLabels {
  tabSyllabus: string;
  tabStudy: string;
  title: string;
  subtitle: string;
  empty: string;
  emptyTitle: string;
  settings: string;
  sourcesButton: string;
  settingsTitle: string;
  fillLabel: string;
  fillAuto: string;
  segOff: string;
  usingLabel: string;
  usingApp: string;
  usingMcp: string;
  hintApp: string;
  hintMcp: string;
  add: string;
  practice: string;
  practiceNeedsQuestions: string;
  readiness: string;
  weak: string;
  statusFillOff: string;
  statusMcp: string;
  statusNoConnection: string;
  statusUnchecked: string;
  statusFilling: string;
  fillStopNoKey: string;
  fillStopProvider: string;
  fillStopScanned: string;
  fillStopGeneric: string;
  topics: string;
  topicAll: string;
  listsGroup: string;
  topicsGroup: string;
  viewMenu: string;
  viewLabel: string;
  practiseView: string;
  listRedo: string;
  listWrong: string;
  listHard: string;
  listUntried: string;
  search: string;
  filterType: string;
  filterAll: string;
  typeMultipleChoice: string;
  typeOpen: string;
  count: string;
  noMatches: string;
  pickQuestion: string;
  resizeList: string;
  questionList: string;
  noAnswer: string;
  aiNotChecked: string;
  lastCorrect: string;
  lastWrong: string;
  notTried: string;
  tryOne: string;
  tryMany: string;
  flagTip: string;
  editQuestion: string;
  accept: string;
  change: string;
  multiHint: string;
  aiSuggests: string;
  aiWroteIdeal: string;
  aiSuggestHint: string;
  finding: string;
  findingProgress: string;
  aiFailed: string;
  aiFailedHint: string;
  tryAgain: string;
  setAnswer: string;
  noKey: string;
  noKeyHint: string;
  askAi: string;
  why: string;
  idealAnswer: string;
  // B17: the ideal answer and rubric stay hidden until the reader asks for them.
  showAnswer: string;
  hideAnswer: string;
  rubric: string;
  answerTag: string;
  saved: string;
  editorQuestion: string;
  editorPreview: string;
  correctAnswer: string;
  noneYet: string;
  save: string;
  cancel: string;
  errorGeneric: string;
  contentCode: string;
  contentFigure: string;
  sourcesCount: string;
  sourcesTitle: string;
  sourcesEmpty: string;
  sourcesReading: string;
  sourcesWaiting: string;
  sourcesReadyText: string;
  sourcesReadyCount: string;
  sourcesFailed: string;
  sourcesQuestions: string;
  sourcesHide: string;
  sourcesShow: string;
  sourcesReadAgain: string;
  sourcesNoPdf: string;
  sourcesOptions: string;
  sourcesRemove: string;
  sourcesHideTip: string;
  sourcesShowTip: string;
  sourcesReadTip: string;
  sourcesRemoveTip: string;
  sourcesRemoveTitle: string;
  sourcesRemoveText: string;
  sourcesAddTitle: string;
  sourcesDrop: string;
  sourcesDropHint: string;
  sourcesChooseFiles: string;
  sourcesChooseFolder: string;
  sourcesHint: string;
  sourcesSkipped: string;
  sourcesClose: string;
  errorScannedPdf: string;
  errorDuplicate: string;
  errorImportFailed: string;
}

export function useStudyLabels(): StudyLabels {
  const { val } = useTranslation();
  const t = (key: keyof typeof EXAM_STUDIO_TEXT): string => val(EXAM_STUDIO_TEXT[key]);
  return {
    tabSyllabus: t('studyTabSyllabus'),
    tabStudy: t('studyTabStudy'),
    title: t('studyTitle'),
    subtitle: t('studySubtitle'),
    empty: t('studyEmpty'),
    emptyTitle: t('studyEmptyTitle'),
    settings: t('studySettings'),
    sourcesButton: t('studySources'),
    settingsTitle: t('studySettingsTitle'),
    fillLabel: t('studyFillLabel'),
    fillAuto: t('studyFillAuto'),
    segOff: t('studySegOff'),
    usingLabel: t('studyUsingLabel'),
    usingApp: t('studyUsingApp'),
    usingMcp: t('studyUsingMcp'),
    hintApp: t('studyHintApp'),
    hintMcp: t('studyHintMcp'),
    add: t('studyAdd'),
    practice: t('studyPractice'),
    practiceNeedsQuestions: t('studyPracticeNeedsQuestions'),
    readiness: t('studyReadiness'),
    weak: t('studyWeak'),
    statusFillOff: t('studyStatusFillOff'),
    statusMcp: t('studyStatusMcp'),
    statusNoConnection: t('studyStatusNoConnection'),
    statusUnchecked: t('studyStatusUnchecked'),
    statusFilling: t('studyStatusFilling'),
    fillStopNoKey: t('studyFillStoppedNoKey'),
    fillStopProvider: t('studyFillStoppedProvider'),
    fillStopScanned: t('studyFillStoppedScanned'),
    fillStopGeneric: t('studyFillStoppedGeneric'),
    topics: t('studyTopics'),
    topicAll: t('studyTopicAll'),
    listsGroup: t('studyListsGroup'),
    topicsGroup: t('studyTopicsGroup'),
    viewMenu: t('studyViewMenu'),
    viewLabel: t('studyViewLabel'),
    practiseView: t('studyPractiseView'),
    listRedo: t('practiceScopeRedo'),
    listWrong: t('practiceScopeWrong'),
    listHard: t('practiceScopeHard'),
    listUntried: t('practiceScopeUntried'),
    search: t('searchPlaceholder'),
    filterType: t('studyFilterType'),
    filterAll: t('studyFilterAll'),
    typeMultipleChoice: t('typeMultipleChoice'),
    typeOpen: t('typeOpen'),
    count: t('studyCount'),
    noMatches: t('studyNoMatches'),
    pickQuestion: t('studyPickQuestion'),
    resizeList: t('studyResizeList'),
    questionList: t('studyQuestionList'),
    noAnswer: t('studyNoAnswer'),
    aiNotChecked: t('studyAiNotChecked'),
    lastCorrect: t('studyLastCorrect'),
    lastWrong: t('studyLastWrong'),
    notTried: t('studyNotTried'),
    tryOne: t('studyTryOne'),
    tryMany: t('studyTryMany'),
    flagTip: t('studyFlagTip'),
    editQuestion: t('studyEditQuestion'),
    accept: t('studyAccept'),
    change: t('studyChange'),
    multiHint: t('runnerPickAll'),
    aiSuggests: t('studyAiSuggests'),
    aiWroteIdeal: t('studyAiWroteIdeal'),
    aiSuggestHint: t('studyAiSuggestHint'),
    finding: t('studyFinding'),
    findingProgress: t('studyFindingProgress'),
    aiFailed: t('studyAiFailed'),
    aiFailedHint: t('studyAiFailedHint'),
    tryAgain: t('studyTryAgain'),
    setAnswer: t('studySetAnswer'),
    noKey: t('studyNoKey'),
    noKeyHint: t('studyNoKeyHint'),
    askAi: t('studyAskAi'),
    why: t('studyWhy'),
    idealAnswer: t('idealAnswer'),
    showAnswer: t('runShowAnswer'),
    hideAnswer: t('hideAnswer'),
    rubric: t('rubric'),
    answerTag: t('answerTag'),
    saved: t('studySaved'),
    editorQuestion: t('studyEditorQuestion'),
    editorPreview: t('studyEditorPreview'),
    correctAnswer: t('studyCorrectAnswer'),
    noneYet: t('studyNoneYet'),
    save: t('studySave'),
    cancel: t('cancel'),
    errorGeneric: t('errorGeneric'),
    contentCode: t('studyContentCode'),
    contentFigure: t('studyContentFigure'),
    sourcesCount: t('studySourcesCount'),
    sourcesTitle: t('studySourcesTitle'),
    sourcesEmpty: t('studySourcesEmpty'),
    sourcesReading: t('studySourcesReading'),
    sourcesWaiting: t('studySourcesWaiting'),
    sourcesReadyText: t('studySourcesReadyText'),
    sourcesReadyCount: t('studySourcesReadyCount'),
    sourcesFailed: t('studySourcesFailed'),
    sourcesQuestions: t('studySourcesQuestions'),
    sourcesHide: t('studySourcesHide'),
    sourcesShow: t('studySourcesShow'),
    sourcesReadAgain: t('studySourcesReadAgain'),
    sourcesNoPdf: t('studySourcesNoPdf'),
    sourcesOptions: t('studySourcesOptions'),
    sourcesRemove: t('studySourcesRemove'),
    sourcesHideTip: t('studySourcesHideTip'),
    sourcesShowTip: t('studySourcesShowTip'),
    sourcesReadTip: t('studySourcesReadTip'),
    sourcesRemoveTip: t('studySourcesRemoveTip'),
    sourcesRemoveTitle: t('studySourcesRemoveTitle'),
    sourcesRemoveText: t('studySourcesRemoveText'),
    sourcesAddTitle: t('studySourcesAddTitle'),
    sourcesDrop: t('studySourcesDrop'),
    sourcesDropHint: t('studySourcesDropHint'),
    sourcesChooseFiles: t('studySourcesChooseFiles'),
    sourcesChooseFolder: t('studySourcesChooseFolder'),
    sourcesHint: t('studySourcesHint'),
    sourcesSkipped: t('studySourcesSkipped'),
    sourcesClose: t('studySourcesClose'),
    errorScannedPdf: t('errorScannedPdf'),
    errorDuplicate: t('errorDuplicate'),
    errorImportFailed: t('errorImportFailed'),
  };
}

export type StudyTextKey = keyof typeof EXAM_STUDIO_TEXT;
export type StudyText = (key: StudyTextKey, values?: Record<string, string | number>) => string;

// One lookup for the Study screens: a key in the current language, with {name} placeholders filled.
export function useStudyText(): StudyText {
  const { val } = useTranslation();
  return (key, values) => {
    const text = val(EXAM_STUDIO_TEXT[key]);
    return values ? fill(text, values) : text;
  };
}

// The name and description of each tracking level, shared by the overview and the study settings.
export const TRACKING_TEXT: Record<TrackingLevel, { name: StudyTextKey; description: StudyTextKey }> = {
  off: { name: 'trackOff', description: 'trackOffText' },
  marks: { name: 'trackMarks', description: 'trackMarksText' },
  full: { name: 'trackFull', description: 'trackFullText' },
};
