/**
 * 035: the organisers' switch for members' ADIF downloads, and today's use of them
 * (contracts/ui.md). Switching off stops running downloads at their next page.
 */
import { api, formatUtc } from '../lib/site.js';
import { ConfirmDialog } from './ConfirmDialog.js';

export interface ContactDownloadsView {
  state: 'on' | 'off';
  changedAt: string | null;
  today: { downloads: number; rowsRead: number; stopAt: number };
}

const n = (x: number) => x.toLocaleString('en-GB');

export function ContactDownloadsSection({ view, onChange }: { view: ContactDownloadsView; onChange: () => void }) {
  const on = view.state === 'on';
  return (
    <section className="card organiser-section organiser-section--half" aria-labelledby="org-downloads" id="downloads">
      <h2 id="org-downloads">Contact downloads</h2>
      <p>
        Members can download their contacts as an ADIF file from their account page: <strong>{on ? 'On' : 'Off'}</strong>
        {view.changedAt ? ` since ${formatUtc(view.changedAt)}` : ''}.
      </p>
      <p>
        Today: {n(view.today.downloads)} {view.today.downloads === 1 ? 'download' : 'downloads'} · {n(view.today.rowsRead)} of {n(view.today.stopAt)} rows read
      </p>
      <ConfirmDialog
        label={on ? 'Switch off' : 'Switch on'}
        title={on ? 'Switch contact downloads off?' : 'Switch contact downloads on?'}
        small
        onConfirm={async ({ reason }) => {
          await api.post('/organiser/downloads/contacts', { enabled: !on, reason });
          onChange();
        }}
      >
        <p>
          {on
            ? 'Members will see that downloads are switched off, and any download in progress stops without saving.'
            : 'Members can download their contacts again.'}
        </p>
      </ConfirmDialog>
    </section>
  );
}
