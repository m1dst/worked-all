/**
 * 023 (ADR-0024): an optional secrets file pasted into the playground. It is checked against the
 * rules document's fingerprints, period by period, and handed to scoring only when every period
 * matches. Nothing leaves the browser.
 */
import { useEffect, useState } from 'react';
import { checkSecrets, type Contest, type SecretScope, type SecretsFile } from '@worked-all/rules-engine';

export type SecretsState = { kind: 'none' } | { kind: 'checking' } | { kind: 'ok'; scopes: SecretScope[]; lines: string[] } | { kind: 'bad'; lines: string[] };

/** Checks `text` (a secrets file) against `contest`; `contest` is null while the rules document isn't valid. */
export function useSecrets(text: string, contest: Contest | null): SecretsState {
  const [state, setState] = useState<SecretsState>({ kind: 'none' });
  useEffect(() => {
    let live = true;
    if (!text.trim()) {
      setState({ kind: 'none' });
      return;
    }
    let doc: unknown;
    try {
      doc = JSON.parse(text);
    } catch {
      setState({ kind: 'bad', lines: ['✗ The secrets file is not valid JSON.'] });
      return;
    }
    if (!contest) {
      setState({ kind: 'bad', lines: ['✗ Fix the rules document first; the secrets are checked against it.'] });
      return;
    }
    if (!contest.secretBonuses) {
      setState({ kind: 'bad', lines: ['✗ This rules document has no "secretBonuses", so it takes no secrets file.'] });
      return;
    }
    setState({ kind: 'checking' });
    void checkSecrets(contest, doc).then((problems) => {
      if (!live) return;
      const title = (scope: string) => (scope === '*' ? 'The whole contest' : (contest.period.segments?.find((s) => s.id === scope)?.title ?? scope));
      const errors = problems.filter((p) => p.severity === 'error');
      const lines = contest.secretBonuses!.commitments.map((c) => {
        const wrong = errors.filter((p) => p.scope === c.scope);
        return wrong.length ? `✗ ${title(c.scope)}: ${wrong.map((p) => p.message).join('; ')}` : `✓ ${title(c.scope)}: matches its fingerprint`;
      });
      for (const p of errors.filter((x) => !x.scope)) lines.push(`✗ ${p.message}`);
      for (const p of problems.filter((x) => x.severity === 'warning')) lines.push(`! ${p.scope ? `${title(p.scope)}: ` : ''}${p.message}`);
      setState(errors.length ? { kind: 'bad', lines } : { kind: 'ok', scopes: (doc as SecretsFile).scopes, lines });
    });
    return () => {
      live = false;
    };
  }, [text, contest]);
  return state;
}

export function SecretsPanel({ text, onChange, state }: { text: string; onChange: (t: string) => void; state: SecretsState }) {
  return (
    <div className="field">
      <label htmlFor="playground-secrets">Secret bonuses file (optional)</label>
      <p className="field__hint" id="playground-secrets-hint">
        Paste a contest's secret-bonuses file to check it against the rules' fingerprints and score with it. It stays in this browser.
      </p>
      <textarea
        id="playground-secrets"
        rows={4}
        value={text}
        onChange={(e) => onChange(e.target.value)}
        aria-describedby="playground-secrets-hint playground-secrets-status"
        spellCheck={false}
      />
      <div id="playground-secrets-status" aria-live="polite">
        {state.kind === 'checking' && <p>Checking the secret bonuses…</p>}
        {(state.kind === 'ok' || state.kind === 'bad') && (
          <ul className="plain">
            {state.lines.map((l, i) => (
              <li key={i}>{l}</li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
