import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { render } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { HelmetProvider } from 'react-helmet-async'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

/**
 * The leak test (.context/site-profile.md): with a fork's profile in place of this site's, the
 * client's shared parts and the admin's own copy name the fork, and nothing of Actually Relevant, its
 * domain, its operator or its Ko-fi page is left. The server holds the same line in server/src/siteProfile.fork.test.ts.
 */
vi.mock('../../shared/site-profile.json', async () => ({
  default: (await import('../../shared/fixtures/fork-site-profile.json')).default,
}))

const { SITE_PROFILE, TOPIC_SLUGS } = await import('./siteProfile')
const { BRAND, SITE_NAME, SITE_URL, KOFI_URL, GITHUB_REPO_URL } = await import('./config')
const { SEO } = await import('./lib/seo')
const { AI_DISCLOSURE_COPY } = await import('./components/ai/aiDisclosureCopy')
const { EARLIER_LABEL } = await import('./components/research/sourceText')
const { PODCAST_SHOWS } = await import('./lib/podcast')
const { CRAWLER_USER_AGENT } = await import('./components/admin/feedChangesetInstructions')
const { ISSUE_LINKS } = await import('./layouts/public/navLinks')
const { getCategoryColor } = await import('./lib/category-colors')
const { storyOgImageUrl } = await import('./lib/api')
const { fillSiteHtml } = await import('./lib/siteHtml')
const { default: SiteFooter } = await import('./layouts/public/SiteFooter')
const { default: ImprintPage } = await import('./pages/ImprintPage')
const { default: FreeApiPage } = await import('./pages/FreeApiPage')
const { buildChangesetInstructions } = await import('./components/admin/feedChangesetInstructions')
const { buildCoverageGapsPrompt, buildFixProblemFeedsPrompt } = await import('./components/admin/feedExportPrompts')
const { adminTitle } = await import('./lib/adminTitle')
const { JOB_DISPLAY_NAMES } = await import('./lib/constants')
const { PodcastWeekSlotNotice } = await import('./components/admin/PodcastWeekSlotNotice')
const { CreateContentDialog } = await import('./components/admin/CreateContentDialog')

/** What a fork must not inherit: this site's name, domain, operator, address and Ko-fi page. */
const RESIDUE = /actually ?relevant|actually ?uplifting|odinmb|ko-fi|m(ü|ue)hlenbein|odins\.website|sonnenallee/i

function expectNoResidue(text: string) {
  expect(text).not.toMatch(RESIDUE)
}

