/** 015 T012: the notice's plan (research R4): open, comment on new codes only, edit quietly, close. */
import { describe, expect, it } from 'vitest';
import type { StatusAction } from '../admin/status.js';
import { NOTICE_MARKER, planNotice, readCodes, writeMarkers } from './notice.js';

const a = (code: string): StatusAction => ({ code, text: `text of ${code}`, command: '' });
const open = (codes: string[], rest = '## Things that need you') => ({ number: 7, body: `${writeMarkers(codes)}\n${rest}` });

describe('markers', () => {
  it('round-trips sorted codes, and the first line is the notice marker', () => {
    const m = writeMarkers(['uploads-paused', 'backup-stale', 'country-staged:VER20270601']);
    expect(m.split('\n')[0]).toBe(NOTICE_MARKER);
    expect(m).toBe(`${NOTICE_MARKER}\n<!-- codes: backup-stale,country-staged:VER20270601,uploads-paused -->`);
    expect(readCodes(m)).toEqual(['backup-stale', 'country-staged:VER20270601', 'uploads-paused']);
  });

  it('reads no codes from a body without the marker, or an empty list', () => {
    expect(readCodes('hello')).toEqual([]);
    expect(readCodes(writeMarkers([]))).toEqual([]);
  });
});

describe('planNotice', () => {
  const body = (codes: string[]) => `${writeMarkers(codes)}\nnew body`;

  it('nothing open and nothing to do: none', () => {
    expect(planNotice(null, [], body([]))).toEqual({ kind: 'none' });
  });

  it('nothing open and something to do: open (an alert)', () => {
    expect(planNotice(null, [a('uploads-paused')], body(['uploads-paused']))).toEqual({ kind: 'open' });
  });

  it('open, and a code it does not list: comment with only the new actions (an alert)', () => {
    const plan = planNotice(open(['backup-stale']), [a('backup-stale'), a('uploads-paused')], body(['backup-stale', 'uploads-paused']));
    expect(plan).toEqual({ kind: 'comment', added: [a('uploads-paused')] });
  });

  it('open, and the same codes or fewer: edit quietly', () => {
    expect(planNotice(open(['backup-stale', 'uploads-paused']), [a('uploads-paused')], body(['uploads-paused']))).toEqual({ kind: 'edit' });
    expect(planNotice(open(['uploads-paused']), [a('uploads-paused')], body(['uploads-paused']))).toEqual({ kind: 'edit' });
  });

  it('open with an identical body: none', () => {
    const b = body(['uploads-paused']);
    expect(planNotice({ number: 7, body: b }, [a('uploads-paused')], b)).toEqual({ kind: 'none' });
  });

  it('open, and nothing left: close', () => {
    expect(planNotice(open(['uploads-paused']), [], body([]))).toEqual({ kind: 'close' });
  });
});
