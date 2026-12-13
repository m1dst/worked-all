/**
 * 032: "QRZ logbooks" on the Account page (contracts/ui.md; US2, US3). Each linked logbook: where its
 * key is kept, the last pull and the next, a paused link's way out, and Pull now, Change where it's
 * kept and Remove. Below, the last 10 pulls. Status is always said in words, never by colour.
 */
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from '@sdarc/radio-kit/web';
import { Notice } from '../../frame/forms.js';
import { api, formatUtc } from '../../lib/site.js';
import { forgetDeviceKey } from './device-keys.js';
import { KeyInput } from './KeyInput.js';
import type { QrzLink, QrzOverview } from './QrzPanel.js';
import { plural, pullErrorText } from './text.js';

export interface QrzPullRow {
  at: number;
  callsign: string;
  trigger: 'schedule' | 'now' | 'button' | null;
  added: number;
  changed: number;
  removed: number;
  outcome: string | null;
}

const OUTCOME: Record<string, string> = {
  ok: 'Done',
  empty: 'Nothing new',
  refused: 'QRZ refused the key',
  failed: 'QRZ didn’t answer',
  unreadable: 'QRZ’s reply couldn’t be read',
};
const TRIGGER: Record<string, string> = { schedule: 'Daily', now: 'Pull now', button: 'From your device' };

const outcomeText = (o: string | null) => (o ? (OUTCOME[o] ?? o) : '');

function lastPull(l: QrzLink): string {
  if (!l.lastPullAt) return 'Not pulled yet.';
  const what = [plural(l.lastAdded, 'contact') + ' added', ...(l.lastChanged ? [`${plural(l.lastChanged, 'contact')} changed`] : [])].join(', ');
  return `${formatUtc(l.lastPullAt)}: ${what}. ${outcomeText(l.lastOutcome)}.`;
}

