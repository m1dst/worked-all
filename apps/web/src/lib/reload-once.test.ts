/**
 * 036 (FR-006, data-model.md "Reload-once marker"): after a deploy, an old tab asks for chunk files
 * that are gone. The page reloads once to pick up the new version; a second failure soon after
 * doesn't loop, and leaves the error to the page's boundary.
 */
import { describe, expect, it, vi } from 'vitest';
import { installReloadOnce, RELOAD_KEY, RELOAD_WINDOW_MS } from './reload-once.js';

function setup(start = 1_000_000) {
  const target = new EventTarget();
  const reload = vi.fn();
  const store = new Map<string, string>();
  const storage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  };
  let t = start;
  const now = () => t;
  const uninstall = installReloadOnce({ target, reload, storage, now });
  const fail = () => {
    const e = new Event('vite:preloadError', { cancelable: true });
    target.dispatchEvent(e);
    return e;
  };
  return { reload, store, fail, uninstall, advance: (ms: number) => (t += ms) };
}

describe('installReloadOnce', () => {
  it('reloads on a failed chunk and records when', () => {
    const s = setup();
    const e = s.fail();
    expect(s.reload).toHaveBeenCalledTimes(1);
    expect(s.store.get(RELOAD_KEY)).toBe('1000000');
    // The error still reaches the page (its boundary shows a message until the reload lands).
    expect(e.defaultPrevented).toBe(false);
  });

  it("doesn't reload again within the window", () => {
    const s = setup();
    s.fail();
    s.advance(RELOAD_WINDOW_MS - 1);
    s.fail();
    expect(s.reload).toHaveBeenCalledTimes(1);
  });

  it('reloads again once the window has passed', () => {
    const s = setup();
    s.fail();
    s.advance(RELOAD_WINDOW_MS);
    s.fail();
    expect(s.reload).toHaveBeenCalledTimes(2);
  });

  it('a stored value that is not a time counts as no earlier reload', () => {
    const s = setup();
    s.store.set(RELOAD_KEY, 'nonsense');
    s.fail();
    expect(s.reload).toHaveBeenCalledTimes(1);
  });

  it('stops listening when uninstalled', () => {
    const s = setup();
    s.uninstall();
    s.fail();
    expect(s.reload).not.toHaveBeenCalled();
  });
});
