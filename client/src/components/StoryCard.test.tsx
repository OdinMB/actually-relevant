import { describe, it, expect } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import StoryCard from './StoryCard'
import { makeStory, announcedText } from '../test/stories'
import { activityAt } from '../test/overviews'
import { focusRingProblems, phoneAfterReach } from '../test/classes'

const VARIANTS = ['featured', 'compact', 'horizontal', 'equal'] as const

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

describe('StoryCard ongoing story chip', () => {
  it.each(VARIANTS)('%s: links the ongoing story in two lines, "Ongoing · N stories" then its AI title behind the badge, with no other label', variant => {
    renderCard(variant, makeStory({ overview: { slug: 'ebola-in-ituri', title: 'Ebola in Ituri', stories: 30 } }))
    const chip = screen.getByRole('link', { name: 'Ongoing · 30 stories AI-generated Ebola in Ituri' })
    expect(chip).toHaveAttribute('href', '/ongoing/ebola-in-ituri')
    expect(chip).toHaveAttribute('data-ai-generated', 'overview')
    expect(chip.children).toHaveLength(2)
    expect(chip.children[0]).toHaveTextContent('Ongoing · 30 stories')
    expect(chip.children[1]).toHaveTextContent(/Ebola in Ituri$/)
    // Each line's items are centered on it; the one badge is the title's
    for (const line of chip.children) expect(line).toHaveClass('items-center')
    expect(chip.querySelectorAll('[aria-hidden="true"]')).toHaveLength(1)
    expect(chip.children[0]!.querySelector('[aria-hidden="true"]')).toBeNull()
    expect(focusRingProblems(chip)).toEqual([])
  })

  const follows = (later: Element, earlier: Element) => Boolean(earlier.compareDocumentPosition(later) & Node.DOCUMENT_POSITION_FOLLOWING)

  it.each(['featured', 'horizontal', 'equal'] as const)('%s: puts the chip below the card’s intro', variant => {
    renderCard(variant, makeStory({ overview: { slug: 'ebola-in-ituri', title: 'Ebola in Ituri', stories: 30 } }))
    const chip = screen.getByRole('link', { name: /^Ongoing/ })
    expect(follows(chip, screen.getByText('AI relevance summary.'))).toBe(true)
  })

  it.each(VARIANTS)('%s: puts the chip under the source line when the card shows no intro', variant => {
    renderCard(variant, makeStory({ relevanceSummary: null, summary: null, overview: { slug: 'ebola-in-ituri', title: 'Ebola in Ituri', stories: 30 } }))
    const chip = screen.getByRole('link', { name: /^Ongoing/ })
    const source = screen.getByRole('link', { name: /opens in new tab/ })
    expect(follows(chip, source)).toBe(true)
  })

  it.each(VARIANTS)('%s: says "1 story", and only "Ongoing" from a backend without the count', variant => {
    const { unmount } = renderCard(variant, makeStory({ overview: { slug: 'a', title: 'T', stories: 1 } }))
    expect(screen.getByRole('link', { name: /^Ongoing · 1 story AI/ })).toBeInTheDocument()
    unmount()
    renderCard(variant, makeStory({ overview: { slug: 'a', title: 'T' } }))
    expect(screen.getByRole('link', { name: 'Ongoing AI-generated T' })).toBeInTheDocument()
  })

  it.each(VARIANTS)('%s: keeps a long title out of the card’s minimum width, so it truncates on a phone rather than widening the grid', variant => {
    renderCard(variant, makeStory({ overview: { slug: 'ebola-in-ituri', title: 'Ebola in Ituri' } }))
    const chip = screen.getByRole('link', { name: /^Ongoing/ })
    // jsdom lays nothing out: the containment that does it (checked at 390px, 2026-11-19) is pinned instead
    expect(chip.parentElement).toHaveClass('[contain:inline-size]')
    expect(chip.querySelector('.truncate')).toHaveTextContent('Ebola in Ituri')
  })

  it.each(VARIANTS)('%s: shows no chip while the story is in none (and while overviews are off, when the field is null)', variant => {
    renderCard(variant, makeStory({ overview: null }))
    expect(screen.queryByRole('link', { name: /^Ongoing/ })).toBeNull()
    expect(document.querySelector('[data-ai-generated="overview"]')).toBeNull()
  })

  it.each(VARIANTS)("%s: draws the development's three months beside the count, in the story's section color", variant => {
    const now = new Date()
    const activity = activityAt(now, [3, 20, 60, 150])
    renderCard(variant, makeStory({ issue: AI_AREA, overview: { slug: 'ai-act', title: 'The EU AI Act', stories: 4, activity } }))
    const chip = screen.getByRole('link', { name: 'Ongoing · 4 stories AI-generated The EU AI Act' })
    const strip = within(chip).getByTestId('activity-strip')
    expect(chip.children[0]).toContainElement(strip)
    // The homepage's three months: the story 150 days back is not drawn
    const dots = [...strip.querySelectorAll<HTMLElement>('.rounded-full')]
    expect(dots).toHaveLength(3)
    expect(dots.every(d => d.style.backgroundColor === 'rgb(248, 113, 113)')).toBe(true)
  })
})

/** A sub-area of Existential Threats, as a story names it. */
const AI_AREA = { name: 'Artificial Intelligence', slug: 'artificial-intelligence', parent: { name: 'Existential Threats', slug: 'existential-threats' } }

describe('StoryCard section color', () => {
  it.each(VARIANTS)("%s: takes a sub-area story's section color, not the general one", variant => {
    const { container } = renderCard(variant, makeStory({ issue: AI_AREA }))
    expect(container.innerHTML).toMatch(/(border|bg)-red-400/)
    expect(container.innerHTML).not.toMatch(/(border|bg)-brand-400/)
  })

  it("featured: draws a sub-area story's section pattern, where it drew none before", () => {
    const { container } = renderCard('featured', makeStory({ issue: AI_AREA }))
    expect(container.querySelector('svg[viewBox="0 0 800 400"]')).not.toBeNull()
  })

  it.each(VARIANTS)("%s: takes the feed's section when the story names no issue", variant => {
    const story = makeStory({ issue: null })
    const { container } = renderCard(variant, { ...story, feed: { ...story.feed!, issue: AI_AREA } })
    expect(container.innerHTML).toMatch(/(border|bg)-red-400/)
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
