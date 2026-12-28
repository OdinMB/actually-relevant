import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest'
import type { ReactNode } from 'react'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { axe } from 'vitest-axe'
import type { PublicStoryUpdate, ResearchedSource, ResearchedStory } from '@shared/types'
import { MemoryRouter } from 'react-router-dom'
import { HelmetProvider } from 'react-helmet-async'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import StoryPage from './StoryPage'
import FeedbackProvider from '../components/FeedbackProvider'
import SubscribeProvider from '../components/SubscribeProvider'
import { getCategoryColor } from '../lib/category-colors'
import { TEXT_LINK } from '../lib/control-classes'
import { focusRingProblems, sizeByBreakpoint } from '../test/classes'
import { contrastRatio } from '../test/contrast'
import { announcedText } from '../test/stories'
import { signUpIn } from '../test/signup'
import { contextBox, contextSource, storyContext } from '../test/context'
import { updatedLinkText } from '../components/research/StoryUpdates'
import { SITE_NAME, SITE_URL } from '../config'
import { DAY_YEAR, LONG_DAY_YEAR, SHORT_MONTH_YEAR, siteDate } from '../test/siteDates'

const mockApi = vi.hoisted(() => ({ submitFeedback: vi.fn(), getFeedbackToken: vi.fn(), getSubscribeToken: vi.fn(), subscribe: vi.fn() }))
vi.mock('../lib/api', async importOriginal => ({
  ...(await importOriginal<typeof import('../lib/api')>()),
  publicApi: mockApi,
}))

/** AI-written story fields the page renders, with text that identifies each one. */
const AI_TEXT = {
  titleLabel: 'AI label text',
  title: 'AI headline text',
  summary: 'AI summary text',
  quote: 'AI quote text',
  quoteAttribution: 'AI attribution text',
  relevanceReasons: 'AI reason text',
  antifactors: 'AI caveat text',
} as const

const story = {
  id: 'story-1',
  slug: 'ai-story',
  sourceUrl: 'https://example.com/article',
  sourceTitle: 'Original headline',
  sourceDatePublished: null,
  datePublished: '2026-09-20T00:00:00.000Z',
  dateCrawled: '2026-09-20T00:00:00.000Z',
  marketingBlurb: 'AI blurb',
  ...AI_TEXT,
  relevanceReasons: `- ${AI_TEXT.relevanceReasons}`,
  antifactors: `- ${AI_TEXT.antifactors}`,
  issue: { name: 'Planet & Climate', slug: 'planet-climate' },
  feed: { id: 'feed-1', title: 'Example Feed', displayTitle: null, issue: { name: 'Planet & Climate', slug: 'planet-climate' } },
}

/** What usePublicStory answers: the story in `current`, or the loading and error states. */
const mockStory = vi.hoisted(() => ({ current: null as unknown, isLoading: false, error: null as Error | null }))
const mockRelated = vi.hoisted(() => ({ current: [] as unknown[] }))
/** What useStoryAppearances answers; undefined while it loads or when it failed. */
const mockAppearances = vi.hoisted(() => ({ current: undefined as unknown }))

/** What useClusterMembers answers ("Also covered by"). */
const mockCluster = vi.hoisted(() => ({ current: null as unknown }))

/** What useStoryContext answers: the context in `current` (undefined while it loads or when it failed). */
const mockContext = vi.hoisted(() => ({ current: undefined as unknown, isLoading: false, error: null as Error | null }))

/** What useStoryTimeline answers: `{ timeline }` in `current` (undefined while it loads or when it failed). */
const mockTimeline = vi.hoisted(() => ({ current: undefined as unknown, isLoading: false, error: null as Error | null }))

vi.mock('../hooks/usePublicStories', () => ({
  usePublicStory: () => ({ data: mockStory.current, isLoading: mockStory.isLoading, error: mockStory.error }),
  useRelatedStories: () => ({ data: mockRelated.current, isLoading: false }),
  useClusterMembers: () => ({ data: mockCluster.current }),
  useStoryAppearances: () => ({ data: mockAppearances.current }),
  useStoryContext: () => ({ data: mockContext.current, isLoading: mockContext.isLoading, error: mockContext.error }),
  useStoryTimeline: () => ({ data: mockTimeline.current, isLoading: mockTimeline.isLoading, error: mockTimeline.error }),
}))

/** What useStoryGlossary answers: `{ entries }` in `current` (undefined while it loads or when it failed). */
const mockGlossary = vi.hoisted(() => ({ current: undefined as unknown }))
vi.mock('../hooks/usePublicGlossary', () => ({ useStoryGlossary: () => ({ data: mockGlossary.current }) }))

// jsdom has no modal dialog support: opening and closing only toggle the `open` attribute here.
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.setAttribute('open', '')
  }
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.removeAttribute('open')
  }
})

const NOW = new Date('2026-10-25T09:00:00Z')

let queryClient: QueryClient

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] })
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  mockStory.isLoading = false
  mockStory.error = null
  mockRelated.current = []
  mockAppearances.current = undefined
  mockCluster.current = null
  mockContext.current = undefined
  mockContext.isLoading = false
  mockContext.error = null
  mockTimeline.current = undefined
  mockTimeline.isLoading = false
  mockTimeline.error = null
  mockGlossary.current = undefined
})

afterEach(() => {
  vi.useRealTimers()
})

/** The providers every story page renders inside, plus any the test adds. */
function Providers({ children }: { children: ReactNode }) {
  return (
    <HelmetProvider>
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>{children}</MemoryRouter>
      </QueryClientProvider>
    </HelmetProvider>
  )
}

function renderStory(data: unknown) {
  mockStory.current = data
  return render(
    <Providers>
      <StoryPage />
    </Providers>,
  )
}

describe('StoryPage "Report an error"', () => {
  beforeEach(() => {
    mockApi.submitFeedback.mockReset().mockResolvedValue({ success: true })
    mockApi.getFeedbackToken.mockReset().mockResolvedValue({ token: 'form-token' })
  })

  it('opens the feedback dialog bound to the story and sends a correction with its id', async () => {
    mockStory.current = story
    render(
      <Providers>
        <FeedbackProvider>
          <StoryPage />
        </FeedbackProvider>
      </Providers>,
    )

    await userEvent.click(screen.getByRole('button', { name: 'Report an error' }))

    const dialog = screen.getByRole('dialog', { name: 'Report an error' })
    expect(within(dialog).getByText(`${AI_TEXT.titleLabel}: ${AI_TEXT.title}`)).toBeInTheDocument()
    const message = within(dialog).getByRole('textbox', { name: 'What is wrong?' })
    await waitFor(() => expect(message).toHaveFocus())
    await userEvent.type(message, 'Wrong date')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Send report' }))

    expect(mockApi.submitFeedback).toHaveBeenCalledWith({ category: 'correction', message: 'Wrong date', storyId: 'story-1', formToken: 'form-token' })
  })

  it('shows only the brand ring on keyboard focus, in the shared in-sentence link style', () => {
    renderStory(story)
    const button = screen.getByRole('button', { name: 'Report an error' })
    expect(focusRingProblems(button)).toEqual([])
    expect(button).toHaveClass(...TEXT_LINK.split(' '))
  })
})