describe('a fork with its own site profile', () => {
  it('takes the profile in place of this one', () => {
    expect(SITE_NAME).toBe('Civic Signal')
    expect(SITE_PROFILE.siteUrl).toBe('https://civicsignal.example')
  })

  it("names the fork in the client's shared copy and identity", () => {
    const values = [
      BRAND.claim,
      BRAND.claimSupport,
      BRAND.upliftingEdition,
      SITE_NAME,
      SITE_URL,
      String(KOFI_URL),
      GITHUB_REPO_URL,
      SEO.siteName,
      SEO.siteUrl,
      SEO.defaultTitle,
      AI_DISCLOSURE_COPY.embedHeader,
      AI_DISCLOSURE_COPY.shareSuffix,
      EARLIER_LABEL,
      PODCAST_SHOWS.full.name,
      PODCAST_SHOWS.uplifting.name,
      CRAWLER_USER_AGENT,
      storyOgImageUrl(null),
      JSON.stringify(ISSUE_LINKS),
    ]
    for (const value of values) expectNoResidue(value)
    expect(AI_DISCLOSURE_COPY.embedHeader).toContain('Civic Signal')
    expect(CRAWLER_USER_AGENT).toBe('CivicSignal/1.0 (news curation bot; +https://civicsignal.example/bot)')
    expect(KOFI_URL).toBeNull()
  })

  it("lists the fork's topics, each in its profile color", () => {
    expect(TOPIC_SLUGS).toEqual(['housing', 'local-politics', 'schools'])
    expect(ISSUE_LINKS.map(link => link.label)).toEqual(SITE_PROFILE.topics.map(topic => topic.name))
    expect(getCategoryColor('housing').dotBg).toBe('bg-teal-400')
    expect(getCategoryColor('local-politics').dotBg).toBe('bg-red-400')
    // This site's topics are no topic of the fork's: they fall back to the brand color
    expect(getCategoryColor('planet-climate')).toEqual(getCategoryColor('no-such-topic'))
  })

  it("fills index.html's head with the fork", () => {
    const html = fillSiteHtml(readFileSync(resolve(__dirname, '../index.html'), 'utf8'), SITE_PROFILE)
    expectNoResidue(html)
    expect(html).toContain('property="og:site_name" content="Civic Signal"')
    expect(html).toContain('<meta name="fediverse:creator" content="@civicsignal@social.example" />')
  })

  it('renders a footer with no support link and only the social links the profile has', () => {
    const { container } = render(
      <MemoryRouter>
        <SiteFooter />
      </MemoryRouter>,
    )
    expectNoResidue(container.innerHTML)
    expect(container.textContent).toContain('Civic Signal')
  })

  it("names the fork in the admin's feed prompts for an AI model", () => {
    const input = { feeds: [], issues: [], quality: undefined, now: new Date('2026-12-28T12:00:00Z') }
    for (const prompt of [buildChangesetInstructions([]), buildFixProblemFeedsPrompt(input), buildCoverageGapsPrompt(input)]) {
      expectNoResidue(prompt)
      expect(prompt).toContain('Civic Signal')
    }
  })

  it("names the fork in the admin's tab titles, job names and edition labels", () => {
    expectNoResidue(adminTitle('Stories'))
    expect(adminTitle('Stories')).toContain('Civic Signal')
    const jobNames = Object.values(JOB_DISPLAY_NAMES)
    for (const name of jobNames) expectNoResidue(name)
    expect(jobNames.filter(name => name.includes(BRAND.upliftingEdition))).toHaveLength(4)

    const { container } = render(
      <MemoryRouter>
        <PodcastWeekSlotNotice edition="uplifting" failed />
      </MemoryRouter>,
    )
    expectNoResidue(container.innerHTML)
    expect(container.textContent).toContain(BRAND.upliftingEdition)

    render(<CreateContentDialog open onClose={() => {}} onSubmit={async () => {}} type="newsletter" />)
    expectNoResidue(document.body.innerHTML)
    expect(document.body.textContent).toContain('Civic Signal (full)')
  })

  it("lists the fork's topics and feeds on the free API page", () => {
    const { container } = render(
      <QueryClientProvider client={new QueryClient()}>
        <HelmetProvider>
          <MemoryRouter>
            <FreeApiPage />
          </MemoryRouter>
        </HelmetProvider>
      </QueryClientProvider>,
    )
    expectNoResidue(container.innerHTML)
    // Its examples use the fork's topics, not this site's
    expect(container.innerHTML).not.toMatch(/human-development|planet-climate|existential-threats|science-technology/)
    expect(container.textContent).toContain('/stories?issueSlug=local-politics')
    for (const topic of SITE_PROFILE.topics) {
      expect(container.textContent).toContain(`${topic.name}: `)
      expect(container.textContent).toContain(`/feed/${topic.slug}`)
    }
    expect(container.textContent).toContain(`Three domains: Housing, Local Politics, and Schools.`)
  })

  it("renders the legal notice with the fork's operator and no founder card", () => {
    const { container } = render(
      <HelmetProvider>
        <MemoryRouter>
          <ImprintPage />
        </MemoryRouter>
      </HelmetProvider>,
    )
    expectNoResidue(container.innerHTML)
    expect(container.textContent).toContain(SITE_PROFILE.operator.postalAddress[0])
  })
})
