// Present only when the web app runs inside the Electron installer (see electron/preload.cjs).
interface DesktopUpdateState {
  phase: 'idle' | 'checking' | 'available' | 'none' | 'downloading' | 'ready' | 'error';
  currentVersion: string;
  canAutoInstall: boolean;
  version?: string;
  notes?: string;
  percent?: number;
  message?: string;
  // The latest release has no installer files yet (no latest.yml).
  noInstaller?: boolean;
}

interface StudytsDesktop {
  copyText?: (text: string) => Promise<void>;
  isDesktop: true;
  platform: string;
  // Missing in desktop builds made before the Shut down button; the web path then answers that it cannot.
  quit?: () => Promise<unknown>;
  openExternal?: (url: string) => Promise<void>;
  // Missing in desktop builds made before Restore from backup; the page then asks the user to reopen StudyTs.
  relaunch?: () => Promise<unknown>;
  update: {
    getState: () => Promise<DesktopUpdateState>;
    check: () => Promise<DesktopUpdateState>;
    download: () => Promise<DesktopUpdateState>;
    installAndRestart: () => Promise<void>;
    openReleasePage: () => Promise<void>;
    onState: (callback: (state: DesktopUpdateState) => void) => () => void;
  };
  mcp: {
    openFolder: () => Promise<{ success: boolean; error?: string }>;
    // Missing in desktop builds made before the manual setup guide; the panel then falls back to a download.
    saveConfig?: (fileName: string, text: string) => Promise<{ success: boolean; canceled?: boolean; path?: string; error?: string }>;
  };
  // Prints the page to a PDF and shows it in a preview window; the browser uses its own print dialog instead.
  // Page zoom of the window (missing in desktop builds made before UI scale used it; the web path then uses CSS zoom).
  zoom?: {
    get: () => number;
    set: (factor: number) => void;
  };
  pdf: {
    preview: (title: string) => Promise<{ ok: boolean; error?: string }>;
  };
}

interface Window {
  studytsDesktop?: StudytsDesktop;
}

declare namespace React {
  namespace JSX {
    interface IntrinsicElements {
      webview: React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> & {
        src?: string;
        partition?: string;
        webpreferences?: string;
      };
    }
  }
}
