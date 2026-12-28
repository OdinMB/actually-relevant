import { describe, it, expect } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { STYLESHEET } from './test/stylesheet'

const CLIENT_DIR = resolve(__dirname, '..')
const INDEX_HTML = readFileSync(resolve(CLIENT_DIR, 'index.html'), 'utf8')

/** Each @font-face rule's sources, in the order the browser tries them. */
const fontFaces = [...STYLESHEET.matchAll(/@font-face\s*{([^}]*)}/g)].map(([, body]) => [...(body ?? '').matchAll(/url\('([^']+)'\)/g)].map(([, url]) => url!))

/** The fonts index.html preloads. */
const preloads = [...INDEX_HTML.matchAll(/<link\s+rel="preload"\s+href="([^"]+)"\s+as="font"/g)].map(([, href]) => href!)

describe('web fonts', () => {
  it('preloads exactly the file each @font-face tries first, so no font is downloaded twice', () => {
    expect(fontFaces.length).toBeGreaterThan(0)
    expect([...preloads].sort()).toEqual(fontFaces.map(sources => sources[0]).sort())
  })

  it('serves Roboto as WOFF2 first, with the TTF behind it for a browser without WOFF2', () => {
    const roboto = fontFaces.filter(sources => sources.some(url => url.includes('/Roboto/')))
    expect(roboto).toHaveLength(2)
    for (const [first, fallback] of roboto) {
      expect(first).toMatch(/\.woff2$/)
      expect(fallback).toBe(first!.replace(/\.woff2$/, '.ttf'))
    }
  })

  it('names only files that public/ has', () => {
    for (const url of fontFaces.flat()) expect(existsSync(resolve(CLIENT_DIR, 'public', `.${url}`)), url).toBe(true)
  })
})
