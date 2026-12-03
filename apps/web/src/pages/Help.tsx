/** Help (006 US5; FR-023): exporting ADIF, the station rules as the site applies them, and FAQs. */
import { Link } from '@sdarc/radio-kit/web';

const LOGGERS: { id: string; name: string; steps: string }[] = [
  { id: 'log4om', name: 'Log4OM', steps: 'File → Export → ADIF export. Choose all QSOs (or a date range) and save the .adi file.' },
  { id: 'n1mm', name: 'N1MM Logger+', steps: 'File → Export → Export ADIF to file. Export each contest database you used.' },
  { id: 'logger32', name: 'Logger32', steps: 'File → Export logbook → ADIF file. Tick "All QSOs" and save.' },
  { id: 'macloggerdx', name: 'MacLoggerDX', steps: 'File → Export → ADIF, choose the whole log, and save.' },
  {
    id: 'wsjtx',
    name: 'WSJT-X and JTDX',
    steps: 'The program keeps wsjtx_log.adi in its log folder (File → Open log directory). Upload that file, or export from the logger it forwards to.',
  },
  { id: 'hrd', name: 'HRD Logbook', steps: 'Tools → Export → ADIF, choose all records, and save.' },
  { id: 'qrz', name: 'QRZ.com logbook', steps: 'Logbook → Settings and actions → Export → ADIF, then download the file.' },
];

export function Help() {
  return (
    <>
      <h1 tabIndex={-1}>Help</h1>
      <nav aria-label="On this page" className="toc">
        <ul>
          <li>
            <a href="#export">Exporting your log (ADIF)</a>
          </li>
          <li>
            <a href="#stations">Which contacts are yours</a>
          </li>
          <li>
            <a href="#replace">Adding to, or replacing, what you uploaded</a>
          </li>
          <li>
            <a href="#custom">Values your log doesn't hold</a>
          </li>
          <li>
            <a href="#faq">Questions</a>
          </li>
        </ul>
      </nav>

      <section aria-labelledby="export">
        <h2 id="export" tabIndex={-1}>
          Exporting your log (ADIF)
        </h2>
        <p>The site reads ADIF files (.adi or .adif). Your logger can make one; the whole log is fine, as the site picks out what counts.</p>
        {LOGGERS.map((l) => (
          <section key={l.id} aria-labelledby={`logger-${l.id}`}>
            <h3 id={`logger-${l.id}`}>{l.name}</h3>
            <p>{l.steps}</p>
          </section>
        ))}
        <p>
          Then go to <Link to="/upload">Upload a log</Link>. No log file? <Link to="/contacts/new">Add a contact by hand</Link>.
        </p>
      </section>

      <section aria-labelledby="stations">
        <h2 id="stations" tabIndex={-1}>
          Which contacts are yours
        </h2>
        <p>For each contact the site decides whose it is, in this order:</p>
        <ol>
          <li>The station callsign the log records (ADIF STATION_CALLSIGN), if it's yours or one of your linked callsigns.</li>
          <li>Otherwise the operator (ADIF OPERATOR), if it's you: contacts you made at a club or special event station count for you.</li>
          <li>If the log records neither, the contact is taken to be yours.</li>
        </ol>
        <p>
          Contacts logged under someone else's callsign are not sent. Callsigns you also use (a club call you hold, an old callsign) can be linked to your
          account from <Link to="/account">your account</Link>; the organiser approves them.
        </p>
      </section>

      <section aria-labelledby="replace">
        <h2 id="replace" tabIndex={-1}>
          Adding to, or replacing, what you uploaded
        </h2>
        <p>
          Uploading normally adds new contacts; ones you've already sent are recognised and ignored. Choose "Replace my earlier contacts" when a log is the
          whole truth for a contest: contacts missing from it stop counting there.
        </p>
      </section>

      <section aria-labelledby="custom">
        <h2 id="custom" tabIndex={-1}>
          Values your log doesn't hold
        </h2>
        <p>
          Some schemes count things ADIF doesn't record, such as a county. The upload page lists the contacts that need one; you can also add them later from
          "Your contacts".
        </p>
      </section>

      <section aria-labelledby="faq">
        <h2 id="faq" tabIndex={-1}>
          Questions
        </h2>
        <h3>Why didn't a contact count?</h3>
        <p>
          Open the contest's "Your contacts" page and filter to "Not counted": each contact says why (outside the dates, already credited by an earlier contact,
          a country that doesn't count, a missing value…).
        </p>
        <h3>The upload says the daily allowance is used up</h3>
        <p>The club runs on a free hosting plan with a daily limit. Anything already sent is kept; upload the rest after 00:00 UTC.</p>
        <h3>What does the site keep about me?</h3>
        <p>
          Your callsign, linked callsigns, entries and the few fields of each contact that scoring needs. Never names, addresses, comments or your log file. You
          can download everything, or delete your account, from your account page.
        </p>
        <h3>Can I try a rules idea for a scheme?</h3>
        <p>
          Yes: the <Link to="/playground">rules playground</Link> shows a draft rules document's rules page and scores logs against it, entirely in your
          browser. Nothing you add there is uploaded.
        </p>
        <h3>How does Callsign Bingo work, and is my card fair?</h3>
        <p>
          In a Bingo contest everyone has their own card of targets, such as prefix initials. Your earliest contact with each target marks its square, and you
          score for marked squares, completed rows, columns and diagonals, and a full house. Your card is on your entrant page. Cards are drawn from a secret
          seed fixed when the contest is published: its fingerprint is shown on the rules page from the start, and the seed is revealed when uploads close. Then
          anyone can check the seed and redraw any card on the contest's "Check the Bingo cards" page (<code>/contests/&lt;contest&gt;/cards</code>, linked from
          the rules page).
        </p>
        <h3>How do monthly challenges work?</h3>
        <p>
          A monthly contest counts something different each month: the rules page has a "What counts in" section for every month, and the contest's overview
          says what this month counts. Each month has its own leaderboard, and the year's table adds your monthly scores up. Your entrant page lists your score
          and place in each month.
        </p>
        <h3>Who can see my progress?</h3>
        <p>
          Leaderboards and your progress page (which countries or squares you've worked, on which bands) are public. Your contacts and their details are only
          shown to you.
        </p>
      </section>
    </>
  );
}
