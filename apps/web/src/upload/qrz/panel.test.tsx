/** 032 T028: "Pull from QRZ" on the upload page: add, pull, preview, send, remove, errors (contracts/ui.md; US1). */
import { recordToQsoInput } from '@sdarc/radio-kit/adif';
import { compileCountryTable, parseCountryFile } from '@sdarc/radio-kit/dxcc';
import { normalizeQso, qsoFingerprint, resolveStation } from '@sdarc/radio-kit/ham';
import { qrzRecords } from '@sdarc/radio-kit/qrz';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import wae2027 from '../../../../../contests/presets/wae-2027.json';
import ctyNewer from '../../../../../packages/refdata/test/fixtures/cty-newer.dat?raw';
import { App } from '../../App.js';
import { apiError, CONFIG, fakeApi, PRINCIPAL, type Route } from '../../test-api.js';
import { clearPreviewCache } from '../run-preview.js';

const table = compileCountryTable(parseCountryFile(ctyNewer, { source: 'cty-newer.dat' }));
const KEY = 'ABCD-1234-EFGH-5678';
const LINK = {
  id: 7,
  callsign: 'G4OED',
  storage: 'device',
  keyTail: null,
  maxLogid: 0,
  firstFrom: '2027-01-01',
  lastPullAt: null,
  lastOutcome: null,
  lastAdded: 0,
  lastChanged: 0,
  paused: null,
  nextDueAt: null,
  pulling: false,
};
const IMPORT = 'b'.repeat(32);

/** Two contacts QRZ holds for G4OED, in WAE 2027. */
const ADIF = [
  '<APP_QRZLOG_LOGID:3>101 <CALL:5>DL1AA <QSO_DATE:8>20270301 <TIME_ON:4>1200 <BAND:3>20m <MODE:2>CW <STATION_CALLSIGN:5>G4OED <EOR>',
  '<APP_QRZLOG_LOGID:3>102 <CALL:5>F5BBB <QSO_DATE:8>20270302 <TIME_ON:4>1300 <BAND:3>40m <MODE:3>SSB <EOR>',
].join('\n');

function routes(opts: { links?: object[]; relay?: Route } = {}) {
  let links = opts.links ?? [];
  const r: Record<string, Route> = {
    'GET /config': () => ({ json: CONFIG }),
    'GET /auth/me': () => ({ json: { authenticated: true, principal: PRINCIPAL } }),
    'GET /scoring/bootstrap': () => ({
      json: {
        contests: [
          {
            id: 'wae-2027',
            title: 'Worked All Europe 2027',
            rules: wae2027,
            rulesHash: 'h',
            versions: { country: '2027-01-15', lists: { members: 'members@1' } },
            entry: { status: 'active', eligible: true, declarationsNeeded: [] },
            context: { entrantId: '1', callsign: 'G4OED', aliases: [], group: null, declarations: {}, lists: ['members'], firstUploadAt: null },
            winners: [],
            scores: {},
            uploadsCloseAt: '2027-12-05T00:00:00Z',
          },
        ],
        limits: { recordsPerBatch: 250, maxBatches: 400 },
        uploadsOpen: true,
      },
    }),
    'GET /refdata/country/2027-01-15': () => ({ json: { version: '2027-01-15', source: {}, table } }),
    'GET /refdata/lists/members/1': () => ({ json: { name: 'members', version: 'members@1', entries: [{ value: 'G4OED' }] } }),
    'GET /me/qrz': () => ({ json: { siteKeys: true, callsigns: [{ callsign: 'G4OED', kind: 'registered' }], links, pulls: [] } }),
    'POST /me/qrz/links': () => {
      links = [LINK];
      return { status: 201, json: { link: LINK } };
    },
    'POST /me/qrz/links/7/remove': () => {
      links = [];
      return { json: { removed: true } };
    },
    'POST /me/qrz/fetch': opts.relay ?? (() => ({ json: { kind: 'records', adif: ADIF, count: 2 } })),
    'POST /me/qrz/links/7/records': () => ({ json: { linked: 2, excluded: 0, removed: 0 } }),
    'POST /imports': (body: unknown) => {
      const b = body as { records: unknown[]; source: string };
      return {
        json: {
          import: {
            id: IMPORT,
            importToken: 't',
            mode: 'merge',
            status: 'completed',
            source: b.source,
            batchCount: 1,
            batchesReceived: [0],
            recordsReceived: b.records.length,
            recordsAccepted: b.records.length,
            recordsDuplicate: 0,
            recordsRejected: 0,
            recordsRemoved: 0,
            scopes: [],
            affectedScopes: ['wae-2027'],
            createdAt: '',
            completedAt: null,
          },
          batch: { index: 0, accepted: b.records.length, duplicate: 0, rejected: 0, alreadyReceived: false },
          rejections: [],
          contests: [],
        },
      };
    },
    [`POST /imports/${IMPORT}/finish`]: () => ({ json: { contest: { id: 'wae-2027', score: { overall: 2 }, newCredits: 2 }, pending: [] } }),
  };
  return r;
}

