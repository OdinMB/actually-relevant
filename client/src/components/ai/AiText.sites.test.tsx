import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { ReactElement } from 'react'
import { MemoryRouter } from 'react-router-dom'
import type { PublicStoryTimeline, PublicStoryUpdate, ResearchedSource } from '@shared/types'
import { getCategoryColor } from '../../lib/category-colors'
import { contextBox, contextSourcesById } from '../../test/context'
import { listItem } from '../../test/overviews'
import { announcedText } from '../../test/stories'
import { ContextSheet } from '../context/ContextSheet'
import { GlossaryMeta } from '../glossary/GlossaryEntry'
import { IssueOngoingBlock } from '../overview/IssueOngoingBlock'
import { ActiveCard, GoneQuietList } from '../overview/OngoingIndexCards'
import { OngoingTimeline } from '../overview/OngoingTimeline'
import { SourcesList } from '../research/SourcesList'
import { StoryUpdates } from '../research/StoryUpdates'

/*
 * The places that mark AI-written text which no other test pins: each marked element in document order,
 * as `<tag> <fields>`, and what a screen reader hears where the "AI" badge leads the text.
 */

const markers = (root: ParentNode = document.body) =>
  Array.from(root.querySelectorAll('[data-ai-generated]')).map(el => `${el.localName} ${el.getAttribute('data-ai-generated')}`)

const inRouter = (ui: ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>)
const color = getCategoryColor('planet-climate')
const NOW = new Date('2026-12-01T12:00:00.000Z')

const recent = (slug: string, day: number) => ({ slug, title: `Headline ${slug}`, datePublished: `2026-11-${day}T08:00:00.000Z`, roleKind: null })

describe('Where AI-written text is marked', () => {
  it("the context sheet's panel", async () => {
    render(<ContextSheet box={contextBox('B1')} sources={contextSourcesById()} colors={color} open onClose={() => {}} />)
    const dialog = await screen.findByRole('dialog')
    expect(markers()).toEqual(['div context'])
    expect(markers(dialog)).toEqual(['div context'])
  })

  it("a glossary entry's linked ongoing story, behind its badge", () => {
    inRouter(<GlossaryMeta entry={{ checkedAt: '2026-12-01T00:00:00.000Z', stories: 3, timeline: { slug: 'el-nino-2026', title: 'El Niño returns' } }} />)
    expect(markers()).toEqual(['a overview'])
    expect(announcedText(screen.getByRole('link'))).toBe('AI-generated El Niño returns')
  })

  it("the issue page's ongoing block, its titles behind their badges and the latest headlines without", () => {
    const block = { open: true, visible: [listItem('a'), listItem('b')], folded: [listItem('c', { status: 'quiet' })], quietFolded: 1 }
    inRouter(<IssueOngoingBlock block={block} issueName="Planet & Climate" color={color} />)
    expect(markers()).toEqual(['aside overview', 'span title', 'span title', 'span title', 'span title', 'span title', 'span title'])
    const titles = Array.from(document.querySelectorAll('[data-ai-generated="title"]')).map(el => announcedText(el))
    expect(titles).toEqual([
      'AI-generated Development a',
      'Latest of a',
      'AI-generated Development b',
      'Latest of b',
      'AI-generated Development c',
      'Latest of c',
    ])
  })

  it('the large "Most active now" card: its timeline rows and the latest summary', () => {
    const overview = listItem('a', { recent: [recent('latest', 29), recent('r1', 20), recent('r2', 10)] })
    inRouter(<ActiveCard overview={overview} big now={NOW} />)
    expect(markers()).toEqual(['article overview', 'span title', 'ol entries', 'span title', 'p summary'])
    expect(announcedText(document.querySelector('[data-ai-generated="title"]')!)).toBe('Development a')
  })

  it('the "Gone quiet" list', () => {
    inRouter(<GoneQuietList overviews={[listItem('q', { status: 'quiet' })]} />)
    expect(markers()).toEqual(['ul overview', 'span title'])
    expect(announcedText(document.querySelector('[data-ai-generated="title"]')!)).toBe('AI-generated Development q')
  })

  it("the story page's compact timeline", () => {
    const row = { titleLabel: 'Label', role: 'routine' as const, roleKind: null, began: false, current: false }
    const timeline: PublicStoryTimeline = {
      overview: { slug: 'ebola-ituri', title: 'Ebola in Ituri', stories: 3, since: '2026-10-04T08:00:00.000Z' },
      rows: [
        { ...row, slug: 'turn', title: 'Headline turn', datePublished: '2026-10-04T08:00:00.000Z' },
        { ...row, slug: 'this', title: 'Headline this', datePublished: '2026-11-29T08:00:00.000Z', current: true },
      ],
      hidden: 0,
      later: 0,
    }
    inRouter(<OngoingTimeline timeline={timeline} accent="#e11d48" />)
    expect(markers()).toEqual(['section overview', 'span title', 'ol entries'])
  })

  it('the Sources list, as research or as an overview\'s "Where this stands"', () => {
    const sources: ResearchedSource[] = [
      { id: 'S1', origin: 'source', outlet: 'Outlet', host: null, url: null, title: 'Title', date: null, country: null, kind: null, storyId: null, slug: null },
    ]
    const { unmount } = inRouter(<SourcesList sources={sources} />)
    expect(markers()).toEqual(['section research'])
    unmount()
    inRouter(<SourcesList sources={sources} marker="stands" />)
    expect(markers()).toEqual(['section stands'])
  })

  it("an Update's earlier text", () => {
    const update: PublicStoryUpdate = {
      date: '2026-11-18',
      note: { text: 'The toll was revised.', citations: [] },
      changes: [{ section: 'Story paragraph 2', before: { text: 'At least 180 people died.', citations: [] }, removed: false }],
      sources: [],
    }
    render(<StoryUpdates updates={[update]} />)
    expect(markers()).toEqual(['section updates', 'details updates'])
  })
})
