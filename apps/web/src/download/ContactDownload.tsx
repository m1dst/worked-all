/**
 * 035: "Your contacts (ADIF)" on the account page (contracts/ui.md). The runner, and with it
 * radio-kit's ADIF writer, is loaded only when the member clicks (research R10).
 */
import { useRef, useState } from 'react';
import { api } from '../lib/site.js';
import type { DownloadResult, Progress, RunOptions } from './run.js';

type Runner = (opts: RunOptions) => Promise<DownloadResult>;
const loadRunner = async (): Promise<Runner> => (await import('./run.js')).runDownload;

type View = { kind: 'idle' } | { kind: 'running'; progress: Progress | null } | DownloadResult;

const monthYear = (s: number) => new Date(s * 1000).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const clock = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

function message(v: DownloadResult): { text: string; tone: 'ok' | 'warn' | 'info' } {
  switch (v.kind) {
    case 'saved':
      return { text: `Saved ${v.contacts.toLocaleString('en-GB')} contacts.`, tone: 'ok' };
    case 'empty':
      return { text: 'You have no contacts to download yet.', tone: 'info' };
    case 'stopped':
      return { text: 'Stopped, so nothing was saved.', tone: 'info' };
    case 'failed':
      switch (v.why) {
        case 'off':
          return { text: 'Contact downloads were switched off, so nothing was saved.', tone: 'warn' };
        case 'limit':
          return { text: `You've downloaded your contacts 3 times this hour. Try again after ${clock(v.retryAt)}.`, tone: 'warn' };
        case 'quota':
          return { text: "Downloads have used today's share of the club's free allowance. Try again after 00:00 UTC.", tone: 'warn' };
        default:
          return { text: "The download didn't finish, so nothing was saved. Please try again.", tone: 'warn' };
      }
  }
}

export function ContactDownload({ state, load = loadRunner }: { state: 'on' | 'off'; load?: () => Promise<Runner> }) {
  const [view, setView] = useState<View>({ kind: 'idle' });
  const stop = useRef<AbortController | null>(null);

  async function start() {
    const ctl = new AbortController();
    stop.current = ctl;
    setView({ kind: 'running', progress: null });
    let result: DownloadResult;
    try {
      const run = await load();
      result = await run({ api, signal: ctl.signal, onProgress: (progress) => setView({ kind: 'running', progress }) });
    } catch {
      result = { kind: 'failed', why: 'lost' };
    }
    stop.current = null;
    setView(result);
  }

  const off = state === 'off' || (view.kind === 'failed' && view.why === 'off');
  const p = view.kind === 'running' ? view.progress : null;
  return (
    <div className="contact-download">
      <h3 id="acc-adif">Your contacts (ADIF)</h3>
      <p>
        This file holds your contacts as Worked All holds them, not your original log. It leaves out signal reports, frequency, name, QTH, comments and anything
        else the site doesn't keep.
      </p>
      {view.kind === 'running' ? (
        <>
          <p role="status" aria-live="polite">
            {p ? `${p.contacts.toLocaleString('en-GB')} contacts so far · up to ${monthYear(p.reached)}` : 'Starting…'}
          </p>
          <progress aria-labelledby="acc-adif" max={p ? Math.max(1, p.last - p.first) : undefined} value={p ? p.reached - p.first : undefined} />
          <p>
            <button type="button" className="btn btn--small" onClick={() => stop.current?.abort()}>
              Stop
            </button>
          </p>
        </>
      ) : (
        <>
          {view.kind !== 'idle' ? (
            <p role="status" className={`notice notice--${message(view).tone}`}>
              {message(view).text}
            </p>
          ) : null}
          {off ? (
            state === 'off' ? (
              <p>Contact downloads are switched off for now.</p>
            ) : null
          ) : (
            <button type="button" className="btn" onClick={() => void start()}>
              Download my contacts (ADIF)
            </button>
          )}
        </>
      )}
    </div>
  );
}
