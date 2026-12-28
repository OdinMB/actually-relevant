import { describe, expect, it } from 'vitest'
import { hideIfBroken } from './decorativeImage'

function image(state: { complete: boolean; naturalWidth: number }): HTMLImageElement {
  const img = document.createElement('img')
  Object.defineProperty(img, 'complete', { value: state.complete })
  Object.defineProperty(img, 'naturalWidth', { value: state.naturalWidth })
  return img
}

describe('hideIfBroken', () => {
  it('hides an image whose file failed to load, so no broken-image frame shows', () => {
    const img = image({ complete: true, naturalWidth: 0 })
    hideIfBroken(img)
    expect(img.hidden).toBe(true)
  })

  it('leaves a loaded image and one still loading as they are', () => {
    const loaded = image({ complete: true, naturalWidth: 200 })
    const loading = image({ complete: false, naturalWidth: 0 })
    hideIfBroken(loaded)
    hideIfBroken(loading)
    expect(loaded.hidden).toBe(false)
    expect(loading.hidden).toBe(false)
  })

  it('takes the null React passes on unmount', () => {
    expect(() => hideIfBroken(null)).not.toThrow()
  })
})
