import type { ReactNode } from 'react';
import { BookMarked, BookOpen, GraduationCap, LayoutDashboard, Power, Settings } from 'lucide-react';
import { buildCanvasRailItems } from '../canvas/canvasRailItems';
import { isInspectorChoice, type RightChoice, type RightPanelId } from '../canvas/rightDockStore';
import type { RailEntry } from './SidebarRail';
import { AiRailIcon } from './AiRailIcon';

export interface AppRailInput {
  /** Canvas pages: the lectures icon opens a flyout and the palette groups are added. */
  railPage: boolean;
  labels: { ai: string; hub: string; exams: string; shutdown: string; lectures: string; sidebar: string; guide: string; settings: string; shapes: string; automata: string; uml: string; inspector: string };
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  panelChoice: RightChoice;
  onTogglePanel: (id: RightPanelId) => void;
  onToggleInspector: () => void;
  renderLectures: (close: () => void) => ReactNode;
  onOpenSettings: () => void;
  /** Settings is a page in the main column (Figma B), so its rail entry shows as the current page while open. */
  settingsOpen?: boolean;
  onOpenGuide: () => void;
  /** Course hub page, and whether it is the page showing. */
  onOpenHub: () => void;
  hubActive?: boolean;
  /** Study for exams of the current (or last) course, and whether that tab is the one showing. */
  onOpenExams: () => void;
  examsActive?: boolean;
  onShutdown: () => void;
}

// A page entry shows as current while its page is open, except while Settings covers it.
const isCurrent = (active: boolean | undefined, settingsOpen: boolean | undefined): boolean => (active ?? false) && !settingsOpen;

/** Top-to-bottom rail for the app shell: AI, lectures (or sidebar toggle), page groups, and settings pinned at the bottom. */
export function buildAppRailItems(input: AppRailInput): { items: RailEntry[]; footer: RailEntry[] } {
  const { labels } = input;
  // Toggles the AI panel in the right dock, like Layers and Pages; the left sidebar state is not touched.
  const ai: RailEntry = { kind: 'button', key: 'ai', label: labels.ai, icon: <AiRailIcon />, pressed: input.panelChoice === 'ai', onClick: () => input.onTogglePanel('ai') };
  const hub: RailEntry = { kind: 'button', key: 'hub', label: labels.hub, icon: <LayoutDashboard size={15} aria-hidden="true" />, pressed: isCurrent(input.hubActive, input.settingsOpen), onClick: input.onOpenHub };
  const exams: RailEntry = { kind: 'button', key: 'exams', label: labels.exams, icon: <GraduationCap size={15} aria-hidden="true" />, pressed: isCurrent(input.examsActive, input.settingsOpen), onClick: input.onOpenExams };
  // Same icon on every page so the rail looks identical; only what a click does changes (flyout on canvas, sidebar toggle elsewhere).
  const lectureIcon = <BookOpen size={15} aria-hidden="true" />;
  const lectures: RailEntry = input.railPage
    ? { kind: 'button', key: 'lectures', label: labels.lectures, icon: lectureIcon, pressed: false, shortcut: 'b', flyout: input.renderLectures }
    // Settings hides the course sidebar, so only Settings shows as current while it is open (Figma 04).
    : { kind: 'button', key: 'lectures', label: labels.sidebar, icon: lectureIcon, pressed: input.sidebarOpen && !input.settingsOpen, shortcut: 'b', onClick: input.onToggleSidebar };
  const pageItems = input.railPage
    ? buildCanvasRailItems({
        shapes: labels.shapes,
        automata: labels.automata,
        uml: labels.uml,
        inspector: labels.inspector,
        inspectorOpen: isInspectorChoice(input.panelChoice),
        onToggleInspector: input.onToggleInspector,
      })
    : [];
  const settings: RailEntry = { kind: 'button', key: 'settings', label: labels.settings, icon: <Settings size={15} aria-hidden="true" />, pressed: input.settingsOpen ?? false, onClick: input.onOpenSettings };
  const shutdown: RailEntry = { kind: 'button', key: 'shutdown', label: labels.shutdown, icon: <Power size={15} aria-hidden="true" />, pressed: false, onClick: input.onShutdown };
  // Guide sits directly above Settings in the pinned footer.
  const guide: RailEntry = { kind: 'button', key: 'guide', label: labels.guide, icon: <BookMarked size={15} aria-hidden="true" />, pressed: false, onClick: input.onOpenGuide };
  // Guide explains the canvas tools, so it only appears on canvas pages.
  return {
    // Fixed order on every page (AI, Lobby, Lectures, Exams, then page tools) so no icon moves when switching views.
    items: [ai, hub, lectures, exams, ...pageItems],
    footer: [...(input.railPage ? [guide] : []), shutdown, settings],
  };
}
