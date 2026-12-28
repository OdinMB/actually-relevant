import { describe, it, expect } from 'vitest'
import { finishPrerenderedPage } from './prerenderOutput'

const API = 'https://api.example.org'

/** A snapshot as the prerenderer takes it: Helmet's tags marked data-rh, no doctype. */
function snapshot(canonical: string): string {
  return [
    '<html lang="en"><head>',
    '<title>Page</title>',
    `<link data-rh="true" rel="canonical" href="${canonical}">`,
    '<meta data-rh="true" name="description" content="Text">',
    '</head><body><div id="root"><main>Page</main></div></body></html>',
  ].join('\n')
}

describe('finishPrerenderedPage', () => {
  it("names no canonical in the homepage's file, which the static site's catch-all also serves for other addresses", () => {
    const html = finishPrerenderedPage('/', snapshot('https://actuallyrelevant.news/'), API)
    expect(html).not.toMatch(/rel="canonical"/)
    // The rest of the head stays
    expect(html).toContain('<meta data-rh="true" name="description" content="Text">')
  })

  it('keeps the canonical of every other page, which only its own address serves', () => {
    const html = finishPrerenderedPage('/about', snapshot('https://actuallyrelevant.news/about'), API)
    expect(html).toContain('<link data-rh="true" rel="canonical" href="https://actuallyrelevant.news/about">')
  })

  it("preloads the homepage's data on the homepage only, and only when the build knows the API", () => {
    const preload = `<link rel="preload" href="${API}/api/homepage" as="fetch" crossorigin />`
    expect(finishPrerenderedPage('/', snapshot('x'), API)).toContain(`${preload}\n</head>`)
    expect(finishPrerenderedPage('/about', snapshot('x'), API)).not.toContain('/api/homepage')
    expect(finishPrerenderedPage('/', snapshot('x'), undefined)).not.toContain('/api/homepage')
  })

  it('starts every page with a doctype, once', () => {
    expect(finishPrerenderedPage('/about', snapshot('x'), API)).toMatch(/^<!DOCTYPE html><html/)
    expect(finishPrerenderedPage('/about', `<!DOCTYPE html>${snapshot('x')}`, API)).toMatch(/^<!DOCTYPE html><html/)
  })
})
