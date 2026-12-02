import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { axe } from 'vitest-axe'
import { SectionOngoingCard } from './SectionOngoingCard'

const dev = (slug: string, lastEntryAt: string | null = '2026-11-29T08:00:00.000Z') => ({
  slug,
  title: `Development ${slug}`,
  section: 'planet-climate',
  stories: 1,
  lastEntryAt,
  latestTone: 'calm' as const,
})

describe('SectionOngoingCard', () => {
  it('renders nothing without ongoing stories', () => {
    const { container } = render(
      <MemoryRouter>
        <SectionOngoingCard ongoing={[]} section="planet-climate" />
      </MemoryRouter>,
    )
    expect(container).toBeEmptyDOMElement()
  })

  it('counts a single story, leaves out an unknown day, and has no accessibility violations', async () => {
    const { container } = render(
      <MemoryRouter>
        <SectionOngoingCard ongoing={[dev('a'), dev('b', null)]} section="planet-climate" />
      </MemoryRouter>,
    )
    const lines = [...container.querySelectorAll('li')].map(li => li.textContent)
    expect(lines).toEqual(['AIAI-generated Development a 1 story · latest Nov 29', 'AIAI-generated Development b 1 story'])
    expect(await axe(container)).toHaveNoViolations()
  })
})
