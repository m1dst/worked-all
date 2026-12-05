/**
 * Add one contact by hand (005 US4; contracts/pages.md `/contacts/new`): for entrants without an
 * ADIF log, or a contact the log missed. Callsign, UTC date and time, band, mode, and the custom
 * values the open contests ask for. Errors appear next to their field; the result is an upload's.
 */
import { useEffect, useState, type FormEvent } from 'react';
import { BANDS } from '@sdarc/radio-kit/ham';
import { ApiClientError, Link } from '@sdarc/radio-kit/web';
import { ErrorSummary, Notice } from '../frame/forms.js';
import { useRequireSignIn } from '../lib/require-sign-in.js';
import { api } from '../lib/site.js';
import type { Bootstrap } from '../upload/preview.js';

interface CustomInput {
  contestId: string;
  contestTitle: string;
  field: string;
  label: string;
  options: string[] | null;
}

interface AddResult {
  batch: { accepted: number; duplicate: number };
  finished: { id: string; score: Record<string, number>; newCredits: number; held?: string; job?: { id: number } }[];
}

const MODES = ['SSB', 'CW', 'FM', 'AM', 'FT8', 'FT4', 'RTTY', 'PSK31', 'DIGITALVOICE'];

export function NewContact() {
  const redirecting = useRequireSignIn();
  const [boot, setBoot] = useState<Bootstrap | null>(null);
  const [customs, setCustoms] = useState<CustomInput[]>([]);
  const [form, setForm] = useState({ call: '', date: '', time: '', band: '', mode: 'SSB' });
  const [custom, setCustom] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (redirecting) return;
    void (async () => {
      try {
        const b = await api.get<Bootstrap>('/scoring/bootstrap');
        setBoot(b);
        const out: CustomInput[] = [];
        for (const c of b.contests) {
          for (const f of c.rules.customFields ?? []) {
            const listName = 'list' in f.validSet ? (f.validSet as { list: string }).list : null;
            const version = listName ? c.versions.lists[listName] : undefined;
            let options: string[] | null = null;
            if (version) {
              const at = version.lastIndexOf('@');
              const snap = await api.get<{ entries: { value: string }[] }>(
                `/refdata/lists/${encodeURIComponent(version.slice(0, at))}/${encodeURIComponent(version.slice(at + 1))}`,
              );
              options = snap.entries.map((e) => e.value).sort();
            }
            out.push({ contestId: c.id, contestTitle: c.title, field: f.id, label: f.label, options });
          }
        }
        setCustoms(out);
      } catch (e) {
        setError(api.errorText(e));
      }
    })();
  }, [redirecting]);

  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }));
  const key = (c: CustomInput) => `${c.contestId}.${c.field}`;

  const validate = () => {
    const e: Record<string, string> = {};
    if (!/^[A-Z0-9/]{3,15}$/i.test(form.call.trim())) e.call = 'Enter the callsign you worked.';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(form.date)) e.date = 'Enter the UTC date.';
    if (!/^\d{2}:\d{2}$/.test(form.time)) e.time = 'Enter the UTC time.';
    if (!form.band) e.band = 'Choose a band.';
    if (!form.mode.trim()) e.mode = 'Enter a mode.';
    for (const c of customs) {
      const v = (custom[key(c)] ?? '').trim().toUpperCase();
      if (v && c.options && !c.options.includes(v)) e[key(c)] = `Choose a ${c.label.toLowerCase()} from the list.`;
    }
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    setError(null);
    setResult(null);
    if (!validate()) return;
    setBusy(true);
    try {
      const values: Record<string, Record<string, string>> = {};
      for (const c of customs) {
        const v = (custom[key(c)] ?? '').trim().toUpperCase();
        if (v) values[c.contestId] = { ...values[c.contestId], [c.field]: v };
      }
      const r = await api.post<AddResult>('/contacts', {
        record: {
          call: form.call.trim().toUpperCase(),
          date: form.date.replace(/-/g, ''),
          time: `${form.time.replace(':', '')}00`,
          band: form.band,
          mode: form.mode.trim().toUpperCase(),
        },
        ...(Object.keys(values).length ? { custom: values } : {}),
      });
      const title = (id: string) => boot?.contests.find((c) => c.id === id)?.title ?? id;
      if (r.batch.duplicate) setResult('You had already uploaded this contact, so nothing changed.');
      else
        setResult(
          r.finished
            .map((f) =>
              f.job
                ? `${title(f.id)}: your score is being updated.`
                : f.held
                  ? `${title(f.id)}: kept until your entry is complete.`
                  : `${title(f.id)}: ${f.newCredits ? `${f.newCredits} new credit${f.newCredits === 1 ? '' : 's'}` : 'no new credit'}, score ${Object.values(f.score)[0] ?? 0}.`,
            )
            .join(' ') || 'Contact added.',
        );
      setForm((f) => ({ ...f, call: '' }));
    } catch (e) {
      if (e instanceof ApiClientError && e.code === 'VALIDATION_FAILED' && typeof e.details?.field === 'string') {
        const field = e.details.field === 'custom' ? (customs[0] ? key(customs[0]) : 'call') : e.details.field;
        setErrors({ [field]: e.message });
      } else setError(api.errorText(e));
    } finally {
      setBusy(false);
    }
  };

  if (redirecting) return <h1 tabIndex={-1}>Add a contact</h1>;
  const field = (id: string, label: string, input: React.ReactNode, hint?: string) => (
    <div className="field">
      <label htmlFor={`nc-${id}`} className="field__label">
        {label}
      </label>
      {hint && (
        <p id={`nc-${id}-hint`} className="field__hint">
          {hint}
        </p>
      )}
      {input}
      {errors[id] && (
        <p id={`nc-${id}-error`} className="field__error">
          {errors[id]}
        </p>
      )}
    </div>
  );
  const describedBy = (id: string, hint = false) => [hint ? `nc-${id}-hint` : '', errors[id] ? `nc-${id}-error` : ''].filter(Boolean).join(' ') || undefined;

  return (
    <>
      <h1 tabIndex={-1}>Add a contact</h1>
      <p>For a contact that isn't in an ADIF log. It counts in every open contest it qualifies for, like an uploaded one.</p>
      <ErrorSummary message={error} />
      {result && <Notice tone="ok">{result}</Notice>}
      <form onSubmit={(e) => void submit(e)} noValidate className="form">
        {field(
          'call',
          'Callsign worked',
          <input
            id="nc-call"
            value={form.call}
            autoCapitalize="characters"
            aria-invalid={!!errors.call || undefined}
            aria-describedby={describedBy('call')}
            onChange={(e) => set('call')(e.target.value)}
          />,
        )}
        {field(
          'date',
          'Date (UTC)',
          <input
            id="nc-date"
            type="date"
            value={form.date}
            aria-invalid={!!errors.date || undefined}
            aria-describedby={describedBy('date')}
            onChange={(e) => set('date')(e.target.value)}
          />,
        )}
        {field(
          'time',
          'Time (UTC)',
          <input
            id="nc-time"
            type="time"
            value={form.time}
            aria-invalid={!!errors.time || undefined}
            aria-describedby={describedBy('time')}
            onChange={(e) => set('time')(e.target.value)}
          />,
        )}
        {field(
          'band',
          'Band',
          <select
            id="nc-band"
            value={form.band}
            aria-invalid={!!errors.band || undefined}
            aria-describedby={describedBy('band')}
            onChange={(e) => set('band')(e.target.value)}
          >
            <option value="">Choose…</option>
            {BANDS.map((b) => (
              <option key={b.band} value={b.band}>
                {b.band}
              </option>
            ))}
          </select>,
        )}
        {field(
          'mode',
          'Mode',
          <>
            <input
              id="nc-mode"
              list="nc-modes"
              value={form.mode}
              aria-invalid={!!errors.mode || undefined}
              aria-describedby={describedBy('mode', true)}
              onChange={(e) => set('mode')(e.target.value)}
            />
            <datalist id="nc-modes">
              {MODES.map((m) => (
                <option key={m} value={m} />
              ))}
            </datalist>
          </>,
          'As your logger records it, such as SSB, CW or FT8.',
        )}
        {customs.map((c) => {
          const id = key(c);
          const listId = `nc-opts-${c.contestId}-${c.field}`;
          return field(
            id,
            `${c.label} (${c.contestTitle})`,
            <>
              <input
                id={`nc-${id}`}
                list={c.options ? listId : undefined}
                value={custom[id] ?? ''}
                aria-invalid={!!errors[id] || undefined}
                aria-describedby={describedBy(id, true)}
                onChange={(e) => setCustom((x) => ({ ...x, [id]: e.target.value }))}
              />
              {c.options && (
                <datalist id={listId}>
                  {c.options.map((o) => (
                    <option key={o} value={o} />
                  ))}
                </datalist>
              )}
            </>,
            c.options ? `Choose from the ${c.label.toLowerCase()} list. Leave it empty if this contact isn't for ${c.contestTitle}.` : undefined,
          );
        })}
        <div className="row">
          <button type="submit" className="btn btn--primary" disabled={busy || !boot}>
            Add contact
          </button>
        </div>
      </form>
      <p>
        <Link to="/upload">Upload a log instead</Link>
      </p>
    </>
  );
}
