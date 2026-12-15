/** 035 T018, T025, T029: the account page's "Your contacts (ADIF)" (contracts/ui.md). */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ContactDownload } from './ContactDownload.js';
import type { DownloadResult, RunOptions } from './run.js';

const T = Date.UTC(2024, 2, 1) / 1000;
const runner = (result: DownloadResult, during?: (o: RunOptions) => void) => async () => async (o: RunOptions) => {
  during?.(o);
  return result;
};

describe('ContactDownload', () => {
  it('says what the file holds, downloads and reports how many were saved', async () => {
    let seen: RunOptions | undefined;
    render(
      <ContactDownload
        state="on"
        load={runner({ kind: 'saved', contacts: 48213, fileName: 'M1DST-worked-all-2026-12-15.adi' }, (o) => {
          seen = o;
          o.onProgress?.({ contacts: 12000, reached: T, first: T - 86400 * 365, last: T + 86400 * 365 });
        })}
      />,
    );
    expect(screen.getByText(/as Worked All holds them, not your original log/)).toBeTruthy();
    expect(screen.getByText(/signal reports, frequency, name, QTH, comments/)).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Download my contacts (ADIF)' }));
    expect(await screen.findByText('Saved 48,213 contacts.')).toBeTruthy();
    expect(seen?.signal).toBeInstanceOf(AbortSignal);
  });

  it('shows progress by date while running, and Stop aborts', async () => {
    let release: (r: DownloadResult) => void = () => {};
    let signal: AbortSignal | undefined;
    const load = async () => (o: RunOptions) =>
      new Promise<DownloadResult>((resolve) => {
        signal = o.signal;
        o.onProgress?.({ contacts: 12000, reached: T, first: T - 1000, last: T + 1000 });
        release = resolve;
      });
    render(<ContactDownload state="on" load={load} />);
    await userEvent.click(screen.getByRole('button', { name: 'Download my contacts (ADIF)' }));
    const status = await screen.findByText('12,000 contacts so far · up to March 2024');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(document.querySelector('progress')!.getAttribute('value')).toBe('1000');
    await userEvent.click(screen.getByRole('button', { name: 'Stop' }));
    expect(signal?.aborted).toBe(true);
    release({ kind: 'stopped' });
    expect(await screen.findByText('Stopped, so nothing was saved.')).toBeTruthy();
  });

  it('when switched off: no button, says so', () => {
    render(<ContactDownload state="off" load={vi.fn()} />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByText('Contact downloads are switched off for now.')).toBeTruthy();
  });

  it.each<[string, DownloadResult, RegExp]>([
    ['empty', { kind: 'empty' }, /You have no contacts to download yet\./],
    ['lost', { kind: 'failed', why: 'lost' }, /didn't finish, so nothing was saved/],
    ['off', { kind: 'failed', why: 'off' }, /were switched off, so nothing was saved/],
    ['limit', { kind: 'failed', why: 'limit', retryAt: '2026-12-15T11:00:00Z' }, /downloaded your contacts 3 times this hour\. Try again after \d\d:\d\d\./],
    ['quota', { kind: 'failed', why: 'quota', retryAt: '2026-12-16T00:00:00Z' }, /today's share of the club's free allowance\. Try again after 00:00 UTC\./],
  ])('%s', async (_n, result, text) => {
    render(<ContactDownload state="on" load={runner(result)} />);
    await userEvent.click(screen.getByRole('button', { name: 'Download my contacts (ADIF)' }));
    expect(await screen.findByText(text)).toBeTruthy();
  });

  it('after being switched off mid-way, the button is not offered again', async () => {
    render(<ContactDownload state="on" load={runner({ kind: 'failed', why: 'off' })} />);
    await userEvent.click(screen.getByRole('button', { name: 'Download my contacts (ADIF)' }));
    await screen.findByText(/were switched off/);
    expect(screen.queryByRole('button', { name: 'Download my contacts (ADIF)' })).toBeNull();
  });
});
