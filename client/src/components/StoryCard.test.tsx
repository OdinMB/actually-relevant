import { describe, it, expect } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import StoryCard from './StoryCard'
import { aiMarkers, makeStory, announcedText } from '../test/stories'
import { activityAt } from '../test/overviews'
import { focusRingProblems, phoneAfterReach } from '../test/classes'
import { exampleTopic } from '../siteProfile'
import { getCategoryColor } from '../lib/category-colors'
import { SHORT_DAY, siteDate } from '../test/siteDates'
import { escapeRegExp } from '../test/regex'

/** A sub-area of one of the site's topics, as a story names it, and the topic's color classes. */
const PARENT = exampleTopic(2)
const AI_AREA = { name: 'Artificial Intelligence', slug: 'artificial-intelligence', parent: { name: PARENT.name, slug: PARENT.slug } }
const PARENT_COLOR = new RegExp(`(border|bg)-${PARENT.color}-400`)

const VARIANTS = ['featured', 'compact', 'horizontal', 'equal', 'result'] as const

function renderCard(variant: (typeof VARIANTS)[number], story = makeStory()) {
  return render(
    <MemoryRouter>
      <StoryCard story={story} variant={variant} />
    </MemoryRouter>,
  )
}

describe('StoryCard AI badge', () => {
  it.each(VARIANTS)('%s: shows the "AI" badge next to the title label, announced as "AI-generated"', variant => {
    renderCard(variant)
    const row = screen.getByText('AI label').parentElement!
    // Visible: the "AI" abbreviation; announced: its full name, then the label
    expect(row.querySelector('[aria-hidden="true"]')?.textContent).toBe('AI')
    expect(announcedText(row)).toBe('AI-generated AI label')
  })

  it.each(VARIANTS)('%s: puts the badge in the story link, before the headline', variant => {
    renderCard(variant)
    expect(screen.getByRole('link', { name: 'AI-generated AI label AI headline' })).toHaveAttribute('href', '/stories/story-1')
  })

  it.each(VARIANTS)('%s: shows the badge even when the story has no title label', variant => {
    renderCard(variant, makeStory({ titleLabel: null, title: 'Headline without a label' }))
    expect(screen.getByRole('link', { name: 'AI-generated Headline without a label' })).toBeInTheDocument()
  })
})

describe('StoryCard machine-readable markers', () => {
  const WITH_INTRO = ['featured', 'horizontal', 'equal', 'result'] as const

  it.each(WITH_INTRO)('%s: marks the title label, the headline and the intro by the API fields they come from', variant => {
    renderCard(variant)
    expect(aiMarkers()).toEqual(['span titleLabel', 'h3 title', 'p relevanceSummary'])
    expect(document.querySelector('[data-ai-generated="titleLabel"]')).toHaveTextContent(/^AI label$/)
    expect(screen.getByRole('heading', { level: 3 })).toHaveAttribute('data-ai-generated', 'title')
    expect(screen.getByText('AI relevance summary.')).toHaveAttribute('data-ai-generated', 'relevanceSummary')
  })

  it('compact: marks the title label and the headline, the card showing no intro', () => {
    renderCard('compact')
    expect(aiMarkers()).toEqual(['span titleLabel', 'h3 title'])
  })

  it.each(WITH_INTRO)('%s: marks the summary as `summary` where it stands in for a missing relevance summary', variant => {
    renderCard(variant, makeStory({ relevanceSummary: null }))
    expect(screen.getByText('AI summary.')).toHaveAttribute('data-ai-generated', 'summary')
  })

  it.each(VARIANTS)("%s: leaves the source's own headline unmarked for a story without an AI title", variant => {
    renderCard(variant, makeStory({ title: null, titleLabel: null }))
    expect(screen.getByRole('heading', { level: 3, name: 'Source headline' })).not.toHaveAttribute('data-ai-generated')
    expect(aiMarkers()).toEqual(variant === 'compact' ? [] : ['p relevanceSummary'])
  })
})

