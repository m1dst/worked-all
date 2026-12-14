/**
 * 032: "Pull from QRZ" on the upload page (contracts/ui.md; US1). Adds a logbook key, kept on this
 * device or on the site, and pulls device links through the relay. What a pull finds goes back to
 * the upload page, which previews and sends it exactly as a file.
 */
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { ApiClientError, Link } from '@sdarc/radio-kit/web';
import { Notice } from '../../frame/forms.js';
import { api, formatUtc } from '../../lib/site.js';
import { deviceStorageWorks, forgetDeviceKey, readDeviceKey, saveDeviceKey } from './device-keys.js';
import { KeyInput } from './KeyInput.js';
import { pullDevice, type PulledRecord } from './pull.js';
import { plural, pullErrorText } from './text.js';

export interface QrzLink {
  id: number;
  callsign: string;
  storage: 'device' | 'site';
  keyTail: string | null;
  maxLogid: number;
  firstFrom: string;
  lastPullAt: number | null;
  lastOutcome: string | null;
  lastAdded: number;
  lastChanged: number;
  paused: 'refused' | 'alias' | null;
  nextDueAt: number | null;
  pulling: boolean;
}

export interface QrzOverview {
  siteKeys: boolean;
  callsigns: { callsign: string; kind: 'registered' | 'alias' }[];
  links: QrzLink[];
}

/** What a pull found, for the upload page to preview and send. */
export interface QrzPull {
  link: QrzLink;
  mode: 'new' | 'whole' | 'check';
  records: PulledRecord[];
  removed: number[];
  highestLogid: number;
  fetched: number;
  /** The key used, so the page can remember it once the pull is sent. */
  key: string;
}

const tailOf = (key: string) => key.trim().toUpperCase().slice(-4);

