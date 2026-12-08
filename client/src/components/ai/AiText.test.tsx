import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { ReactElement } from 'react'
import { Link, MemoryRouter } from 'react-router-dom'
import { axe } from 'vitest-axe'
import { announcedText } from '../../test/stories'
import AiBadge from './AiBadge'
import AiText from './AiText'

const html = (ui: ReactElement) => render(ui).container.innerHTML

describe('AiText', () => {
  it('marks a span with the API field its text comes from', () => {
    expect(html(<AiText field="title">Floods recede</AiText>)).toBe('<span data-ai-generated="title">Floods recede</span>')
  })

  it('renders the element asked for, its attributes in the order given and the marker where `field` stands', () => {
    expect(
      html(
        <AiText as="section" aria-labelledby="h" className="mb-10" field="quote quoteAttribution" data-clear-notes="">
          <h2 id="h">Quote</h2>
        </AiText>,
      ),
    ).toBe('<section aria-labelledby="h" class="mb-10" data-ai-generated="quote quoteAttribution" data-clear-notes=""><h2 id="h">Quote</h2></section>')
  })

  it('renders a component, such as a router link, with its own props', () => {
    render(
      <MemoryRouter>
        <AiText as={Link} to="/ongoing/ebola-ituri" field="overview">
          Ebola in Ituri
        </AiText>
      </MemoryRouter>,
    )
    const link = screen.getByRole('link', { name: 'Ebola in Ituri' })
    expect(link).toHaveAttribute('href', '/ongoing/ebola-ituri')
    expect(link).toHaveAttribute('data-ai-generated', 'overview')
  })

  it('leaves the element unmarked for text that is not AI-written', () => {
    expect(
      html(
        <AiText as="h1" field={undefined}>
          The source&apos;s own headline
        </AiText>,
      ),
    ).toBe("<h1>The source's own headline</h1>")
  })

  it('leads the text with the "AI" badge and a space when asked, as the badge written by hand beside it', () => {
    const marked = html(
      <AiText field="title" className="block" badge badgeClassName="mr-1.5 align-middle">
        Ebola in Ituri
      </AiText>,
    )
    const byHand = html(
      <span data-ai-generated="title" className="block">
        <AiBadge className="mr-1.5 align-middle" /> Ebola in Ituri
      </span>,
    )
    expect(marked).toBe(byHand)
    expect(announcedText(document.querySelector('[data-ai-generated]')!)).toBe('AI-generated Ebola in Ituri')
  })

  it('shows no badge unless asked', () => {
    render(<AiText field="title">Ebola in Ituri</AiText>)
    expect(announcedText(document.body)).toBe('Ebola in Ituri')
  })

  it('has no accessibility violations with its badge', async () => {
    const { container } = render(
      <p>
        <AiText field="title" badge>
          Ebola in Ituri
        </AiText>
      </p>,
    )
    expect(await axe(container)).toHaveNoViolations()
  })
})
