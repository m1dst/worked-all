/**
 * 036 (FR-006, constitution IX): a lazy page whose chunk fails to load shows a message and a Reload
 * button instead of a blank screen. Any other error is not hidden.
 */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LazyBoundary, LazyRoute, isChunkLoadError } from './LazyBoundary.js';

function Throws({ error }: { error: Error }): never {
  throw error;
}

afterEach(() => vi.restoreAllMocks());

describe('isChunkLoadError', () => {
  it.each([
    'Failed to fetch dynamically imported module: https://x/assets/Playground-abc.js',
    'error loading dynamically imported module: https://x/assets/a.js',
    'Importing a module script failed.',
    'Unable to preload CSS for /assets/a.css',
  ])('knows %s', (m) => expect(isChunkLoadError(new TypeError(m))).toBe(true));

  it('ignores other errors', () => {
    expect(isChunkLoadError(new Error('Cannot read properties of undefined'))).toBe(false);
    expect(isChunkLoadError('not an error')).toBe(false);
  });
});

describe('LazyBoundary', () => {
  it('shows the message and a Reload button for a chunk that failed to load', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const reload = vi.fn();
    render(
      <LazyBoundary reload={reload}>
        <Throws error={new TypeError('Failed to fetch dynamically imported module: /assets/Playground-abc.js')} />
      </LazyBoundary>,
    );
    const alert = screen.getByRole('alert');
    expect(screen.getByRole('heading', { name: "This page didn't load" })).toBeTruthy();
    expect(alert.textContent).toContain('It may have been updated. Reload to get the latest version.');
    const button = screen.getByRole('button', { name: 'Reload' });
    // The summary takes focus (as every error summary does); the button is next.
    expect(document.activeElement).toBe(alert);
    await userEvent.tab();
    expect(document.activeElement).toBe(button);
    await userEvent.keyboard('{Enter}');
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('passes any other error on', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() =>
      render(
        <LazyBoundary reload={() => {}}>
          <Throws error={new Error('a real bug')} />
        </LazyBoundary>,
      ),
    ).toThrow('a real bug');
  });

  it('renders its children when nothing fails', () => {
    render(
      <LazyRoute fallback={<p role="status">Loading…</p>}>
        <p>The page</p>
      </LazyRoute>,
    );
    expect(screen.getByText('The page')).toBeTruthy();
  });
});
