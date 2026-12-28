/** Help (006 US5; FR-023): exporting ADIF, pulling from QRZ.com (032), the station rules as the site applies them, your photo (027), Year on the Air (029; its music's credit, 033), and FAQs. */
import { Link } from '@sdarc/radio-kit/web';
import { LOGGERS } from '../lib/loggers.js';
import { useConfig } from '../lib/app-state.js';

export function Help() {
  const music = useConfig()?.music ?? null;
  return (
    <>
      <h1 tabIndex={-1}>Help</h1>
      <nav aria-label="On this page" className="toc">
        <ul>
          <li>
            <a href="#export">Exporting your log (ADIF)</a>
          </li>
          <li>
            <a href="#qrz">Pulling from QRZ.com</a>
          </li>
          <li>
            <a href="#rules">Writing contest rules</a>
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
            <a href="#photo">Your photo</a>
          </li>
          <li>
            <a href="#wrapped">Year on the Air</a>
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
            {l.note && <p className="field__hint">{l.note}</p>}
          </section>
        ))}
        <p>
          Then go to <Link to="/upload">Upload a log</Link>. No log file? <Link to="/contacts/new">Add a contact by hand</Link>.
        </p>
      </section>

      <section aria-labelledby="qrz">
        <h2 id="qrz" tabIndex={-1}>
          Pulling from QRZ.com
        </h2>
        <p>
          If you log on QRZ.com, the site can read your logbook for you instead of you exporting a file. This needs a QRZ subscription that includes the logbook
          API. On <Link to="/upload">Upload a log</Link>, under Pull from QRZ.com, add the API key from your QRZ logbook's settings and choose where it's kept:
        </p>
        <ul>
          <li>On this device only: the key stays in this browser, and you press Pull when you want.</li>
          <li>On the site (when the site offers it): the key is kept encrypted, and the site pulls once a day by itself.</li>
        </ul>
        <p>
          The site only reads your logbook; it never changes it. Contacts you correct on QRZ are picked up at the next pull. For contacts you delete there, use
          Check for deletions, or for a key kept on the site, the site checks each week. You can link one logbook per callsign you hold, and see or remove them
          on your <Link to="/account">account</Link>.
        </p>
      </section>

      <section aria-labelledby="rules">
        <h2 id="rules" tabIndex={-1}>
          Writing contest rules
        </h2>
        <p>
          A contest is one file of settings. The <Link to="/rules-reference">rules reference</Link> explains every setting, with examples from real schemes, and
          the <Link to="/playground">rules playground</Link> lets you try one against logs in your browser.
        </p>
        <p>
          Using an AI assistant to help? Point it at <a href="/llms.txt">llms.txt</a>, which lists the <a href="/schema/rules-for-agents.md">agent guide</a>,
          the contest schema and the vocabulary it needs.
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

      <section aria-labelledby="photo">
        <h2 id="photo" tabIndex={-1}>
          Your photo
        </h2>
        <p>
          Beside your callsign the site shows a badge with its last three characters. You can show a photo of yourself instead: on{' '}
          <Link to="/account">your account page</Link>, choose a photo (or take one on a phone), then drag, zoom and turn it until it sits well in the circle.
          The previews show it exactly as it will appear.
        </p>
        <p>
          An organiser looks at each new photo before anyone else sees it. Until then your badge, or your earlier photo, keeps showing. If they can't accept it,
          your account page says why. You can withdraw a photo that's waiting, change your photo, or remove it at any time; old photos are deleted.
        </p>
        <p>
          Only the picture is kept: details a camera adds, such as when and where it was taken, are removed before it leaves your device, and the site checks
          again when it arrives. PNG, JPEG and WebP photos work; some phones save HEIC photos, which not every browser can open, so if yours won't open, save it
          as JPEG first.
        </p>
        <p>
          The small flag beside a callsign is the country the contest's country file gives that callsign, so a callsign it doesn't place, such as one ending
          /MM, has none.
        </p>
      </section>

      <section aria-labelledby="wrapped">
        <h2 id="wrapped" tabIndex={-1}>
          Year on the Air
        </h2>
        <p>
          Each December the organisers publish a Year on the Air: a short story of cards about your contacts that counted in the club's schemes that year, such
          as your bands and modes, the countries you worked, your furthest contact and your on-air personality. It covers only those contacts, not everything
          you did on the air, and you can share it as a picture or a link.
        </p>
        <p>
          It is public unless you choose otherwise: anyone with the link can see it, including the callsigns on its QSO buddy and furthest-contact cards, and
          the club's card lists you among the members who shared their year. Members are only ever compared with the club as a whole, never shown each other's
          figures.
        </p>
        <p>
          To make yours private, choose Private under Year on the Air on <Link to="/account">your account page</Link>. It is hidden at once, from your link and
          from the club's card, and you can still see it yourself when signed in. Choose "Don't make one" if you'd rather not have one at all.
        </p>
        {music && (
          <p>
            The stories play &ldquo;{music.title}&rdquo; by {music.artist} ({music.licence}). The music starts when you first move through a story; turn it off
            with the Music button above the cards, and your choice is remembered on this device.
          </p>
        )}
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
          can download your data, or delete your account, from your account page. The <Link to="/privacy">privacy page</Link> has the details.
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
        <h3>What are secret bonuses, and how do I know they're fair?</h3>
        <p>
          Some contests, such as Scrabble, have secret bonus times that double or triple a contact's score. They are the same for everyone and were fixed before
          the contest started; your scores include them as soon as you upload, and your contacts say "secret bonus" where one applied. A fingerprint of each
          period's rules is on the rules page from the start, so they can't change unnoticed. When uploads close the rules are revealed, and anyone can check
          them against the fingerprint on the contest's "Check the secret bonuses" page (<code>/contests/&lt;contest&gt;/secrets</code>, linked from the rules
          page).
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
