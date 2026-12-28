import { describe, it, expect } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { axe } from 'vitest-axe'
import type { PublicStoryTimeline, PublicTimelineRow } from '@shared/types'
import { activityAt, daysBefore } from '../../test/overviews'
import { DAY_YEAR, MONTH_YEAR, SHORT_DAY, SITE_MONTH_WORD, siteDate } from '../../test/siteDates'
import { OngoingTimeline } from './OngoingTimeline'

/** A row's day as the box shows it, in the story's year. */
const day = (iso: string) => siteDate(iso, SHORT_DAY)

const row = (slug: string, date: string, over: Partial<PublicTimelineRow> = {}): PublicTimelineRow => ({
  slug,
  title: `Headline ${slug}`,
  titleLabel: 'Label',
  datePublished: date,
  role: 'routine',
  roleKind: null,
  began: false,
  current: false,
  ...over,
})

const timeline: PublicStoryTimeline = {
  overview: { slug: 'ebola-ituri', title: 'Ebola in Ituri', stories: 30, since: '2026-05-17T08:00:00.000Z' },
  rows: [
    row('first', '2026-05-17T08:00:00.000Z', { began: true, role: 'turning_point', roleKind: 'decision' }),
    row('turn-1', '2026-10-04T08:00:00.000Z', { role: 'turning_point', roleKind: 'setback' }),
    row('turn-2', '2026-10-11T08:00:00.000Z', { role: 'turning_point', roleKind: 'spread' }),
    row('this', '2026-11-29T08:00:00.000Z', { current: true }),
  ],
  hidden: 26,
  later: 0,
}

const renderBox = (t: PublicStoryTimeline = timeline) =>
  render(
    <MemoryRouter>
      <OngoingTimeline timeline={t} accent="#e11d48" />
    </MemoryRouter>,
  )

