/**
 * 029 (contracts/ui.md): Year on the Air pages, loaded as their own chunk. A member's story, or
 * "This one's private", or "Nothing to see here"; an alias link moves to the registered callsign's.
 */
import { useEffect, useState } from 'react';
import { useRouter } from '@sdarc/radio-kit/web';
import type { MemberYear } from '@worked-all/rules-engine';
import { api } from '../lib/site.js';
import { useApp } from '../lib/app-state.js';
import { StoryActions } from './Actions.js';
import type { Card } from './Player.js';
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
  const { principal, config, loading } = useApp();
  // Wait for the first sign-in check before loading the story: otherwise a member's story could start
  // as a visitor's, then reload from the first card when their sign-in arrives. Later refreshes don't
  // restart it.
  const [signInKnown, setSignInKnown] = useState(!loading);
  useEffect(() => {
    if (!loading) setSignInKnown(true);
  }, [loading]);
  const [sharing, setSharing] = useState<string>('');
  const [data, setData] = useState<MemberResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Set when the signed-in owner is watching their own private story.
  const [ownPrivate, setOwnPrivate] = useState(false);
  const call = callsign.toUpperCase();
  const viewer = principal?.callsign ?? null;

  useEffect(() => {
    if (!signInKnown) return;
    let live = true;
    setData(null);
    setError(null);
    setOwnPrivate(false);
    const load = async () => {
      const r = await api.get<MemberResponse>(`/wrapped/${encodeURIComponent(year)}/${encodeURIComponent(call)}`);
      if (!live) return;
      if (r.status === 'redirect') return navigate(`/wrapped/${year}/${r.callsign}`, { replace: true });
      // The public link says "private" to everyone; the owner still gets to watch theirs.
      if (r.status === 'private' && viewer === r.callsign) {
        const mine = await api.get<MemberResponse>(`/me/wrapped/${encodeURIComponent(year)}`);
        if (!live) return;
        if (mine.status === 'ok') {
          setOwnPrivate(true);
          return setData(mine);
        }
      }
      setData(r);
    };
    load().catch((e: unknown) => live && setError(api.errorText(e)));
    return () => {
      live = false;
    };
  }, [year, call, viewer, navigate, signInKnown]);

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
  const story = data;
  const club = story.club.name ?? config?.clubName ?? 'The club';
  const link = `${window.location.origin}/wrapped/${story.year}/${story.member.callsign}`;
  const file = (what: string) => `${story.member.callsign.toLowerCase().replace(/\//g, '-')}-${story.year}${what}.png`;
  /** Draws a picture (its code loads only when asked) and offers it. */
  const offer = async (draw: (s: typeof import('./share.js')) => Promise<Blob>, name: string) => {
    setSharing('Making your picture…');
    try {
      const share = await import('./share.js');
      const result = await share.sharePicture(await draw(share), name, link);
      setSharing(result === 'downloaded' ? 'Your picture has downloaded.' : result === 'shared' ? 'Shared.' : '');
    } catch (e) {
      setSharing(e instanceof Error ? e.message : 'The picture could not be made.');
    }
  };
  const shareYear = () =>
    void offer(
      (s) => s.drawSummaryPicture({ member: story.member, year: story.year, club, logoUrl: config?.clubLogoUrl ?? null, avatar: story.avatar }),
      file(''),
    );
  const shareCard = (card: Card) =>
    void offer(
      (s) =>
        s.drawCardPicture({
          headline: card.headline ?? (typeof card.title === 'string' ? card.title : ''),
          line: story.member.lines[card.id],
          theme: card.theme,
          callsign: story.member.callsign,
          year: story.year,
          club,
        }),
      file(`-${card.id}`),
    );

  return (
    <section className="wrap-page">
      <h1 className="visually-hidden">
        {data.member.callsign}'s {data.year} on the air
      </h1>
      {ownPrivate && <p className="wrap-note">Only you can see this: your Year on the Air is private.</p>}
      <Player
        label={`${data.member.callsign}'s ${data.year} on the air`}
        cards={cardsFor(
          data.member,
          data,
          <StoryActions year={data.year} callsign={data.member.callsign} viewer={principal?.callsign ?? null} onShareYear={shareYear} />,
        )}
        onShare={shareCard}
        music={config?.music ?? null}
      />
      <p role="status" className="wrap-note">
        {sharing}
      </p>
    </section>
  );
}

export default MemberStory;
