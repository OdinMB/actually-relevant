import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { activityAt } from '../../test/overviews'
import { ActivityStrip } from './ActivityStrip'

const NOW = new Date('2026-12-08T12:00:00Z')

describe('ActivityStrip', () => {
  it('writes its labels at 12px, not 10px, on phones as on desktops', () => {
    render(<ActivityStrip activity={activityAt(NOW, [3, 40], { earlier: 2 })} color="#16a34a" labels now={NOW} />)
    const labels = screen.getByText('Now').parentElement!
    expect(labels).toHaveClass('text-xs')
    expect(labels.className).not.toMatch(/text-\[/)
    // The line keeps its 12px height, so the cards under the strip do not move
    expect(labels).toHaveClass('leading-3')
  })
})
