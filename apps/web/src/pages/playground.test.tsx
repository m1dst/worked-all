/**
 * 010 T016, T020, T022, T024, T027, T028: the rules playground page, with a fake API and the
 * in-thread scoring (no Web Worker in jsdom).
 */
import { compileCountryTable, parseCountryFile } from '@sdarc/radio-kit/dxcc';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import cty from '../../../../contests/presets/__fixtures__/_shared/cty-test.dat?raw';
import waeExpected from '../../../../contests/presets/__fixtures__/wae-2027/expected.json';
import wae2027 from '../../../../contests/presets/wae-2027.json';
import { App } from '../App.js';
import { resetRefDataCache } from '../playground/refdata.js';
import { CONFIG, fakeApi, PRINCIPAL, type Route } from '../test-api.js';

const table = compileCountryTable(parseCountryFile(cty, { source: 'cty-test.dat' }));
const VERSION = 'VER20270101';
const TIMEOUT = { timeout: 8000 };
// Scoring runs in this thread in jsdom: allow it time.
vi.setConfig({ testTimeout: 30_000 });

function api(over: Record<string, Route> = {}, signedIn = false) {
  return fakeApi({
    'GET /config': () => ({ json: CONFIG }),
    'GET /auth/me': () => ({ json: signedIn ? { authenticated: true, principal: PRINCIPAL } : { authenticated: false, principal: null } }),
    'GET /playground': () => ({
      json: {
        local: false,
        country: { version: VERSION },
        lists: [
          { name: 'members', version: 'members@3' },
          { name: 'invited', version: 'invited@1' },
        ],
        contests: [{ id: 'club-2027', title: 'Club Challenge 2027', status: 'open' }],
      },
    }),
    [`GET /refdata/country/${VERSION}`]: () => ({ json: { version: VERSION, table } }),
    'GET /contests/club-2027/document': () => ({
      json: { id: 'club-2027', title: 'Club Challenge 2027', status: 'open', rules: { ...wae2027, id: 'club-2027', title: 'Club Challenge 2027' } },
    }),
    ...over,
  });
}

async function open(path = '/playground') {
  window.history.replaceState(null, '', path);
  render(<App />);
  await screen.findByRole('heading', { level: 1, name: 'Rules playground' }, TIMEOUT);
}

const editor = () => screen.getByLabelText('Rules document (JSON)') as HTMLTextAreaElement;
const status = () => document.getElementById('playground-status')!;

async function startFromPreset(title = 'Worked All Europe 2027') {
  const select = screen.getByLabelText('Start from');
  const option = within(select).getByRole('option', { name: title }) as HTMLOptionElement;
  fireEvent.change(select, { target: { value: option.value } });
  await waitFor(() => expect(editor().value).toContain('"schema"'), TIMEOUT);
  await waitFor(() => expect(status().textContent).toMatch(/✓\s*Valid/), TIMEOUT);
}

function setText(text: string) {
  fireEvent.change(editor(), { target: { value: text } });
}