export function QrzLogbooks({ owner }: { owner: string }) {
  const [view, setView] = useState<(QrzOverview & { pulls: QrzPullRow[] }) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [keys, setKeys] = useState<Record<number, string>>({});
  const [moveTo, setMoveTo] = useState<Record<number, string>>({});
  const [askKey, setAskKey] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      setView(await api.get<QrzOverview & { pulls: QrzPullRow[] }>('/me/qrz'));
    } catch {
      setView(null);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  if (!view) return null;
  const free = view.callsigns.filter((c) => !view.links.some((l) => l.callsign === c.callsign));

  const act = async (link: QrzLink, path: string, body: object, done: (r: unknown) => string | null) => {
    setError(null);
    setNote(null);
    setBusy(link.id);
    try {
      const r = await api.post(path, body);
      setNote(done(r));
      setKeys((k) => ({ ...k, [link.id]: '' }));
      setAskKey(null);
      await load();
    } catch (err) {
      setError(pullErrorText(err));
    } finally {
      setBusy(null);
    }
  };

  const pullNow = (l: QrzLink) =>
    act(l, `/me/qrz/links/${l.id}/pull`, {}, (r) => {
      const added = (r as { added?: number }).added;
      return added === undefined ? `${l.callsign} will be pulled shortly.` : `Pulling ${l.callsign}: ${plural(added, 'contact')} added so far.`;
    });
  const remove = (l: QrzLink) =>
    act(l, `/me/qrz/links/${l.id}/remove`, {}, () => {
      forgetDeviceKey(owner, l.id);
      return `${l.callsign}’s logbook is no longer linked. Contacts already sent stay.`;
    });
  const toDevice = (l: QrzLink) =>
    act(l, `/me/qrz/links/${l.id}`, { storage: 'device' }, () => `The site no longer keeps ${l.callsign}’s key. Pull it from the upload page.`);
  const withKey = (l: QrzLink, body: object, done: string) => (e: FormEvent) => {
    e.preventDefault();
    const key = (keys[l.id] ?? '').trim();
    if (!key) {
      setError(`Give the key for ${l.callsign}.`);
      return;
    }
    void act(l, `/me/qrz/links/${l.id}`, { ...body, key }, () => {
      if ('storage' in body) forgetDeviceKey(owner, l.id);
      return done;
    });
  };
  const move = (l: QrzLink) => (e: FormEvent) => {
    e.preventDefault();
    const to = moveTo[l.id] ?? free[0]?.callsign;
    if (to) void act(l, `/me/qrz/links/${l.id}`, { callsign: to }, () => `The logbook now counts for ${to}.`);
  };

  return (
    <section aria-labelledby="acc-qrz">
      <h2 id="acc-qrz">QRZ logbooks</h2>
      {error && (
        <p className="field__error" role="alert">
          {error}
        </p>
      )}
      {note && <Notice tone="ok">{note}</Notice>}
      {view.links.length === 0 ? (
        <p>
          No QRZ logbook is linked. <Link to="/upload">Link one on the upload page</Link>.
        </p>
      ) : (
        <ul className="qrz-links">
          {view.links.map((l) => (
            <li key={l.id} className="card">
              <h3>{l.callsign}</h3>
              <dl className="facts">
                <dt>Key</dt>
                <dd>{l.storage === 'site' ? `Kept on the site, ending …${l.keyTail}` : 'Kept on your device'}</dd>
                <dt>Last pull</dt>
                <dd>{lastPull(l)}</dd>
                {l.storage === 'site' && !l.paused && (
                  <>
                    <dt>Next pull</dt>
                    <dd>{l.pulling ? 'Under way' : l.nextDueAt ? formatUtc(l.nextDueAt) : 'Not set'}</dd>
                  </>
                )}
              </dl>
              {l.paused === 'refused' && (
                <form onSubmit={withKey(l, {}, `${l.callsign}’s key works again.`)}>
                  <p>Paused: QRZ refused the key, so the site has stopped pulling. Give the key again, or a new one, to start again.</p>
                  <KeyInput
                    id={`qrz-acc-key-${l.id}`}
                    label={`Key for ${l.callsign}`}
                    value={keys[l.id] ?? ''}
                    onChange={(v) => setKeys((k) => ({ ...k, [l.id]: v }))}
                  />
                  <button type="submit" className="btn btn--primary" disabled={busy !== null}>
                    Use this key
                  </button>
                </form>
              )}
              {l.paused === 'alias' && (
                <form onSubmit={move(l)}>
                  <p>Paused: {l.callsign} is no longer one of your callsigns. Move this logbook to one you hold, or remove it.</p>
                  {free.length > 0 && (
                    <div className="field">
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
                    </div>
                  )}
                  {free.length > 0 && (
                    <button type="submit" className="btn" disabled={busy !== null}>
                      Move
                    </button>
                  )}
                </form>
              )}
              {askKey === l.id && (
                <form onSubmit={withKey(l, { storage: 'site' }, `The site now keeps ${l.callsign}’s key and pulls it every day.`)}>
                  <KeyInput
                    id={`qrz-site-key-${l.id}`}
                    label={`Key for ${l.callsign}`}
                    value={keys[l.id] ?? ''}
                    onChange={(v) => setKeys((k) => ({ ...k, [l.id]: v }))}
                    hint="The site keeps it locked and uses it only to read your logbook once a day."
                  />
                  <button type="submit" className="btn btn--primary" disabled={busy !== null}>
                    Keep on the site
                  </button>
                </form>
              )}
              <div className="row">
                {l.storage === 'site' && !l.paused && (
                  <button type="button" className="btn btn--primary" disabled={busy !== null} onClick={() => void pullNow(l)}>
                    Pull now
                  </button>
                )}
                {l.storage === 'site' ? (
                  <button type="button" className="btn" disabled={busy !== null} onClick={() => void toDevice(l)}>
                    Keep the key on my device instead
                  </button>
                ) : (
                  view.siteKeys &&
                  askKey !== l.id && (
                    <button type="button" className="btn" disabled={busy !== null} onClick={() => setAskKey(l.id)}>
                      Keep the key on the site instead
                    </button>
                  )
                )}
                <button type="button" className="btn" disabled={busy !== null} onClick={() => void remove(l)}>
                  Remove
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {view.pulls.length > 0 && (
        <>
          <h3>Recent pulls</h3>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">When (UTC)</th>
                  <th scope="col">Logbook</th>
                  <th scope="col">How</th>
                  <th scope="col">Added</th>
                  <th scope="col">Changed</th>
                  <th scope="col">Outcome</th>
                </tr>
              </thead>
              <tbody>
                {view.pulls.map((p, i) => (
                  <tr key={i}>
                    <td>{formatUtc(p.at)}</td>
                    <td>{p.callsign}</td>
                    <td>{p.trigger ? (TRIGGER[p.trigger] ?? p.trigger) : ''}</td>
                    <td>{p.added.toLocaleString('en-GB')}</td>
                    <td>{(p.changed + p.removed).toLocaleString('en-GB')}</td>
                    <td>{outcomeText(p.outcome)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
