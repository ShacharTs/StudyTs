/**
 * Main application shell layout.
 * Fully responsive layout:
 * - empty path ('/') -> HomeDashboardLazy (default launch page: Selected Course Syllabus & Weekly Topics)
 * - 'home' (/lobby) -> CourseHubLazy (Select CS Course: Complexity, Algorithms, Automata)
 * - 'course-home' (/:courseId) -> HomeDashboardLazy (Selected Course Syllabus & Weekly Topics)
 * - topicId (/:courseId/:topicId) -> StepPlayer + VisualizationRenderer (Interactive Visualization)
 */

import { lazy, Suspense, useCallback, useEffect, useMemo, useState, type ComponentProps } from 'react';
import { reloadOpenContent, useServerContentChanges } from './hooks/useServerContentChanges';
import styles from './App.module.css';
import { TopBar } from './components/designNext/shell/TopBar';
import { SidebarShell } from './components/designNext/shell/SidebarShell';
import { SidebarRail } from './components/designNext/shell/SidebarRail';
import { buildAppRailItems } from './components/designNext/shell/appRailItems';
import { AppStatusBar } from './components/designNext/shell/AppStatusBar';
import { examsCourseOf } from './components/designNext/shell/examsCourse';
import { useOpenCourseTab } from '@core/courseTabSignal';
import { GuideDialog } from './components/designNext/guide/GuideDialog';
import { GUIDE_TEXT } from './components/designNext/guide/guideText';
import { useReadingMode } from './components/designNext/canvas/readingModeStore';
import { getPanelChoice, toggleInspector, togglePanelChoice, usePanelChoice } from './components/designNext/canvas/rightDockStore';
import { RightDock } from './components/designNext/canvas/RightDock';
import { CommandPalette } from './components/designNext/shell/CommandPalette';
import { openPalette } from './components/designNext/shell/paletteStore';
import { useTheme } from './core/theme/ThemeContext';
import { BUTTONS_TEXT, SETTINGS_TEXT } from './i18n/dictionary';
import { findTopicLocation } from './core/courseDataLoader';
import { ShutdownDialog } from './components/settings/ShutdownDialog';
import { shutdownText } from './components/settings/shutdownText';
import { AppMainContent } from './components/shell/AppMainContent';
import { useAppRouter } from './hooks/useAppRouter';
import { useAppShellState } from './hooks/useAppShellState';
import { useDocumentTitle } from './hooks/useDocumentTitle';
import { useTranslation, COMMON_TEXT } from './i18n';
import { onAiPromptRequest, type AiPromptRequest } from './ai/chat/aiPromptEvent';
import { useCourseRegistry } from './core/courseRegistry/CourseRegistryContext';
import { navigateApp } from './core/appNavigation';

const PatchNotesModalLazy = lazy(() => import('./components/shell/PatchNotesModal').then((m) => ({ default: m.PatchNotesModal })));
const AiSettingsModalLazy = lazy(() => import('./components/ai/AiSettingsModal').then((m) => ({ default: m.AiSettingsModal })));
const DebugOverlayLazy = lazy(() => import('./components/shell/DebugOverlay').then((m) => ({ default: m.DebugOverlay })));
const AppSettingsModalLazy = lazy(() => import('./components/settings/AppSettingsModal').then((m) => ({ default: m.AppSettingsModal })));

type SettingsPageProps = Omit<ComponentProps<typeof AppSettingsModalLazy>, 'isOpen' | 'layout'> & { open: boolean };

// Figma 04 Settings (B): Settings fills the main column instead of opening a dialog.
function SettingsPage({ open, ...props }: SettingsPageProps) {
  if (!open) return null;
  return (
    <div className={styles.settingsPage}>
      <Suspense fallback={null}>
        <AppSettingsModalLazy layout="page" isOpen {...props} />
      </Suspense>
    </div>
  );
}

// The course sidebar steps aside on canvas pages (it becomes a rail flyout) and while Settings is open.
const showCourseSidebar = (railPage: boolean, settingsOpen: boolean) => !railPage && !settingsOpen;

type PageKind = 'dashboard' | 'canvas' | 'content';
// Name of the lesson being opened, from the course list, since its content has not arrived yet.
function titleOfTopic(registry: ReturnType<typeof useCourseRegistry>['registry'], courseId: string, topicId: string, resolve: (value: never) => string): string | undefined {
  const location = findTopicLocation(registry, courseId, topicId);
  const entry = location && registry[courseId]?.catalog[location.weekKey]?.[location.section].find((t) => t.id === topicId);
  return entry ? resolve(entry.title as never) : undefined;
}

