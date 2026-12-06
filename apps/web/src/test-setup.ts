/** jsdom set-up for the site's component tests: clean the DOM and storage between tests. */
import { cleanup, configure } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

// 024: jsdom can't drive CodeMirror; the rules editor is a textarea in component tests.
vi.mock('./editor/CodeEditor.js', async () => await import('./editor/test-editor.js'));

// findBy*/waitFor wait up to 5 s, not 1 s: the upload preview runs the real rules engine, which is
// slower while the Worker suites run alongside in `npm test` (the tests timed out under that load).
configure({ asyncUtilTimeout: 5000 });

afterEach(() => {
  cleanup();
  try {
    window.localStorage.clear();
    window.sessionStorage.clear();
  } catch {
    /* storage unavailable */
  }
});