describe('StoryPage actions under the headline', () => {
  it('puts the bookmark and share buttons on a line of their own on phones, with no separator leading into it', () => {
    renderStory(story)
    const bookmark = screen.getByRole('button', { name: 'Bookmark story' })
    const copy = screen.getByRole('button', { name: 'Copy link' })
    const actions = bookmark.parentElement!
    expect(actions.contains(copy)).toBe(true)
    expect(actions).toHaveClass('max-md:basis-full')
    expect(actions.previousElementSibling).toHaveTextContent('|')
    expect(actions.previousElementSibling).toHaveClass('max-md:hidden')
  })

  it('gives the bookmark a 44px square box on phones and a 24px one from md up, like the share buttons', () => {
    renderStory(story)
    const bookmark = screen.getByRole('button', { name: 'Bookmark story' })
    for (const axis of ['w', 'h'] as const) {
      expect(sizeByBreakpoint(bookmark, axis).get('')).toBeGreaterThanOrEqual(44)
      expect(sizeByBreakpoint(bookmark, axis).get('md')).toBeGreaterThanOrEqual(24)
    }
  })
})

describe('StoryPage structure for screen readers', () => {
  it('titles the analysis sections as second-level headings, kept in the ruled style', () => {
    renderStory(story)
    for (const name of ['Why This Matters', 'Caveats']) {
      expect(screen.getByRole('heading', { level: 2, name })).toHaveClass('ruled-heading')
    }
  })

  it('has one h1 and never skips a heading level, down to the related stories', () => {
    mockRelated.current = [{ ...story, id: 'story-2', slug: 'related-story', title: 'Related headline' }]
    renderStory(story)
    const levels = screen.getAllByRole('heading').map(heading => Number(heading.tagName.slice(1)))
    expect(levels[0]).toBe(1)
    expect(levels.filter(level => level === 1)).toHaveLength(1)
    expect(levels).toContain(3) // the related story's card title, under "Related Stories"
    levels.slice(1).forEach((level, i) => expect(level, `heading ${i + 2} after an h${levels[i]}`).toBeLessThanOrEqual(levels[i]! + 1))
  })

  it('hides the "|" separators in the metadata row from screen readers', () => {
    renderStory(story)
    const row = screen.getByRole('heading', { level: 1 }).nextElementSibling!
    const separators = [...row.querySelectorAll('span')].filter(span => span.childElementCount === 0 && span.textContent === '|')
    expect(separators).toHaveLength(5)
    for (const separator of separators) expect(separator).toHaveAttribute('aria-hidden', 'true')
    expect(announcedText(row)).not.toContain('|')
  })
})

describe('StoryPage metadata row on phones', () => {
  // jsdom has no layout, so the classes that do it are what a test can check
  it('draws each "|" in front of the item it leads into, so the row cuts off one that a wrap leaves at the start of a line', () => {
    renderStory(story)
    const row = screen.getByRole('heading', { level: 1 }).nextElementSibling!
    for (const separator of [...row.querySelectorAll('span')].filter(span => span.childElementCount === 0 && span.textContent === '|')) {
      expect(separator).toHaveClass('max-md:hidden')
    }

    const date = row.querySelector('time')!
    const textItems = date.parentElement!
    expect(textItems).toHaveClass('overflow-x-clip', 'md:contents')
    // 4px of room past each clipped edge, for the focus ring of an item at a line's start or end
    expect(textItems).toHaveClass('-mx-1', 'px-1', 'basis-[calc(100%+0.5rem)]')
    const items = [...textItems.children].filter(child => child.textContent !== '|')
    expect(items[0]).toBe(date)
    for (const item of items.slice(1)) {
      expect(item).toHaveClass('max-md:relative', "max-md:before:content-['|'_/_'']")
    }
    // The bookmark and share buttons reach left of the row on phones (their 44px boxes), so they stay outside what it cuts off
    expect(textItems).not.toContainElement(screen.getByRole('button', { name: 'Bookmark story' }))
  })
})

describe('StoryPage analysis points', () => {
  /** The numbers in front of a section's points, which sighted readers see as text. */
  const pointNumbers = (heading: string) =>
    [...screen.getByRole('heading', { level: 2, name: heading }).closest('section')!.querySelectorAll('span[aria-hidden="true"]')].filter(span =>
      /^\d+$/.test(span.textContent ?? ''),
    ) as HTMLElement[]
  /** jsdom reports an inline color as `rgb(r, g, b)`. */
  const hexOf = (color: string) =>
    `#${color
      .match(/\d+/g)!
      .map(n => Number(n).toString(16).padStart(2, '0'))
      .join('')}`

  it.each(['Why This Matters', 'Caveats'])(
    'numbers the points under "%s" in the 700 text shade (above the 3:1 large-text bar) on white, at full opacity',
    heading => {
      renderStory(story)
      const numbers = pointNumbers(heading)
      expect(numbers).toHaveLength(1)
      for (const number of numbers) {
        expect(number.style.opacity).toBe('')
        expect(contrastRatio(hexOf(number.style.color), '#ffffff')).toBeGreaterThanOrEqual(4.5)
      }
    },
  )
})

