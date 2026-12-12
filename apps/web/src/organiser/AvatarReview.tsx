/**
 * 027 T028 (US5; contracts/http.md): the organiser page's "Photos waiting" (approve, or reject
 * with a reason the entrant sees) and "Remove a photo" (by callsign, with a reason).
 */
import { useCallback, useEffect, useState } from 'react';
import { ErrorSummary, Field, Notice } from '../frame/forms.js';
import { Explained } from '../frame/InfoTip.js';
import { api, formatUtc } from '../lib/site.js';
import { ConfirmDialog } from './ConfirmDialog.js';

interface WaitingPhoto {
  id: number;
  callsign: string;
  submittedAt: string;
}

export function AvatarReview({ onChange }: { onChange: () => void }) {
  const [rows, setRows] = useState<WaitingPhoto[] | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [callsign, setCallsign] = useState('');
  const load = useCallback(() => {
    api.get<{ waiting: WaitingPhoto[] }>('/organiser/avatars').then(
      (r) => setRows(r.waiting),
      () => setRows([]),
    );
  }, []);
  useEffect(load, [load]);

  const after = (text: string) => {
    setError(null);
    setDone(text);
    load();
    onChange();
  };
  const approve = async (r: WaitingPhoto) => {
    setBusy(r.id);
    try {
      await api.post(`/organiser/avatars/${r.id}/approve`, {});
      after(`${r.callsign}'s photo is approved and now shows across the site.`);
    } catch (e) {
      setDone(null);
      setError(api.errorText(e));
      load();
    } finally {
      setBusy(null);
    }
  };
  const reject =
    (r: WaitingPhoto) =>
    async ({ reason }: { reason: string }) => {
      try {
        await api.post(`/organiser/avatars/${r.id}/reject`, { reason });
      } finally {
        load();
      }
      after(`${r.callsign}'s photo was rejected; they'll see your reason.`);
    };
  const remove = async ({ reason }: { reason: string }) => {
    const r = await api.post<{ callsign: string }>('/organiser/avatars/remove', { callsign: callsign.trim(), reason });
    setCallsign('');
    after(`${r.callsign}'s photo was removed; they'll see your reason.`);
  };

  return (
    <section className="card organiser-section" aria-labelledby="org-avatars" id="avatars">
      <h2 id="org-avatars">
        <Explained
          label="About photos"
          info={<>Entrants can show a photo of themselves beside their callsign. A new photo shows only once an organiser approves it.</>}
        >
          Photos waiting
        </Explained>
      </h2>
      <ErrorSummary message={error} />
      {done && <Notice tone="ok">{done}</Notice>}
      {!rows ? (
        <p role="status">Loading…</p>
      ) : rows.length === 0 ? (
        <p>No photos are waiting.</p>
      ) : (
        <ul className="avatar-review">
          {rows.map((r) => (
            <li key={r.id} className="avatar-review__item">
              <img
                className="avatar avatar--large avatar--photo"
                src={`/api/v1/organiser/avatars/${r.id}/image?size=large`}
                alt={`Photo sent by ${r.callsign}`}
                width={96}
                height={96}
              />
              <div>
                <p>
                  <strong>{r.callsign}</strong>
                  <br />
                  Sent {formatUtc(r.submittedAt)}
                </p>
                <div className="organiser-actions">
                  <button type="button" className="btn btn--small btn--primary" disabled={busy === r.id} onClick={() => void approve(r)}>
                    Approve {r.callsign}'s photo
                  </button>
                  <ConfirmDialog
                    label={`Reject ${r.callsign}'s photo`}
                    confirmLabel="Reject"
                    title={`Reject ${r.callsign}'s photo?`}
                    small
                    onConfirm={reject(r)}
                  >
                    <p>The photo is deleted. {r.callsign} sees your reason on their account page, so keep it kind and clear.</p>
                  </ConfirmDialog>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      <h3>Remove a photo</h3>
      <p>Takes an approved photo down at once; the entrant's badge shows instead and they see your reason.</p>
      <div className="form form--inline">
        <Field
          label="Callsign whose photo to remove"
          name="avatar-remove"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          value={callsign}
          onChange={(e) => setCallsign(e.target.value)}
        />
        <ConfirmDialog
          label="Remove photo"
          title={callsign.trim() ? `Remove ${callsign.trim().toUpperCase()}'s photo?` : 'Remove this photo?'}
          danger
          disabled={!callsign.trim()}
          onConfirm={remove}
        >
          <p>The photo is deleted from the site. The entrant sees your reason on their account page.</p>
        </ConfirmDialog>
      </div>
    </section>
  );
}
