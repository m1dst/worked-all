/**
 * 036 (FR-006, ADR-0039): after a deploy, a tab still on the old version asks for chunk files that
 * no longer exist. Vite reports that as `vite:preloadError`; the page then reloads once to pick up
 * the new version. The error isn't cancelled, so the page's LazyBoundary shows "This page didn't
 * load" until the reload lands. A second failure within a minute doesn't reload again (no loop),
 * and the boundary's message and Reload button stay.
 */
export const RELOAD_KEY = 'wa.reloadedForUpdate';
export const RELOAD_WINDOW_MS = 60_000;

interface Options {
  target?: EventTarget;
  reload?: () => void;
  storage?: Pick<Storage, 'getItem' | 'setItem'>;
  now?: () => number;
}

/** Listens for failed chunk loads; returns a function that stops listening. */
export function installReloadOnce({
  target = window,
  reload = () => window.location.reload(),
  storage = window.sessionStorage,
  now = () => Date.now(),
}: Options = {}): () => void {
  const onError = () => {
    const last = Number(storage.getItem(RELOAD_KEY));
    if (Number.isFinite(last) && last > 0 && now() - last < RELOAD_WINDOW_MS) return;
    storage.setItem(RELOAD_KEY, String(now()));
    reload();
  };
  target.addEventListener('vite:preloadError', onError);
  return () => target.removeEventListener('vite:preloadError', onError);
}
