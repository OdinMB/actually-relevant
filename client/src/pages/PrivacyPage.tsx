import { Helmet } from 'react-helmet-async'
import ObfuscatedEmail from '../components/ObfuscatedEmail'
import { SEO, CommonOgTags } from '../lib/seo'

export default function PrivacyPage() {
  return (
    <>
      <Helmet>
        <title>Privacy Policy - {SEO.siteName}</title>
        <meta
          name="description"
          content={`${SEO.siteName} respects your privacy. We set no cookies and use no tracking pixels. Learn what we collect and how we count visits.`}
        />
        <meta property="og:title" content={`Privacy Policy - ${SEO.siteName}`} />
        <meta
          property="og:description"
          content={`${SEO.siteName} respects your privacy. We set no cookies and use no tracking pixels. Learn what we collect and how we count visits.`}
        />
        <meta property="og:type" content="website" />
        <meta property="og:url" content={`${SEO.siteUrl}/privacy`} />
        {CommonOgTags({})}
      </Helmet>

      <div className="page-section">
        <h1 className="page-title">Privacy Policy</h1>

        <div className="prose max-w-none">
          <p>
            We do not set cookies, and we use no tracking pixels, Google Analytics, or advertising scripts. We count visits with a German service, and explain
            below what it receives. Your browser keeps your dial position, saved stories, and reading history on your device, and they never leave it.
          </p>

          <h2 className="section-heading mt-10">What We Collect</h2>

          <h3 className="text-lg font-normal mt-6 mb-2">Visitor Statistics</h3>
          <p>
            We use{' '}
            <a href="https://pirsch.io/" className="text-brand-700 hover:text-brand-800" target="_blank" rel="noopener noreferrer">
              Pirsch
            </a>
            , a German service, to count visits. It processes this data on our behalf under a data processing agreement. The statistics are not used for
            advertising, set no cookie, and store nothing on your device.
          </p>
          <p className="mt-3">
            <strong>What Pirsch receives.</strong> When you open a page, your browser tells Pirsch the page&apos;s address and the website you came from. As
            with any web request, Pirsch also receives your IP address and your browser&apos;s details. We also count two actions: newsletter signups and clicks
            on our donation links, each with the place on the site where it happened. We never tell Pirsch what you type, what you search for, or your email
            address. Visits to our story list embedded on other websites are not counted.
          </p>
          <p className="mt-3">
            <strong>How visitors are counted.</strong> From your IP address and browser details, Pirsch calculates a visitor number, so that several pages
            opened on the same day count as one visitor. This is a form of fingerprinting. Pirsch states that the calculation changes every day, so that it
            cannot recognize you after 24 hours or on another website.
          </p>
          <p className="mt-3">
            <strong>What we see.</strong> We see totals: pages, referring websites, countries, regions and cities (worked out from the IP address), languages,
            browsers, operating systems, and device types.
          </p>
          <p className="mt-3">
            <strong>Where the data is, and for how long.</strong> Pirsch states that its servers are in Germany and that it does not store your IP address. It
            keeps your browser&apos;s full identification for up to 30 days, apart from the visits, to tell bots from people. We keep the statistics for as long
            as we use Pirsch.
          </p>
          <p className="mt-3">
            <strong>Legal basis and how to object.</strong> The legal basis is our legitimate interest in knowing which parts of the site are used (Art. 6(1)(f)
            GDPR). You can object at any time: if your browser sends &ldquo;Do Not Track&rdquo;, you are not counted, or write to us at the address below.
            Pirsch&apos;s own{' '}
            <a href="https://pirsch.io/privacy" className="text-brand-700 hover:text-brand-800" target="_blank" rel="noopener noreferrer">
              privacy policy
            </a>{' '}
            has more on the service.
          </p>

          <h3 className="text-lg font-normal mt-6 mb-2">Use of Our API and News Widget</h3>
          <p>
            To see how our public API is used and to notice abuse, our own server counts the calls it gets from other websites and programs, and the views of
            our news widget on other websites. We store daily totals: the calling website&apos;s address (such as example.com), the name of the calling program
            (such as &ldquo;python-requests&rdquo;, or just &ldquo;browser&rdquo;), which part of the API was used, and whether the call succeeded. We delete
            them after 400 days.
          </p>
          <p className="mt-3">
            To tell how many different callers there are, the server keeps a scrambled form of their IP addresses in its working memory until the day is over.
            We store only how many there were and how many calls the busiest one made, never an IP address. None of this goes to Pirsch. The legal basis is our
            legitimate interest in keeping the API available and free of abuse (Art. 6(1)(f) GDPR). A browser that sends &ldquo;Do Not Track&rdquo; is not
            counted.
          </p>

          <h3 className="text-lg font-normal mt-6 mb-2">Newsletter (Optional)</h3>
          <p>
            If you choose to subscribe to our newsletter, we collect your <strong>email address</strong> (provided voluntarily by you).
          </p>
          <p className="mt-3">
            It is used solely to send you updates about {SEO.siteName} and to prevent abuse of the newsletter service. We never sell it or share it for anyone
            else's purposes. Our newsletter provider,{' '}
            <a href="https://www.useplunk.com/" className="text-brand-700 hover:text-brand-800" target="_blank" rel="noopener noreferrer">
              Plunk
            </a>
            , and its delivery provider, Amazon SES (Amazon Web Services), process it on our behalf to send our emails.
          </p>
          <p className="mt-3">
            To keep bots from signing up other people&apos;s addresses, the signup form uses Cloudflare Turnstile, which checks that a person is filling it in.
            Turnstile loads from Cloudflare only when you submit the form, so Cloudflare receives your IP address and information about your browser only if you
            submit the form. Cloudflare uses this data only for bot protection: to check this signup on our behalf, and, under its own responsibility, to
            improve its bot detection. Cloudflare is a US company and may process this data in the USA. It states that it is certified under the EU-U.S. Data
            Privacy Framework, and its data processing agreement applies the EU standard contractual clauses if that certification lapses.
          </p>
          <p className="mt-3">
            Plunk states that it stores your email address in the EU (on Hetzner servers in Germany). Sending each email through Amazon SES involves a temporary
            transfer to the USA, which Plunk covers with the EU standard contractual clauses.
          </p>
          <p className="mt-3">
            Open and click tracking is switched off for our emails, so Plunk does not record whether you opened an email or which links you clicked. Plunk does
            record whether each email was delivered, bounced, or reported as spam. We use these records only to monitor delivery, never for profiling or
            advertising.
          </p>
          <p>You can unsubscribe at any time using the unsubscribe link included in every email.</p>

          <h3 className="text-lg font-normal mt-6 mb-2">Feedback Form</h3>
          <p>
            If you send us feedback, we store your message, the category you chose, and your email address if you give one, so we can read and reply. If you
            report an error from a story page, we also store which story it was about. We also store a hashed form of your IP address to spot repeated abusive
            submissions. We don't use it for anything else.
          </p>
          <p className="mt-3">
            To keep bots from flooding it, the feedback form uses the same Cloudflare Turnstile check as the newsletter signup, described above. It loads from
            Cloudflare only when you send the form, and Cloudflare uses the data only to check this submission on our behalf and to improve its bot detection.
          </p>

          <h3 className="text-lg font-normal mt-6 mb-2">Server Logs</h3>
          <p>
            Our server records basic request metadata (URL path, HTTP status, response time) for operational monitoring. These logs are retained for 14 days and
            then automatically deleted. Sensitive information such as authentication headers and cookies is redacted from all logs.
          </p>

          <h2 className="section-heading mt-10">What We Store on Your Device</h2>
          <p>
            We do not set cookies, and we do not use sessionStorage, IndexedDB, or any other browser storage mechanism for public visitors. If you submit the
            newsletter signup or feedback form, Cloudflare may set a technically necessary cookie during the human check, which it uses only to detect problems
            with the check itself.
          </p>
          <p>
            Your <strong>dial position</strong> (a single number between 0 and 100), your <strong>saved stories</strong>, and your{' '}
            <strong>reading history</strong> are saved in localStorage, so they stay where you left them between visits. They never leave your browser.
          </p>
          <p>Our administrative interface, which is not accessible to the public, uses secure, httpOnly authentication cookies.</p>

          <h2 className="section-heading mt-10">Third-Party Services</h2>
          <div className="overflow-x-auto mt-4">
            <table className="w-full text-sm border-collapse">
              <thead>
                <tr className="border-b border-neutral-200">
                  <th scope="col" className="text-left align-top py-2 pr-4 font-normal">
                    Service
                  </th>
                  <th scope="col" className="text-left align-top py-2 pr-4 font-normal">
                    Purpose
                  </th>
                  <th scope="col" className="text-left align-top py-2 font-normal">
                    Data Shared
                  </th>
                </tr>
              </thead>
              <tbody className="text-neutral-600">
                <tr className="border-b border-neutral-100">
                  <td className="align-top py-2 pr-4">
                    <a href="https://pirsch.io/" className="text-brand-700 hover:text-brand-800" target="_blank" rel="noopener noreferrer">
                      Pirsch
                    </a>{' '}
                    (Emvi Software GmbH, Germany)
                  </td>
                  <td className="align-top py-2 pr-4">Counting visits</td>
                  <td className="align-top py-2">
                    Page address, the website you came from, IP address, and browser details with each page view; newsletter signups and donation link clicks.
                    No cookies.
                  </td>
                </tr>
                <tr className="border-b border-neutral-100">
                  <td className="align-top py-2 pr-4">
                    <a href="https://www.useplunk.com/" className="text-brand-700 hover:text-brand-800" target="_blank" rel="noopener noreferrer">
                      Plunk
                    </a>
                  </td>
                  <td className="align-top py-2 pr-4">Newsletter delivery</td>
                  <td className="align-top py-2">
                    Email address (if you subscribe), delivered through Amazon SES. See their{' '}
                    <a href="https://www.useplunk.com/privacy" className="text-brand-700 hover:text-brand-800" target="_blank" rel="noopener noreferrer">
                      privacy policy
                    </a>
                    .
                  </td>
                </tr>
                <tr className="border-b border-neutral-100">
                  <td className="align-top py-2 pr-4">
                    <a
                      href="https://www.cloudflare.com/application-services/products/turnstile/"
                      className="text-brand-700 hover:text-brand-800"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Cloudflare Turnstile
                    </a>
                  </td>
                  <td className="align-top py-2 pr-4">Bot protection on the newsletter and feedback forms</td>
                  <td className="align-top py-2">
                    IP address and browser information, only when you submit the signup or feedback form, used only for bot protection. This may involve a
                    transfer to the USA. See their{' '}
                    <a
                      href="https://www.cloudflare.com/turnstile-privacy-policy/"
                      className="text-brand-700 hover:text-brand-800"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Turnstile privacy addendum
                    </a>
                    .
                  </td>
                </tr>
                <tr className="border-b border-neutral-100">
                  <td className="align-top py-2 pr-4">
                    <a href="https://render.com/" className="text-brand-700 hover:text-brand-800" target="_blank" rel="noopener noreferrer">
                      Render
                    </a>
                  </td>
                  <td className="align-top py-2 pr-4">Website hosting</td>
                  <td className="align-top py-2">
                    Standard HTTP data (IP address, user agent) as part of hosting infrastructure. We have no access to Render's infrastructure logs.
                  </td>
                </tr>
                <tr className="border-b border-neutral-100">
                  <td className="align-top py-2 pr-4">
                    <a href="https://bunny.net/" className="text-brand-700 hover:text-brand-800" target="_blank" rel="noopener noreferrer">
                      Bunny.net
                    </a>
                  </td>
                  <td className="align-top py-2 pr-4">Podcast audio delivery</td>
                  <td className="align-top py-2">
                    IP address and user agent when you play or download a podcast episode, its transcript, or the show artwork, including through a podcast app.
                    BunnyWay d.o.o. (Slovenia, EU) stores the files in Germany, delivers them from the server nearest to you, and processes this data on our
                    behalf. IP addresses are anonymized in its logs.
                  </td>
                </tr>
                <tr>
                  <td className="align-top py-2 pr-4">
                    <a href="https://elevenlabs.io/" className="text-brand-700 hover:text-brand-800" target="_blank" rel="noopener noreferrer">
                      ElevenLabs
                    </a>
                  </td>
                  <td className="align-top py-2 pr-4">AI voices for the podcast</td>
                  <td className="align-top py-2">No visitor data. We send only the episode script, which is written from published news.</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="mt-4">
            When you search, we send your query to OpenAI to match it with stories. OpenAI processes it on our behalf, which may involve a transfer to the USA.
            We also use OpenAI models to analyze news articles, which involves no visitor data.
          </p>
          <p className="mt-4">
            All fonts used on this site are self-hosted. We load no fonts, scripts, or other resources from external CDNs like Google, with two exceptions that
            receive your IP address. On the podcast page, an episode loads from Bunny.net only when you press play. On the newsletter signup and feedback forms,
            Cloudflare Turnstile loads only when you submit the form. The visitor statistics load nothing from Pirsch, but your browser sends it each page view,
            as described above.
          </p>

          <h2 className="section-heading mt-10">Your Rights</h2>
          <p>Under GDPR (and similar regulations), you have the right to:</p>
          <ul className="list-disc pl-6 space-y-1 mt-2">
            <li>Request access to any personal data we hold about you</li>
            <li>Request correction or deletion of your data</li>
            <li>Object to data processing</li>
            <li>Lodge a complaint with a supervisory authority</li>
          </ul>
          <p className="mt-3">
            Since we collect almost no personal data, there is typically very little (if anything) for us to provide. If you have subscribed to our newsletter,
            we can delete your email address upon request.
          </p>
          <p>
            For any privacy-related questions, contact us at <ObfuscatedEmail className="text-brand-700 hover:text-brand-800" />.
          </p>
        </div>
      </div>
    </>
  )
}
