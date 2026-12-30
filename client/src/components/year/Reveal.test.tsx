import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { stubIntersectionObserver } from '../../test/intersectionObserver'
import { inPrerenderer } from '../../test/prerenderer'
import { blockFor } from '../../test/stylesheet'
import { CountUp, Reveal } from './Reveal'

/** Puts every element `top` pixels down the page, as the browser would measure it. */
function placeAt(top: number) {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
    top,
    bottom: top + 100,
    left: 0,
    right: 100,
    width: 100,
    height: 100,
    x: 0,
    y: top,
    toJSON: () => ({}),
  })
}

function stubReducedMotion(reduce: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: reduce && query === '(prefers-reduced-motion: reduce)', media: query }))
}

const block = () => screen.getByText('Story').parentElement as HTMLElement

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('Reveal', () => {
  it('hides a block below the screen until it scrolls into view, then plays its entrance', () => {
    const { scrollNear } = stubIntersectionObserver()
    stubReducedMotion(false)
    placeAt(5000)
    render(
      <Reveal delay={240}>
        <p>Story</p>
      </Reveal>,
    )
    expect(block().dataset.reveal).toBe('armed')
    expect(block().style.getPropertyValue('--reveal-delay')).toBe('240ms')
    scrollNear(true)
    expect(block().dataset.reveal).toBe('shown')
  })

  it('never hides what is on the screen when the page starts', () => {
    stubIntersectionObserver()
    placeAt(200)
    render(
      <Reveal>
        <p>Story</p>
      </Reveal>,
    )
    expect(block().dataset.reveal).toBeUndefined()
  })

  it('never hides anything for a reader who asks for less motion', () => {
    stubIntersectionObserver()
    stubReducedMotion(true)
    placeAt(5000)
    render(
      <Reveal>
        <p>Story</p>
      </Reveal>,
    )
    expect(block().dataset.reveal).toBeUndefined()
  })

  it('never hides anything where the browser cannot say when it arrives', () => {
    vi.stubGlobal('IntersectionObserver', undefined)
    placeAt(5000)
    render(
      <Reveal>
        <p>Story</p>
      </Reveal>,
    )
    expect(block().dataset.reveal).toBeUndefined()
  })

  it('never hides anything in the prerenderer, so the static HTML shows it all', async () => {
    stubIntersectionObserver()
    placeAt(5000)
    await inPrerenderer(async () => {
      render(
        <Reveal>
          <p>Story</p>
        </Reveal>,
      )
      expect(block().dataset.reveal).toBeUndefined()
    })
  })

  it('takes its armed mark away when it goes before it arrived', () => {
    stubIntersectionObserver()
    placeAt(5000)
    const { container, unmount } = render(
      <Reveal>
        <p>Story</p>
      </Reveal>,
    )
    const element = container.firstElementChild as HTMLElement
    expect(element.dataset.reveal).toBe('armed')
    unmount()
    expect(element.dataset.reveal).toBeUndefined()
  })
})

describe('CountUp', () => {
  it('shows its value as rendered, and gives screen readers the value alone', () => {
    const { container } = render(<CountUp value={80213} format={n => n.toLocaleString('en-US')} />)
    expect(container.querySelector('[data-count]')).toHaveTextContent('80,213')
    expect(container.querySelector('[data-count]')).toHaveAttribute('aria-hidden', 'true')
    expect(container.querySelector('.sr-only')).toHaveTextContent('80,213')
  })

  it('counts from 0 when it scrolls into view and ends on its value', () => {
    const { scrollNear } = stubIntersectionObserver()
    placeAt(5000)
    const frames: FrameRequestCallback[] = []
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => frames.push(callback))
    const { container } = render(<CountUp value={98} format={String} />)
    const digits = container.querySelector('[data-count]') as HTMLElement
    const textNode = digits.firstChild

    scrollNear(true)
    expect(digits.textContent).toBe('0')
    frames.shift()?.(1000)
    frames.shift()?.(1700)
    expect(Number(digits.textContent)).toBeGreaterThan(0)
    expect(Number(digits.textContent)).toBeLessThan(98)
    frames.shift()?.(5000)
    expect(digits.textContent).toBe('98')
    expect(frames).toHaveLength(0)
    // The text node React rendered is the one rewritten, not replaced
    expect(digits.firstChild).toBe(textNode)
  })
})

describe('the stylesheet’s entrances', () => {
  const MOTION = '@media screen and (prefers-reduced-motion: no-preference)'

  it('hide and move only marked elements, on screen, for readers who have not asked for less motion', () => {
    const rules = blockFor(MOTION)
    expect(rules).toMatch(/\[data-reveal='armed'\] \{\s*opacity: 0;\s*transform: translateY\(1\.5rem\);\s*\}/)
    // Opacity and transform only: nothing that moves the layout
    expect(rules).not.toMatch(/(?:^|\s)(?:height|width|margin|top|left|display):/m)
  })
})
