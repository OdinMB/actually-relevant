import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { announcedText } from '../../test/stories'
import { focusRingProblems } from '../../test/classes'
import { LatestStoryLine } from './LatestStoryLine'

const story = { slug: 'rains-return', title: 'Rains return to the Sahel', datePublished: '2026-11-13T08:00:00.000Z' }

const renderLine = (layout: 'stacked' | 'inline') =>
  render(
    <MemoryRouter>
      <LatestStoryLine story={story} layout={layout} />
    </MemoryRouter>,
  )

describe('LatestStoryLine', () => {
  it.each(['stacked', 'inline'] as const)("%s: links the latest story by its AI headline behind the story's own badge, marked as AI text", layout => {
    const { container } = renderLine(layout)
    expect(container).toHaveTextContent(/^Latest · Nov 13/)
    const link = screen.getByRole('link', { name: 'AI-generated Rains return to the Sahel' })
    expect(link).toHaveAttribute('href', '/stories/rains-return')
    const marked = link.querySelector('[data-ai-generated="title"]')
    expect(marked).not.toBeNull()
    expect(announcedText(marked!)).toBe('AI-generated Rains return to the Sahel')
    expect(focusRingProblems(link)).toEqual([])
  })
})
