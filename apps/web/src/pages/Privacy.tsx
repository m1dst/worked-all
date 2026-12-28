/**
 * Privacy (041): what the site keeps, for how long, who sees it and which other services are used.
 * Statements here describe the code: when a feature stores or sends something new, update this page.
 */
import { Link } from '@sdarc/radio-kit/web';
import { useApp } from '../lib/app-state.js';

export default function Privacy() {
  const { config } = useApp();
  const club = config?.clubName ?? 'The club';
  return (
    <>
      <h1 tabIndex={-1}>Privacy</h1>
      <p>
        {club} runs this site for its contests and awards. This page says what the site keeps about you, who can see it and how to remove it. The site has no
        advertising and doesn't sell data.
      </p>

      <section aria-labelledby="keeps">
        <h2 id="keeps">What the site keeps</h2>
        <ul>
          <li>Your callsign, any other callsigns you link, and the contests you enter with the choices you make.</li>
          <li>
            From your log, only the parts of each contact that scoring needs, such as the callsigns, time, band, mode, locators and award references. The log
            file itself, and any names, addresses and comments in it, are not kept.
          </li>
          <li>Values you add to a contact yourself, your scores and awards, and when you uploaded and with which logging program.</li>
          <li>A photo, if you add one. Details your camera stored in it are removed.</li>
          <li>Your access key and sign-ins, in a form that can't be turned back into the key.</li>
          <li>A record of account changes and organisers' decisions.</li>
          <li>An email address only if you're an organiser and choose to give one.</li>
        </ul>
        <p>Club membership lists hold callsigns and, for some clubs, a group. They hold no names or contact details.</p>
      </section>

      <section aria-labelledby="public">
        <h2 id="public">What other people can see</h2>
        <p>
          Your callsign, scores, places, awards, approved photo and progress (for example, which countries you've worked) are public. Your contacts list is
          shown only to you. Your Year on the Air is public and names a few stations you worked, unless you make it private on{' '}
          <Link to="/account">your account page</Link>. In contests that count particular stations, your progress may name them too. Organisers can see your
          account and entries. The club may also send members a newsletter with contest news and callsigns.
        </p>
      </section>

      <section aria-labelledby="device">
        <h2 id="device">Cookies and storage on your device</h2>
        <p>
          The site sets one cookie, and only when you sign in: it keeps you signed in for up to 30 days. Your browser may also store things you asked for, such
          as a remembered access key, a QRZ.com key kept on this device, your theme and music choices, and a rules playground draft.
        </p>
      </section>

      {config && (
        <section aria-labelledby="visits">
          <h2 id="visits">Counting visits</h2>
          {config.analyticsToken ? (
            <>
              <p>
                The site uses Cloudflare Web Analytics to see how many visits it gets, which pages are used and how quickly they load. It sets no cookies and
                stores nothing on your device, and Cloudflare says it doesn't use it to identify or follow individual visitors.
              </p>
              <p>
                For each page viewed, Cloudflare receives the page's address, the page you came from, your country, your type of device, browser and operating
                system, and loading times. Some page addresses contain a callsign, such as an entrant's page. As with any web request, Cloudflare also receives
                your IP address. The figures are available to the site's administrators for six months.
              </p>
              <p>
                If you'd rather not be counted, block <code>static.cloudflareinsights.com</code> with your browser or an ad blocker; the site works the same
                without it. <a href="https://www.cloudflare.com/web-analytics/">More about Cloudflare Web Analytics</a>.
              </p>
            </>
          ) : (
            <p>This site doesn't use an analytics service.</p>
          )}
        </section>
      )}

      <section aria-labelledby="services">
        <h2 id="services">Other services involved</h2>
        <ul>
          <li>
            Cloudflare hosts the site and its database, so every request passes through it. To limit repeated attempts to register, recover a key or sign in
            with a wrong key, the site keeps a scrambled form of the IP address for about a week.
          </li>
          {config?.turnstileSiteKey && <li>Cloudflare Turnstile checks that you're a person when you register or recover a key.</li>}
          <li>QRZ.com, only if you link your logbook there. The site sends your QRZ key to QRZ.com to read your contacts.</li>
          <li>An email delivery service sends organisers' notices and any club newsletter.</li>
        </ul>
      </section>

      <section aria-labelledby="remove">
        <h2 id="remove">How long it's kept, and removing it</h2>
        <p>
          Your data is kept until you delete your account. On <Link to="/account">your account page</Link> you can download the data held about your account and
          delete the account.
        </p>
        <p>Deleting it removes your sign-in, photo, linked QRZ.com logbooks and linked callsigns. Some things stay:</p>
        <ul>
          <li>Final results, which remain published with your callsign.</li>
          <li>Your callsign, reserved so that nobody else can register it, and the record of account changes.</li>
          <li>
            Your stored contacts, unless you're entered in a contest that is running or being judged when you delete; then they're removed too. Contacts that
            stay are no longer shown on the site.
          </li>
          <li>Copies in the club's backups.</li>
        </ul>
        <p>
          To ask about your data, or to have something else removed,{' '}
          {config?.clubUrl ? (
            <>
              contact the club through <a href={config.clubUrl}>its website</a>.
            </>
          ) : (
            'contact a contest organiser.'
          )}
        </p>
      </section>
    </>
  );
}
