import { describe, it, expect, beforeEach } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { BakedData, bakedData, captureBakedData, _resetBakedData } from './bakedData'

/** A document whose body holds `html`, as the static page arrives before the app starts. */
function staticPage(html: string): Document {
  const doc = document.implementation.createHTMLDocument('static')
  doc.body.innerHTML = html
  return doc
}

beforeEach(() => _resetBakedData())

describe('baked data', () => {
  it('survives the static HTML unchanged, story text that closes the script included', () => {
    const value = { title: 'Breaking </script><script>alert(1)</script> & <b>more</b>', line: 'a\u2028b' }
    const html = renderToStaticMarkup(<BakedData id="year-in-review:2026" value={value} />)

    // Nothing in the element can end it early or start markup
    const inner = html.slice(html.indexOf('>') + 1, html.lastIndexOf('</script>'))
    expect(inner).not.toMatch(/[<>&\u2028]/)

    captureBakedData(staticPage(html))
    expect(bakedData('year-in-review:2026')).toEqual(value)
  })

  it('has nothing for a key the page did not bake, nor for one whose text is not JSON', () => {
    captureBakedData(staticPage('<script type="application/json" data-baked="broken">{not json</script>'))
    expect(bakedData('broken')).toBeUndefined()
    expect(bakedData('year-in-review:2026')).toBeUndefined()
  })

  it('reads only scripts marked as baked data', () => {
    captureBakedData(staticPage('<script type="application/ld+json" data-baked="schema">{"a":1}</script>'))
    expect(bakedData('schema')).toBeUndefined()
  })
})