type TopicContent = ReturnType<typeof useAppRouter>['topicContent'];
type Registry = ReturnType<typeof useCourseRegistry>['registry'];
type ResolveLocalized = ReturnType<typeof useTranslation>['resolveLocalized'];

/** The hub pages, and a topic with nothing loaded, show the dashboard; a canvas topic gets the canvas chrome. */
// The lecture open in the canvas editor, if any: an outside change reloads it in place instead of the whole page.
function openSceneIdOf(topicContent: TopicContent): string | null {
  return topicContent?.type === 'canvas' ? topicContent.id : null;
}

const DASHBOARD_TOPICS = new Set(['home', 'course-home']);

function pageKindOf(activeTopicId: string, topicContent: TopicContent, isLoading: boolean): PageKind {
  const isDashboardPage = DASHBOARD_TOPICS.has(activeTopicId) || (!topicContent && !isLoading);
  if (isDashboardPage) return 'dashboard';
  return topicContent?.type === 'canvas' ? 'canvas' : 'content';
}

function topBarTitles(registry: Registry, courseId: string, topicContent: TopicContent, resolveLocalized: ResolveLocalized) {
  return {
    courseTitle: registry[courseId] ? resolveLocalized(registry[courseId].title) : undefined,
    topicTitle: topicContent ? resolveLocalized(topicContent.title) : undefined,
  };
}

// The title of the week the open topic belongs to, for the top bar trail.
function weekTitleOf(registry: Registry, courseId: string, topicId: string, resolveLocalized: ResolveLocalized) {
  const location = findTopicLocation(registry, courseId, topicId);
  return location ? resolveLocalized(registry[courseId]?.catalog[location.weekKey]?.title) : undefined;
}

const topicTitleOf = (topicContent: TopicContent, resolveLocalized: ResolveLocalized): string => (topicContent ? resolveLocalized(topicContent.title) : '');

// While Settings is open the top bar shows it as a trail ending in the open section.
const settingsTrailOf = (open: boolean, title: string, section: string) => (open ? { title, section } : undefined);

