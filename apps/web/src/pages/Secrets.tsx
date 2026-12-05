/**
 * The secret-bonus verifier (023 US2, ADR-0024, contracts/http-ui-cli.md), loaded as its own chunk.
 * Before a period's uploads close it shows the fingerprint published with the rules and when the
 * rules will be revealed. After, anyone can recompute the fingerprint from the revealed rules and
 * salt in their own browser, with the same engine function the site uses.
 */
import { useEffect, useState } from 'react';
import { Link } from '@sdarc/radio-kit/web';
import { secretFingerprint, type SecretRule } from '@worked-all/rules-engine';
import { ErrorSummary } from '../frame/forms.js';
import { api, formatUtc } from '../lib/site.js';

interface SecretsData {
  id: string;
  title: string;
  scopes: { scope: string; title: string; fingerprint: string; revealsAt: string; revealed: { salt: string; rules: SecretRule[] } | null }[];
}

export default function Secrets({ contestId }: { contestId: string }) {
  const [data, setData] = useState<SecretsData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checks, setChecks] = useState<Record<string, boolean>>({});

  useEffect(() => {
    api.get<SecretsData>(`/contests/${encodeURIComponent(contestId)}/secrets`).then(setData, (e) => setError(api.errorText(e)));
  }, [contestId]);

  async function check(s: SecretsData['scopes'][number]) {
    if (!data || !s.revealed) return;
    const fp = await secretFingerprint(data.id, { scope: s.scope, salt: s.revealed.salt, rules: s.revealed.rules });
    setChecks((c) => ({ ...c, [s.scope]: fp === s.fingerprint }));
  }

  const base = `/contests/${encodeURIComponent(contestId)}`;
  return (
    <>
      <p className="crumbs">
        <Link to={base}>{data?.title || 'Contest'}</Link>
      </p>
      <h1 tabIndex={-1}>Check the secret bonuses</h1>
      <ErrorSummary message={error} />
      {!data && !error && <p>Loading…</p>}
      {data && (
        <>
          <p>
            The secret bonuses were fixed before the contest started. A fingerprint of each period's rules was published with the rules, so they can't have
            changed since. Once a period's uploads close, its rules are shown here and you can check them against the fingerprint.
          </p>
          {data.scopes.map((s) => (
            <section key={s.scope} aria-labelledby={`secret-${s.scope}`}>
              <h2 id={`secret-${s.scope}`}>{s.title}</h2>
              <p>
                Fingerprint: <code className="break">{s.fingerprint}</code>
              </p>
              {s.revealed === null ? (
                <p>Revealed when uploads close on {formatUtc(s.revealsAt)}.</p>
              ) : (
                <>
                  <ul>
                    {s.revealed.rules.map((r, i) => (
                      <li key={i}>
                        ×{r.times} {r.label}: {r.description}
                      </li>
                    ))}
                  </ul>
                  <p>
                    <button type="button" className="btn" onClick={() => void check(s)}>
                      Check {s.title}
                    </button>
                  </p>
                  {checks[s.scope] !== undefined && (
                    <p role="status" className={checks[s.scope] ? 'notice notice--ok' : 'notice notice--warn'}>
                      {checks[s.scope]
                        ? `✓ These rules match the fingerprint published with the contest.`
                        : '✗ These rules do not match the published fingerprint. Please tell the organisers.'}
                    </p>
                  )}
                </>
              )}
            </section>
          ))}
        </>
      )}
    </>
  );
}
