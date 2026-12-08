import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import PullQuote from './PullQuote'
import { aiMarkers, makeStory, announcedText } from '../test/stories'

function renderQuote(story = makeStory()) {
  return render(
    <MemoryRouter>
      <PullQuote story={story} />
    </MemoryRouter>,
  )
}

describe('PullQuote AI disclosure', () => {
  it('puts the "AI" badge inline in the note after the attribution, as the line\'s only "AI"', () => {
    const { container } = renderQuote()
    const footer = container.querySelector('footer')!
    expect(footer.querySelector('[aria-hidden="true"]')?.textContent).toBe('AI')
    expect(footer.textContent?.startsWith('—')).toBe(true)
    expect(announcedText(footer)).toBe('— Dr. Jane Doe, WHO, quoted in “AI headline” · chosen by AI, may be translated')
  })

  it('keeps the AI note, badge and comma included, on one line', () => {
    const { container } = renderQuote(makeStory())
    const badge = container.querySelector('footer [aria-hidden="true"]')!
    const note = badge.closest('.whitespace-nowrap')
    expect(note?.textContent).toContain('chosen by')
    expect(note?.textContent).toContain(', may be translated')
  })

  it('adds the note after the "from" attribution too', () => {
    const { container } = renderQuote(makeStory({ quoteAttribution: 'Original article' }))
    expect(announcedText(container.querySelector('footer')!)).toBe('— from AI headline · chosen by AI, may be translated')
  })

  it('shows the disclosure right under the quote, in the same block', () => {
    renderQuote()
    const quote = screen.getByText('A real person said this.')
    const footer = quote.closest('blockquote')!.nextElementSibling
    expect(footer?.tagName).toBe('FOOTER')
  })
})

describe('PullQuote machine-readable markers', () => {
  it('marks the quote with its attribution, as the story page does, and the AI headline it links', () => {
    renderQuote()
    expect(aiMarkers()).toEqual(['div quote quoteAttribution', 'a title'])
    expect(screen.getByText('A real person said this.').closest('[data-ai-generated]')).toHaveAttribute('data-ai-generated', 'quote quoteAttribution')
    expect(screen.getByRole('link', { name: 'AI headline' })).toHaveAttribute('data-ai-generated', 'title')
  })

  it('marks the "from" link too', () => {
    renderQuote(makeStory({ quoteAttribution: 'Original article' }))
    expect(aiMarkers()).toEqual(['div quote quoteAttribution', 'a title'])
  })

  it("leaves the source's own headline unmarked for a story without an AI title", () => {
    renderQuote(makeStory({ title: null }))
    expect(screen.getByRole('link', { name: 'Source headline' })).not.toHaveAttribute('data-ai-generated')
    expect(aiMarkers()).toEqual(['div quote quoteAttribution'])
  })
})
