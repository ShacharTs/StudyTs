// Moves between the app's own pages (Lobby, courses, topics, Studio) without reloading the window, so nothing flashes
// white and the course registry stays loaded. The root (AppRoutes) and the app router both follow popstate.
export function navigateApp(url: string, win: Window = window): void {
  const target = new URL(url, win.location.href);
  if (target.origin !== win.location.origin || target.pathname.startsWith('/api/')) {
    win.location.assign(url);
    return;
  }
  const next = `${target.pathname}${target.search}${target.hash}`;
  if (next !== `${win.location.pathname}${win.location.search}${win.location.hash}`) win.history.pushState(null, '', next);
  win.dispatchEvent(new PopStateEvent('popstate'));
}
