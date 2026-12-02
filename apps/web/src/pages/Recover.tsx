/** Redeem an organiser-issued recovery code for a new access key (004 US4, FR-010–FR-011). */
import { useCallback, useState, type FormEvent } from 'react';
import { KeyDialog, useRouter } from '@sdarc/radio-kit/web';
import { ErrorSummary, Field } from '../frame/forms.js';
import { Turnstile } from '../frame/Turnstile.js';
import { useApp } from '../lib/app-state.js';
import { api, keyStore, type PublicPrincipal } from '../lib/site.js';
import { fieldOf, keyDownload, retryText } from './keys.js';

export function Recover() {
  const { config, setPrincipal } = useApp();
  const { navigate } = useRouter();
  const [callsign, setCallsign] = useState('');
  const [code, setCode] = useState('');
  const [token, setToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<{ callsign?: string; code?: string; form?: string }>({});
  const [issued, setIssued] = useState<{ principal: PublicPrincipal; accessKey: string } | null>(null);
  const onToken = useCallback((t: string | null) => setToken(t), []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const missing: typeof errors = {};
    if (!callsign.trim()) missing.callsign = 'Enter your callsign.';
    if (!code.trim()) missing.code = 'Enter the recovery code from the organiser.';
    setErrors(missing);
    if (missing.callsign || missing.code) return;
    setBusy(true);
    try {
      setIssued(await api.post('/auth/recover', { callsign, recoveryCode: code, ...(token ? { turnstileToken: token } : {}) }));
    } catch (err) {
      if (fieldOf(err) === 'callsign') setErrors({ callsign: api.errorText(err) });
      else setErrors({ form: retryText(err) ?? api.errorText(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <h1 tabIndex={-1}>Recover your access key</h1>
      <p>
        If you've lost your key, ask the organiser. Once they've checked it's you, they'll give you a one-time recovery code, valid for 72 hours. Enter it here
        to get a new key; your entries and scores are not affected.
      </p>
      <ErrorSummary message={errors.form} />
      <form onSubmit={submit} noValidate className="form">
        <Field
          label="Callsign"
          name="username"
          autoComplete="username"
          autoCapitalize="characters"
          spellCheck={false}
          value={callsign}
          onChange={(e) => setCallsign(e.target.value)}
          error={errors.callsign}
          required
        />
        <Field
          label="Recovery code"
          name="code"
          autoComplete="one-time-code"
          spellCheck={false}
          value={code}
          onChange={(e) => setCode(e.target.value)}
          hint="It starts WA- and can be used once."
          error={errors.code}
          required
        />
        <Turnstile siteKey={config?.turnstileSiteKey} onToken={onToken} />
        <button type="submit" className="btn btn--primary" disabled={busy}>
          {busy ? 'Checking…' : 'Get a new key'}
        </button>
      </form>
      {issued && (
        <KeyDialog
          title="Your new access key"
          callsign={issued.principal.callsign}
          accessKey={issued.accessKey}
          store={keyStore}
          download={keyDownload(issued.principal.callsign)}
          passwordManager
          onConfirm={() => {
            setPrincipal(issued.principal);
            navigate('/account');
          }}
        />
      )}
    </>
  );
}
