/**
 * 024 `/organiser/contests/new` and `/organiser/contests/:id` (contracts/ui.md): a contest through
 * its year from the site. Paste or upload a rules file, see every problem and the rules page it
 * would publish, save a draft, publish, amend (with the rules-page diff), make an overdue step and
 * adjust during judging. Finalising stays on the command line (constitution I): the page shows what
 * blocks it and the command. Loaded as its own chunk (the engine comes with it).
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type RefObject } from 'react';
import { ApiClientError, Link, useRouter } from '@sdarc/radio-kit/web';
import { FUN_KINDS, validateContest, type Issue } from '@worked-all/rules-engine';
import { ErrorSummary, Field, Notice } from '../frame/forms.js';
import { Explained } from '../frame/InfoTip.js';
import { PageBanner } from '../frame/PageBanner.js';
import { Tick } from '../frame/Tick.js';
import { useRequireSignIn } from '../lib/require-sign-in.js';
import { api } from '../lib/site.js';
import { CodeEditor, type CodeEditorHandle } from '../editor/CodeEditor.js';
import { ConfirmDialog } from '../organiser/ConfirmDialog.js';
import { locateIssues, problemsOf, type Located } from '../playground/Issues.js';
import { useRulesPreview } from '../organiser/preview.js';
import { RulesView, type RulesViewData } from '../public/rules-view.js';

interface Adjustment {
  id: number;
  callsign: string;
  kind: string;
  effect: string;
  publicReason: string;
  undoneAt?: number | null;
}

interface Stored {
  id: string;
  title: string;
  status: string;
  rules: unknown;
  rulesHash: string;
  next: { to: string; at: number; text: string } | null;
  due: { from: string; to: string }[];
  adjustments: Adjustment[];
  finalise: { blockers: string[]; command: string } | null;
  /** 026 (US5): the fun-award settings; null for a draft, absent from older responses. */
  funAwards?: { enabled: boolean; leftOut: string[] } | null;
}

type Parsed =
  { kind: 'empty' } | { kind: 'not-json'; message: string } | { kind: 'checked'; doc: unknown; ok: boolean; issues: Issue[]; id?: string; title?: string };

function parse(text: string): Parsed {
  if (!text.trim()) return { kind: 'empty' };
  let doc: unknown;
  try {
    doc = JSON.parse(text);
  } catch (e) {
    return { kind: 'not-json', message: e instanceof Error ? e.message : String(e) };
  }
  const v = validateContest(doc);
  return v.ok
    ? { kind: 'checked', doc, ok: true, issues: v.warnings, id: v.contest.id, title: v.contest.title }
    : { kind: 'checked', doc, ok: false, issues: [...v.errors, ...v.warnings] };
}

function RulesInput({
  text,
  setText,
  editor,
  located,
}: {
  text: string;
  setText: (t: string) => void;
  editor: RefObject<CodeEditorHandle | null>;
  located: readonly Located[];
}) {
  const [fileError, setFileError] = useState<string | null>(null);
  const problems = useMemo(() => problemsOf(located), [located]);
  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (f.size > 64 * 1024) return setFileError('That file is larger than 64 KB, the most a rules file can be here.');
    setFileError(null);
    setText(await f.text());
  };
  return (
    <div className="organiser-rules-input">
      <p id="rules-text-label" className="editor-label">
        Rules file (JSON)
      </p>
      <p id="rules-text-hint" className="field__hint">
        Paste the file here, or upload it below. It's checked as you type, with suggestions and help from the rules reference. Tab indents; press Escape, then
        Tab, to move on.
      </p>
      <CodeEditor ref={editor} value={text} onChange={setText} labelledBy="rules-text-label" describedBy="rules-text-hint" problems={problems} />
      <div className="upload-row">
        <label htmlFor="rules-file">Or upload a .json file</label>
        <input id="rules-file" type="file" accept=".json,application/json" onChange={(e) => void onFile(e)} />
      </div>
      <ErrorSummary message={fileError} />
    </div>
  );
}

