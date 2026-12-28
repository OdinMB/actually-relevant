import { describe, it, expect } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { axe } from 'vitest-axe'
import { MemoryRouter } from 'react-router-dom'
import type { ResearchCitation, ResearchedSource } from '@shared/types'
import { announcedText } from '../../test/stories'
import { SITE_NAME } from '../../config'
import { Citation, type SourcesById } from './Citation'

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

const SOURCES: SourcesById = new Map(
  [
    source({ id: 'S1', origin: 'source', outlet: 'Coverage Outlet', host: 'coverage.example.org', url: 'https://coverage.example.org/a' }),
    source({ id: 'S2', origin: 'source', outlet: 'Odd Outlet', url: 'javascript:alert(1)' }),
    source({ id: 'E1', origin: 'earlier', outlet: SITE_NAME, title: 'Our earlier headline', storyId: 'story-0', slug: 'earlier-story' }),
  ].map(s => [s.id, s]),
)

function renderCitation(citations: ResearchCitation[]) {
  return render(
    <MemoryRouter>
      <p>
        A cited sentence. <Citation citations={citations} sources={SOURCES} />
      </p>
      <button type="button">Next on the page</button>
    </MemoryRouter>,
  )
}

async function openCard(name: string) {
  const button = screen.getByRole('button', { name })
  await userEvent.click(button)
  return { button, card: await screen.findByRole('dialog', { name: /^Sources? for this passage$/ }) }
}

describe('Citation', () => {
  it("shows a chip per cited source, its icon and outlet name and our earlier story's as ours, all in one button named after them", () => {
    renderCitation([
      { sourceId: 'S1', sentence: 'The coverage sentence.' },
      { sourceId: 'E1', sentence: 'The earlier sentence.' },
    ])
    const button = screen.getByRole('button', { name: `Sources: Coverage Outlet, Earlier on ${SITE_NAME}` })
    expect(screen.getAllByRole('button', { name: /^Sources?:/ })).toHaveLength(1)
    const chips = [...button.children] as HTMLElement[]
    expect(chips.map(chip => chip.textContent)).toEqual(['Coverage Outlet', `Earlier on ${SITE_NAME}`])
    expect(chips.map(chip => chip.querySelector('img')?.getAttribute('src'))).toEqual(['/api/source-favicons/coverage.example.org', '/favicon-32x32.png'])
    for (const chip of chips) expect(chip).toHaveClass('rounded-full', 'bg-neutral-100', 'text-xs')
  })

  it('moves focus into its card when it opens, and Esc closes the card and returns focus to the button', async () => {
    renderCitation([
      { sourceId: 'S1', sentence: 'The coverage sentence.' },
      { sourceId: 'E1', sentence: 'The earlier sentence.' },
    ])
    const { button, card } = await openCard(`Sources: Coverage Outlet, Earlier on ${SITE_NAME}`)
    expect(card).toHaveAccessibleName('Sources for this passage')
    expect(card).toContainElement(document.activeElement as HTMLElement)

    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(button).toHaveFocus()
  })

  it('names a one-source card in the singular', async () => {
    renderCitation([{ sourceId: 'S1', sentence: null }])
    const { card } = await openCard('Source: Coverage Outlet')
    expect(card).toHaveAccessibleName('Source for this passage')
  })

  it("marks our earlier story's sentence, which is our AI-written text, with the AI badge, and no outside source's", async () => {
    renderCitation([
      { sourceId: 'S1', sentence: 'The coverage sentence.' },
      { sourceId: 'E1', sentence: 'The earlier sentence.' },
    ])
    const { card } = await openCard(`Sources: Coverage Outlet, Earlier on ${SITE_NAME}`)
    const [outside, earlier] = within(card).getAllByRole('listitem')
    expect(announcedText(outside!)).not.toContain('AI-generated')
    expect(announcedText(earlier!)).toContain('AI-generated “The earlier sentence.”')
  })

  it("notes that an outside source's sentence was chosen by AI, as the key quote does, and not our own story's", async () => {
    renderCitation([
      { sourceId: 'S1', sentence: 'The coverage sentence.' },
      { sourceId: 'E1', sentence: 'The earlier sentence.' },
    ])
    const { card } = await openCard(`Sources: Coverage Outlet, Earlier on ${SITE_NAME}`)
    const [outside, earlier] = within(card).getAllByRole('listitem')
    expect(announcedText(outside!)).toContain('“The coverage sentence.” · chosen by AI, may be translated')
    expect(announcedText(earlier!)).not.toContain('chosen by AI')
  })

  it('offers no link to read a source whose address is not http(s)', async () => {
    renderCitation([{ sourceId: 'S2', sentence: 'An odd sentence.' }])
    const { card } = await openCard('Source: Odd Outlet')
    expect(within(card).getByText(/“An odd sentence\.”/)).toBeInTheDocument()
    expect(within(card).queryByText(/Read the source/)).toBeNull()
    expect(card.querySelector('[href]')).toBeNull()
  })

  it("names the story of ours an ongoing story's source came through, its AI headline behind the badge, linked", async () => {
    const via = { slug: 'cases-fall', title: 'Cases fall in Ituri' }
    render(
      <MemoryRouter>
        <Citation citations={[{ sourceId: 'S1', sentence: 'Cases fell.' }]} sources={new Map([['S1', { ...SOURCES.get('S1')!, via }]])} />
      </MemoryRouter>,
    )
    const { card } = await openCard('Source: Coverage Outlet')
    const link = within(card).getByRole('link', { name: 'Cases fall in Ituri' })
    expect(link).toHaveAttribute('href', '/stories/cases-fall')
    expect(announcedText(link.closest('p')!)).toBe('via our story AI-generated Cases fall in Ituri')
  })

  it("names no story of ours for a researched story's source", async () => {
    renderCitation([{ sourceId: 'S1', sentence: 'The coverage sentence.' }])
    const { card } = await openCard('Source: Coverage Outlet')
    expect(within(card).queryByText(/via our story/)).toBeNull()
  })

  it('passes axe with its card open, the button and the card alike', async () => {
    const { container } = renderCitation([
      { sourceId: 'S1', sentence: 'The coverage sentence.' },
      { sourceId: 'E1', sentence: 'The earlier sentence.' },
    ])
    const { card } = await openCard(`Sources: Coverage Outlet, Earlier on ${SITE_NAME}`)
    // The card is portaled to the end of the body, outside the render container
    expect(container).not.toContainElement(card)
    expect(await axe(container)).toHaveNoViolations()
    expect(await axe(card)).toHaveNoViolations()
  })
})