describe('StoryCard ongoing story', () => {
  const EBOLA = { slug: 'ebola-in-ituri', title: 'Ebola in Ituri', stories: 30 }
  const SLIM = ['compact', 'horizontal', 'equal', 'result'] as const
  const follows = (later: Element, earlier: Element) => Boolean(earlier.compareDocumentPosition(later) & Node.DOCUMENT_POSITION_FOLLOWING)

  it.each(VARIANTS)('%s: tags the label row "Ongoing" in the story link, after the topic label', variant => {
    renderCard(variant, makeStory({ overview: EBOLA }))
    const tag = screen.getByText('ONGOING')
    expect(follows(tag, screen.getByText('AI label'))).toBe(true)
    expect(screen.getByRole('link', { name: 'AI-generated AI label ONGOING AI headline' })).toContainElement(tag)
  })

  it("drops the tag's dots from md up on column and compact cards only, so their label row stays one line", () => {
    const { unmount } = renderCard('equal', makeStory({ overview: EBOLA }))
    expect(screen.getByText('ONGOING').querySelector('[aria-hidden="true"]')).toHaveClass('md:hidden')
    unmount()
    renderCard('featured', makeStory({ overview: EBOLA }))
    expect(screen.getByText('ONGOING').querySelector('[aria-hidden="true"]')).not.toHaveClass('md:hidden')
  })

  it.each(SLIM)('%s: ends with the slim foot, one link of the AI title and "N stories", with no badge', variant => {
    renderCard(variant, makeStory({ overview: EBOLA }))
    const foot = screen.getByRole('link', { name: 'Ebola in Ituri 30 stories' })
    expect(foot).toHaveAttribute('href', '/ongoing/ebola-in-ituri')
    expect(foot).toHaveAttribute('data-ai-generated', 'overview')
    expect(foot.querySelector('[data-ai-generated="title"]')).toHaveTextContent('Ebola in Ituri')
    expect(foot).not.toHaveTextContent(/AI/)
    expect(focusRingProblems(foot)).toEqual([])
  })

  it('featured: ends with the full foot, "Part of an ongoing story · N stories", the title link and the strip with this story ringed', () => {
    const activity = activityAt(new Date(), [3, 20, 60, 150])
    renderCard('featured', makeStory({ issue: AI_AREA, overview: { slug: 'ai-act', title: 'The EU AI Act', stories: 4, activity } }))
    const foot = document.querySelector('[data-ai-generated="overview"]')!
    expect(foot).toHaveTextContent(/^Part of an ongoing story · 4 stories/)
    expect(within(foot as HTMLElement).getByRole('link', { name: 'The EU AI Act' })).toHaveAttribute('href', '/ongoing/ai-act')
    expect(foot.querySelector('[aria-label="AI-generated"], .sr-only')).toBeNull()
    const strip = within(foot as HTMLElement).getByTestId('activity-strip')
    // The homepage's three months, in the story's section color: the story 150 days back is not drawn
    const dots = [...strip.querySelectorAll<HTMLElement>('.rounded-full')].filter(d => d.style.backgroundColor)
    expect(dots.length).toBeGreaterThanOrEqual(3)
    const hex = getCategoryColor(PARENT.slug).hex
    const rgb = `rgb(${[1, 3, 5].map(at => parseInt(hex.slice(at, at + 2), 16)).join(', ')})`
    expect(dots.every(d => d.style.backgroundColor === rgb)).toBe(true)
  })

  it.each(['featured', 'horizontal', 'equal'] as const)('%s: puts the foot below the card’s intro', variant => {
    renderCard(variant, makeStory({ overview: EBOLA }))
    const foot = document.querySelector('[data-ai-generated="overview"]')!
    expect(follows(foot, screen.getByText('AI relevance summary.'))).toBe(true)
  })

  it.each(VARIANTS)('%s: puts the foot under the source line when the card shows no intro', variant => {
    renderCard(variant, makeStory({ relevanceSummary: null, summary: null, overview: EBOLA }))
    const foot = document.querySelector('[data-ai-generated="overview"]')!
    expect(follows(foot, screen.getByRole('link', { name: /opens in new tab/ }))).toBe(true)
  })

  it.each(SLIM)('%s: says "1 story", and only the title from a backend without the count', variant => {
    const { unmount } = renderCard(variant, makeStory({ overview: { slug: 'a', title: 'T', stories: 1 } }))
    expect(screen.getByRole('link', { name: 'T 1 story' })).toBeInTheDocument()
    unmount()
    renderCard(variant, makeStory({ overview: { slug: 'a', title: 'T' } }))
    expect(screen.getByRole('link', { name: 'T' })).toHaveAttribute('href', '/ongoing/a')
  })

  it.each(VARIANTS)('%s: shows no tag or foot while the story is in none (and while overviews are off, when the field is null)', variant => {
    renderCard(variant, makeStory({ overview: null }))
    expect(screen.queryByText('ONGOING')).toBeNull()
    expect(document.querySelector('[data-ai-generated="overview"]')).toBeNull()
  })

  it('result: shows neither tag nor foot inside its ongoing story’s group on the search page', () => {
    render(
      <MemoryRouter>
        <StoryCard story={makeStory({ overview: EBOLA })} variant="result" inGroup />
      </MemoryRouter>,
    )
    expect(screen.queryByText('ONGOING')).toBeNull()
    expect(document.querySelector('[data-ai-generated="overview"]')).toBeNull()
  })
})

describe('StoryCard result line', () => {
  it('puts the day beside the story, the year under it only when it is not this year’s, and not again on the source line', () => {
    const { unmount } = renderCard('result', makeStory({ datePublished: '2025-03-04T12:00:00Z' }))
    const day = document.querySelector('time')!
    expect(day).toHaveAttribute('dateTime', '2025-03-04T12:00:00Z')
    expect(day).toHaveTextContent(new RegExp(`^${escapeRegExp(siteDate('2025-03-04', SHORT_DAY))}2025$`))
    expect(screen.getByRole('link', { name: /opens in new tab/ }).parentElement!.parentElement).not.toHaveTextContent(/2025/)
    unmount()
    const now = new Date().toISOString()
    renderCard('result', makeStory({ datePublished: now }))
    expect(document.querySelector('time')!.textContent).not.toMatch(/\d{4}/)
  })
})