function Problems({ parsed, located, onJump }: { parsed: Parsed; located: readonly Located[]; onJump: (from: number, to: number) => void }) {
  if (parsed.kind === 'empty') return null;
  if (parsed.kind === 'not-json') return <ErrorSummary title="The rules aren't valid JSON" message={parsed.message} />;
  return (
    <div className={`notice notice--${parsed.ok ? 'ok' : 'warn'} organiser-check`} role="status">
      <p>
        {parsed.ok ? (
          <strong className="with-tick">
            <Tick />
            Valid: {parsed.title} ({parsed.id}).
          </strong>
        ) : (
          <strong>The rules have errors; fix them before saving.</strong>
        )}
      </p>
      {located.length > 0 && (
        <ul className="organiser-issues" aria-label="Problems in the document">
          {located.map((i, n) => (
            <li key={n}>
              {i.start !== null ? (
                <button type="button" className="link-button" onClick={() => onJump(i.start!, i.end ?? i.start!)}>
                  {i.line !== null ? `Line ${i.line}` : 'Go to it'}
                </button>
              ) : null}{' '}
              <code>{i.path || '/'}</code> {i.message} <span className="muted">({i.code})</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Preview({ doc }: { doc: unknown }) {
  const p = useRulesPreview();
  const r = useMemo(() => p.viewOf(doc), [p, doc]);
  return (
    <details className="organiser-preview">
      <summary>Preview the rules page</summary>
      {p.error ? <Notice tone="warn">{p.error}</Notice> : !p.ready ? <p role="status">Loading…</p> : null}
      {r.error && <Notice tone="warn">{r.error}</Notice>}
      {r.view && <RulesView view={r.view as unknown as RulesViewData} />}
    </details>
  );
}

function Diff({ before, after }: { before: unknown; after: unknown }) {
  const p = useRulesPreview();
  const lines = useMemo(() => p.diffOf(before, after)?.filter((l) => l.op !== ' ') ?? null, [p, before, after]);
  if (!p.ready) return <p role="status">Working out the changes to the rules page…</p>;
  if (!lines) return null;
  return (
    <section aria-labelledby="org-diff">
      <h2 id="org-diff" className="h3">
        Rules page changes
      </h2>
      {lines.length === 0 ? (
        <p>The rules page is the same.</p>
      ) : (
        <ul className="playground-diff">
          {lines.map((l, i) => (
            <li key={i} className={l.op === '+' ? 'playground-diff__added' : 'playground-diff__removed'}>
              {l.op === '+' ? '+ added: ' : '− removed: '}
              {l.text || '(blank line)'}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Adjust({ c, onChange }: { c: Stored; onChange: () => void }) {
  const [kind, setKind] = useState<'points' | 'disqualify' | 'disallow'>('points');
  const [callsign, setCallsign] = useState('');
  const [board, setBoard] = useState('');
  const [amount, setAmount] = useState('');
  const [fingerprint, setFingerprint] = useState('');
  const [publicReason, setPublicReason] = useState('');
  const [privateNote, setPrivateNote] = useState('');
  return (
    <section className="card organiser-section" aria-labelledby="org-adjust">
      <h2 id="org-adjust">
        <Explained
          label="About adjustments"
          info={
            <>
              Judges' changes during judging: points added or taken off a table, a disqualification, or one contact disallowed. The public reason is shown to
              everyone, so don't name the other station there.
            </>
          }
        >
          Adjustments
        </Explained>
      </h2>
      {c.adjustments.length === 0 ? (
        <p>No adjustments yet.</p>
      ) : (
        <ul className="organiser-list">
          {c.adjustments.map((a) => (
            <li key={a.id}>
              {a.callsign}: {a.effect} ({a.publicReason}){a.undoneAt ? ' (undone)' : ''}{' '}
              {!a.undoneAt && (
                <ConfirmDialog
                  label={`Undo adjustment ${a.id}`}
                  confirmLabel="Undo"
                  title={`Undo adjustment ${a.id}?`}
                  small
                  onConfirm={async ({ reason }) => {
                    await api.post(`/organiser/contests/${c.id}/adjustments/${a.id}/undo`, { reason });
                    onChange();
                  }}
                />
              )}
            </li>
          ))}
        </ul>
      )}
      <fieldset className="organiser-adjust">
        <legend>New adjustment</legend>
        <div className="field">
          <label htmlFor="adj-kind" className="label">
            Kind
          </label>
          <select id="adj-kind" className="input" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
            <option value="points">Points (±N on one table)</option>
            <option value="disqualify">Disqualify</option>
            <option value="disallow">Disallow one contact</option>
          </select>
        </div>
        <Field label="Callsign" name="adj-call" autoComplete="off" autoCapitalize="characters" value={callsign} onChange={(e) => setCallsign(e.target.value)} />
        {kind !== 'disallow' && (
          <Field
            label={kind === 'points' ? 'Table (id)' : 'Table (id; leave empty for the whole contest)'}
            name="adj-board"
            autoComplete="off"
            value={board}
            onChange={(e) => setBoard(e.target.value)}
          />
        )}
        {kind === 'points' && (
          <Field label="Amount (for example -5 or 10)" name="adj-amount" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} />
        )}
        {kind === 'disallow' && (
          <Field label="Contact fingerprint" name="adj-fp" autoComplete="off" value={fingerprint} onChange={(e) => setFingerprint(e.target.value)} />
        )}
        <Field label="Public reason (shown to everyone)" name="adj-public" value={publicReason} onChange={(e) => setPublicReason(e.target.value)} />
        <Field label="Private note (organisers only; optional)" name="adj-note" value={privateNote} onChange={(e) => setPrivateNote(e.target.value)} />
        <ConfirmDialog
          label="Make the adjustment"
          title={`Adjust ${callsign.trim().toUpperCase() || 'this entrant'} in ${c.title}?`}
          disabled={!callsign.trim() || !publicReason.trim()}
          onConfirm={async ({ reason }) => {
            await api.post(`/organiser/contests/${c.id}/adjustments`, { kind, callsign, board, amount, fingerprint, publicReason, privateNote, reason });
            setCallsign('');
            setPublicReason('');
            setPrivateNote('');
            onChange();
          }}
        />
      </fieldset>
    </section>
  );
}

function Finalising({ f }: { f: NonNullable<Stored['finalise']> }) {
  return (
    <section className="card organiser-section" aria-labelledby="org-final">
      <h2 id="org-final">
        <Explained
          label="Why on the command line?"
          info={
            <>
              Finalising rebuilds the whole contest's results, awards and certificates. That's too much work for one request on Cloudflare's free plan, so it
              runs on a computer with the club's Cloudflare access.
            </>
          }
        >
          Finalising
        </Explained>
      </h2>
      {f.blockers.length ? (
        <ul>
          {f.blockers.map((b) => (
            <li key={b}>{b}</li>
          ))}
        </ul>
      ) : (
        <p>Ready to finalise.</p>
      )}
      <p>The site's owner finalises with:</p>
      <code className="organiser-command">{f.command}</code>
    </section>
  );
}

const titleCase = (label: string) => label.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());

/** 026 (US5): whether the contest gives fun awards and which are left out, with the command to change it. */
export function funAwardsLine(f: { enabled: boolean; leftOut: string[] }): string {
  if (!f.enabled) return 'Fun awards: off';
  const out = FUN_KINDS.filter((k) => f.leftOut.includes(k.id)).map((k) => titleCase(k.label));
  return out.length ? `Fun awards: on (${FUN_KINDS.length - out.length}; left out: ${out.join(', ')})` : `Fun awards: on (all ${FUN_KINDS.length})`;
}

function FunAwards({ id, f }: { id: string; f: { enabled: boolean; leftOut: string[] } }) {
  return (
    <section className="card organiser-section" aria-labelledby="org-fun">
      <h2 id="org-fun">Fun awards</h2>
      <p>{funAwardsLine(f)}</p>
      <p>Unofficial awards, just for fun, given with the final results. To preview or change them, the site's owner runs:</p>
      <code className="organiser-command">npm run admin -- results fun {id}</code>
      <code className="organiser-command">npm run admin -- results fun {id} on --leave-out night-owl,marathon --reason "…"</code>
    </section>
  );
}

export default function OrganiserContest({ contestId }: { contestId: string | null }) {
  const redirecting = useRequireSignIn();
  const { navigate } = useRouter();
  const [stored, setStored] = useState<Stored | null>(null);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [text, setText] = useState('');
  const load = useCallback(() => {
    if (!contestId) return;
    api.get<Stored>(`/organiser/contests/${encodeURIComponent(contestId)}`).then(
      (r) => {
        setStored(r);
        setText((t) => t || JSON.stringify(r.rules, null, 2));
      },
      (e) => {
        if (e instanceof ApiClientError && e.status === 404) setMissing(true);
        else setError(api.errorText(e));
      },
    );
  }, [contestId]);
  useEffect(() => {
    if (!redirecting) load();
  }, [load, redirecting]);
  const parsed = useMemo(() => parse(text), [text]);
  const editor = useRef<CodeEditorHandle>(null);
  const located = useMemo(() => (parsed.kind === 'checked' ? locateIssues(text, parsed.issues) : []), [parsed, text]);
  const valid = parsed.kind === 'checked' && parsed.ok;
  if (redirecting) return null;

  const title = stored ? stored.title : contestId ? contestId : 'New contest';
  const amendable = stored && ['published', 'open', 'closed'].includes(stored.status);
  const changed = stored && valid && JSON.stringify(parsed.doc) !== JSON.stringify(stored.rules);

  return (
    <>
      <PageBanner pill="Organisers" title={title} subtitle={stored ? `${stored.id} · ${stored.status}` : 'Paste or upload a rules file'} art="book">
        <p className="crumbs hero__crumbs">
          <Link to="/organiser#contests">← Organisers</Link>
        </p>
      </PageBanner>
      <div className="organiser-page">
        {missing && <Notice tone="warn">There's no contest {contestId}, or this page is for organisers only.</Notice>}
        <ErrorSummary message={error} />
        {done && <Notice tone="ok">{done}</Notice>}
        {stored?.status === 'judging' || stored?.status === 'final' ? null : (
          <section className="card organiser-section" aria-labelledby="org-rules">
            <h2 id="org-rules">{stored ? (stored.status === 'draft' ? 'Rules (draft)' : 'Amend the rules') : 'Rules'}</h2>
            {stored && stored.status !== 'draft' && (
              <p>
                Published rules change only by an audited amendment, shown in the contest's changelog. Every entry is re-scored. To see projected standings
                first, use <code>npm run admin -- contest amend</code>.
              </p>
            )}
            <div className="organiser-rules-form">
              <RulesInput text={text} setText={setText} editor={editor} located={located} />
              <Problems parsed={parsed} located={located} onJump={(from, to) => editor.current?.select(from, to)} />
              {stored && amendable && changed && <Diff before={stored.rules} after={parsed.doc} />}
              <div className="row">
                {(!stored || stored.status === 'draft') && (
                  <ConfirmDialog
                    label="Save as draft"
                    title={`Save ${parsed.kind === 'checked' && parsed.id ? parsed.id : 'this contest'} as a draft?`}
                    disabled={!valid}
                    onConfirm={async ({ reason }) => {
                      const r = await api.post<{ id: string }>('/organiser/contests/draft', { rules: text, reason });
                      setDone(`Saved ${r.id} as a draft. Only organisers can see it.`);
                      if (!stored) navigate(`/organiser/contests/${r.id}`);
                      else load();
                    }}
                  >
                    <p>Drafts aren't shown on the site until they're published.</p>
                  </ConfirmDialog>
                )}
                {stored?.status === 'draft' && (
                  <ConfirmDialog
                    label="Publish…"
                    confirmLabel="Publish"
                    title={`Publish ${stored.title}?`}
                    typed={stored.id}
                    onConfirm={async ({ reason, confirm }) => {
                      await api.post(`/organiser/contests/${stored.id}/publish`, { reason, confirm });
                      setDone(`${stored.title} is published.`);
                      load();
                    }}
                  >
                    <p>The stored draft is published as it is. Its rules are then fixed: changing them needs an audited amendment.</p>
                  </ConfirmDialog>
                )}
                {amendable && (
                  <ConfirmDialog
                    label="Amend…"
                    confirmLabel="Amend the rules"
                    title={`Amend ${stored!.title}?`}
                    typed={stored!.id}
                    disabled={!changed}
                    onConfirm={async ({ reason, confirm }) => {
                      const r = await api.post<{ summary: string; queued: number }>(`/organiser/contests/${stored!.id}/amend`, {
                        rules: text,
                        reason,
                        confirm,
                        fromHash: stored!.rulesHash,
                      });
                      setDone(`Amended: ${r.summary}. ${r.queued} entries are re-scored over the next few minutes.`);
                      setText('');
                      load();
                    }}
                  >
                    <p>Every entry is re-scored under the amended rules, and the changelog says what changed.</p>
                  </ConfirmDialog>
                )}
              </div>
              {valid && <Preview doc={(parsed as { doc: unknown }).doc} />}
            </div>
          </section>
        )}
        {stored && stored.due.length > 0 && (
          <section className="card organiser-section" aria-labelledby="org-due">
            <h2 id="org-due">Overdue step</h2>
            <p>
              The scheduled job hasn't made {stored.due.map((s) => `${s.from} → ${s.to}`).join(', ')} yet. It normally runs every five minutes; if the step is
              still overdue, make it now.
            </p>
            <ConfirmDialog
              label="Make the overdue step now…"
              confirmLabel="Make it now"
              title={`Move ${stored.title} on?`}
              typed={stored.id}
              onConfirm={async ({ reason, confirm }) => {
                await api.post(`/organiser/contests/${stored.id}/advance`, { reason, confirm });
                setDone(`${stored.title} moved on.`);
                load();
              }}
            />
          </section>
        )}
        {stored && !stored.due.length && stored.next && (
          <p className="muted">
            Next: {stored.next.to} on {stored.next.text} (automatic).
          </p>
        )}
        {stored?.status === 'judging' && <Adjust c={stored} onChange={load} />}
        {stored?.finalise && <Finalising f={stored.finalise} />}
        {stored?.funAwards && <FunAwards id={stored.id} f={stored.funAwards} />}
      </div>
    </>
  );
}