describe('OngoingTimeline', () => {
  it('names the ongoing story behind its AI badge, with no other AI label, and counts its stories', () => {
    renderBox()
    const box = screen.getByRole('region', { name: /Ebola in Ituri/ })
    expect(box).toHaveAttribute('data-ai-generated', 'overview')
    expect(within(box).getByRole('heading', { level: 2 })).toHaveTextContent('Ebola in Ituri')
    expect(within(box).getAllByText('AI')).toHaveLength(1)
    expect(box).toHaveTextContent(`30 stories since ${siteDate('2026-05-17', MONTH_YEAR)}`)
  })

  it('lists where it began, the latest turns with their kinds, and this story, the stories between counted', () => {
    renderBox()
    const items = within(screen.getByRole('list')).getAllByRole('listitem')
    expect(items.map(i => i.textContent)).toEqual([
      `${day('2026-05-17')}decisionHeadline first`,
      '… 27 more stories26 more stories',
      `${day('2026-10-04')}setbackHeadline turn-1`,
      `${day('2026-10-11')}spreadHeadline turn-2`,
      `${day('2026-11-29')}This story`,
    ])
    expect(screen.getByRole('link', { name: 'Headline turn-2' })).toHaveAttribute('href', '/stories/turn-2')
    // This story is marked, not linked
    expect(screen.queryByRole('link', { name: /This story/ })).toBeNull()
    expect(screen.getByText('This story')).toHaveAttribute('aria-current', 'page')
  })

  it('leaves the older turn out on a phone and counts it there', () => {
    renderBox()
    expect(screen.getByRole('link', { name: 'Headline turn-1' }).closest('li')).toHaveClass('max-sm:hidden')
    expect(screen.getByRole('link', { name: 'Headline turn-2' }).closest('li')).not.toHaveClass('max-sm:hidden')
    expect(screen.getByText('27 more stories')).toHaveClass('sm:hidden')
    expect(screen.getByText('26 more stories')).toHaveClass('max-sm:hidden')
  })

  it('spells out the next turn after this story and the latest story, the stories between counted', () => {
    renderBox({
      ...timeline,
      rows: [timeline.rows[0]!, timeline.rows[2]!, timeline.rows[3]!],
      hidden: 27,
      later: 6,
      after: [
        { ...row('next', '2026-11-30T08:00:00.000Z', { role: 'turning_point', roleKind: 'response' }), skipped: 1 },
        { ...row('latest', '2026-12-03T08:00:00.000Z'), skipped: 3 },
      ],
    })
    const items = within(screen.getByRole('list')).getAllByRole('listitem')
    expect(items.map(i => i.textContent)).toEqual([
      `${day('2026-05-17')}decisionHeadline first`,
      // The phone's and the desktop's counts, the same with a single turn before
      '… 27 more stories27 more stories',
      `${day('2026-10-11')}spreadHeadline turn-2`,
      `${day('2026-11-29')}This story`,
      '… 1 more story',
      `${day('2026-11-30')}responseHeadline next`,
      '… 5 more stories3 more stories',
      `${day('2026-12-03')}Headline latest`,
    ])
    expect(screen.getByRole('link', { name: 'Headline latest' })).toHaveAttribute('href', '/stories/latest')
    expect(screen.queryByText(/newer stor/)).toBeNull()
    // A phone leaves the next turn out and counts it with the stories before the latest
    expect(screen.getByRole('link', { name: 'Headline next' }).closest('li')).toHaveClass('max-sm:hidden')
    expect(screen.getByText('1 more story').closest('li')).toHaveClass('max-sm:hidden')
    expect(screen.getByText('5 more stories')).toHaveClass('sm:hidden')
    expect(screen.getByText('3 more stories')).toHaveClass('max-sm:hidden')
    expect(screen.getByRole('link', { name: 'Headline latest' }).closest('li')).not.toHaveClass('max-sm:hidden')
  })

  it('shows a single newer story right after this one, with nothing counted', () => {
    renderBox({ ...timeline, later: 1, after: [{ ...row('latest', '2026-12-03T08:00:00.000Z'), skipped: 0 }] })
    const items = within(screen.getByRole('list')).getAllByRole('listitem')
    expect(items.map(i => i.textContent).slice(-2)).toEqual([`${day('2026-11-29')}This story`, `${day('2026-12-03')}Headline latest`])
  })

  it('counts the newer stories, its title the one link to the full timeline', () => {
    renderBox({ ...timeline, later: 2 })
    expect(screen.getByText(/2 newer stories/)).toBeInTheDocument()
    const title = within(screen.getByRole('heading', { level: 2 })).getByRole('link')
    expect(title).toHaveAttribute('href', '/ongoing/ebola-ituri')
    expect(title.querySelector('[data-ai-generated="title"]')).toHaveTextContent('Ebola in Ituri')
    expect(screen.queryByRole('link', { name: /See the full timeline/ })).toBeNull()
  })

  it("shows the development's six months as a strip, this story ringed, when its activity is given", () => {
    const now = new Date()
    const activity = activityAt(now, [2, 9, 40, 70], { earlier: 3, turning: [40] })
    render(
      <MemoryRouter>
        <OngoingTimeline timeline={timeline} accent="#e11d48" activity={activity} markDate={daysBefore(now, 9)} />
      </MemoryRouter>,
    )
    const strip = screen.getByTestId('activity-strip')
    expect(strip).toHaveAttribute('aria-hidden', 'true')
    expect(strip.querySelectorAll('[data-mark]')).toHaveLength(1)
    expect(strip).toHaveTextContent(new RegExp(`^\\+3 before ${SITE_MONTH_WORD}● This storyNow$`))
  })

  it('rings this story without the "This story" legend when it is the newest, the strip\'s last dot', () => {
    const now = new Date()
    const activity = activityAt(now, [2, 9, 40], { earlier: 3 })
    render(
      <MemoryRouter>
        <OngoingTimeline timeline={timeline} accent="#e11d48" activity={activity} markDate={daysBefore(now, 2)} />
      </MemoryRouter>,
    )
    const strip = screen.getByTestId('activity-strip')
    expect(strip.querySelectorAll('[data-mark]')).toHaveLength(1)
    expect(strip).toHaveTextContent(new RegExp(`^\\+3 before ${SITE_MONTH_WORD}Now$`))
  })

  it('shows no strip without the activity', () => {
    renderBox()
    expect(screen.queryByTestId('activity-strip')).toBeNull()
  })

  it('shows only this story when it began the development, with the year on a day of another year', () => {
    renderBox({
      ...timeline,
      rows: [row('this', '2026-11-29T08:00:00.000Z', { began: true, current: true })],
      hidden: 0,
      later: 3,
    })
    const items = within(screen.getByRole('list')).getAllByRole('listitem')
    expect(items.map(i => i.textContent)).toEqual([`${day('2026-11-29')}This story`, '… 3 newer stories'])
    renderBox({
      ...timeline,
      rows: [row('old', '2025-12-01T08:00:00.000Z', { began: true }), row('this', '2026-01-02T08:00:00.000Z', { current: true })],
      hidden: 0,
    })
    expect(screen.getByText(siteDate('2025-12-01', DAY_YEAR))).toBeInTheDocument()
  })

  it('has no accessibility violations', async () => {
    const { container } = renderBox({ ...timeline, later: 1 })
    expect(await axe(container)).toHaveNoViolations()
  })
})