describe('StoryCard section color', () => {
  it.each(VARIANTS)("%s: takes a sub-area story's section color, not the general one", variant => {
    const { container } = renderCard(variant, makeStory({ issue: AI_AREA }))
    expect(container.innerHTML).toMatch(PARENT_COLOR)
    expect(container.innerHTML).not.toMatch(/(border|bg)-brand-400/)
  })

  it("featured: draws a sub-area story's section pattern, where it drew none before", () => {
    const { container } = renderCard('featured', makeStory({ issue: AI_AREA }))
    expect(container.querySelector('svg[viewBox="0 0 800 400"]')).not.toBeNull()
  })

  it.each(VARIANTS)("%s: takes the feed's section when the story names no issue", variant => {
    const story = makeStory({ issue: null })
    const { container } = renderCard(variant, { ...story, feed: { ...story.feed!, issue: AI_AREA } })
    expect(container.innerHTML).toMatch(PARENT_COLOR)
  })
})

describe('StoryCard extra sources', () => {
  const sources = {
    count: 4,
    outlets: [
      { name: 'DW', host: 'dw.com', url: 'https://www.dw.com/a' },
      { name: 'BBC', host: 'bbc.co.uk', url: 'https://www.bbc.co.uk/b' },
      { name: 'PBS', host: 'pbs.org', url: 'https://www.pbs.org/c' },
      { name: 'UNAIDS', host: 'unaids.org', url: 'https://www.unaids.org/d' },
    ],
  }

  it.each(['featured', 'horizontal', 'equal'] as const)(
    "%s: shows every outlet's icon from our own API when that is shorter than the text, one link to the Sources list",
    variant => {
      renderCard(variant, makeStory({ sources }))
      const link = screen.getByRole('link', { name: '4 more sources: DW, BBC, PBS, UNAIDS, see the list' })
      expect(link).toHaveAttribute('href', '/stories/story-1#sources')
      expect(link).not.toHaveTextContent(/sources/)
      const icons = [...link.querySelectorAll('img')]
      expect(icons.map(i => i.getAttribute('src'))).toEqual([
        '/api/source-favicons/dw.com',
        '/api/source-favicons/bbc.co.uk',
        '/api/source-favicons/pbs.org',
        '/api/source-favicons/unaids.org',
      ])
      expect(link.querySelector('[aria-hidden="true"]')).toContainElement(icons[0]!)
      expect(focusRingProblems(link)).toEqual([])
    },
  )

  it("compact: shows every outlet's icon too", () => {
    renderCard('compact', makeStory({ sources }))
    const link = screen.getByRole('link', { name: '4 more sources: DW, BBC, PBS, UNAIDS, see the list' })
    expect(link).not.toHaveTextContent(/sources/)
    expect(link.querySelectorAll('img')).toHaveLength(4)
  })

  it.each(VARIANTS)('%s: centers every item of the row on one line', variant => {
    renderCard(variant, makeStory({ sources }))
    const link = screen.getByRole('link', { name: /see the list$/ })
    expect(link).toHaveClass('items-center')
    expect(link.parentElement).toHaveClass('items-center')
    expect(link.parentElement!.parentElement).toHaveClass('items-center')
  })

  it.each(VARIANTS)('%s: shows nothing for a story without served sources', variant => {
    renderCard(variant, makeStory({ sources: null }))
    expect(screen.queryByTestId('card-sources')).toBeNull()
  })
})

describe('StoryCard focus', () => {
  it.each(VARIANTS)('%s: shows keyboard focus on the story link, the source link and the bookmark as the brand ring alone', variant => {
    renderCard(variant)
    const controls = [...screen.getAllByRole('link'), screen.getByRole('button', { name: 'Bookmark story' })]
    expect(controls).toHaveLength(3)
    for (const control of controls) expect(focusRingProblems(control), control.textContent ?? '').toEqual([])
  })
})

describe('StoryCard bookmark', () => {
  // A tap beside the title must still open the story: the bookmark's phone hit area stays inside the gap
  it.each(VARIANTS)('%s: reaches toward the title no further than the gap between them', variant => {
    renderCard(variant)
    const bookmark = screen.getByRole('button', { name: 'Bookmark story' })
    const gapClass = [...bookmark.parentElement!.classList].find(c => /^gap(?:-x)?-\d+(?:\.5)?$/.test(c))
    expect(gapClass, 'the row has no gap').toBeDefined()
    const gapPx = Number(gapClass!.split('-').pop()) * 4
    expect(phoneAfterReach(bookmark).left).toBeLessThanOrEqual(gapPx)
    expect(phoneAfterReach(bookmark).right).toBeGreaterThan(0)
  })
})
