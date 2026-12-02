/**
 * Enter a contest (004 US2, FR-015–FR-022): the entry rule in the rules page's words, your
 * eligibility and club, your declarations (locked ones say why), and enter / save / withdraw.
 * If the session ends mid-way, choices are kept in sessionStorage until the entry is saved.
 */
import { useCallback, useEffect, useState } from 'react';
import { ApiClientError, Link, useRouter } from '@sdarc/radio-kit/web';
import { useRequireSignIn } from '../lib/require-sign-in.js';
import { ErrorSummary, Notice } from '../frame/forms.js';
import { api, formatUtc } from '../lib/site.js';

interface Declaration {
  id: string;
  label: string;
  options: string[];
  lock: 'never' | 'on-first-upload';
}
interface EntrySummary {
  contestId: string;
  title: string;
  status: 'incomplete' | 'active' | 'withdrawn';
  group: string | null;
  declarations: Record<string, string>;
  enteredAt: string;
  firstUploadAt: string | null;
  locked: Record<string, boolean>;
}
interface EntryPage {
  contest: { id: string; title: string; status: string; entryOpen: boolean; rule: string; groupLabel?: string; declarations: Declaration[] };
  me?: { eligible: boolean; reason?: string; group: string | null; entry?: EntrySummary };
}

const pendingKey = (id: string) => `wa:pending-entry:${id}`;
function loadPending(id: string): Record<string, string> {
  try {
    return JSON.parse(window.sessionStorage.getItem(pendingKey(id)) ?? '{}') as Record<string, string>;
  } catch {
    return {};
  }
}
function savePending(id: string, v: Record<string, string> | null) {
  try {
    if (v) window.sessionStorage.setItem(pendingKey(id), JSON.stringify(v));
    else window.sessionStorage.removeItem(pendingKey(id));
  } catch {
    /* storage unavailable */
  }
}

export function Enter({ contestId }: { contestId: string }) {
  const redirecting = useRequireSignIn();
  const { path, navigate } = useRouter();
  const [page, setPage] = useState<EntryPage | null>(null);
  const [choices, setChoices] = useState<Record<string, string>>(() => loadPending(contestId));
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const p = await api.get<EntryPage>(`/contests/${encodeURIComponent(contestId)}/entry`);
      setPage(p);
      setChoices((c) => ({ ...(p.me?.entry?.declarations ?? {}), ...c }));
    } catch (e) {
      setError(api.errorText(e));
    }
  }, [contestId]);
  useEffect(() => {
    if (!redirecting) void load();
  }, [redirecting, load]);

  const act = async (what: 'enter' | 'save' | 'withdraw') => {
    setError(null);
    setDone(null);
    setBusy(true);
    const base = `/contests/${encodeURIComponent(contestId)}/entry`;
    try {
      const declarations = Object.fromEntries(Object.entries(choices).filter(([k]) => !page?.me?.entry?.locked[k]));
      if (what === 'withdraw') await api.post(`${base}/withdraw`, {});
      else if (what === 'save') await api.post(`${base}/declarations`, { declarations });
      else await api.post(base, { declarations });
      savePending(contestId, null);
      setDone(
        what === 'withdraw'
          ? 'You have withdrawn from this contest. You can enter again until uploads close.'
          : what === 'save'
            ? 'Your choices are saved.'
            : 'You have entered.',
      );
      await load();
    } catch (e) {
      if (e instanceof ApiClientError && (e.code === 'SESSION_EXPIRED' || e.code === 'UNAUTHENTICATED')) {
        savePending(contestId, choices);
        navigate(`/signin?next=${encodeURIComponent(path)}`);
        return;
      }
      setError(api.errorText(e));
    } finally {
      setBusy(false);
    }
  };

  if (redirecting) return <h1 tabIndex={-1}>Enter a contest</h1>;
  if (!page)
    return (
      <>
        <h1 tabIndex={-1}>Enter a contest</h1>
        <ErrorSummary message={error} />
        {!error && <p>Loading…</p>}
      </>
    );

  const { contest, me } = page;
  const entry = me?.entry;
  const entered = entry && entry.status !== 'withdrawn';
  const missing = contest.declarations.filter((d) => !choices[d.id]);

  return (
    <>
      <h1 tabIndex={-1}>Enter {contest.title}</h1>
      <p>
        <strong>Who can enter:</strong> {contest.rule}
      </p>
      <ErrorSummary message={error} />
      {done && <Notice tone="ok">{done}</Notice>}

      {me && !me.eligible && !entered && (
        <div className="notice notice--warn" role="status">
          <p>
            <strong>You can't enter this contest.</strong> {contest.rule}
          </p>
          {me.reason && <p>{me.reason}</p>}
        </div>
      )}

      {entry && (
        <p className={`status status--${entry.status}`}>
          {entry.status === 'active' && <>Entered ✓ (since {formatUtc(entry.enteredAt)})</>}
          {entry.status === 'incomplete' && <>Entry not complete: choose your {missing.map((d) => d.label.toLowerCase()).join(' and ')} below.</>}
          {entry.status === 'withdrawn' && <>Withdrawn. You can enter again until uploads close.</>}
        </p>
      )}

      {(me?.group ?? entry?.group) && (
        <p>
          {contest.groupLabel ?? 'Group'}: <strong>{entry?.group ?? me?.group}</strong>
        </p>
      )}
      {entry?.firstUploadAt && <p>First log accepted {formatUtc(entry.firstUploadAt)}.</p>}

      {contest.declarations.map((d) => {
        const locked = !!entry?.locked[d.id];
        return (
          <fieldset key={d.id} className="choices" disabled={locked || !contest.entryOpen}>
            <legend>{d.label}</legend>
            {locked && <p className="field__hint">Locked: chosen at your first upload. Ask the organiser if it needs correcting.</p>}
            {d.options.map((o) => (
              <label key={o} className="check">
                <input
                  type="radio"
                  name={`decl-${d.id}`}
                  value={o}
                  checked={choices[d.id] === o}
                  disabled={locked || !contest.entryOpen}
                  onChange={() => setChoices((c) => ({ ...c, [d.id]: o }))}
                />{' '}
                {o}
              </label>
            ))}
          </fieldset>
        );
      })}

      {!contest.entryOpen && <Notice>Entry to this contest has closed.</Notice>}
      {contest.entryOpen && me && (
        <div className="row">
          {!entered && me.eligible && (
            <button type="button" className="btn btn--primary" disabled={busy} onClick={() => void act('enter')}>
              {entry?.status === 'withdrawn' ? 'Enter again' : 'Enter'}
            </button>
          )}
          {entered && contest.declarations.length > 0 && (
            <button type="button" className="btn btn--primary" disabled={busy} onClick={() => void act('save')}>
              Save choices
            </button>
          )}
          {entered && (
            <button type="button" className="btn" disabled={busy} onClick={() => void act('withdraw')}>
              Withdraw
            </button>
          )}
        </div>
      )}
      <p>
        <Link to="/account">Your entries</Link>
      </p>
    </>
  );
}
