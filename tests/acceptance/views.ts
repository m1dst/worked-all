/**
 * Every view of the site (014 AC8; research R5): the route as `apps/web/src/App.tsx` declares it,
 * what it needs set up, and how to reach it. `views.node.test.ts` fails when App.tsx serves a route
 * that isn't here, so a new page can't skip the accessibility sweep.
 */
export type Need = 'none' | 'signed-in' | 'contest' | 'results' | 'certificate' | 'participation' | 'bingo' | 'secrets' | 'archive';

/** What the sweep has set up, for building concrete paths. */
export interface Setup {
  /** An open contest the signed-in entrant has entered and uploaded to. */
  contest: string;
  /** A finalised contest with results and certificates. */
  final: string;
  board: string;
  callsign: string;
  /** An award certificate reference (public). */
  certificate: string;
  /** A participation certificate reference (shown to its own entrant). */
  participation: string;
  bingo: string;
  /** 023: an open contest with secret bonuses. */
  secrets: string;
  archive: string;
}

export interface View {
  /** The route exactly as App.tsx has it (a TITLES key or a matchPath pattern). */
  route: string;
  name: string;
  needs: Need;
  path(s: Setup): string;
}

export const VIEWS: readonly View[] = [
  { route: '/', name: 'Contests (home)', needs: 'none', path: () => '/' },
  { route: '/register', name: 'Register', needs: 'none', path: () => '/register' },
  { route: '/signin', name: 'Sign in', needs: 'none', path: () => '/signin' },
  { route: '/recover', name: 'Recover your key', needs: 'none', path: () => '/recover' },
  { route: '/help', name: 'Help', needs: 'none', path: () => '/help' },
  { route: '/privacy', name: 'Privacy', needs: 'none', path: () => '/privacy' },
  { route: '/playground', name: 'Rules playground', needs: 'none', path: () => '/playground' },
  { route: '/rules-reference', name: 'Rules reference', needs: 'none', path: () => '/rules-reference' },
  { route: '/verify', name: 'Verify a certificate', needs: 'none', path: () => '/verify' },
  { route: '/hall-of-fame', name: 'Hall of Fame', needs: 'archive', path: () => '/hall-of-fame' },
  { route: '/hall-of-fame/:id', name: 'An archived scheme', needs: 'archive', path: (s) => `/hall-of-fame/${s.archive}` },
  { route: '/account', name: 'Your account', needs: 'signed-in', path: () => '/account' },
  { route: '/upload', name: 'Upload a log', needs: 'signed-in', path: () => '/upload' },
  { route: '/contacts/new', name: 'Add a contact', needs: 'signed-in', path: () => '/contacts/new' },
  { route: '/contests/:id/enter', name: 'Enter a contest', needs: 'signed-in', path: (s) => `/contests/${s.contest}/enter` },
  { route: '/contests/:id/my-contacts', name: 'Your contacts', needs: 'signed-in', path: (s) => `/contests/${s.contest}/my-contacts` },
  // 024: the organiser pages (the sweep's signed-in entrant is an organiser).
  { route: '/organiser', name: 'Organisers', needs: 'signed-in', path: () => '/organiser' },
  { route: '/organiser/contests/:id', name: 'An organiser contest (open)', needs: 'signed-in', path: (s) => `/organiser/contests/${s.contest}` },
  { route: '/organiser/contests/:id#new', name: 'A new contest (organiser)', needs: 'signed-in', path: () => '/organiser/contests/new' },
  // 030: the organiser Activity pages.
  { route: '/organiser/activity', name: 'Organiser activity', needs: 'signed-in', path: () => '/organiser/activity' },
  { route: '/organiser/newsletter', name: 'Weekly newsletter', needs: 'signed-in', path: () => '/organiser/newsletter' },
  { route: '/organiser/activity/members', name: 'Organiser activity: members', needs: 'signed-in', path: () => '/organiser/activity/members' },
  {
    route: '/organiser/activity/schemes/:id',
    name: 'Organiser activity: a scheme',
    needs: 'signed-in',
    path: (s) => `/organiser/activity/schemes/${s.contest}`,
  },
  // 038: the organiser Accounts pages (the sweep's organiser opens their own account).
  { route: '/organiser/accounts', name: 'Accounts', needs: 'signed-in', path: () => '/organiser/accounts' },
  { route: '/organiser/accounts/:callsign', name: 'An account (organiser)', needs: 'signed-in', path: (s) => `/organiser/accounts/${s.callsign}` },
  { route: '/contests/:id', name: 'Contest overview', needs: 'contest', path: (s) => `/contests/${s.contest}` },
  { route: '/contests/:id/rules', name: 'Contest rules', needs: 'contest', path: (s) => `/contests/${s.contest}/rules` },
  { route: '/contests/:id/leaderboards', name: 'Contest leaderboards', needs: 'contest', path: (s) => `/contests/${s.contest}/leaderboards` },
  { route: '/contests/:id/leaderboards/:board', name: 'A leaderboard', needs: 'contest', path: (s) => `/contests/${s.contest}/leaderboards/${s.board}` },
  { route: '/contests/:id/entrants/:callsign', name: 'An entrant', needs: 'contest', path: (s) => `/contests/${s.contest}/entrants/${s.callsign}` },
  { route: '/contests/:id/activity', name: 'Contest activity', needs: 'contest', path: (s) => `/contests/${s.contest}/activity` },
  { route: '/contests/:id/changelog', name: 'Contest changelog', needs: 'contest', path: (s) => `/contests/${s.contest}/changelog` },
  { route: '/contests/:id/results', name: 'Contest results', needs: 'results', path: (s) => `/contests/${s.final}/results` },
  { route: '/contests/:id/results/revisions/:n', name: 'A results revision', needs: 'results', path: (s) => `/contests/${s.final}/results/revisions/1` },
  { route: '/certificates/:ref', name: 'A certificate (award)', needs: 'certificate', path: (s) => `/certificates/${s.certificate}` },
  { route: '/contests/:id/fun-certificates', name: 'Fun certificates (print all)', needs: 'results', path: (s) => `/contests/${s.final}/fun-certificates` },
  { route: '/certificates/:ref#participation', name: 'A certificate (participation)', needs: 'participation', path: (s) => `/certificates/${s.participation}` },
  { route: '/verify/:ref', name: 'Verify a certificate (with a reference)', needs: 'certificate', path: (s) => `/verify/${s.certificate}` },
  { route: '/contests/:id/cards', name: 'Check the Bingo cards', needs: 'bingo', path: (s) => `/contests/${s.bingo}/cards` },
  { route: '/contests/:id/secrets', name: 'Check the secret bonuses', needs: 'secrets', path: (s) => `/contests/${s.secrets}/secrets` },
  // 029: a story address with no story (T035 adds a published edition and the story itself).
  { route: '/wrapped/:year/:callsign', name: 'Year on the Air (nothing to see)', needs: 'none', path: () => '/wrapped/2026/G0AAA' },
  { route: '/wrapped/:year', name: "The club's Year on the Air (nothing to see)", needs: 'none', path: () => '/wrapped/2026' },
  { route: '*', name: 'Not found', needs: 'none', path: () => '/no-such-page' },
];
