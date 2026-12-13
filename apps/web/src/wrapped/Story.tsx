/**
 * 029 (contracts/ui.md): Year on the Air pages, loaded as their own chunk. A member's story, or
 * "This one's private", or "Nothing to see here"; an alias link moves to the registered callsign's.
 */
import { useEffect, useState } from 'react';
import { useRouter } from '@sdarc/radio-kit/web';
import type { MemberYear } from '@worked-all/rules-engine';
import { api } from '../lib/site.js';
import { ErrorSummary } from '../frame/forms.js';
import { cardsFor, type StoryData } from './cards.js';
import { Player } from './Player.js';
import './wrapped.css';

type MemberResponse =
  | ({ status: 'ok'; member: MemberYear } & StoryData)
  | { status: 'private'; year: number; callsign: string }
  | { status: 'redirect'; callsign: string }
  | { status: 'none'; year: number };

export function MemberStory({ year, callsign }: { year: string; callsign: string }) {
  const { navigate } = useRouter();
  const [data, setData] = useState<MemberResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const call = callsign.toUpperCase();

  useEffect(() => {
    let live = true;
    setData(null);
    setError(null);
    api
      .get<MemberResponse>(`/wrapped/${encodeURIComponent(year)}/${encodeURIComponent(call)}`)
      .then((r) => {
        if (!live) return;
        if (r.status === 'redirect') navigate(`/wrapped/${year}/${r.callsign}`, { replace: true });
        else setData(r);
      })
      .catch((e: unknown) => live && setError(api.errorText(e)));
    return () => {
      live = false;
    };
  }, [year, call, navigate]);

  if (error) return <ErrorSummary title="We couldn't load this year on the air" message={error} />;
  if (!data || data.status === 'redirect') return <p role="status">Loading…</p>;
  if (data.status === 'private')
    return (
      <section className="wrap-page wrap-message">
        <h1>This one's private</h1>
        <p>
          {data.callsign} has chosen to keep their {data.year} on the air to themselves.
        </p>
      </section>
    );
  if (data.status === 'none')
    return (
      <section className="wrap-page wrap-message">
        <h1>Nothing to see here</h1>
        <p>
          There's no {data.year} on the air for {call}.
        </p>
      </section>
    );
  return (
    <section className="wrap-page">
      <h1 className="visually-hidden">
        {data.member.callsign}'s {data.year} on the air
      </h1>
      <Player label={`${data.member.callsign}'s ${data.year} on the air`} cards={cardsFor(data.member, data)} />
    </section>
  );
}

export default MemberStory;