describe('StoryPage newsletter and podcast buttons', () => {
  const newsletterButton = () => screen.queryByRole('button', { name: 'Newsletter' })
  const podcastLink = () => screen.queryByRole('link', { name: 'Podcast' })

  it('ends the page with a band holding a Newsletter and a Podcast button side by side, centered, after related stories', () => {
    mockRelated.current = [{ ...story, id: 'story-2', slug: 'related-story', title: 'Related headline' }]
    renderStory(story)

    const newsletter = newsletterButton()!
    const podcast = podcastLink()!
    expect(newsletter.parentElement).toBe(podcast.parentElement)
    expect(newsletter.parentElement).toHaveClass('flex', 'justify-center')
    expect(newsletter.compareDocumentPosition(podcast) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    const band = screen.getByRole('region', { name: 'Get stories like this every week' })
    expect(band).toContainElement(newsletter)
    expect(band).toContainElement(podcast)
    const findSimilar = screen.getByRole('link', { name: 'Find similar stories →' })
    expect(findSimilar.compareDocumentPosition(band) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it.each([
    ['button', 'Newsletter'],
    ['link', 'Podcast'],
  ] as const)('gives %s "%s" a 44px tap target and only the brand ring on keyboard focus', (role, name) => {
    renderStory(story)
    const control = screen.getByRole(role, { name })
    // jsdom can't measure: a box with a 44px minimum height clears the WCAG 2.5.8 target (.context/accessibility.md)
    expect(control).toHaveClass('inline-flex', 'min-h-11')
    expect(focusRingProblems(control)).toEqual([])
  })

  it("opens the site's signup dialog from the Newsletter button", async () => {
    mockApi.getSubscribeToken.mockReset().mockResolvedValue({ token: 'form-token' })
    mockStory.current = story
    render(
      <Providers>
        <SubscribeProvider>
          <StoryPage />
        </SubscribeProvider>
      </Providers>,
    )
    expect(screen.queryByRole('dialog', { name: 'Stay informed' })).toBeNull()

    await userEvent.click(newsletterButton()!)

    const dialog = screen.getByRole('dialog', { name: 'Stay informed' })
    await waitFor(() => expect(within(dialog).getByRole('textbox', { name: 'Email address' })).toHaveFocus())
  })

  it("leads the Podcast button to the podcast page's Subscribe section", () => {
    renderStory(story)
    expect(podcastLink()).toHaveAttribute('href', '/podcast#podcast-subscribe-heading')
  })

  it.each([
    ['while the story loads', { isLoading: true }],
    ['when the story is not found', {}],
    ['when the story fails to load', { error: new Error('Network error') }],
  ])('are not shown %s', (_, state: { isLoading?: boolean; error?: Error }) => {
    Object.assign(mockStory, state)
    renderStory(null)

    expect(newsletterButton()).toBeNull()
    expect(podcastLink()).toBeNull()
  })
})

describe('StoryPage newsletter signup inside the story', () => {
  const signup = () => screen.queryByRole('region', { name: 'One email a week with the stories that mattered most' })

  beforeEach(() => {
    mockApi.getSubscribeToken.mockReset().mockResolvedValue({ token: 'form-token', editionChoice: true })
  })

  it('sits right after Why This Matters and before Caveats, outside every AI-marked element, with the email field and the edition choice', async () => {
    renderStory(story)
    const block = signup()!
    expect(block).toBeInTheDocument()
    expect(block.closest('[data-ai-generated]')).toBeNull()
    expect(block.querySelector('[data-ai-generated]')).toBeNull()
    const reasons = screen.getByRole('heading', { level: 2, name: 'Why This Matters' }).closest('section')!
    const caveats = screen.getByRole('heading', { level: 2, name: 'Caveats' })
    expect(reasons.compareDocumentPosition(block) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(reasons).not.toContainElement(block)
    expect(block.compareDocumentPosition(caveats) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(within(block).getByRole('textbox', { name: 'Email address' })).toBeInTheDocument()
    await waitFor(() => expect(within(block).getByRole('group', { name: 'Which edition?' })).toBeInTheDocument())
  })

  it('counts a signup from it as story_inline, apart from the band', async () => {
    const saEvent = vi.fn()
    vi.stubGlobal('sa_event', saEvent)
    mockApi.subscribe.mockResolvedValue({ success: true, message: 'ok' })
    try {
      renderStory(story)
      await signUpIn(signup()!)
      await waitFor(() => expect(saEvent).toHaveBeenCalledWith('newsletter_signup_story_inline'))
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('keeps the band at the end of the page, so the signup is asked for twice, far apart', () => {
    renderStory(story)
    const band = screen.getByRole('region', { name: 'Get stories like this every week' })
    expect(signup()!.compareDocumentPosition(band) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('is left out of a story without Why This Matters points, which keeps only the band', () => {
    renderStory({ ...story, relevanceReasons: null })
    expect(signup()).toBeNull()
    expect(screen.getByRole('region', { name: 'Get stories like this every week' })).toBeInTheDocument()
  })

  it.each([
    ['while the story loads', { isLoading: true }],
    ['when the story is not found', {}],
    ['when the story fails to load', { error: new Error('Network error') }],
  ])('is not shown %s', (_, state: { isLoading?: boolean; error?: Error }) => {
    Object.assign(mockStory, state)
    renderStory(null)
    expect(signup()).toBeNull()
  })
})

describe('StoryPage newsletter issue and podcast episode', () => {
  const ISSUE = { slug: 'week-43-2026', title: 'Week 43, 2026', publishedAt: '2026-10-24T04:30:00.000Z', storyCount: 6 }
  const EPISODE = {
    id: 'episode-43',
    title: 'W43: Clean air',
    aiLine: 'Written and voiced by AI.',
    summary: 'Two hosts talk through the week.',
    publishedAt: '2026-10-24T05:00:00.000Z',
    durationSec: 372,
    audioUrl: 'https://audio.example/e.mp3',
    audioBytes: 123,
    transcriptUrl: null,
    stories: [],
    aiGenerated: { fields: ['title'], digitalSourceType: 'trainedAlgorithmicMedia' },
  }
  const issueLink = () => screen.queryByRole('link', { name: /^Featured in the newsletter/ })
  const episodeLink = () => screen.queryByRole('link', { name: /^Featured on the podcast/ })
  const newsletterButton = () => screen.getByRole('button', { name: 'Newsletter' })

  it('names the issue and the episode the story was in, after "Report an error" and before the newsletter and podcast buttons', () => {
    mockAppearances.current = { newsletterIssue: ISSUE, podcastEpisode: EPISODE }
    renderStory(story)

    expect(issueLink()).toHaveAttribute('href', '/newsletter/week-43-2026')
    expect(episodeLink()).toHaveAttribute('href', '/podcast/episode-43/transcript')
    const report = screen.getByRole('button', { name: 'Report an error' })
    expect(report.compareDocumentPosition(issueLink()!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(episodeLink()!.compareDocumentPosition(newsletterButton()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it.each([
    ['while the answer is on its way, or after it failed', undefined],
    ['for a story in neither', { newsletterIssue: null, podcastEpisode: null }],
  ])('adds nothing %s', (_, appearances) => {
    mockAppearances.current = appearances
    renderStory(story)

    expect(newsletterButton()).toBeInTheDocument()
    expect(screen.queryByText(/^Featured/)).toBeNull()
  })

  it.each([
    ['while the story loads', { isLoading: true }],
    ['when the story is not found', {}],
    ['when the story fails to load', { error: new Error('Network error') }],
  ])('is not shown %s', (_, state: { isLoading?: boolean; error?: Error }) => {
    mockAppearances.current = { newsletterIssue: ISSUE, podcastEpisode: EPISODE }
    Object.assign(mockStory, state)
    renderStory(null)

    expect(issueLink()).toBeNull()
    expect(episodeLink()).toBeNull()
  })
})

describe('StoryPage', () => {
  it('does not mark the original source headline when the story has no AI title', () => {
    renderStory({ ...story, title: null, titleLabel: null })
    const heading = screen.getByRole('heading', { level: 1, name: story.sourceTitle })
    expect(heading.closest('[data-ai-generated]')).toBeNull()
  })

  it('labels the story as AI-generated in the metadata row under the headline, as plain text', () => {
    renderStory(story)
    const label = screen.getByText(
      (_, el) => el?.tagName === 'SPAN' && el.textContent?.startsWith('Summary and analysis by') === true && !el.querySelector('a'),
    )
    expect(label.closest('a')).toBeNull()
    // The "AI" badge is the label's only "AI", announced as the word itself
    expect(announcedText(label)).toBe('Summary and analysis by AI.')
    const headline = screen.getByRole('heading', { level: 1 })
    expect(headline.compareDocumentPosition(label) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    // ...and above the AI summary
    expect(label.compareDocumentPosition(screen.getByText(AI_TEXT.summary)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('links the story issue only at the end of the page, not above the headline', () => {
    renderStory(story)
    const issueLinks = screen.getAllByRole('link').filter(link => link.getAttribute('href') === '/issues/planet-climate')
    expect(issueLinks.map(link => link.textContent)).toEqual(['More in Planet & Climate →'])
  })

  it('ends in three groups: the error report under the analysis, then related stories with the topic and similar-stories links, then the weekly band', () => {
    mockRelated.current = [{ ...story, id: 'story-2', slug: 'related-story', title: 'Related headline' }]
    renderStory(story)

    const report = screen.getByRole('button', { name: 'Report an error' })
    expect(report.closest('p')).toHaveClass('text-right')
    const order = [
      screen.getByText(AI_TEXT.antifactors),
      report,
      screen.getByRole('heading', { level: 2, name: 'Related Stories' }),
      screen.getByRole('link', { name: 'More in Planet & Climate →' }),
      screen.getByRole('link', { name: 'Find similar stories →' }),
      screen.getByRole('heading', { level: 2, name: 'Get stories like this every week' }),
    ]
    order.slice(1).forEach((el, i) => expect(order[i]!.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy())
    expect(screen.queryByRole('link', { name: /Back to all stories/ })).toBeNull()
  })

  it('keeps the topic and similar-stories links when there are no related stories', () => {
    renderStory(story)
    expect(screen.queryByRole('heading', { name: 'Related Stories' })).toBeNull()
    expect(screen.getByRole('link', { name: 'Find similar stories →' })).toHaveAttribute('href', `/search?q=${encodeURIComponent(AI_TEXT.title)}`)
  })

  it('names the public ongoing story it belongs to in a card under the header: one link to its page, its AI title behind the badge and marked', async () => {
    const { container } = renderStory({ ...story, overview: { slug: 'ebola-in-ituri', title: 'Ebola in Ituri' } })
    const link = screen.getByRole('link', { name: /^Part of an ongoing story/ })
    expect(link).toHaveAttribute('href', '/ongoing/ebola-in-ituri')
    expect(link.closest('header')).not.toBeNull()
    expect(link).toHaveAttribute('data-ai-generated', 'overview')
    expect(announcedText(link)).toContain('AI-generated Ebola in Ituri')
    // The whole card is the link, named by what it shows (WCAG 2.5.3), with nothing else to focus inside it
    expect(link).toHaveAccessibleName(announcedText(link))
    expect(link.querySelectorAll('a, button, input, select, textarea, [tabindex]')).toHaveLength(0)
    expect(focusRingProblems(link)).toEqual([])
    // Its accent bar takes the story's issue color
    expect(link).toHaveStyle({ borderLeftColor: getCategoryColor('planet-climate').hex })
    expect(await axe(container)).toHaveNoViolations()
  })

  describe('with the compact timeline of its ongoing story', () => {
    const overview = { slug: 'ebola-in-ituri', title: 'Ebola in Ituri', stories: 12 }
    const row = { titleLabel: null, role: 'routine' as const, roleKind: null, began: false, current: false }
    const timeline = {
      overview: { ...overview, since: '2026-05-01T08:00:00.000Z' },
      rows: [
        { ...row, slug: 'first', title: 'How it began', datePublished: '2026-05-01T08:00:00.000Z', began: true },
        { ...row, slug: story.slug, title: 'This one', datePublished: '2026-10-20T08:00:00.000Z', current: true },
      ],
      hidden: 10,
      later: 1,
    }

    it('keeps the skeleton until the timeline has settled too', () => {
      mockTimeline.isLoading = true
      renderStory({ ...story, overview })
      expect(screen.queryByRole('heading', { level: 1 })).toBeNull()
    })

    it('shows the timeline under the header in place of the callout, in the issue color', async () => {
      mockTimeline.current = { timeline }
      const { container } = renderStory({ ...story, overview })
      const box = screen.getByRole('region', { name: /Ebola in Ituri/ })
      expect(box.closest('header')).not.toBeNull()
      expect(box).toHaveStyle({ borderLeftColor: getCategoryColor('planet-climate').hex })
      expect(screen.queryByRole('link', { name: /^Part of an ongoing story/ })).toBeNull()
      expect(within(box).getByRole('link', { name: 'How it began' })).toHaveAttribute('href', '/stories/first')
      expect(within(box).getByText('This story')).toBeInTheDocument()
      expect(await axe(container)).toHaveNoViolations()
    })

    it('falls back to the callout when the timeline request fails or answers none', () => {
      mockTimeline.error = new Error('Failed to fetch')
      renderStory({ ...story, overview })
      expect(screen.getByRole('link', { name: /^Part of an ongoing story/ })).toHaveAttribute('href', '/ongoing/ebola-in-ituri')
      expect(screen.queryByRole('alert')).toBeNull()
    })
  })

  it('shows no ongoing story card while the story is in none, or while overviews are off (the field null or absent)', () => {
    renderStory({ ...story, overview: null })
    expect(screen.queryByText(/Part of an ongoing story/)).toBeNull()
    expect(document.querySelector('[data-ai-generated="overview"]')).toBeNull()
  })

  it('follows the label with a separate "How it works" link to the methodology page', () => {
    renderStory(story)
    expect(screen.getByRole('link', { name: 'How it works' })).toHaveAttribute('href', '/methodology')
  })

  it('shows only the brand ring when "How it works" has keyboard focus', () => {
    renderStory(story)
    expect(focusRingProblems(screen.getByRole('link', { name: 'How it works' }))).toEqual([])
  })

  it('follows the quote attribution with the AI selection note', () => {
    renderStory(story)
    expect(screen.getByText(`— ${AI_TEXT.quoteAttribution} · chosen by AI, may be translated`)).toBeInTheDocument()
  })

  it('shows the AI selection note under a quote that has no attribution', () => {
    renderStory({ ...story, quoteAttribution: null })
    expect(screen.getByText('Chosen by AI, may be translated')).toBeInTheDocument()
  })

  it('marks every rendered AI-generated field with a machine-readable data attribute', () => {
    renderStory(story)

    for (const [field, text] of Object.entries(AI_TEXT)) {
      const element = screen.getByText(text, { exact: false })
      const marked = element.closest('[data-ai-generated]')
      expect(marked, `${field} is not inside a data-ai-generated element`).not.toBeNull()
      expect(marked!.getAttribute('data-ai-generated')!.split(' ')).toContain(field)
    }
  })

  it("points og:image and twitter:image at the story's own preview image", async () => {
    renderStory(story)
    await waitFor(() => {
      expect(document.head.querySelector('meta[property="og:image"]')?.getAttribute('content')).toBe('/api/stories/ai-story/og.png')
    })
    expect(document.head.querySelector('meta[name="twitter:image"]')?.getAttribute('content')).toBe('/api/stories/ai-story/og.png')
  })

  it('names the article author, as the one page type that sets article:author', async () => {
    renderStory(story)
    await waitFor(() => {
      expect(Array.from(document.head.querySelectorAll('meta[property="article:author"]')).map(el => el.getAttribute('content'))).toEqual([
        `RelevanceAI by ${SITE_NAME}`,
      ])
    })
  })
})

describe('StoryPage researched format', () => {
  const source = (over: Partial<ResearchedSource> & Pick<ResearchedSource, 'id' | 'origin' | 'outlet'>): ResearchedSource => ({
    host: null,
    url: null,
    title: `Headline of ${over.id}`,
    date: '2026-11-10',
    country: null,
    kind: null,
    storyId: null,
    slug: null,
    ...over,
  })
  const SOURCES = [
    source({
      id: 'S0',
      origin: 'original',
      outlet: 'Example Feed',
      host: 'example.com',
      url: 'https://example.com/article',
      country: 'Pakistan',
      kind: 'news-report',
    }),
    source({
      id: 'S1',
      origin: 'source',
      outlet: 'Coverage Outlet',
      host: 'coverage.example.org',
      url: 'https://coverage.example.org/a',
      country: 'Switzerland',
      kind: 'analysis',
    }),
    source({
      id: 'E1',
      origin: 'earlier',
      outlet: SITE_NAME,
      title: 'Our earlier headline',
      date: '2026-03-01',
      storyId: 'story-0',
      slug: 'earlier-story',
    }),
  ]
  const research: ResearchedStory = {
    paragraphs: [
      {
        sentences: [
          { text: 'Researched first sentence.', citations: [{ sourceId: 'S0', sentence: 'The original sentence.' }] },
          {
            text: 'Two sources agree.',
            citations: [
              { sourceId: 'S1', sentence: 'The coverage sentence.' },
              { sourceId: 'E1', sentence: 'The earlier sentence.' },
            ],
          },
        ],
      },
    ],
    whyThisMatters: [{ text: 'Researched reason.', citations: [{ sourceId: 'S1', sentence: null }] }],
    caveats: [{ text: 'Researched caveat.', citations: [] }],
    quoteSourceId: 'S1',
    sources: SOURCES,
  }
  const researched = { ...story, summary: 'Researched short summary', relevanceReasons: '- Plain reason', research, researched: true }
  const sourcesSection = () => document.getElementById('sources')!

  it('announces the researched label, its opening words linking the methodology section in place of "How it works"', () => {
    renderStory(researched)
    const link = screen.getByRole('link', { name: 'Researched and written' })
    expect(link).toHaveAttribute('href', '/methodology#researched-stories')
    expect(announcedText(link.parentElement!)).toBe('Researched and written by AI.')
    expect(screen.queryByRole('link', { name: 'How it works' })).toBeNull()
    expect(screen.queryByText(/^Summary and analysis by/)).toBeNull()
  })

  it('opens the header with where the story was found and its sources, linking the list', () => {
    renderStory(researched)
    const row = screen.getByRole('heading', { level: 1 }).nextElementSibling!
    expect(announcedText(row)).toContain(`Found on Example Feed (opens in new tab), ${siteDate('2026-11-10', DAY_YEAR)}`)
    expect(announcedText(row)).not.toContain('Initially')
    expect(row.querySelector('time')).toHaveAttribute('dateTime', '2026-11-10')
    expect(within(row as HTMLElement).getByRole('link', { name: 'Example Feed (opens in new tab)' })).toHaveAttribute('href', 'https://example.com/article')
    expect(within(row as HTMLElement).getByRole('link', { name: 'Sources: 3, see the list' })).toHaveAttribute('href', '#sources')
    expect(sourcesSection()).toContainElement(screen.getByRole('heading', { level: 2, name: 'Sources' }))
    // Our own publish date and the separate original-article link are gone; the separators stay hidden
    expect(within(row as HTMLElement).queryByRole('link', { name: /Original article/ })).toBeNull()
    expect(announcedText(row)).not.toContain('|')
  })

  it('shows "Sources:" and every source\'s icon side by side in the header\'s sources link, whose name gives the count', () => {
    renderStory(researched)
    const row = screen.getByRole('heading', { level: 1 }).nextElementSibling as HTMLElement
    const link = within(row).getByRole('link', { name: 'Sources: 3, see the list' })
    // The visible label is the name's start (WCAG 2.5.3); no count in the text, and the icons' hover names are hidden from screen readers
    expect(announcedText(link)).toBe('Sources:')
    const icons = [...link.querySelectorAll('img')]
    expect(icons.map(img => img.getAttribute('src'))).toEqual([
      '/api/source-favicons/example.com',
      '/api/source-favicons/coverage.example.org',
      '/favicon-32x32.png',
    ])
    // Side by side, not overlapping; an outlet's favicon framed, our own icon in its brand ring
    const iconRow = icons[0]!.closest('.gap-1')
    for (const img of icons) expect(iconRow).toContainElement(img)
    for (const img of icons) expect(img.className).not.toMatch(/-ml-/)
    expect(icons[0]).toHaveClass('ring-1', 'ring-neutral-300')
    expect(icons[2]).toHaveClass('ring-1', 'ring-brand-500')
    expect(icons[2]).not.toHaveClass('ring-neutral-300')
    // An icon that fails to load shows the outlet's initial, which stays out of the link's name
    fireEvent.error(link.querySelector('img')!)
    const fallback = within(row).getByRole('link', { name: 'Sources: 3, see the list' })
    expect(within(fallback).getByText('E')).toHaveAttribute('aria-hidden', 'true')
  })

  it('names each outlet in a tooltip while the pointer is over its icon, inside the one link, whose name stays the count', async () => {
    renderStory(researched)
    const row = screen.getByRole('heading', { level: 1 }).nextElementSibling as HTMLElement
    const link = within(row).getByRole('link', { name: 'Sources: 3, see the list' })
    const icons = [...link.querySelectorAll('img')]
    const tipOf = (icon: Element) => icon.parentElement!.querySelector('[role="tooltip"]')!
    // Our earlier stories go by the name the sources list gives them
    expect(icons.map(icon => tipOf(icon).textContent)).toEqual(['Example Feed', 'Coverage Outlet', `Earlier on ${SITE_NAME}`])
    for (const icon of icons) expect(tipOf(icon).parentElement).toHaveClass('hidden')
    await userEvent.hover(icons[1]!)
    expect(tipOf(icons[1]!).parentElement).not.toHaveClass('hidden')
    expect(tipOf(icons[0]!).parentElement).toHaveClass('hidden')
    await userEvent.unhover(icons[1]!)
    expect(tipOf(icons[1]!).parentElement).toHaveClass('hidden')
    // No icon is a stop of its own, and the names stay out of what a screen reader hears
    expect(link.querySelectorAll('a, button, [tabindex]')).toHaveLength(0)
    expect(announcedText(link)).toBe('Sources:')
    expect(within(row).getByRole('link', { name: 'Sources: 3, see the list' })).toBe(link)
  })

  it('tells the story in cited paragraphs, in place of the summary, and the analysis as cited bullets', () => {
    renderStory(researched)
    expect(screen.getByText('Researched first sentence.')).toBeInTheDocument()
    expect(screen.queryByText('Researched short summary')).toBeNull()
    expect(screen.getByText('Researched reason.')).toBeInTheDocument()
    expect(screen.queryByText('Plain reason')).toBeNull()
    for (const text of ['Researched first sentence.', 'Researched reason.', 'Researched caveat.', 'Our earlier headline']) {
      expect(screen.getByText(text).closest('[data-ai-generated]')!.getAttribute('data-ai-generated')).toBe('research')
    }
  })

  it('shows the Background inside the researched article, after the story and before Why This Matters, cited like a paragraph and with no label of its own', () => {
    const background = [
      {
        subject: 'Starfish Prime',
        kind: 'precedent' as const,
        text: 'A 1962 test released 1.4 megatons in orbit.',
        citations: [{ sourceId: 'S1', sentence: 'The test.' }],
      },
    ]
    renderStory({ ...researched, research: { ...research, background } })
    const heading = screen.getByRole('heading', { level: 2, name: 'Background' })
    const section = heading.closest('section')!
    expect(section).toHaveAttribute('data-ai-generated', 'research')
    expect(announcedText(section)).toContain('Starfish Prime. A 1962 test released 1.4 megatons in orbit.')
    expect(within(section).getByRole('button', { name: 'Source: Coverage Outlet' })).toBeInTheDocument()
    expect(within(section).queryByText(/AI/)).toBeNull()
    const why = screen.getByRole('heading', { level: 2, name: 'Why This Matters' })
    expect(heading.compareDocumentPosition(why) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getByText('Researched first sentence.').compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('shows no Background section when the pass kept none', () => {
    renderStory({ ...researched, research: { ...research, background: [] } })
    expect(screen.queryByRole('heading', { name: 'Background' })).toBeNull()
    renderStory(researched)
    expect(screen.queryByRole('heading', { name: 'Background' })).toBeNull()
  })

  it('names each citation after its sources and opens a card with the supporting sentence and a link to read the source', async () => {
    renderStory(researched)
    const citation = screen.getByRole('button', { name: `Sources: Coverage Outlet, Earlier on ${SITE_NAME}` })
    expect(citation).toHaveTextContent(new RegExp(`^Coverage OutletEarlier on ${SITE_NAME}$`))
    expect(focusRingProblems(citation)).toEqual([])
    await userEvent.click(citation)

    expect(await screen.findByText('“The coverage sentence.”')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Read the source (opens in new tab)' })).toHaveAttribute('href', 'https://coverage.example.org/a')
    expect(screen.getByRole('link', { name: 'Read the story' })).toHaveAttribute('href', '/stories/earlier-story')
  })

  it("cites the quote's source after its attribution", () => {
    renderStory(researched)
    const attribution = screen.getByText(`— ${AI_TEXT.quoteAttribution} · chosen by AI, may be translated`)
    expect(within(attribution.parentElement!).getByRole('button', { name: 'Source: Coverage Outlet' })).toBeInTheDocument()
  })

  it('lists the sources: the original marked as where it was found, an analysis by its kind, and our earlier story last, marked and linked', () => {
    renderStory(researched)
    const items = within(sourcesSection()).getAllByRole('listitem')
    expect(items.map(item => [...item.querySelectorAll('p')].map(announcedText))).toEqual([
      [`Example Feed · Pakistan · ${siteDate('2026-11-10', DAY_YEAR)} · initially found here`, 'Headline of S0 (opens in new tab)'],
      [`Coverage Outlet · Switzerland · analysis · ${siteDate('2026-11-10', DAY_YEAR)}`, 'Headline of S1 (opens in new tab)'],
      [`Earlier on ${SITE_NAME} · ${siteDate('2026-03-01', SHORT_MONTH_YEAR)}`, 'AI-generated Our earlier headline'],
    ])
    expect(within(items[2]!).getByRole('link', { name: 'Our earlier headline' })).toHaveAttribute('href', '/stories/earlier-story')
  })

  it("loads outlets' icons only from our own API, never from the outlets, and shows the initial when one fails", () => {
    renderStory(researched)
    const images = [...document.querySelectorAll('article img')].map(img => img.getAttribute('src')!)
    const outletIcons = images.filter(src => src.includes('/source-favicons/'))
    expect(outletIcons).toContain('/api/source-favicons/coverage.example.org')
    for (const src of images) expect(src.startsWith('/'), src).toBe(true)

    const row = within(sourcesSection()).getAllByRole('listitem')[1]!
    fireEvent.error(row.querySelector('img')!)
    expect(row.querySelector('img')).toBeNull()
    expect(within(row).getByText('C')).toBeInTheDocument()
  })

  it('leaves out "Also covered by", which the sources list takes over', () => {
    mockCluster.current = { sources: [{ feedTitle: 'Other Feed', sourceUrl: 'https://other.example/a' }] }
    renderStory(researched)
    expect(screen.queryByText(/Also covered by/)).toBeNull()
  })

  it('keeps the researched label over the plain layout when the researched version could not be served', () => {
    mockCluster.current = { sources: [{ feedTitle: 'Other Feed', sourceUrl: 'https://other.example/a' }] }
    renderStory({ ...researched, research: null })
    expect(screen.getByRole('link', { name: 'Researched and written' })).toBeInTheDocument()
    expect(screen.getByText('Researched short summary')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Original article (opens in new tab)' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Sources' })).toBeNull()
    expect(screen.getByText(/Also covered by/)).toBeInTheDocument()
  })

  it.each([
    ['researched', researched],
    ['single-source', story],
  ])('passes axe in the %s format', async (_, data) => {
    const { container } = renderStory(data)
    const citation = screen.queryAllByRole('button', { name: /^Sources?: / })[0]
    if (citation) await userEvent.click(citation)
    expect(await axe(container)).toHaveNoViolations()
  })

  describe('with story context', () => {
    const contextSources = [contextSource('C1', 'Budget Office'), { ...contextSource('C2', 'Plains Ledger'), host: 'plains.example.net' }]
    const withNotes = storyContext(
      [
        contextBox('note-p', { place: 'P1' }),
        contextBox('note-w', { type: 'response', place: 'W1' }),
        contextBox('reach', {
          type: 'who_affected',
          visual: { kind: 'tiles', tiles: [{ label: 'pupils', values: [{ text: '600,000', estimate: false, sourceId: 'C2' }] }] },
          sentences: [{ text: 'Every public school takes part.', citations: [{ sourceId: 'C2', sentence: null }] }],
          sourceIds: ['C2'],
        }),
      ],
      contextSources,
    )
    const column = () => screen.getByText('Researched first sentence.').closest('.page-section')!
    const header = () => screen.getByRole('heading', { level: 1 }).closest('.page-section')!

    it('keeps the skeleton until the context has settled too', () => {
      mockContext.isLoading = true
      renderStory(researched)
      expect(screen.queryByRole('heading', { level: 1 })).toBeNull()
      expect(document.querySelector('article.animate-pulse')).not.toBeNull()
    })

    it('renders the page without context, and no error, when the context request fails', () => {
      mockContext.error = new Error('Failed to fetch')
      renderStory(researched)
      expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument()
      expect(screen.queryByRole('region', { name: 'More context' })).toBeNull()
      expect(screen.queryByRole('alert')).toBeNull()
      expect(column()).not.toHaveClass('story-column-noted')
    })

    it('renders a story without boxes as before: no section, no notes, the column where it was', () => {
      mockContext.current = storyContext([])
      renderStory(researched)
      expect(screen.queryByRole('region', { name: 'More context' })).toBeNull()
      expect(screen.queryByRole('note')).toBeNull()
      expect(column()).not.toHaveClass('story-column-noted')
      expect(header()).not.toHaveClass('story-column-noted')
    })

    it('puts More context after Caveats and before Sources, and the notes beside their paragraph and point', () => {
      mockContext.current = withNotes
      renderStory(researched)
      const section = screen.getByRole('region', { name: 'More context' })
      const follows = (a: Node, b: Node) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)
      expect(follows(screen.getByRole('heading', { name: 'Caveats' }), section)).toBe(true)
      expect(follows(section, screen.getByRole('heading', { name: 'Sources' }))).toBe(true)
      expect(within(section).getByRole('list', { name: 'Context cards' })).toHaveTextContent('600,000')
      expect(screen.getAllByRole('note')).toHaveLength(2)
      // The header and the body move together, so the headline stays over the text
      expect(column()).toHaveClass('story-column-noted')
      expect(header()).toHaveClass('story-column-noted')
    })

    it("loads the context sources' icons only from our own API, never from the outlets", () => {
      mockContext.current = withNotes
      renderStory(researched)
      const images = [...document.querySelectorAll('article img')].map(img => img.getAttribute('src')!)
      expect(images).toContain('/api/source-favicons/plains.example.net')
      for (const src of images) expect(src.startsWith('/'), src).toBe(true)
    })

    it('passes axe with notes and the section', async () => {
      mockContext.current = withNotes
      const { container } = renderStory(researched)
      expect(await axe(container)).toHaveNoViolations()
    })
  })

  describe('with Updates', () => {
    const twoParagraphs: ResearchedStory = {
      ...research,
      paragraphs: [...research.paragraphs, { sentences: [{ text: 'The toll rose to 212.', citations: [{ sourceId: 'S1', sentence: null }] }] }],
    }
    const updates: PublicStoryUpdate[] = [
      {
        date: '2026-11-18',
        note: { text: 'The death toll was revised to 212 from 180.', citations: [{ sourceId: 'S1', sentence: 'The toll is 212.' }] },
        changes: [{ section: 'Story paragraph 2', before: { text: 'At least 180 people died.', citations: [] }, removed: false }],
        sources: [SOURCES[1]!],
      },
      {
        date: '2026-11-15',
        note: { text: 'A caveat was revised.', citations: [] },
        changes: [{ section: 'Caveat 1', before: { text: 'An older caveat.', citations: [] }, removed: false }],
        sources: [],
      },
    ]
    const updated = { ...researched, research: twoParagraphs, updates }
    const row = () => screen.getByRole('heading', { level: 1 }).nextElementSibling as HTMLElement

    it('renders a story without Updates as before: no section, no header link, no marks, no modified date', async () => {
      renderStory({ ...researched, updates: [] })
      expect(screen.queryByRole('region', { name: 'Updates' })).toBeNull()
      expect(within(row()).queryByRole('link', { name: /^Updated/ })).toBeNull()
      expect(screen.queryByRole('link', { name: updatedLinkText })).toBeNull()
      await waitFor(() => expect(document.head.querySelector('script[type="application/ld+json"]')).not.toBeNull())
      expect(document.head.querySelector('meta[property="article:modified_time"]')).toBeNull()
      expect(document.head.innerHTML).not.toContain('dateModified')
    })

    it('links "Updated <date>" in the header to the Updates section, which follows Caveats, the newest first', () => {
      renderStory(updated)
      const link = within(row()).getByRole('link', { name: `Updated ${siteDate('2026-11-18', DAY_YEAR)}` })
      expect(link).toHaveAttribute('href', '#updates')
      const section = screen.getByRole('region', { name: 'Updates' })
      const follows = (a: Node, b: Node) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)
      expect(follows(screen.getByRole('heading', { name: 'Caveats' }), section)).toBe(true)
      expect(follows(section, screen.getByRole('heading', { name: 'Sources' }))).toBe(true)
      expect(within(section).getAllByRole('listitem')[0]).toHaveTextContent(siteDate('2026-11-18', LONG_DAY_YEAR))
    })

    it('marks each rewritten paragraph and point with an "Updated" link to the section', () => {
      renderStory(updated)
      const marks = screen.getAllByRole('link', { name: updatedLinkText })
      expect(marks).toHaveLength(2)
      expect(marks[0]!.closest('p')).toHaveTextContent('The toll rose to 212.')
      expect(marks[1]!.closest('p')).toHaveTextContent('Researched caveat.')
      expect(screen.getByText('Researched first sentence.').closest('p')).not.toContainElement(marks[0]!)
    })

    it('gives search engines the newest Update as the modified date', async () => {
      renderStory(updated)
      await waitFor(() => expect(document.head.querySelector('meta[property="article:modified_time"]')).toHaveAttribute('content', '2026-11-18'))
      const article = [...document.head.querySelectorAll('script[type="application/ld+json"]')]
        .map(s => JSON.parse(s.textContent!))
        .find(s => s['@type'] === 'NewsArticle')
      expect(article.dateModified).toBe('2026-11-18')
    })

    it('shows no Updates when the cited version they changed could not be served', async () => {
      renderStory({ ...updated, research: null })
      expect(screen.queryByRole('region', { name: 'Updates' })).toBeNull()
      expect(within(row()).queryByRole('link', { name: /^Updated/ })).toBeNull()
      await waitFor(() => expect(document.head.querySelector('script[type="application/ld+json"]')).not.toBeNull())
      expect(document.head.querySelector('meta[property="article:modified_time"]')).toBeNull()
    })

    it('passes axe with the Updates section and marks', async () => {
      const { container } = renderStory(updated)
      expect(await axe(container)).toHaveNoViolations()
    })
  })
})

describe('StoryPage glossary', () => {
  const entry = {
    slug: 'el-nino',
    headword: 'El Niño',
    sentences: [
      { text: 'El Niño is a warming of the central Pacific.', sourceIds: ['S1'] },
      { text: 'It recurs every few years.', sourceIds: ['S2'] },
    ],
    sources: [
      { id: 'S1', url: 'https://noaa.example/enso', title: 'What is ENSO?', outlet: 'NOAA', date: null },
      { id: 'S2', url: 'https://met.example/el-nino', title: 'El Niño explained', outlet: 'Met Office', date: null },
    ],
    checkedAt: '2026-10-02T00:00:00.000Z',
    stories: 3,
    timeline: { slug: 'el-nino-2026', title: 'The 2026 El Niño' },
  }

  it('shows nothing while the story has no entries or the glossary is off', () => {
    renderStory(story)
    expect(screen.queryByRole('heading', { name: 'Glossary' })).toBeNull()
    mockGlossary.current = { entries: [] }
    renderStory(story)
    expect(screen.queryByRole('heading', { name: 'Glossary' })).toBeNull()
  })

  it('shows each entry after the body: the AI label, the checked sentences citing their sources, the timeline, and a link to its page', async () => {
    mockGlossary.current = { entries: [entry] }
    const { container } = renderStory(story)
    const section = screen.getByRole('region', { name: 'Glossary' })
    const card = within(section).getByRole('article', { name: 'El Niño' })
    expect(within(card).getByRole('heading', { level: 3, name: 'El Niño' })).toHaveAttribute('data-ai-generated', 'headword')
    expect(announcedText(within(card).getByText(/^Researched and written by/))).toBe('Researched and written by AI.')
    expect(card.querySelector('[data-ai-generated="sentences"]')!.textContent).toBe('El Niño is a warming of the central Pacific.1 It recurs every few years.2')
    expect(within(card).getByRole('link', { name: 'What is ENSO?' })).toHaveAttribute('href', 'https://noaa.example/enso')
    expect(within(card).getByText(`Checked ${siteDate('2026-10-02', SHORT_MONTH_YEAR)} · Explains 3 stories`)).toBeInTheDocument()
    expect(within(card).getByRole('link', { name: 'AI-generated The 2026 El Niño' })).toHaveAttribute('href', '/ongoing/el-nino-2026')
    expect(within(card).getByRole('link', { name: /The stories it explains/ })).toHaveAttribute('href', '/glossary/el-nino')
    expect(await axe(container)).toHaveNoViolations()
  })
})

describe('StoryPage link-preview text', () => {
  const metaContent = (selector: string) => document.head.querySelector(selector)?.getAttribute('content')

  it('describes the story by its summary as plain text, without Markdown marks or URLs', async () => {
    renderStory({ ...story, summary: '**Cities** cut smog, [the agency](https://example.org/report) says, by _a third_.' })
    const plain = 'Cities cut smog, the agency says, by a third.'
    await waitFor(() => expect(metaContent('meta[name="description"]')).toBe(plain))
    expect(metaContent('meta[property="og:description"]')).toBe(plain)
  })

  it('cuts the plain text, not the Markdown, to the description limits at a word, with an ellipsis', async () => {
    const long = Array.from({ length: 60 }, (_, i) => `word${i}`).join(' ')
    // The whole words that fit before the limit's last character, then the ellipsis
    const atWord = (max: number) => `${long.slice(0, long.lastIndexOf(' ', max - 1))}…`
    renderStory({ ...story, summary: `**${long}**` })
    await waitFor(() => expect(metaContent('meta[name="description"]')).toBe(atWord(160)))
    expect(metaContent('meta[property="og:description"]')).toBe(atWord(200))
  })

  it('falls back to the title when the summary has no text', async () => {
    renderStory({ ...story, summary: null })
    await waitFor(() => expect(metaContent('meta[name="description"]')).toBe(`${AI_TEXT.titleLabel}: ${AI_TEXT.title}`))
  })

  it('pre-fills the share text with the blurb as plain text', () => {
    renderStory({ ...story, marketingBlurb: '**Nation** reports [cleaner air](https://example.org/air).' })
    const href = screen.getByRole('link', { name: 'Share on X' }).getAttribute('href')!
    expect(new URL(href).searchParams.get('text')).toMatch(/^Nation reports cleaner air\. /)
  })
})

describe('StoryPage for search engines', () => {
  it('keeps the not-found view out of search results', async () => {
    renderStory(null)
    expect(screen.getByRole('heading', { level: 1, name: 'Story Not Found' })).toBeInTheDocument()
    await waitFor(() => expect(document.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex'))
  })

  it('leaves a published story indexable', async () => {
    renderStory(story)
    await waitFor(() => expect(document.head.querySelector('meta[property="og:image"]')).not.toBeNull())
    expect(document.head.querySelector('meta[name="robots"]')).toBeNull()
  })

  it("names the story's own address as its canonical, the one the backend injects for crawlers", async () => {
    renderStory({ ...story, slug: 'the-primary-slug' })
    await waitFor(() =>
      expect(Array.from(document.head.querySelectorAll('link[rel="canonical"]')).map(el => el.getAttribute('href'))).toEqual([
        `${SITE_URL}/stories/the-primary-slug`,
      ]),
    )
  })
})
