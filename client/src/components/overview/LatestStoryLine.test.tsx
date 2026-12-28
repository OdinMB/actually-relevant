import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { announcedText } from '../../test/stories'
import { focusRingProblems } from '../../test/classes'
import { escapeRegExp } from '../../test/regex'
import { SHORT_DAY, siteDate } from '../../test/siteDates'
import { LatestStoryLine } from './LatestStoryLine'

const story = { slug: 'rains-return', title: 'Rains return to the Sahel', datePublished: '2026-11-13T08:00:00.000Z' }

const renderLine = (layout: 'stacked' | 'inline') =>
  render(
    <MemoryRouter>
      <LatestStoryLine story={story} layout={layout} />
    </MemoryRouter>,
  )

describe('LatestStoryLine', () => {
  it.each(['stacked', 'inline'] as const)('%s: links the latest story by its AI headline, marked as AI text, without a badge of its own', layout => {
    const { container } = renderLine(layout)
    expect(container).toHaveTextContent(new RegExp(`^Latest · ${escapeRegExp(siteDate('2026-11-13', SHORT_DAY))}`))
    const link = screen.getByRole('link', { name: 'Rains return to the Sahel' })
    expect(link).toHaveAttribute('href', '/stories/rains-return')
    const marked = link.querySelector('[data-ai-generated="title"]')
    expect(marked).not.toBeNull()
    expect(announcedText(marked!)).toBe('Rains return to the Sahel')
    expect(focusRingProblems(link)).toEqual([])
  })
})