beforeEach(() => {
  resetRefDataCache();
  try {
    localStorage.clear();
  } catch {
    /* none */
  }
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('the draft (US1)', () => {
  it('loads lazily in the frame; a preset is valid and shows its rules page', async () => {
    api();
    await open();
    expect(document.title).toMatch(/^Rules playground/);
    await startFromPreset();
    await screen.findByRole('heading', { level: 2, name: /Who can enter/i }, TIMEOUT);
    expect(status().getAttribute('aria-live')).toBe('polite');
    expect(screen.getByText(/Started from the preset Worked All Europe 2027/)).toBeTruthy();
  });

  it('an error is listed with its line; its button selects the place in the document; the rules page is marked out of date', async () => {
    api();
    await open();
    await startFromPreset();
    const doc = JSON.parse(editor().value) as typeof wae2027;
    const broken = JSON.stringify({ ...doc, awards: [{ ...(doc.awards as object[])[0], leaderboard: 'nope' }] }, null, 2);
    setText(broken);
    await waitFor(() => expect(status().textContent).toMatch(/✗\s*1 error/), TIMEOUT);
    const issue = screen.getByRole('button', { name: /Error · Line \d+ · \/awards\/0\/leaderboard/ });
    await userEvent.click(issue);
    const t = editor();
    expect(document.activeElement).toBe(t);
    expect(t.value.slice(t.selectionStart, t.selectionEnd)).toBe('"nope"');
    expect(screen.getByText('This is the last valid version; the document now has errors.')).toBeTruthy();
  });

  it('reports text that is not JSON with its line and column; refuses newer schemas and huge documents', async () => {
    api();
    await open();
    setText('{\n  "a": 1\n  "b": 2\n}');
    await waitFor(() => expect(status().textContent).toMatch(/Not JSON: line 3, column \d+/), TIMEOUT);
    setText(JSON.stringify({ schema: 'worked-all/contest@2' }));
    await waitFor(() => expect(status().textContent).toMatch(/needs a newer Worked All/), TIMEOUT);
    setText(`{"x":"${'a'.repeat(300 * 1024)}"}`);
    await waitFor(() => expect(status().textContent).toMatch(/larger than 256 KB/), TIMEOUT);
  });

  it('never executes a document: HTML in its prose is shown as text (FR-019)', async () => {
    api();
    await open();
    await startFromPreset();
    const doc = JSON.parse(editor().value) as { text?: Record<string, unknown> };
    setText(JSON.stringify({ ...doc, tagline: '<img src=x onerror=alert(1)><script>alert(2)</script>' }, null, 2));
    await screen.findByText('<img src=x onerror=alert(1)><script>alert(2)</script>', undefined, TIMEOUT);
    expect(document.querySelector('.rules img, .rules script')).toBeNull();
  });

  it('the playground code holds no eval, new Function or dangerouslySetInnerHTML (FR-019)', () => {
    const sources = import.meta.glob(['../playground/*.{ts,tsx}', './Playground.tsx', '!../playground/*.test.ts'], {
      eager: true,
      query: '?raw',
      import: 'default',
    }) as Record<string, string>;
    expect(Object.keys(sources).length).toBeGreaterThan(10);
    for (const [file, src] of Object.entries(sources)) expect(src, file).not.toMatch(/\beval\s*\(|new Function\b|dangerouslySetInnerHTML/);
  });

  it('replacing a changed draft asks first; Tab inserts two spaces; Escape then Tab leaves', async () => {
    api();
    await open();
    await startFromPreset();
    setText(`${editor().value}\n`);
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const select = screen.getByLabelText('Start from');
    fireEvent.change(select, { target: { value: 'blank' } });
    expect(confirm).toHaveBeenCalledWith('Replace the draft you have changed?');
    expect(editor().value).toContain('"schema"');
    const t = editor();
    t.focus();
    t.setSelectionRange(0, 0);
    fireEvent.keyDown(t, { key: 'Tab' });
    expect(t.value.startsWith('  ')).toBe(true);
    fireEvent.keyDown(t, { key: 'Escape' });
    const tab = fireEvent.keyDown(t, { key: 'Tab' });
    expect(tab).toBe(true); // not prevented: focus moves on
  });

  it('starts from a contest on this site', async () => {
    api();
    await open();
    await screen.findByRole('option', { name: 'Club Challenge 2027' }, TIMEOUT);
    const select = screen.getByLabelText('Start from');
    fireEvent.change(select, { target: { value: 'contest:club-2027' } });
    await waitFor(() => expect(editor().value).toContain('"club-2027"'), TIMEOUT);
    expect(screen.getByText(/Started from the contest Club Challenge 2027/)).toBeTruthy();
  });
});

describe('logs and results (US2, US6)', () => {
  it('sample logs score to the golden standings; versions are shown; an entrant’s details and an explanation', async () => {
    api();
    await open();
    await startFromPreset();
    await userEvent.click(screen.getByRole('button', { name: 'Add sample logs' }));
    await screen.findAllByText('Sample: G0TST', { exact: false }, TIMEOUT);
    const results = await screen.findByRole('heading', { name: 'Results' }, TIMEOUT);
    const section = results.closest('section')!;
    expect(within(section).getByText(/Scored with country file .* and lists .*members@none\+typed/)).toBeTruthy();
    const table = within(section).getByRole('table', { name: /Overall: standings/ });
    const rows = within(table)
      .getAllByRole('row')
      .slice(1)
      .map((r) =>
        within(r)
          .getAllByRole('cell')
          .slice(0, 3)
          .map((c) => c.textContent),
      );
    const overall = waeExpected as unknown as { standings: Record<string, [string, number][]>; boards: Record<string, Record<string, { total: number }>> };
    expect(rows).toEqual(overall.standings.overall!.map(([call, rank]) => [String(rank), call, String(overall.boards.overall![call]!.total)]));
    const g = within(section).getByText(/^G0TST: \d+ contacts/);
    await userEvent.click(g);
    const panel = g.closest('details')!;
    const pick = within(panel).getByLabelText('Contact') as HTMLSelectElement;
    fireEvent.change(pick, { target: { value: pick.options[1]!.value } });
    await userEvent.click(within(panel).getByRole('button', { name: 'Explain' }));
    expect((await within(panel).findAllByText(/Counted|Not counted/, undefined, TIMEOUT)).length).toBeGreaterThan(0);
  });

  it('signed out: a members rule asks for a sign-in or typed members; no request carries log data (SC-005)', async () => {
    const { calls, fetchMock } = api();
    await open();
    await startFromPreset();
    await screen.findByText(/The invited and members lists need you to sign in; or type playground members/, undefined, TIMEOUT);
    await userEvent.click(screen.getByRole('button', { name: 'Add sample logs' }));
    await screen.findByRole('heading', { name: 'Results' }, TIMEOUT);
    expect((screen.getByLabelText(/Playground members/, { selector: '#members-members' }) as HTMLTextAreaElement).value).toContain('G0TST');
    const sent = JSON.stringify(calls) + JSON.stringify(fetchMock.mock.calls);
    for (const leak of ['DL1ABC', 'IT9ABC', 'G4AND', 'G0TST', '<EOR>', 'QSO_DATE']) expect(sent).not.toContain(leak);
    expect(calls.every((c) => c.method === 'GET')).toBe(true);
  });

  it('signed in: the synced lists are fetched and the typed box isn’t shown', async () => {
    api(
      {
        'GET /refdata/lists/members/3': () => ({ json: { name: 'members', version: 'members@3', entries: [{ value: 'G0TST' }] } }),
        'GET /refdata/lists/invited/1': () => ({ json: { name: 'invited', version: 'invited@1', entries: [{ value: 'G4AND', group: 'ANDOVER' }] } }),
      },
      true,
    );
    await open();
    await startFromPreset();
    expect(screen.queryByText(/need you to sign in/)).toBeNull();
  });

  it('a log file: callsign from STATION_CALLSIGN; a bad callsign blocks scoring; aliases; editing re-scores', async () => {
    api();
    await open();
    await startFromPreset();
    const adif =
      '<STATION_CALLSIGN:5>G0TST <CALL:6>DL1ABC <QSO_DATE:8>20270110 <TIME_ON:4>1000 <BAND:3>20m <MODE:2>CW <EOR>\n<STATION_CALLSIGN:6>GB2CLB <CALL:6>IT9ABC <QSO_DATE:8>20270111 <TIME_ON:4>1000 <BAND:3>20m <MODE:2>CW <EOR>\n';
    await userEvent.upload(screen.getByLabelText('Add ADIF logs'), new File([adif], 'mine.adi'));
    const call = (await screen.findByLabelText('Entrant’s callsign', undefined, TIMEOUT)) as HTMLInputElement;
    expect(call.value).toBe('G0TST');
    fireEvent.change(screen.getByLabelText(/Playground members/, { selector: '#members-members' }), { target: { value: 'G0TST' } });
    await screen.findByRole('heading', { name: 'Results' }, TIMEOUT);
    await userEvent.click(screen.getByRole('button', { name: 'Add GB2CLB' }));
    expect((screen.getByLabelText('Also operated as') as HTMLInputElement).value).toBe('GB2CLB');
    fireEvent.change(call, { target: { value: 'not a call!' } });
    expect(await screen.findByText(/Enter the entrant’s callsign/)).toBeTruthy();
  });

  it('declarations: a 2015-style draft shows a power picker per log', async () => {
    api();
    await open();
    await startFromPreset('Worked All Counties 2015');
    await userEvent.click(screen.getByRole('button', { name: 'Add sample logs' }));
    const pickers = await screen.findAllByLabelText('Power category', undefined, TIMEOUT);
    expect(pickers.length).toBeGreaterThan(0);
    expect(within(pickers[0]!).getByRole('option', { name: '10W' })).toBeTruthy();
  });

  it('fits the dates over the logs when none fall in the period', async () => {
    api();
    await open();
    await startFromPreset();
    const doc = JSON.parse(editor().value) as typeof wae2027;
    setText(
      JSON.stringify(
        { ...doc, period: { ...doc.period, start: '2030-01-01T00:00:00Z', end: '2030-11-30T00:00:00Z', uploadsCloseAt: '2030-12-05T00:00:00Z' } },
        null,
        2,
      ),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Add sample logs' }));
    await screen.findByRole('heading', { name: 'Results' }, TIMEOUT).catch(() => {
      throw new Error(`no results: ${status().textContent} | ${document.querySelector('.notice--warn')?.textContent ?? ''}`);
    });
    const fit = (await screen.findByLabelText(/Fit the dates to these logs/, undefined, TIMEOUT)) as HTMLInputElement;
    await userEvent.click(fit);
    expect((await screen.findAllByText(/Dates moved by -3 years for this playground/, undefined, TIMEOUT)).length).toBeGreaterThan(0);
  });
});

describe('compare (US3)', () => {
  it('with the loaded version: both totals and ranks, and the rules diff', async () => {
    api();
    await open();
    await startFromPreset();
    await userEvent.click(screen.getByRole('button', { name: 'Add sample logs' }));
    await screen.findByRole('heading', { name: 'Results' }, TIMEOUT);
    const doc = JSON.parse(editor().value) as typeof wae2027;
    setText(JSON.stringify({ ...doc, title: 'Worked All Europe 2027 (draft)', countOncePer: ['entity'] }, null, 2));
    await waitFor(() => expect(screen.getAllByText(/Worked All Europe 2027 \(draft\)/).length).toBeGreaterThan(0), TIMEOUT);
    await act(async () => new Promise((r) => setTimeout(r, 900)));
    const select = await screen.findByLabelText('Compare with…', undefined, TIMEOUT);
    fireEvent.change(select, { target: { value: 'loaded' } });
    const heading = await screen.findByRole('heading', { name: 'Compared with the version first loaded' }, TIMEOUT);
    const section = heading.closest('section')!;
    expect(within(section).getAllByRole('table').length).toBeGreaterThan(0);
    expect(within(section).getByText(/\+ added: # Worked All Europe 2027 \(draft\)/)).toBeTruthy();
    expect(within(section).getByText(/− removed: # Worked All Europe 2027$/)).toBeTruthy();
    expect(within(section).getAllByText(/= \(same\)|▲|▼|only in/).length).toBeGreaterThan(0);
  });
});

describe('keeping and sharing (US4)', () => {
  it('a reload restores the draft; Discard clears it', async () => {
    api();
    await open();
    await startFromPreset();
    await waitFor(() => expect(localStorage.getItem('wa.playground.draft')).toContain('wae-2027'), TIMEOUT);
    const kept = JSON.parse(localStorage.getItem('wa.playground.draft')!) as { text: string; source: unknown };
    expect(Object.keys(kept).sort()).toEqual(['savedAt', 'source', 'text', 'v']);
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    await userEvent.click(screen.getByRole('button', { name: 'Discard draft' }));
    expect(editor().value).toBe('');
  });

  it('download gives <id>.json, indented; an invalid draft warns first', async () => {
    api();
    const blobs: Blob[] = [];
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: (b: Blob) => (blobs.push(b), 'blob:x'), revokeObjectURL: () => undefined }));
    const clicks: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicks.push(this.download);
    });
    await open();
    await startFromPreset();
    await userEvent.click(screen.getByRole('button', { name: 'Download' }));
    expect(clicks).toEqual(['wae-2027.json']);
    expect(await blobs[0]!.text()).toBe(`${JSON.stringify(wae2027, null, 2)}\n`);
    setText('{ "id": "x"');
    await waitFor(() => expect(status().textContent).toMatch(/Not JSON/), TIMEOUT);
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    await userEvent.click(screen.getByRole('button', { name: 'Download' }));
    expect(confirm).toHaveBeenCalledWith('This draft isn’t valid yet. Download it anyway?');
    expect(clicks).toHaveLength(1);
  });

  it('a share link holds the document and opens it as a new draft', async () => {
    api();
    await open();
    await startFromPreset();
    await userEvent.click(screen.getByRole('button', { name: 'Copy share link' }));
    const link = ((await screen.findByLabelText(/Share link/, undefined, TIMEOUT)) as HTMLInputElement).value;
    expect(link).toMatch(/\/playground#d=[A-Za-z0-9_-]+$/);
    localStorage.clear();
    document.body.innerHTML = '';
    resetRefDataCache();
    await open(new URL(link).pathname + new URL(link).hash);
    await waitFor(() => expect(JSON.parse(editor().value)).toEqual(wae2027), TIMEOUT);
    expect(screen.getByText('Started from a shared link.')).toBeTruthy();
  });
});

describe('on this computer (US5)', () => {
  it('shows the local drafts, Save to this computer, and the synthetic banner', async () => {
    const saved: string[] = [];
    api({
      'GET /playground': () => ({ json: { local: true, synthetic: true, country: { version: VERSION }, lists: [], contests: [] } }),
      'GET /playground/drafts': () => ({ json: { drafts: [{ name: 'trial-2028.json', title: 'Trial 2028', modifiedAt: '2026-12-03T10:00:00Z' }] } }),
    });
    const base = globalThis.fetch;
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'PUT') {
        saved.push(String(input));
        return new Response('{"saved":"x.json"}', { status: 200 });
      }
      return base(input, init);
    });
    await open();
    await screen.findByText(/Synthetic country data: results are not real/, undefined, TIMEOUT);
    expect(await screen.findByRole('option', { name: 'Trial 2028 (trial-2028.json)' }, TIMEOUT)).toBeTruthy();
    await startFromPreset();
    vi.spyOn(window, 'prompt').mockReturnValue('wae-2028.json');
    await userEvent.click(screen.getByRole('button', { name: 'Save to this computer' }));
    await screen.findByText('Saved data/private/contests/wae-2028.json.', undefined, TIMEOUT);
    expect(saved).toEqual(['/api/v1/playground/drafts/wae-2028.json']);
  });
});
