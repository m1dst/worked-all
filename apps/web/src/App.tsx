/** The Worked All site (004 contracts/pages.md): routes inside the frame. 006 adds the public pages. */
import { lazy, useEffect } from 'react';
import { matchPath, RouterProvider, useRouter } from '@sdarc/radio-kit/web';
import { LazyRoute } from './frame/LazyBoundary.js';
import { Analytics } from './frame/Analytics.js';
import { Layout } from './frame/Layout.js';
import { AppStateProvider, useApp } from './lib/app-state.js';
import { Enter } from './pages/Enter.js';
import { Home } from './pages/Home.js';
import { Verify } from './pages/Certificate.js';
import { Contest, type ContestTab } from './pages/Contest.js';
import { Leaderboard } from './pages/Leaderboard.js';
import { Entrant } from './pages/Entrant.js';
import { ArchivedScheme, HallOfFame } from './pages/HallOfFame.js';
import { Help } from './pages/Help.js';
import { MyContacts } from './pages/MyContacts.js';
import { NewContact } from './pages/NewContact.js';
import { NotFound } from './pages/NotFound.js';
import { Recover } from './pages/Recover.js';
import { Register } from './pages/Register.js';
import { SignIn } from './pages/SignIn.js';

// The rules playground loads as its own chunk (010 FR-021): other pages don't grow.
const Playground = lazy(() => import('./pages/Playground.js'));
// 011: the Bingo card verifier carries the engine's card code, so it loads as its own chunk too.
const Cards = lazy(() => import('./pages/Cards.js'));
const Secrets = lazy(() => import('./pages/Secrets.js'));
// 022: the rules reference (a large page of tables) loads as its own chunk.
const RulesReference = lazy(() => import('./pages/RulesReference.js'));
// 024: the organiser pages (the contest page carries the engine) load as their own chunks.
const Organiser = lazy(() => import('./pages/Organiser.js'));
const OrganiserContest = lazy(() => import('./pages/OrganiserContest.js'));
// 030: the organiser Activity pages.
const ActivityOverview = lazy(() => import('./activity/Overview.js'));
const ActivityScheme = lazy(() => import('./activity/Scheme.js'));
const ActivityMembers = lazy(() => import('./activity/Members.js'));
// 031: the weekly newsletter's page.
const Newsletter = lazy(() => import('./organiser/Newsletter.js'));
// 038: the organiser Accounts pages.
const Accounts = lazy(() => import('./organiser/Accounts.js'));
const OrganiserAccount = lazy(() => import('./organiser/Account.js'));
// The certificates (artwork, world map, QR encoder) load as their own chunk.
const Certificate = lazy(() => import('./pages/CertificateView.js').then((m) => ({ default: m.Certificate })));
// 040: the account page (signed-in entrants only) loads as its own chunk, keeping the main chunk in budget.
const Account = lazy(() => import('./pages/Account.js').then((m) => ({ default: m.Account })));
// The upload page (log parsing and the preview) loads as its own chunk, keeping the main chunk in budget.
const Upload = lazy(() => import('./pages/Upload.js').then((m) => ({ default: m.Upload })));
// 041: the privacy page.
const Privacy = lazy(() => import('./pages/Privacy.js'));
// 029: Year on the Air (the story player and its cards) loads as its own chunk.
const MemberStory = lazy(() => import('./wrapped/Story.js'));
const ClubStory = lazy(() => import('./wrapped/Club.js'));
const FunCertificates = lazy(() => import('./pages/CertificateView.js').then((m) => ({ default: m.FunCertificates })));

const TITLES: Record<string, string> = {
  '/': 'Contests',
  '/register': 'Register',
  '/signin': 'Sign in',
  '/recover': 'Recover your key',
  '/account': 'Your account',
  '/upload': 'Upload a log',
  '/contacts/new': 'Add a contact',
  '/hall-of-fame': 'Hall of Fame',
  '/help': 'Help',
  '/privacy': 'Privacy',
  '/playground': 'Rules playground',
  '/rules-reference': 'Rules reference',
  '/organiser': 'Organisers',
  '/organiser/activity': 'Organiser activity',
  '/organiser/newsletter': 'Weekly newsletter',
  '/organiser/activity/members': 'Organiser activity',
  '/organiser/accounts': 'Accounts',
};

