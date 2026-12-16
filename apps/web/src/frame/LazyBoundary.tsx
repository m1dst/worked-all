/**
 * 036 (FR-006, ADR-0039): lazy pages. If a page's chunk fails to load (usually a tab left open
 * across a deploy), show a message and a Reload button instead of a blank screen. Other errors are
 * passed on, never hidden. `reload-once.ts` reloads once by itself first.
 */
import { Component, Suspense, type ErrorInfo, type ReactNode } from 'react';
import { ErrorSummary } from './forms.js';

const CHUNK_ERRORS = [
  /Failed to fetch dynamically imported module/i,
  /error loading dynamically imported module/i,
  /Importing a module script failed/i,
  /Unable to preload CSS/i,
];

/** Whether `e` is a browser's or Vite's "couldn't load this chunk" error. */
export function isChunkLoadError(e: unknown): boolean {
  return e instanceof Error && CHUNK_ERRORS.some((r) => r.test(e.message));
}

interface Props {
  children: ReactNode;
  reload?: () => void;
}

export class LazyBoundary extends Component<Props, { error: unknown }> {
  override state: { error: unknown } = { error: null };

  static getDerivedStateFromError(error: unknown) {
    return { error };
  }

  override componentDidCatch(error: unknown, info: ErrorInfo) {
    if (!isChunkLoadError(error)) console.error(error, info.componentStack);
  }

  override render() {
    const { error } = this.state;
    if (error === null) return this.props.children;
    if (!isChunkLoadError(error)) throw error;
    const reload = this.props.reload ?? (() => window.location.reload());
    return (
      <>
        <ErrorSummary title="This page didn't load" message="It may have been updated. Reload to get the latest version." />
        <p>
          <button type="button" className="btn btn--primary" onClick={reload}>
            Reload
          </button>
        </p>
      </>
    );
  }
}

/** A lazy page: its loading state while the chunk arrives, and LazyBoundary if it can't. */
export function LazyRoute({ fallback, children }: { fallback: ReactNode; children: ReactNode }) {
  return (
    <LazyBoundary>
      <Suspense fallback={fallback}>{children}</Suspense>
    </LazyBoundary>
  );
}
