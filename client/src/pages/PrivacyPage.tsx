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
          content="Actually Relevant respects your privacy. We set no cookies and use no tracking pixels or invasive analytics. Learn what minimal data we collect."
        />
        <meta property="og:title" content={`Privacy Policy - ${SEO.siteName}`} />
        <meta
          property="og:description"
          content="Actually Relevant respects your privacy. We set no cookies and use no tracking pixels or invasive analytics."
        />
        <meta property="og:type" content="website" />
        <meta property="og:url" content={`${SEO.siteUrl}/privacy`} />
        {CommonOgTags({})}
      </Helmet>

      <div className="page-section">
        <h1 className="page-title">Privacy Policy</h1>

        <div className="prose max-w-none">
          <p>
            We do not set cookies, and we do not use tracking pixels, Google Analytics, advertising scripts, or any other invasive data collection. Your browser
            keeps your dial position, saved stories, and reading history on your device, and they never leave it.
          </p>

          <h2 className="section-heading mt-10">What We Collect</h2>

          <h3 className="text-lg font-normal mt-6 mb-2">Website Analytics</h3>
          <p>
            We use{' '}
            <a href="https://www.simpleanalytics.com/" className="text-brand-700 hover:text-brand-800" target="_blank" rel="noopener noreferrer">
              Simple Analytics
            </a>
            , a privacy-focused analytics service that:
          </p>
          <ul className="list-disc pl-6 space-y-1 mt-2">
            <li>
              Does <strong>not</strong> use cookies
            </li>
            <li>
              Does <strong>not</strong> track individual visitors
            </li>
            <li>
              Does <strong>not</strong> store personal data
            </li>
            <li>
              Does <strong>not</strong> store your IP address
            </li>
            <li>Respects Do Not Track settings</li>
            <li>Is fully GDPR, CCPA, and PECR compliant</li>
          </ul>
          <p className="mt-3">
            Simple Analytics collects only aggregated, anonymous data such as page views and referrer sources. No information is ever tied to you as an
            individual. You can view their privacy policy at{' '}
            <a href="https://simpleanalytics.com/privacy" className="text-brand-700 hover:text-brand-800" target="_blank" rel="noopener noreferrer">
              simpleanalytics.com/privacy
            </a>
            .
          </p>
          <p className="mt-3">
            Our server also sends Simple Analytics anonymous counts of requests to our public API from other websites and apps, and of views of our news widget
            on other websites. A count carries only the calling or embedding website&apos;s address (such as example.com), which part of the API was used or
            which topic the widget shows, and whether the request succeeded. It never includes your IP address, your browser&apos;s details, or any other
            personal data.
          </p>
          <p className="mt-3">
            When you sign up for the newsletter, your browser also sends Simple Analytics one anonymous event naming where on the site the signup form was (for
            example, a story page). It carries no email address or other personal data and sets no cookies.
          </p>

          <h3 className="text-lg font-normal mt-6 mb-2">Newsletter (Optional)</h3>
          <p>
            If you choose to subscribe to our newsletter, we collect your <strong>email address</strong> (provided voluntarily by you).
          </p>
          <p className="mt-3">
            It is used solely to send you updates about Actually Relevant and to prevent abuse of the newsletter service. We never sell it or share it for
            anyone else's purposes. Our newsletter provider,{' '}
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
                    <a href="https://www.simpleanalytics.com/" className="text-brand-700 hover:text-brand-800" target="_blank" rel="noopener noreferrer">
                      Simple Analytics
                    </a>
                  </td>
                  <td className="align-top py-2 pr-4">Privacy-first analytics</td>
                  <td className="align-top py-2">
                    Anonymous page views, and anonymous counts of API requests and widget views that our server sends with the calling or embedding
                    website&apos;s address. Your IP address reaches it with each page view, and it states that it drops the address without storing it. No
                    cookies.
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
            All fonts used on this site are self-hosted. We load no fonts, scripts, or other resources from external CDNs like Google, with three exceptions
            that receive your IP address. On every page, your browser loads the Simple Analytics script and sends it the page view, so Simple Analytics receives
            your IP address; it states that it drops the address from every request and never stores it. On the podcast page, an episode loads from Bunny.net
            only when you press play. On the newsletter signup and feedback forms, Cloudflare Turnstile loads only when you submit the form.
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
