import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import YearReviewBanner, { YEAR_REVIEW_BANNER_ID, YEAR_REVIEW_BANNER_UNTIL, showsYearReviewBanner } from './YearReviewBanner'
import { focusRingProblems } from '../../test/classes'

function renderAt(now: Date) {
  return render(
    <MemoryRouter>
      <YearReviewBanner now={now} />
    </MemoryRouter>,
  )
}

describe('YearReviewBanner', () => {
  it('links the year in review as one link named by its text before the cutoff', () => {
    renderAt(new Date('2027-01-31T23:59:59Z'))
    const link = screen.getByRole('link', { name: '2026 in review: the stories that mattered most' })
    expect(link).toHaveAttribute('href', '/year/2026')
    expect(focusRingProblems(link)).toEqual([])
  })

  it('shows nothing from 1 February 2027, 00:00 UTC', () => {
    const { container } = renderAt(new Date('2027-02-01T00:00:00Z'))
    expect(container).toBeEmptyDOMElement()
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('cuts off at 1 February 2027 UTC', () => {
    expect(YEAR_REVIEW_BANNER_UNTIL).toBe(Date.parse('2027-02-01T00:00:00Z'))
    expect(showsYearReviewBanner(new Date(YEAR_REVIEW_BANNER_UNTIL - 1))).toBe(true)
    expect(showsYearReviewBanner(new Date(YEAR_REVIEW_BANNER_UNTIL))).toBe(false)
  })

  it('carries a script for the static HTML that removes the banner once the cutoff has passed', () => {
    const { container, unmount } = renderAt(new Date('2026-12-31T12:00:00Z'))
    const code = container.querySelector('script')?.textContent ?? ''
    expect(code).toContain(`Date.now()>=${YEAR_REVIEW_BANNER_UNTIL}`)
    expect(code).toContain(`getElementById('${YEAR_REVIEW_BANNER_ID}')`)

    // The static HTML as the prerenderer writes it: run there past the cutoff, the script takes the
    // banner out; before it, it leaves it
    const html = container.innerHTML
    unmount()
    const page = document.createElement('div')
    page.innerHTML = html
    document.body.append(page)
    const runAt = (ms: number) => new Function(code.replace('Date.now()', String(ms)))() as void
    runAt(YEAR_REVIEW_BANNER_UNTIL - 1)
    expect(document.getElementById(YEAR_REVIEW_BANNER_ID)).not.toBeNull()
    runAt(YEAR_REVIEW_BANNER_UNTIL)
    expect(document.getElementById(YEAR_REVIEW_BANNER_ID)).toBeNull()
    page.remove()
  })
})
