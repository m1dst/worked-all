/** 037 T002, T004: the home notice setting, its checks and `/config` (contracts/api.md). */
import { env } from 'cloudflare:test';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadSettings, noticeShowing, parseNotice, type HomeNotice } from '../../src/settings.js';
import { client } from '../client.js';

async function put(key: string, value: unknown, at = 1_795_800_161): Promise<void> {
  await env.DB.prepare(
    'INSERT INTO settings (key, value_json, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT (key) DO UPDATE SET value_json = ?2, updated_at = ?3',
  )
    .bind(key, JSON.stringify(value), at)
    .run();
}

const BASE = { title: 'Example Contest 2027', text: 'The club’s next contest runs on its own site.', url: 'https://example.org' };
const at = (iso: string) => Date.parse(iso) / 1000;

afterEach(() => vi.restoreAllMocks());

describe('parseNotice', () => {
  it('fills the link wording and leaves the last day empty when they are not given', () => {
    expect(parseNotice(BASE)).toEqual({ ...BASE, linkText: 'Go to Example Contest 2027', until: null });
  });

  it('trims every field', () => {
    expect(parseNotice({ title: '  T  ', text: ' x ', url: ' https://example.org ', linkText: ' Go ', until: ' 2027-12-31 ' })).toEqual({
      title: 'T',
      text: 'x',
      url: 'https://example.org',
      linkText: 'Go',
      until: '2027-12-31',
    });
  });

  it.each([
    ['title', 80],
    ['text', 200],
    ['linkText', 40],
  ] as const)('limits %s to %i characters after trimming, and refuses it empty', (field, max) => {
    expect(parseNotice({ ...BASE, [field]: 'a'.repeat(max) })).not.toBeNull();
    expect(parseNotice({ ...BASE, [field]: ` ${'a'.repeat(max)} ` })).not.toBeNull();
    expect(parseNotice({ ...BASE, [field]: 'a'.repeat(max + 1) })).toBeNull();
    expect(parseNotice({ ...BASE, [field]: '   ' })).toBeNull();
  });

  it('needs the title, text and address', () => {
    for (const k of ['title', 'text', 'url'] as const) {
      const v: Record<string, string> = { ...BASE };
      delete v[k];
      expect(parseNotice(v)).toBeNull();
    }
  });

  it('checks the address as the club website is checked', () => {
    for (const url of [
      'ftp://example.org',
      'https://user:pw@example.org',
      `https://example.org/${'a'.repeat(181)}`,
      'https://localhost',
      'javascript:alert(1)',
    ])
      expect(parseNotice({ ...BASE, url }), url).toBeNull();
    expect(parseNotice({ ...BASE, url: 'http://example.org/contest' })).not.toBeNull();
  });

  it('takes only real YYYY-MM-DD dates as the last day', () => {
    for (const until of ['2027-12-31', '2028-02-29']) expect(parseNotice({ ...BASE, until })?.until, until).toBe(until);
    for (const until of ['2027-02-30', '2027-13-01', '27-12-31', '2027-12-31T00:00', '2027-2-3', 'tomorrow'])
      expect(parseNotice({ ...BASE, until }), until).toBeNull();
  });

  it('gives null for anything that is not a notice', () => {
    for (const v of [null, undefined, 'War', 42, [], [BASE], { ...BASE, title: 7 }, { ...BASE, until: 20271231 }, { ...BASE, linkText: null }])
      expect(parseNotice(v)).toBeNull();
  });
});

describe('noticeShowing', () => {
  const n = parseNotice({ ...BASE, until: '2027-12-31' }) as HomeNotice;
  it('shows a notice with no last day at any time', () => {
    expect(noticeShowing(parseNotice(BASE)!, at('2099-01-01T00:00:00Z'))).toBe(true);
  });
  it('shows it until the end of its last day in UTC', () => {
    expect(noticeShowing(n, at('2027-12-31T23:59:59Z'))).toBe(true);
    expect(noticeShowing(n, at('2028-01-01T00:00:00Z'))).toBe(false);
  });
});

describe('loadSettings notice', () => {
  it('is null with no notice stored', async () => {
    expect((await loadSettings(env.DB)).notice).toBeNull();
  });

  it('reads a stored notice', async () => {
    await put('home.notice', { ...BASE, linkText: 'Go there', until: '2027-12-31' });
    expect((await loadSettings(env.DB)).notice).toEqual({ ...BASE, linkText: 'Go there', until: '2027-12-31' });
  });

  it('ignores an unusable stored notice, and logs it', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    await put('home.notice', { ...BASE, url: 'javascript:alert(1)' });
    expect((await loadSettings(env.DB)).notice).toBeNull();
    expect(log).toHaveBeenCalledWith(JSON.stringify({ event: 'settings.notice_invalid' }));
  });
});

// T0 is 2027-01-10 12:00 UTC.
describe('GET /config notice (037)', () => {
  it('is null when no notice is stored', async () => {
    const r = await client().get('/config');
    expect(r.json.notice).toBeNull();
    expect(r.headers.get('Cache-Control')).toBe('no-store');
  });

  it('sends a showing notice without its last day', async () => {
    await put('home.notice', { ...BASE, linkText: 'Go there', until: '2027-01-10' });
    expect((await client().get('/config')).json.notice).toEqual({ ...BASE, linkText: 'Go there' });
  });

  it('sends the default link wording', async () => {
    await put('home.notice', BASE);
    expect((await client().get('/config')).json.notice.linkText).toBe('Go to Example Contest 2027');
  });

  it('is null once the last day has passed', async () => {
    await put('home.notice', { ...BASE, until: '2027-01-09' });
    expect((await client().get('/config')).json.notice).toBeNull();
  });

  it('is null when the stored notice is unusable', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    await put('home.notice', { ...BASE, title: '' });
    expect((await client().get('/config')).json.notice).toBeNull();
  });
});