beforeEach(() => {
  localStorage.clear();
  window.scrollTo = () => {};
  window.history.replaceState(null, '', '/upload');
  clearPreviewCache();
  vi.useFakeTimers({ toFake: ['Date'], shouldAdvanceTime: true });
  vi.setSystemTime(Date.UTC(2027, 11, 2, 12));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const panel = async () => within(await screen.findByRole('region', { name: 'Pull from QRZ.com' }));

describe('Pull from QRZ', () => {
  it('adds a key kept on this device, with show and hide, and the read-only note', { timeout: 30_000 }, async () => {
    const api = fakeApi(routes());
    const user = userEvent.setup();
    render(<App />);
    const p = await panel();
    expect(p.getByText(/only ever reads/)).toBeTruthy();
    expect(p.getByText(/QRZ subscription/)).toBeTruthy();
    const key = p.getByLabelText('Logbook API key') as HTMLInputElement;
    expect(key.type).toBe('password');
    await user.click(p.getByRole('button', { name: 'Show key' }));
    expect(key.type).toBe('text');
    expect(p.getByRole('button', { name: 'Hide key' }).getAttribute('aria-pressed')).toBe('true');
    await user.click(key);
    await user.paste(KEY);
    expect(p.getByRole('radio', { name: /Keep on this device only/ })).toHaveProperty('checked', true);
    expect(p.getByRole('radio', { name: /Keep on the site and pull every day/ })).toBeTruthy();
    await user.click(p.getByRole('button', { name: 'Add' }));
    expect(api.calls.find((c) => c.path === '/me/qrz/links')?.body).toEqual({ callsign: 'G4OED', key: KEY, storage: 'device' });
    await waitFor(() => expect(JSON.parse(localStorage.getItem('wa.qrz.G4OED.7')!)).toEqual({ key: KEY, lastLogid: 0, lastPullAt: null }));
    expect((await p.findByText(/key …5678/)).closest('h3')?.textContent).toBe('G4OED · key …5678');
  });

  it('pulls, previews like a file, sends with the QRZ source, then records the pull and moves the position on', async () => {
    localStorage.setItem('wa.qrz.G4OED.7', JSON.stringify({ key: KEY, lastLogid: 0, lastPullAt: null }));
    const api = fakeApi(routes({ links: [LINK] }));
    const user = userEvent.setup();
    render(<App />);
    const p = await panel();
    await user.click(await p.findByRole('button', { name: 'Pull' }));
    expect(await screen.findByRole('heading', { name: 'What this log adds (preview)' })).toBeTruthy();
    const relay = api.calls.find((c) => c.path === '/me/qrz/fetch')!.body as { key: string; options: object };
    expect(relay).toEqual({ linkId: 7, key: KEY, options: { between: { from: '2027-01-01', to: '2027-12-02' }, max: 250 } });
    await user.click(screen.getByRole('button', { name: /^Upload 2 contacts$/ }));
    expect(await screen.findByRole('heading', { name: 'Uploaded' })).toBeTruthy();
    expect((api.calls.find((c) => c.path === '/imports')!.body as { source: string }).source).toBe('qrz:G4OED');
    const rec = api.calls.find((c) => c.path === '/me/qrz/links/7/records')!.body as {
      pairs: { logid: number }[];
      importId: string;
      lastLogid: number;
      added: number;
    };
    expect(rec).toMatchObject({ importId: IMPORT, lastLogid: 102, added: 2, fetched: 2 });
    expect(rec.pairs.map((x) => x.logid)).toEqual([101, 102]);
    expect(JSON.parse(localStorage.getItem('wa.qrz.G4OED.7')!)).toMatchObject({ lastLogid: 102 });
  });

  it('still records a pull that found nothing', async () => {
    localStorage.setItem('wa.qrz.G4OED.7', JSON.stringify({ key: KEY, lastLogid: 0, lastPullAt: null }));
    const api = fakeApi(routes({ links: [LINK], relay: () => ({ json: { kind: 'empty' } }) }));
    const user = userEvent.setup();
    render(<App />);
    await user.click(await (await panel()).findByRole('button', { name: 'Pull' }));
    await waitFor(() => expect(api.calls.some((c) => c.path === '/me/qrz/links/7/records')).toBe(true));
    expect(api.calls.find((c) => c.path === '/me/qrz/links/7/records')!.body).toMatchObject({ pairs: [], removed: [], fetched: 0, added: 0 });
  });

  it('asks for the key when this browser has none, and says when it won’t remember it', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    fakeApi(routes({ links: [LINK] }));
    render(<App />);
    const p = await panel();
    expect(await p.findByLabelText('Key for G4OED')).toBeTruthy();
    expect(p.getByText('This browser won’t remember it.')).toBeTruthy();
  });

  it('says plainly when QRZ refuses the key', async () => {
    localStorage.setItem('wa.qrz.G4OED.7', JSON.stringify({ key: KEY, lastLogid: 0, lastPullAt: null }));
    fakeApi(routes({ links: [LINK], relay: () => apiError(422, 'QRZ_REFUSED', 'x') }));
    const user = userEvent.setup();
    render(<App />);
    const p = await panel();
    await user.click(await p.findByRole('button', { name: 'Pull' }));
    expect((await p.findByRole('alert')).textContent).toMatch(/QRZ didn’t accept the key/);
  });

  it('removes a link and forgets its key on this device', async () => {
    localStorage.setItem('wa.qrz.G4OED.7', JSON.stringify({ key: KEY, lastLogid: 0, lastPullAt: null }));
    const api = fakeApi(routes({ links: [LINK] }));
    const user = userEvent.setup();
    render(<App />);
    const p = await panel();
    await user.click(await p.findByRole('button', { name: 'Remove' }));
    expect(await p.findByText(/no longer linked/)).toBeTruthy();
    expect(api.calls.some((c) => c.path === '/me/qrz/links/7/remove')).toBe(true);
    expect(localStorage.getItem('wa.qrz.G4OED.7')).toBeNull();
  });

  it('says how to link another logbook once every callsign has one (US3)', async () => {
    fakeApi(routes({ links: [LINK] }));
    render(<App />);
    const p = await panel();
    expect(await p.findByText(/Each of your callsigns has a logbook linked/)).toBeTruthy();
    expect(p.queryByRole('form')).toBeNull();
    expect(p.getByRole('link', { name: 'your account' }).getAttribute('href')).toBe('/account');
  });

  it('a logbook paused for a callsign no longer held offers Move and Remove, not Pull (US3)', async () => {
    localStorage.setItem('wa.qrz.G4OED.7', JSON.stringify({ key: KEY, lastLogid: 0, lastPullAt: null }));
    const paused = { ...LINK, callsign: 'M7OED', paused: 'alias' };
    const api = fakeApi({ ...routes({ links: [paused] }), 'POST /me/qrz/links/7': () => ({ json: { link: LINK } }) });
    const user = userEvent.setup();
    render(<App />);
    const p = await panel();
    expect(await p.findByText(/Paused: M7OED is no longer one of your callsigns/)).toBeTruthy();
    expect(p.queryByRole('button', { name: 'Pull' })).toBeNull();
    expect((p.getByLabelText('Move to') as HTMLSelectElement).value).toBe('G4OED');
    await user.click(p.getByRole('button', { name: 'Move' }));
    await waitFor(() => expect(api.calls.find((c) => c.path === '/me/qrz/links/7' && c.method === 'POST')?.body).toEqual({ callsign: 'G4OED' }));
    expect(p.getByRole('button', { name: 'Remove' })).toBeTruthy();
  });

  it('a later pull counts the contacts changed on QRZ in the preview (US4-5)', async () => {
    const pulledAt = Date.UTC(2027, 10, 30) / 1000;
    localStorage.setItem('wa.qrz.G4OED.7', JSON.stringify({ key: KEY, lastLogid: 102, lastPullAt: pulledAt }));
    // New records first (none), then those changed since the day before the last pull.
    const relay: Route = (body) =>
      (body as { options: { modSince?: string } }).options.modSince ? { json: { kind: 'records', adif: ADIF, count: 2 } } : { json: { kind: 'empty' } };
    // 101 was held with another fingerprint (edited on QRZ); 102 is held as it is.
    const api = fakeApi({
      ...routes({ links: [{ ...LINK, maxLogid: 102, lastPullAt: pulledAt }], relay }),
      'GET /me/qrz/links/7/held': () => ({
        json: {
          pairs: [
            [101, 'G4OED|DL1AA|old'],
            [102, fingerprintOf(ADIF, 102)],
          ],
        },
      }),
    });
    const user = userEvent.setup();
    render(<App />);
    await user.click(await (await panel()).findByRole('button', { name: 'Pull' }));
    expect(await screen.findByRole('heading', { name: 'What this log adds (preview)' })).toBeTruthy();
    expect(await screen.findByText('1 contact changed on QRZ since the last pull.')).toBeTruthy();
    expect(api.calls.some((c) => c.path === '/me/qrz/links/7/held')).toBe(true);
  });

  it('a held record edited to another station is sent as removed, so its old contact goes (US4)', async () => {
    const pulledAt = Date.UTC(2027, 10, 30) / 1000;
    localStorage.setItem('wa.qrz.G4OED.7', JSON.stringify({ key: KEY, lastLogid: 102, lastPullAt: pulledAt }));
    const moved = '<APP_QRZLOG_LOGID:3>101 <CALL:5>DL1AA <QSO_DATE:8>20270301 <TIME_ON:4>1200 <BAND:3>20m <MODE:2>CW <STATION_CALLSIGN:5>G0OTH <EOR>';
    const relay: Route = (body) =>
      (body as { options: { modSince?: string } }).options.modSince ? { json: { kind: 'records', adif: moved, count: 1 } } : { json: { kind: 'empty' } };
    const api = fakeApi({
      ...routes({ links: [{ ...LINK, maxLogid: 102, lastPullAt: pulledAt }], relay }),
      'GET /me/qrz/links/7/held': () => ({ json: { pairs: [[101, 'G4OED|DL1AA|old']] } }),
    });
    const user = userEvent.setup();
    render(<App />);
    await user.click(await (await panel()).findByRole('button', { name: 'Pull' }));
    await waitFor(() => expect(api.calls.find((c) => c.path === '/me/qrz/links/7/records')?.body).toMatchObject({ pairs: [], removed: [101] }));
  });

  it('a deletion check asks before removing what QRZ no longer has (US4-5)', async () => {
    localStorage.setItem('wa.qrz.G4OED.7', JSON.stringify({ key: KEY, lastLogid: 102, lastPullAt: 1 }));
    const api = fakeApi({
      ...routes({ links: [{ ...LINK, maxLogid: 102, lastPullAt: 1 }], relay: () => ({ json: { kind: 'logids', ids: [101] } }) }),
      'GET /me/qrz/links/7/logids': () => ({ json: { ids: [101, 102], next: null } }),
      'POST /me/qrz/links/7/records': () => ({ json: { linked: 0, excluded: 1, removed: 1 } }),
    });
    const user = userEvent.setup();
    render(<App />);
    await user.click(await (await panel()).findByRole('button', { name: 'Check for deletions' }));
    expect(await screen.findByText(/1 contact was deleted on QRZ\. It will be removed from the contests still open for uploads\./)).toBeTruthy();
    expect(api.calls.some((c) => c.path === '/me/qrz/links/7/records')).toBe(false);
    await user.click(screen.getByRole('button', { name: 'Remove from my contests' }));
    await waitFor(() => expect(api.calls.find((c) => c.path === '/me/qrz/links/7/records')?.body).toMatchObject({ pairs: [], removed: [102] }));
    expect(await screen.findByText('1 contact deleted on QRZ; 1 contact set aside.')).toBeTruthy();
  });

  it('a deletion check can be left for later, and one that finds nothing is recorded at once', async () => {
    localStorage.setItem('wa.qrz.G4OED.7', JSON.stringify({ key: KEY, lastLogid: 102, lastPullAt: 1 }));
    let held = [101, 102];
    const api = fakeApi({
      ...routes({ links: [{ ...LINK, maxLogid: 102, lastPullAt: 1 }], relay: () => ({ json: { kind: 'logids', ids: [101] } }) }),
      'GET /me/qrz/links/7/logids': () => ({ json: { ids: held, next: null } }),
    });
    const user = userEvent.setup();
    render(<App />);
    await user.click(await (await panel()).findByRole('button', { name: 'Check for deletions' }));
    await user.click(await screen.findByRole('button', { name: 'Not now' }));
    expect(screen.queryByRole('button', { name: 'Remove from my contests' })).toBeNull();
    expect(api.calls.some((c) => c.path === '/me/qrz/links/7/records')).toBe(false);
    held = [101];
    await user.click(await (await panel()).findByRole('button', { name: 'Check for deletions' }));
    expect(await screen.findByText('Nothing was deleted on QRZ.')).toBeTruthy();
    await waitFor(() => expect(api.calls.find((c) => c.path === '/me/qrz/links/7/records')?.body).toMatchObject({ removed: [] }));
  });
});

/** The fingerprint the page gives a record of `adif`, as pulled for G4OED. */
function fingerprintOf(adif: string, logid: number): string {
  const rec = qrzRecords(adif).find((r) => r.logid === logid)!.record;
  const qso = recordToQsoInput(rec, { extended: true });
  if (!qso.station && !qso.operator) qso.station = 'G4OED';
  const n = normalizeQso(qso);
  if (!n.ok) throw new Error('unreadable');
  const st = resolveStation(n.qso, { callsign: 'G4OED', aliases: [] });
  if (!st.ok) throw new Error('not mine');
  return qsoFingerprint(n.qso, st.stationBase);
}
