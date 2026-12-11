/** 010 T024: share links carry the document itself (FR-014); the one stored draft (FR-013). */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MAX_LINK, openShareLink, shareFragment, ShareTooLong } from './share.js';
import { discardDraft, loadDraft, saveDraft, storageAvailable } from './storage.js';

const presets = import.meta.glob('../../../../contests/presets/*.json', { eager: true, query: '?raw', import: 'default' }) as Record<string, string>;
const base = 'https://club.example/playground';

afterEach(() => {
  vi.unstubAllGlobals();
  try {
    localStorage.clear();
  } catch {
    /* none */
  }
});

describe('share links', () => {
  // The target for presets (010 tasks: 2,500, raised to 2,700 for scrabble-2026's deployed bonus rules); links may be up to MAX_LINK.
  it('round-trip every preset, each under 2,700 characters', async () => {
    for (const [file, text] of Object.entries(presets)) {
      const fragment = await shareFragment(text);
      expect(`${base}${fragment}`.length, file).toBeLessThan(2700);
      expect(fragment.startsWith('#d=')).toBe(true);
      const opened = await openShareLink(fragment);
      expect(opened.ok, file).toBe(true);
      if (opened.ok) expect(JSON.parse(opened.text)).toEqual(JSON.parse(text));
    }
  });

  it(`refuses a document whose link would be over ${MAX_LINK} characters`, async () => {
    const big = JSON.stringify({ x: Array.from({ length: 4000 }, (_, i) => `${i}-${Math.sin(i)}`) });
    await expect(shareFragment(big)).rejects.toBeInstanceOf(ShareTooLong);
  });

  it.each([
    ['bad base64', '#d=***'],
    ['not deflate', '#d=aGVsbG8'],
    ['no payload', '#x=1'],
  ])('a tampered link (%s) gives an invalid draft with the reason, never an exception', async (_name, fragment) => {
    const r = await openShareLink(fragment);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/\S/);
  });

  it('a link whose text is not JSON opens as that text (the editor reports the parse error)', async () => {
    const fragment = await shareFragment('{ "a": ');
    expect(await openShareLink(fragment)).toEqual({ ok: true, text: '{ "a": ' });
  });
});

describe('the stored draft', () => {
  it('round-trips the text and its source; nothing else is stored', () => {
    saveDraft({ text: '{"id":"x"}', source: { kind: 'preset', id: 'wae-2027' } }, new Date('2026-12-03T10:00:00Z'));
    expect(loadDraft()).toEqual({ v: 1, text: '{"id":"x"}', source: { kind: 'preset', id: 'wae-2027' }, savedAt: '2026-12-03T10:00:00.000Z' });
    expect(Object.keys(localStorage)).toEqual(['wa.playground.draft']);
    discardDraft();
    expect(loadDraft()).toBeNull();
  });

  it('ignores storage that throws', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
      removeItem: () => {
        throw new Error('blocked');
      },
    });
    expect(storageAvailable()).toBe(false);
    expect(() => saveDraft({ text: 'x', source: { kind: 'blank' } })).not.toThrow();
    expect(loadDraft()).toBeNull();
    expect(() => discardDraft()).not.toThrow();
  });

  it('ignores a stored value it does not understand', () => {
    localStorage.setItem('wa.playground.draft', '{"v":9}');
    expect(loadDraft()).toBeNull();
  });
});
