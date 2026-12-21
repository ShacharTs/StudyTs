import React, { lazy, Suspense } from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App.tsx';
import { LanguageProvider } from './i18n/index.ts';
import { ThemeProvider } from './core/theme/ThemeProvider';
import { CourseRegistryProvider } from './core/courseRegistry/CourseRegistryProvider';
import { installGlobalErrorReporting } from './core/clientErrorReporter';
import { enableLogForwarding } from './core/logger';
import { installScreenScale } from './core/theme/screenScale';
import { loadRuntimeLocales } from './i18n/loadRuntimeLocales';
import { removeLegacyDesignKey } from './core/shared/legacyCleanup';
import './index.css';

function isLogsRoute(pathname: string, search: string = ''): boolean {
  const cleanPath = pathname.replace(/^\/+|\/+$/g, '');
  if (cleanPath === 'logs' || cleanPath.startsWith('logs/')) return true;
  const params = new URLSearchParams(search);
  return params.get('popout') === 'logs';
}

installGlobalErrorReporting();
enableLogForwarding();
installScreenScale();

await loadRuntimeLocales();

const LogsPopoutPage = lazy(() =>
  import('./components/settings/LogViewer').then((module) => ({ default: module.LogsPopoutPage })),
);

if (/^\/(step-player|visual-steps)(\/|$)/.test(window.location.pathname)) window.history.replaceState(null, '', '/');
const logsRoute = isLogsRoute(window.location.pathname, window.location.search);
// The old global Exam Studio page is gone; its bookmark lands in the lobby, where each course has its Study tab.
if (window.location.pathname.replace(/\/+$/, '') === '/exam-studio') window.location.replace('/');

// Older builds stored a design choice; only one design exists now, so drop the stale key.
removeLegacyDesignKey();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {logsRoute ? (
      <ThemeProvider>
        <LanguageProvider>
          <Suspense fallback={null}>
            <LogsPopoutPage />
          </Suspense>
        </LanguageProvider>
      </ThemeProvider>
    ) : (
      <CourseRegistryProvider>
        <ThemeProvider>
          <LanguageProvider>
            <App />
          </LanguageProvider>
        </ThemeProvider>
      </CourseRegistryProvider>
    )}
  </React.StrictMode>
);
