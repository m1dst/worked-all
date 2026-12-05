/** 022 T014: the rules reference page renders the generated model and vocabulary. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App.js';
import { CONFIG } from '../test-api.js';

const pub = (f: string) => readFileSync(resolve(process.cwd(), 'apps/web/public', f), 'utf8');
const MODEL = JSON.parse(pub('schema/reference@1.json')) as { sections: { id: string; title: string }[] };
const VOCAB = pub('schema/registry@1.json');

beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    cb(0);
    return 0;
  });
  window.scrollTo = () => {};
  window.history.replaceState(null, '', '/rules-reference');
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input), 'https://wa.test');
      const json = (body: unknown) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } });
      if (url.pathname === '/schema/reference@1.json') return json(pub('schema/reference@1.json'));
      if (url.pathname === '/schema/registry@1.json') return json(VOCAB);
      if (url.pathname === '/api/v1/config') return json(CONFIG);
      if (url.pathname === '/api/v1/auth/me') return json({ authenticated: false, principal: null });
      return new Response('{}', { status: 404 });
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

describe('the rules reference page', () => {
  it('has one h1, a section per part of a contest file, settings tables, examples and the vocabulary', async () => {
    render(<App />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Rules reference' })).toBeTruthy();
    for (const s of MODEL.sections) expect(await screen.findByRole('heading', { level: 2, name: s.title })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'Vocabulary' })).toBeTruthy();
    const period = screen.getByRole('table', { name: 'Dates (period): settings' });
    expect(within(period).getByRole('columnheader', { name: 'Meaning' })).toBeTruthy();
    expect(within(period).getByText('period.start')).toBeTruthy();
    expect(screen.getByText('Example from the monthly-2028 preset')).toBeTruthy();
    const ops = screen.getByRole('table', { name: 'Operators' });
    expect(within(ops).getByText('inList')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'llms.txt' }).getAttribute('href')).toBe('/llms.txt');
  });
});