export function App() {
  const { val, resolveLocalized, direction } = useTranslation();
  const { registry, refreshRegistry } = useCourseRegistry();
  const {
    isSidebarOpen,
    setIsSidebarOpen,
    isPatchNotesOpen,
    setIsPatchNotesOpen,
    isSettingsOpen,
    setIsSettingsOpen,
    settingsTab,
    setSettingsTab,
    sourceEditingEnabled,
    setSourceEditingEnabled,
  } = useAppShellState();

  const {
    activeCourseId,
    setActiveCourseId,
    activeTopicId,
    setActiveTopicId,
    topicContent,
    isLoading,
    hasError,
    errorDetail,
    retryLoad,
  } = useAppRouter();

  const openSceneId = openSceneIdOf(topicContent);
  const reloadAfterExternalChange = useCallback(() => {
    void refreshRegistry();
    reloadOpenContent(openSceneId, retryLoad);
  }, [refreshRegistry, retryLoad, openSceneId]);
  useServerContentChanges(reloadAfterExternalChange);

  useDocumentTitle({ activeCourseId, activeTopicId, topicContent, registry, resolveLocalized });

  const panelChoice = usePanelChoice();
  // The one AI surface is the right dock.
  const openAi = useCallback(() => {
    if (getPanelChoice() !== 'ai') togglePanelChoice('ai');
  }, []);

  // Keep the request until the lazy dock mounts and consumes it.
  const [pendingPrompt, setPendingPrompt] = useState<AiPromptRequest | null>(null);
  useEffect(() => onAiPromptRequest((prompt, file) => {
    setPendingPrompt({ prompt, file });
    openAi();
  }), [openAi]);
  const consumePrompt = useCallback((request: AiPromptRequest) => {
    setPendingPrompt((current) => current === request ? null : current);
  }, []);

  const networkErrText = val(COMMON_TEXT.networkError);
  const loadingText = val(COMMON_TEXT.loading);
  const loadingDetail = titleOfTopic(registry, activeCourseId, activeTopicId, resolveLocalized);
  const tryAgainText = val(COMMON_TEXT.tryAgain);
  const backToHubText = val(COMMON_TEXT.backToHub);
  const canvasErrText = val(COMMON_TEXT.canvasRenderError);

  const page = pageKindOf(activeTopicId, topicContent, isLoading);

  const weekTitle = weekTitleOf(registry, activeCourseId, activeTopicId, resolveLocalized);
  const topBarProps = {
    onToggleSidebar: () => setIsSidebarOpen((prev) => !prev),
    // The Settings button toggles, so the page it opened can always be left the same way.
    onOpenSettings: () => {
      setSettingsTab('appearance');
      setIsSettingsOpen((open) => !open);
    },
    activeCourseId,
    activeTopicId,
    ...topBarTitles(registry, activeCourseId, topicContent, resolveLocalized),
    onNavigateHome: () => { setIsSettingsOpen(false); setActiveTopicId('home'); },
    onNavigateCourse: () => { setIsSettingsOpen(false); setActiveTopicId('course-home'); },
  };

  // Any move to another page leaves Settings, so it can never trap the user.
  useEffect(() => { setIsSettingsOpen(false); }, [activeCourseId, activeTopicId, setIsSettingsOpen]);

  const { mode, setMode } = useTheme();
  // Only actions the app really has; the palette adds none of its own.
  const paletteActions = useMemo(
    () => [
      { id: 'theme', label: val(SETTINGS_TEXT.themeMode), run: () => setMode(mode === 'light' ? 'dark' : 'light') },
      { id: 'settings', label: val(SETTINGS_TEXT.settingsTitle), run: () => { setSettingsTab('appearance'); setIsSettingsOpen(true); } },
      { id: 'ai', label: val(BUTTONS_TEXT.aiAssistant), run: openAi },
      { id: 'patchNotes', label: val(BUTTONS_TEXT.patchNotes), run: () => setIsPatchNotesOpen(true) },
    ],
    [val, mode, setMode, setSettingsTab, setIsSettingsOpen, openAi, setIsPatchNotesOpen],
  );

  const sidebarProps = {
    isSidebarOpen,
    activeCourseId,
    activeTopicId,
    onSelectCourse: (courseId: string) => {
      setActiveCourseId(courseId);
      setActiveTopicId('course-home');
    },
    onSelectTopic: (topicId: string) => setActiveTopicId(topicId),
    hideHubLinks: true,
  };
  // Study for exams of the course in view, else the last one studied, else the first course.
  const openExams = () => {
    const courseId = examsCourseOf(registry, activeCourseId);
    if (courseId) navigateApp(`/${courseId}?tab=study`);
  };
  const examsActive = useOpenCourseTab() === 'study' && activeTopicId === 'course-home';

  // Canvas pages keep their lectures in a flyout from the rail; every other page toggles the docked sidebar.
  const railPage = page === 'canvas';
  const chromeHidden = useReadingMode();
  // The AI body is the right dock's AI panel. Its toggle is the rail icon, so closing goes through the dock store.
  const renderAiPanel = () => (
    <Suspense fallback={null}>
      <AiSettingsModalLazy
        panelOnly
        isOpen
        promptRequest={pendingPrompt}
        onPromptConsumed={consumePrompt}
        onOpenSettings={() => { setSettingsTab('ai'); setIsSettingsOpen(true); }}
        onClose={() => togglePanelChoice('ai')}
        activeCourseId={activeCourseId}
        activeTopicId={activeTopicId}
        topicContent={topicContent}
        isLoading={isLoading}
        onContentChanged={retryLoad}
        sourceEditingEnabled={sourceEditingEnabled}
      />
    </Suspense>
  );
  // Local state like the other dialogs in this file; the Guide has no settings tab to reopen.
  const [guideOpen, setGuideOpen] = useState(false);
  const [shutdownOpen, setShutdownOpen] = useState(false);
  // The open Settings section, for the top bar trail.
  const [settingsSection, setSettingsSection] = useState('');
  const rail = buildAppRailItems({
    railPage,
    labels: {
      guide: val(GUIDE_TEXT.button),
      ai: val(BUTTONS_TEXT.railAi),
      hub: val(BUTTONS_TEXT.railHub),
      exams: val(BUTTONS_TEXT.railExams),
      shutdown: val(BUTTONS_TEXT.railShutdown),
      lectures: val(BUTTONS_TEXT.lectureList),
      // The docked-sidebar toggle is labelled "Lectures", like the canvas flyout.
      sidebar: val(BUTTONS_TEXT.lectureList),
      settings: val(SETTINGS_TEXT.settingsTitle),
      shapes: val(BUTTONS_TEXT.railShapes),
      automata: val(BUTTONS_TEXT.railAutomata),
      uml: val(BUTTONS_TEXT.railUml),
      inspector: val({ key: 'canvasBlocks.toolbar.inspector' }),
    },
    sidebarOpen: isSidebarOpen,
    onToggleSidebar: topBarProps.onToggleSidebar,
    panelChoice,
    onTogglePanel: togglePanelChoice,
    onToggleInspector: toggleInspector,
    renderLectures: (close) => (
      <SidebarShell
        {...sidebarProps}
        isSidebarOpen
        onSelectTopic={(topicId: string) => {
          close();
          sidebarProps.onSelectTopic(topicId);
        }}
      />
    ),
    onOpenSettings: topBarProps.onOpenSettings,
    settingsOpen: isSettingsOpen,
    onOpenGuide: () => setGuideOpen(true),
    onOpenHub: topBarProps.onNavigateHome,
    hubActive: activeTopicId === 'home',
    onOpenExams: openExams,
    examsActive,
    onShutdown: () => setShutdownOpen(true),
  });

  return (
    <div
      className={`app-container ${styles.root}`}
      dir={direction}
    >
      <div className={styles.frame}>
        <SidebarRail items={rail.items} footerItems={rail.footer} hidden={railPage && chromeHidden} />
        <div className={styles.column}>
          <TopBar
            {...topBarProps}
            weekTitle={weekTitle}
            onOpenPalette={openPalette}
            settingsTrail={settingsTrailOf(isSettingsOpen, val(SETTINGS_TEXT.settingsTitle), settingsSection)}
          />
      <div className={styles.body}>
        {showCourseSidebar(railPage, isSettingsOpen) && <SidebarShell {...sidebarProps} />}

        <main className={`${styles.main} ${styles[page]}`}>
          <AppMainContent
            isLoading={isLoading}
            hasError={hasError}
            activeTopicId={activeTopicId}
            activeCourseId={activeCourseId}
            topicContent={topicContent}
            resolvedTopicTitle={topicTitleOf(topicContent, resolveLocalized)}
            networkErrText={networkErrText}
            loadingText={loadingText}
            loadingDetail={loadingDetail}
            loadingSlowText={val(COMMON_TEXT.loadingSlow)}
            loadingStalledText={val(COMMON_TEXT.loadingStalled)}
            errorDetail={errorDetail}
            errorDetailsLabel={val(COMMON_TEXT.errorDetails)}
            tryAgainText={tryAgainText}
            backToHubText={backToHubText}
            canvasErrText={canvasErrText}
            retryLoad={retryLoad}
            setActiveCourseId={setActiveCourseId}
            setActiveTopicId={setActiveTopicId}
            renderAiPanel={renderAiPanel}
          />
          {/* Figma 04 Settings (B): a page over the main column. The page below stays mounted so canvas work is kept. */}
          <SettingsPage
            open={isSettingsOpen}
            onClose={() => setIsSettingsOpen(false)}
            initialTab={settingsTab}
            onSectionChange={setSettingsSection}
            sourceEditingEnabled={sourceEditingEnabled}
            setSourceEditingEnabled={setSourceEditingEnabled}
          />
        </main>

        {/* Canvas pages mount the dock in their viewport row; elsewhere only the AI choice may show (Layers is the canvas default). */}
        {!railPage && panelChoice === 'ai' && <RightDock renderAi={renderAiPanel} />}
      </div>
        {/* The canvas has its own status bar under the page; Settings closing re-reads MCP and AI state. */}
        {!railPage && <AppStatusBar refreshKey={isSettingsOpen} />}
        </div>
      </div>

      <Suspense fallback={null}>
        <PatchNotesModalLazy isOpen={isPatchNotesOpen} onClose={() => setIsPatchNotesOpen(false)} />
      </Suspense>

      <GuideDialog open={guideOpen} onClose={() => setGuideOpen(false)} />
      <ShutdownDialog open={shutdownOpen} onClose={() => setShutdownOpen(false)} text={shutdownText(val)} />

      <CommandPalette
        actions={paletteActions}
        onOpenTopic={(courseId, topicId) => {
          setActiveCourseId(courseId);
          setActiveTopicId(topicId);
        }}
        onOpenCourse={(courseId) => {
          setActiveCourseId(courseId);
          setActiveTopicId('course-home');
        }}
      />

      {import.meta.env.DEV && (
        <Suspense fallback={null}>
          <DebugOverlayLazy />
        </Suspense>
      )}
    </div>
  );
}
