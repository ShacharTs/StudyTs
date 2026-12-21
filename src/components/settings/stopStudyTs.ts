// Stops the app: the desktop shell quits itself; in a browser the server is asked to stop.
import { apiJson } from '@core/apiClient';

async function stopServer(): Promise<void> {
  await apiJson('/api/system/shutdown', { method: 'POST', headers: { 'x-studyts-shutdown': 'confirm' } }, {
    failure: (res) => `Shutdown refused (${res.status})`,
  });
}

// Rejects when the server refuses the shutdown.
export async function stopStudyTs(): Promise<void> {
  const quit = window.studytsDesktop?.quit;
  if (quit) return void quit();
  await stopServer();
}
