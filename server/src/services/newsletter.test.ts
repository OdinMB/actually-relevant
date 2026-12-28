import { describe, it, expect } from 'vitest'
import { JSDOM } from 'jsdom'

// renderHtml is pure; the write and the slug it links to are the lifecycle's (newsletterLifecycle.db.test.ts)
const { renderHtml } = await import('./newsletter.js')
const { config } = await import('../config.js')
const { feedFaviconUrl } = await import('../lib/feedFaviconUrl.js')
const { editionCopy } = await import('./newsletterEdition.js')
const NEWSLETTER_TOP_LABEL_TEXT = (await import('../lib/aiLabelCopy.js')).NEWSLETTER_TOP_LABEL.text
const { renderNote } = await import('../lib/noteText.js')
const { isUpstreamProfile } = await import('../test/upstreamProfile.js')

describe('renderHtml', () => {
  const baseNewsletter = { title: 'Week 1 — Jan 2025', edition: 'full' as const }
  const render = (content: string) => renderHtml({ ...baseNewsletter, content }, 'https://actuallyrelevant.news/newsletter/week-1')

  /** Helper to build markdown content for a single story */
  function storyBlock(opts: { issue?: string; issueSlug?: string; title: string; publisher: string; url: string; body: string; relevanceUrl?: string }) {
    const lines: string[] = []
    if (opts.issue) {
      const slug = opts.issueSlug || 'general-news'
      lines.push(`# ${opts.issue} {${slug}}`, '')
    }
    const linkParts = [opts.publisher, `[original article](${opts.url})`]
    if (opts.relevanceUrl) linkParts.push(`[relevance analysis](${opts.relevanceUrl})`)
    const links = linkParts.join(' · ')
    lines.push(`## ${opts.title}`, links, '', opts.body)
    return lines.join('\n')
  }

  it('still renders the intro of an issue generated before intros were dropped, before its stories', async () => {
    const content = [
      'Something hopeful happened in climate science.',
      '',
      '---',
      '',
      storyBlock({
        issue: 'Technology',
        issueSlug: 'science-technology',
        title: 'AI makes progress',
        publisher: 'Nature',
        url: 'https://example.com/ai',
        body: 'A major AI advancement.',
      }),
    ].join('\n')

    const html = render(content)

    const introIndex = html.indexOf('Something hopeful happened')
    const storyIndex = html.indexOf('AI makes progress')
    expect(introIndex).toBeGreaterThan(-1)
    expect(storyIndex).toBeGreaterThan(-1)
    expect(introIndex).toBeLessThan(storyIndex)
  })

  it('builds every site link and image from config.siteUrl', async () => {
    const original = config.siteUrl
    config.siteUrl = 'https://staging.example'
    try {
      const content = storyBlock({ issue: 'Technology', title: 'T', publisher: 'Nature', url: 'https://example.com/t', body: 'B.' })
      const html = renderHtml({ ...baseNewsletter, content }, 'https://staging.example/newsletter/week-1')

      expect(html).toContain('href="https://staging.example"')
      expect(html).toContain('src="https://staging.example/images/logo-email.jpg"')
      // The footer's social icons, when the profile names a social profile
      if (config.links.blueskyProfile || config.links.mastodonProfile) expect(html).toMatch(/src="https:\/\/staging\.example\/images\/social\/[a-z]+\.png"/)
      expect(html).not.toMatch(new RegExp(`(href|src)="${original.replace(/\./g, '\\.')}`))
    } finally {
      config.siteUrl = original
    }
  })

  it("shows the publisher's favicon as served by the API, which stores it, not as a file of the static site", async () => {
    const feedId = '11111111-2222-4333-8444-555555555555'
    const original = config.apiUrl
    config.apiUrl = 'https://api.staging.example'
    try {
      const content = storyBlock({ issue: 'Technology', title: 'T', publisher: `{feed:${feedId}} Nature`, url: 'https://example.com/t', body: 'B.' })
      const doc = new JSDOM(render(content)).window.document

      const favicon = [...doc.querySelectorAll('img')].find(img => img.nextElementSibling?.textContent === 'Nature')
      expect(favicon?.getAttribute('src')).toBe(feedFaviconUrl(feedId))
      expect(favicon?.getAttribute('src')).toMatch(/^https:\/\/api\.staging\.example\//)
    } finally {
      config.apiUrl = original
    }
  })

  it('labels the issue as AI-generated directly under the week title, and keeps the bottom line', async () => {
    const content = storyBlock({ title: 'First story', publisher: 'Nature', url: 'https://example.com/first', body: 'Summary.' })

    const html = render(content)
    const doc = new JSDOM(html).window.document

    const title = [...doc.querySelectorAll('p')].find(p => p.textContent === baseNewsletter.title)
    const label = title?.nextElementSibling
    // The "AI" badge is the sentence's subject and its only "AI"
    expect(label?.textContent).toBe('AI selected the stories in this issue and wrote the headlines and summaries.')
    expect(label?.firstElementChild?.tagName).toBe('SPAN')
    expect(label?.firstElementChild?.textContent).toBe('AI')
    expect(label?.querySelector('strong')).toBeNull()
    // Seen before any AI text: the stories come after it
    expect(html.indexOf('selected the stories in this issue')).toBeLessThan(html.indexOf('First story'))
    expect(html).not.toContain('<!-- Intro -->')
    expect(html).toContain('Curated and written with care by AI')
  })

  it('renders blockquote with quote and attribution', async () => {
    const content = [
      '## Quoted story',
      'Reuters · [original article](https://example.com/quoted)',
      '',
      '> "This is a significant finding for the field."',
      '> \u2014 Dr. Jane Smith, MIT',
    ].join('\n')

    const html = render(content)

    expect(html).toContain('This is a significant finding for the field.')
    expect(html).toContain('font-style: italic')
    expect(html).toContain('Dr. Jane Smith, MIT')
  })

  it('does not render border-bottom dividers between stories', async () => {
    const content =
      storyBlock({
        issue: 'Science',
        issueSlug: 'science-technology',
        title: 'Story one',
        publisher: 'BBC',
        url: 'https://example.com/one',
        body: 'First summary.',
      }) +
      '\n\n' +
      ['## Story two', 'Wired · [original article](https://example.com/two)', '', 'Second summary.'].join('\n')

    const html = render(content)

    expect(html).toContain('Story one')
    expect(html).toContain('Story two')
    // Story cells should not have border-bottom dividers
    const storyTds = html.match(/<td style="padding: 20px[^"]*">/g)
    expect(storyTds).toBeTruthy()
    for (const td of storyTds!) {
      expect(td).not.toContain('border-bottom')
    }
  })

  it('links the story title to the story page, with no separate relevance analysis link in the publisher line', () => {
    const content = storyBlock({
      title: 'Linked story title',
      publisher: 'Publisher',
      url: 'https://example.com/linked',
      relevanceUrl: 'https://s.example/stories/linked',
      body: 'Body text.',
    })
    const doc = new JSDOM(render(content)).window.document
    const heading = doc.querySelector('h2 a')!
    expect([heading.textContent, heading.getAttribute('href')]).toEqual(['Linked story title', 'https://s.example/stories/linked'])
    const meta = [...doc.querySelectorAll('p')].find(p => p.textContent?.includes('original article'))!
    expect([...meta.querySelectorAll('a')].map(a => a.textContent)).toEqual(['original article'])
    expect(doc.body.textContent).not.toContain('relevance analysis')
  })

  it('links the title of a story without a story page to the source URL', async () => {
    const content = storyBlock({
      title: 'Linked story title',
      publisher: 'Publisher',
      url: 'https://example.com/linked',
      body: 'Body text.',
    })

    const html = render(content)

    expect(html).toContain('<a href="https://example.com/linked" style="color: #171717; text-decoration: none;">Linked story title</a>')
  })

  it("links the timeline of a story's ongoing story last in its publisher line, with no AI label of its own", () => {
    const content = [
      '## Outbreak spreads {story:3f2b8c1e-0000-4000-8000-000000000001}',
      'Publisher · [original article](https://example.com/o) · [relevance analysis](https://s.example/stories/o) · [ongoing story timeline](https://s.example/ongoing/ebola)',
      '',
      'Body.',
    ].join('\n')
    const doc = new JSDOM(render(content)).window.document
    const meta = [...doc.querySelectorAll('p')].find(p => p.textContent?.includes('original article'))!
    expect([...meta.querySelectorAll('a')].map(a => [a.textContent, a.getAttribute('href')])).toEqual([
      ['original article', 'https://example.com/o'],
      ['ongoing story timeline', 'https://s.example/ongoing/ebola'],
    ])
    expect(meta.textContent).not.toContain('AI')
    // Not repeated as a body paragraph
    expect(doc.body.textContent!.match(/ongoing story timeline/g)).toHaveLength(1)
  })

  it('sets the "Based on N sources" line under the publisher line in its small type, not as body text', () => {
    const content = [
      '## Outbreak spreads',
      'Publisher · [original article](https://example.com/o)',
      'Based on 5 sources: Publisher, DW, BBC +2',
      '',
      'Based on 5 sources: a body line that only looks alike stays body text.',
    ].join('\n')
    const doc = new JSDOM(render(content)).window.document
    const line = [...doc.querySelectorAll('p')].find(p => p.textContent === 'Based on 5 sources: Publisher, DW, BBC +2')!
    expect(line.getAttribute('style')).toContain('font-size: 13px')
    expect(line.previousElementSibling?.textContent).toContain('original article')
    const body = [...doc.querySelectorAll('p')].find(p => p.textContent?.startsWith('Based on 5 sources: a body'))!
    expect(body.getAttribute('style')).toContain('font-size: 15px')
  })

  it('shows a marked story heading without its story marker', async () => {
    const content = [
      '## Marked headline {story:3f2b8c1e-0000-4000-8000-000000000001}',
      'Publisher · [original article](https://example.com/m)',
      '',
      'Body.',
    ].join('\n')

    const html = render(content)

    expect(html).toContain('>Marked headline</a>')
    expect(html).not.toContain('{story:')
  })

  it('escapes HTML entities in content', async () => {
    const content = ['## Story with <tags> & "quotes"', 'Publisher & Co · [original article](https://example.com)', '', 'Content with <html> & entities.'].join(
      '\n',
    )

    const html = render(content)

    expect(html).toContain('&lt;tags&gt;')
    expect(html).toContain('&amp;')
    expect(html).toContain('&quot;quotes&quot;')
  })

  it('links "View in browser", above the AI label, to the web edition it is given', () => {
    const html = renderHtml({ title: 'Week 42, 2026', content: 'Text only.', edition: 'full' }, 'https://actuallyrelevant.news/newsletter/week-42-2026')
    expect(html).toContain('<a href="https://actuallyrelevant.news/newsletter/week-42-2026"')
    expect(html.indexOf('View in browser')).toBeLessThan(html.indexOf(NEWSLETTER_TOP_LABEL_TEXT))
  })

  it('opens the body with the preview text, hidden from the opened email and escaped', () => {
    const html = renderHtml({ title: 'Week 42, 2026', content: 'Text only.', edition: 'full' }, 'https://actuallyrelevant.news/newsletter/week-42-2026', {
      preheader: 'AI-curated: Fish & "chips" <win> · Two',
    })
    const doc = new JSDOM(html).window.document

    const preview = doc.body.firstElementChild as HTMLElement
    expect(preview.textContent).toBe('AI-curated: Fish & "chips" <win> · Two')
    expect(preview.getAttribute('style')).toContain('display: none')
    expect(preview.getAttribute('style')).toContain('mso-hide: all')
    expect(html).toContain('AI-curated: Fish &amp; &quot;chips&quot; &lt;win&gt; · Two')
    expect(html.indexOf('AI-curated: Fish')).toBeLessThan(html.indexOf('View in browser'))
  })

  describe('the ask to pass the issue on', () => {
    const WEB_URL = 'https://actuallyrelevant.news/newsletter/week-45-2026'
    const SENTENCE = "Know someone who'd like this? Send them this issue on the web. They can sign up there too."
    const content = storyBlock({ issue: 'Climate', title: 'Cities cut smog', publisher: 'BBC', url: 'https://example.com/smog', body: 'A third less.' })
    const askIn = (html: string) => [...new JSDOM(html).window.document.querySelectorAll('p')].find(p => p.textContent === SENTENCE)

    // A profile without a support link has no donation ask to come before
    it.runIf(config.links.kofi !== '').each([
      ['a full', 'full'],
      ['an Actually Uplifting', 'uplifting'],
    ] as const)('sits after the stories and before the donation ask, in %s issue', (_name, edition) => {
      const html = renderHtml({ ...baseNewsletter, content, edition }, WEB_URL, { editionsOpen: true })
      const ask = askIn(html)
      expect(ask).toBeDefined()
      expect(html.indexOf("Know someone who'd like this?")).toBeGreaterThan(html.indexOf('A third less.'))
      expect(html.indexOf("Know someone who'd like this?")).toBeLessThan(html.indexOf(config.donation.pitch))
    })

    it('links only the web edition it is given, the same in every copy: no query string and no Plunk variable', () => {
      // Open editions put a per-recipient Plunk variable into the footer; the ask never carries one
      const links = [...askIn(renderHtml({ ...baseNewsletter, content }, WEB_URL, { editionsOpen: true }))!.querySelectorAll('a')]
      expect(links.map(a => [a.textContent, a.getAttribute('href')])).toEqual([['this issue on the web', WEB_URL]])
      expect(links[0]!.getAttribute('href')).not.toMatch(/[?#]|\{\{/)
    })

    it('says nothing about AI, and leaves the top AI label and the bottom AI line in their places', () => {
      const html = renderHtml({ ...baseNewsletter, content }, WEB_URL)
      expect(askIn(html)!.textContent).not.toMatch(/\bAI\b/)
      expect(html.indexOf(NEWSLETTER_TOP_LABEL_TEXT)).toBeLessThan(html.indexOf('Cities cut smog'))
      expect(html.indexOf('Curated and written with care by AI')).toBeGreaterThan(html.indexOf(config.donation.pitch))
    })
  })

  describe("a person's one-off note", () => {
    const WEB_URL = 'https://actuallyrelevant.news/newsletter/week-45-2026'
    const content = storyBlock({ issue: 'Climate', title: 'Cities cut smog', publisher: 'BBC', url: 'https://example.com/smog', body: 'A third less.' })
    const note = renderNote({
      body: 'Thank you for reading <b>this</b> & "that".\nAll year.\n\nMore at https://example.org/a?x=1&y=2.',
      signedBy: 'The <editor>',
    })
    const noteBox = (html: string) =>
      [...new JSDOM(html).window.document.querySelectorAll('table')].find(t => t.querySelector('p')?.textContent?.startsWith('A note from'))

    it('sits in a tinted box after the AI label and before the stories, headed by its sign-off', () => {
      const html = renderHtml({ ...baseNewsletter, content }, WEB_URL, { note })
      const box = noteBox(html)!
      expect(box.getAttribute('style')).toContain('background-color: #fdf2f8')
      expect([...box.querySelectorAll('p')].map(p => p.textContent)).toEqual([
        'A note from The <editor>',
        'Thank you for reading <b>this</b> & "that". All year.',
        'More at https://example.org/a?x=1&y=2.',
      ])
      expect(html.indexOf('A note from')).toBeGreaterThan(html.indexOf(NEWSLETTER_TOP_LABEL_TEXT))
      expect(html.indexOf('A note from')).toBeLessThan(html.indexOf('Cities cut smog'))
    })

    it('escapes the text and links only the bare https address', () => {
      const html = renderHtml({ ...baseNewsletter, content }, WEB_URL, { note })
      expect(html).toContain('Thank you for reading &lt;b&gt;this&lt;/b&gt; &amp; &quot;that&quot;. All year.')
      expect(html).toContain('A note from The &lt;editor&gt;')
      const links = [...noteBox(html)!.querySelectorAll('a')]
      expect(links.map(a => [a.textContent, a.getAttribute('href')])).toEqual([['https://example.org/a?x=1&y=2', 'https://example.org/a?x=1&y=2']])
    })

    it('carries no AI label or marker of its own, and leaves the top AI label as it was', () => {
      const html = renderHtml({ ...baseNewsletter, content }, WEB_URL, { note })
      expect(noteBox(html)!.textContent).not.toMatch(/\bAI\b/)
      expect(noteBox(html)!.outerHTML).not.toContain('data-ai-generated')
      const without = renderHtml({ ...baseNewsletter, content }, WEB_URL)
      const labelLine = (h: string) => h.slice(h.indexOf('<!-- AI label'), h.indexOf('</tr>', h.indexOf('<!-- AI label')))
      expect(labelLine(html)).toBe(labelLine(without))
    })

    it('changes nothing else: without its row the email is the one without a note', () => {
      const html = renderHtml({ ...baseNewsletter, content }, WEB_URL, { note })
      const withoutRow = html.replace(/\n {10}<!-- A one-off note[\s\S]*?\n {10}<\/tr>/, '')
      expect(withoutRow).toBe(renderHtml({ ...baseNewsletter, content }, WEB_URL))
      expect(renderHtml({ ...baseNewsletter, content }, WEB_URL, { note: null })).toBe(renderHtml({ ...baseNewsletter, content }, WEB_URL))
    })
  })

  // Pins this site's email byte for byte, so it runs only with this site's profile (test/upstreamProfile.ts)
  it.runIf(isUpstreamProfile())('renders a full issue while the editions are closed byte for byte as its snapshot', () => {
    const content = storyBlock({
      issue: 'Climate',
      issueSlug: 'planet-climate',
      title: 'Cities cut smog',
      publisher: 'BBC',
      url: 'https://example.com/smog',
      body: 'A third less.',
      relevanceUrl: 'https://actuallyrelevant.news/stories/smog',
    })
    // The snapshot was written by the template before the editions existed, so a deploy with the
    // editions closed changed no byte of the full issue. It has changed on purpose once since: the
    // row asking readers to pass the issue on.
    expect(
      renderHtml({ title: 'Week 45, 2026', content, edition: 'full' }, 'https://actuallyrelevant.news/newsletter/week-45-2026', {
        preheader: 'AI-curated: Two · Three',
        editionsOpen: false,
      }),
    ).toMatchSnapshot()
  })

  describe('editions', () => {
    const content = storyBlock({ issue: 'Climate', title: 'Cities cut smog', publisher: 'BBC', url: 'https://example.com/smog', body: 'A third less.' })
    const switchLinks = (html: string) =>
      [...new JSDOM(html).window.document.querySelectorAll('a')].filter(a => a.getAttribute('href')?.includes('/newsletter-edition'))

    it('offers the other edition in the footer only while the editions are open, with Plunk filling in the contact id', () => {
      expect(switchLinks(renderHtml({ ...baseNewsletter, content }, 'https://x.example/n', { editionsOpen: false }))).toEqual([])
      expect(switchLinks(renderHtml({ ...baseNewsletter, content, edition: 'uplifting' }, 'https://x.example/n', { editionsOpen: false }))).toEqual([])

      const [toUplifting] = switchLinks(renderHtml({ ...baseNewsletter, content }, 'https://x.example/n', { editionsOpen: true }))
      expect(toUplifting?.getAttribute('href')).toBe(`${config.siteUrl}/newsletter-edition?c={{id}}&to=uplifting`)
      const [toFull] = switchLinks(renderHtml({ ...baseNewsletter, content, edition: 'uplifting' }, 'https://x.example/n', { editionsOpen: true }))
      expect(toFull?.getAttribute('href')).toBe(`${config.siteUrl}/newsletter-edition?c={{id}}&to=full`)
    })

    it("names Actually Uplifting under the logo of its issues, in place of the full edition's tagline", () => {
      const masthead = (edition: 'full' | 'uplifting') => {
        const doc = new JSDOM(renderHtml({ ...baseNewsletter, content, edition }, 'https://x.example/n')).window.document
        return doc.querySelector(`img[alt="${config.site.name}"]`)?.closest('td')?.textContent?.replace(/\s+/g, ' ').trim()
      }
      expect(masthead('uplifting')).toBe(editionCopy('uplifting').masthead!.line + ' ' + editionCopy('uplifting').masthead!.tagline)
      expect(masthead('full')).not.toContain(editionCopy('uplifting').masthead!.line)
    })
  })

  it('has no preview block without preview text', () => {
    const doc = new JSDOM(render('Text only.')).window.document
    expect(doc.body.firstElementChild?.tagName).toBe('TABLE')
  })

  it('handles multiple issues with separate section headers', async () => {
    const content = [
      storyBlock({
        issue: 'Climate',
        issueSlug: 'planet-climate',
        title: 'Climate story',
        publisher: 'BBC',
        url: 'https://example.com/climate',
        body: 'Climate summary.',
      }),
      '',
      '---',
      '',
      storyBlock({
        issue: 'Technology',
        issueSlug: 'science-technology',
        title: 'Tech story',
        publisher: 'Wired',
        url: 'https://example.com/tech',
        body: 'Tech summary.',
      }),
    ].join('\n')

    const html = render(content)

    // Both section headers rendered
    expect(html).toContain('Climate')
    expect(html).toContain('Technology')
    expect(html).toContain('Climate story')
    expect(html).toContain('Tech story')
  })
})