export function QrzPanel({ owner, disabled, onPulled }: { owner: string; disabled: boolean; onPulled: (p: QrzPull) => void }) {
  const [view, setView] = useState<QrzOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [progress, setProgress] = useState('');
  const [moveTo, setMoveTo] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState<number | 'add' | null>(null);
  const [typed, setTyped] = useState<Record<number, string>>({});
  const [form, setForm] = useState<{ callsign: string; key: string; storage: 'device' | 'site' }>({ callsign: '', key: '', storage: 'device' });
  const stop = useRef<AbortController | null>(null);
  const [storageWorks] = useState(deviceStorageWorks);

  const load = useCallback(async () => {
    try {
      setView(await api.get<QrzOverview>('/me/qrz'));
    } catch (e) {
      setError(api.errorText(e));
    }
  }, []);
  useEffect(() => {
    void load();
    return () => stop.current?.abort();
  }, [load]);

  if (!view) return error ? <p className="field__error">{error}</p> : null;
  const free = view.callsigns.filter((c) => !view.links.some((l) => l.callsign === c.callsign));
  const callsign = form.callsign || free[0]?.callsign || '';

  const add = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNote(null);
    setBusy('add');
    try {
      const { link } = await api.post<{ link: QrzLink }>('/me/qrz/links', { callsign, key: form.key, storage: form.storage });
      if (form.storage === 'device') {
        const { remembered } = saveDeviceKey(owner, link.id, { key: form.key.trim().toUpperCase(), lastLogid: 0, lastPullAt: null });
        if (!remembered) {
          setTyped((t) => ({ ...t, [link.id]: form.key }));
          setNote('This browser won’t remember the key, so give it again next time you pull.');
        }
      }
      setForm({ callsign: '', key: '', storage: 'device' });
      await load();
    } catch (err) {
      setError(pullErrorText(err));
    } finally {
      setBusy(null);
    }
  };

  const pull = async (link: QrzLink, mode: QrzPull['mode']) => {
    const saved = readDeviceKey(owner, link.id);
    const key = (saved?.key ?? typed[link.id] ?? '').trim();
    if (!key) {
      setError(`Give the key for ${link.callsign} to pull.`);
      return;
    }
    setError(null);
    setNote(null);
    setBusy(link.id);
    stop.current = new AbortController();
    setProgress(mode === 'check' ? `Checking ${link.callsign} for deletions…` : `Pulling ${link.callsign} from QRZ…`);
    try {
      const r = await pullDevice({
        api,
        linkId: link.id,
        key,
        callsign: link.callsign,
        firstFrom: link.firstFrom,
        maxLogid: link.maxLogid,
        device: saved,
        mode,
        now: Math.floor(Date.now() / 1000),
        signal: stop.current.signal,
        onProgress: ({ requests, records }) => setProgress(`Page ${requests}, ${plural(records, 'record')}`),
      });
      setProgress(mode === 'check' ? `${plural(r.removed.length, 'contact')} deleted on QRZ.` : `${plural(r.fetched, 'record')} found.`);
      if (!saved && storageWorks) saveDeviceKey(owner, link.id, { key: key.toUpperCase(), lastLogid: 0, lastPullAt: null });
      onPulled({ link, mode, records: r.records, removed: r.removed, highestLogid: r.highestLogid, fetched: r.fetched, key });
    } catch (err) {
      if (err instanceof ApiClientError && err.code === 'NOT_FOUND') {
        forgetDeviceKey(owner, link.id);
        void load();
      }
      setProgress('');
      setError(pullErrorText(err));
    } finally {
      setBusy(null);
      stop.current = null;
    }
  };

  const remove = async (link: QrzLink) => {
    setError(null);
    try {
      await api.post(`/me/qrz/links/${link.id}/remove`, {});
      forgetDeviceKey(owner, link.id);
      await load();
      setNote(`${link.callsign}’s logbook is no longer linked. Contacts already sent stay.`);
    } catch (err) {
      setError(pullErrorText(err));
    }
  };

  /** US3: a logbook whose callsign the member no longer holds is moved to one they do. */
  const move = async (link: QrzLink, callsign: string) => {
    setError(null);
    try {
      await api.post(`/me/qrz/links/${link.id}`, { callsign });
      await load();
      setNote(`The logbook now counts for ${callsign}.`);
    } catch (err) {
      setError(pullErrorText(err));
    }
  };

  const device = view.links.filter((l) => l.storage === 'device');
  const site = view.links.filter((l) => l.storage === 'site');
  const off = disabled || busy !== null;

  return (
    <section className="qrz-panel" aria-labelledby="qrz-heading">
      <h2 id="qrz-heading">Pull from QRZ.com</h2>
      {error && (
        <p className="field__error" role="alert">
          {error}
        </p>
      )}
      {note && <Notice>{note}</Notice>}

      {device.length > 0 && (
        <ul className="qrz-links">
          {device.map((l) => {
            const saved = readDeviceKey(owner, l.id);
            const tail = saved ? tailOf(saved.key) : typed[l.id] ? tailOf(typed[l.id]!) : null;
            return (
              <li key={l.id} className="card">
                <h3>
                  {l.callsign}
                  {tail && <span className="qrz-tail"> · key …{tail}</span>}
                </h3>
                <p className="field__hint">
                  {l.lastPullAt ? `Last pulled ${formatUtc(l.lastPullAt)}: ${plural(l.lastAdded, 'contact')} added.` : 'Not pulled yet.'}
                  {l.lastOutcome === 'refused' && ' QRZ refused the key last time.'}
                </p>
                {l.paused === 'alias' && (
                  <div className="field">
                    <p>Paused: {l.callsign} is no longer one of your callsigns. Move this logbook to one you hold, or remove it.</p>
                    {free.length > 0 && (
                      <div className="row">
                        <label htmlFor={`qrz-move-${l.id}`}>Move to</label>
                        <select
                          id={`qrz-move-${l.id}`}
                          value={moveTo[l.id] ?? free[0]!.callsign}
                          onChange={(e) => setMoveTo((m) => ({ ...m, [l.id]: e.target.value }))}
                        >
                          {free.map((c) => (
                            <option key={c.callsign} value={c.callsign}>
                              {c.callsign}
                            </option>
                          ))}
                        </select>
                        <button type="button" className="btn" disabled={busy !== null} onClick={() => void move(l, moveTo[l.id] ?? free[0]!.callsign)}>
                          Move
                        </button>
                      </div>
                    )}
                  </div>
                )}
                {!saved && l.paused !== 'alias' && (
                  <KeyInput
                    id={`qrz-key-${l.id}`}
                    label={`Key for ${l.callsign}`}
                    value={typed[l.id] ?? ''}
                    onChange={(v) => setTyped((t) => ({ ...t, [l.id]: v }))}
                    hint={storageWorks ? 'This browser has no copy of the key yet. It keeps it once you pull.' : 'This browser won’t remember it.'}
                  />
                )}
                <div className="row">
                  {l.paused !== 'alias' && (
                    <>
                      <button type="button" className="btn btn--primary" disabled={off} onClick={() => void pull(l, 'new')}>
                        Pull
                      </button>
                      <button type="button" className="btn" disabled={off} onClick={() => void pull(l, 'whole')}>
                        Pull my whole log
                      </button>
                      <button type="button" className="btn" disabled={off || l.maxLogid === 0} onClick={() => void pull(l, 'check')}>
                        Check for deletions
                      </button>
                    </>
                  )}
                  <button type="button" className="btn" disabled={busy !== null} onClick={() => void remove(l)}>
                    Remove
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {site.length > 0 && (
        <p>
          The site pulls {site.map((l) => l.callsign).join(', ')} every day. See <Link to="/account">your account</Link> to pull now or change it.
        </p>
      )}

      <p role="status" aria-live="polite" className="upload-status">
        {progress}
      </p>
      {busy !== null && busy !== 'add' && (
        <button type="button" className="btn" onClick={() => stop.current?.abort()}>
          Stop
        </button>
      )}

      {free.length === 0 && view.links.length > 0 && (
        <p>
          Each of your callsigns has a logbook linked. To link another logbook, ask on <Link to="/account">your account</Link> for its callsign to be linked to
          you.
        </p>
      )}
      {free.length > 0 && (
        <form className="form form--wide" onSubmit={(e) => void add(e)} aria-labelledby="qrz-add-heading">
          <h3 id="qrz-add-heading">{view.links.length ? 'Link another logbook' : 'Link your QRZ logbook'}</h3>
          <p>
            Your logbook’s API key is on QRZ.com under Logbook › Settings › API key. QRZ’s key can also change your logbook, but this site only ever reads with
            it. Pulling needs a QRZ subscription that includes the logbook API.
          </p>
          {free.length > 1 ? (
            <div className="field">
              <label htmlFor="qrz-callsign">Callsign</label>
              <select id="qrz-callsign" value={callsign} onChange={(e) => setForm((f) => ({ ...f, callsign: e.target.value }))}>
                {free.map((c) => (
                  <option key={c.callsign} value={c.callsign}>
                    {c.callsign}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <p>For {callsign}.</p>
          )}
          <KeyInput id="qrz-key" label="Logbook API key" value={form.key} onChange={(key) => setForm((f) => ({ ...f, key }))} />
          <fieldset className="choices">
            <legend>Where should the key be kept?</legend>
            <label className="check">
              <input type="radio" name="qrz-storage" checked={form.storage === 'device'} onChange={() => setForm((f) => ({ ...f, storage: 'device' }))} />{' '}
              <span>
                <strong>Keep on this device only</strong>
                <span className="field__hint"> The site never stores it. You pull from here with a button.</span>
              </span>
            </label>
            {view.siteKeys && (
              <label className="check">
                <input type="radio" name="qrz-storage" checked={form.storage === 'site'} onChange={() => setForm((f) => ({ ...f, storage: 'site' }))} />{' '}
                <span>
                  <strong>Keep on the site and pull every day</strong>
                  <span className="field__hint"> Stored locked, used only to read your logbook once a day. You can remove it at any time.</span>
                </span>
              </label>
            )}
          </fieldset>
          <button type="submit" className="btn btn--primary" disabled={off || !form.key.trim()}>
            Add
          </button>
        </form>
      )}
    </section>
  );
}