function Routes() {
  const { path } = useRouter();
  const { config } = useApp();
  const enter = matchPath('/contests/:id/enter', path);
  const mine = matchPath('/contests/:id/my-contacts', path);
  const board = matchPath('/contests/:id/leaderboards/:board', path);
  const person = matchPath('/contests/:id/entrants/:callsign', path);
  const archived = matchPath('/hall-of-fame/:id', path);
  const revision = matchPath('/contests/:id/results/revisions/:n', path);
  const cert = matchPath('/certificates/:ref', path);
  const verify = matchPath('/verify/:ref', path);
  const funCerts = matchPath('/contests/:id/fun-certificates', path);
  const cards = matchPath('/contests/:id/cards', path);
  const orgContest = matchPath('/organiser/contests/:id', path);
  const activityScheme = matchPath('/organiser/activity/schemes/:id', path);
  const orgAccount = matchPath('/organiser/accounts/:callsign', path);
  const secrets = matchPath('/contests/:id/secrets', path);
  const wrapped = matchPath('/wrapped/:year/:callsign', path);
  const wrappedClub = matchPath('/wrapped/:year', path);
  const tabMatch =
    (['rules', 'leaderboards', 'results', 'activity', 'changelog'] as const).map((t) => ({ t, m: matchPath(`/contests/:id/${t}`, path) })).find((x) => x.m) ??
    (matchPath('/contests/:id', path) ? { t: 'overview' as const, m: matchPath('/contests/:id', path) } : null);
  const page =
    wrapped || wrappedClub
      ? 'Year on the Air'
      : orgAccount
        ? `${orgAccount.callsign!.toUpperCase()}, Accounts`
        : orgContest
          ? 'Organisers'
          : activityScheme
            ? 'Organiser activity'
            : secrets
              ? 'Check the secret bonuses'
              : cards
                ? 'Check the Bingo cards'
                : enter
                  ? 'Enter a contest'
                  : mine
                    ? 'Your contacts'
                    : board
                      ? 'Leaderboard'
                      : person
                        ? 'Entrant'
                        : archived
                          ? 'Hall of Fame'
                          : cert
                            ? 'Certificate'
                            : funCerts
                              ? 'Fun certificates'
                              : verify || path === '/verify'
                                ? 'Verify a certificate'
                                : revision || tabMatch
                                  ? 'Contest'
                                  : (TITLES[path] ?? 'Not found');
  useEffect(() => {
    document.title = `${page} · ${config?.clubName ?? 'Club'} Worked All`;
  }, [page, config?.clubName]);

  if (wrappedClub)
    return (
      <LazyRoute fallback={<p role="status">Loading…</p>}>
        <ClubStory key={wrappedClub.year} year={wrappedClub.year!} />
      </LazyRoute>
    );
  if (wrapped)
    return (
      <LazyRoute fallback={<p role="status">Loading…</p>}>
        <MemberStory key={wrapped.callsign} year={wrapped.year!} callsign={wrapped.callsign!} />
      </LazyRoute>
    );
  if (orgAccount)
    return (
      <LazyRoute fallback={<p role="status">Loading…</p>}>
        <OrganiserAccount key={orgAccount.callsign} callsign={orgAccount.callsign!.toUpperCase()} />
      </LazyRoute>
    );
  if (activityScheme)
    return (
      <LazyRoute fallback={<p role="status">Loading…</p>}>
        <ActivityScheme key={activityScheme.id} schemeId={activityScheme.id!} />
      </LazyRoute>
    );
  if (orgContest)
    return (
      <LazyRoute fallback={<p role="status">Loading…</p>}>
        <OrganiserContest key={orgContest.id} contestId={orgContest.id === 'new' ? null : orgContest.id!} />
      </LazyRoute>
    );
  if (secrets)
    return (
      <LazyRoute fallback={<p role="status">Loading the secret-bonus checker…</p>}>
        <Secrets contestId={secrets.id!} />
      </LazyRoute>
    );
  if (cards)
    return (
      <LazyRoute fallback={<p role="status">Loading the card checker…</p>}>
        <Cards contestId={cards.id!} />
      </LazyRoute>
    );
  if (enter) return <Enter contestId={enter.id!} />;
  if (mine) return <MyContacts contestId={mine.id!} />;
  if (board) return <Leaderboard contestId={board.id!} boardId={board.board!} />;
  if (person) return <Entrant contestId={person.id!} callsign={person.callsign!} />;
  if (archived) return <ArchivedScheme id={archived.id!} />;
  if (cert)
    return (
      <LazyRoute fallback={<p role="status">Loading the certificate…</p>}>
        <Certificate certRef={cert.ref!} />
      </LazyRoute>
    );
  if (verify) return <Verify certRef={verify.ref!} />;
  if (funCerts)
    return (
      <LazyRoute fallback={<p role="status">Loading the certificates…</p>}>
        <FunCertificates contestId={funCerts.id!} />
      </LazyRoute>
    );
  if (revision) return <Contest contestId={revision.id!} tab="results" revision={Number(revision.n)} />;
  if (tabMatch?.m) return <Contest contestId={tabMatch.m.id!} tab={tabMatch.t as ContestTab} />;
  switch (path) {
    case '/':
      return <Home />;
    case '/register':
      return <Register />;
    case '/signin':
      return <SignIn />;
    case '/recover':
      return <Recover />;
    case '/account':
      return (
        <LazyRoute fallback={<p role="status">Loading your account…</p>}>
          <Account />
        </LazyRoute>
      );
    case '/upload':
      return (
        <LazyRoute fallback={<p role="status">Loading the upload page…</p>}>
          <Upload />
        </LazyRoute>
      );
    case '/contacts/new':
      return <NewContact />;
    case '/hall-of-fame':
      return <HallOfFame />;
    case '/help':
      return <Help />;
    case '/privacy':
      return (
        <LazyRoute fallback={<p role="status">Loading the privacy page…</p>}>
          <Privacy />
        </LazyRoute>
      );
    case '/playground':
      return (
        <LazyRoute fallback={<p role="status">Loading the rules playground…</p>}>
          <Playground />
        </LazyRoute>
      );
    case '/rules-reference':
      return (
        <LazyRoute fallback={<p role="status">Loading the rules reference…</p>}>
          <RulesReference />
        </LazyRoute>
      );
    case '/verify':
      return <Verify />;
    case '/organiser':
      return (
        <LazyRoute fallback={<p role="status">Loading…</p>}>
          <Organiser />
        </LazyRoute>
      );
    case '/organiser/newsletter':
      return (
        <LazyRoute fallback={<p role="status">Loading…</p>}>
          <Newsletter />
        </LazyRoute>
      );
    case '/organiser/activity':
      return (
        <LazyRoute fallback={<p role="status">Loading…</p>}>
          <ActivityOverview />
        </LazyRoute>
      );
    case '/organiser/accounts':
      return (
        <LazyRoute fallback={<p role="status">Loading…</p>}>
          <Accounts />
        </LazyRoute>
      );
    case '/organiser/activity/members':
      return (
        <LazyRoute fallback={<p role="status">Loading…</p>}>
          <ActivityMembers />
        </LazyRoute>
      );
    default:
      return <NotFound />;
  }
}

export function App() {
  return (
    <RouterProvider>
      <AppStateProvider>
        <Analytics />
        <Layout>
          <Routes />
        </Layout>
      </AppStateProvider>
    </RouterProvider>
  );
}
