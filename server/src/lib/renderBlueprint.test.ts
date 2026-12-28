import { readFileSync } from 'fs'
import { describe, expect, it } from 'vitest'
import { blueprintProblems } from './renderBlueprint.js'
import { siteProfile } from './siteProfile.js'
import { ROUTES_FILE } from './staticRoutes.js'

const blueprint = readFileSync(new URL('../../../render.yaml', import.meta.url), 'utf8').replace(/\r\n/g, '\n')
const paths = (JSON.parse(readFileSync(ROUTES_FILE, 'utf8')) as { routes: { path: string }[] }).routes.map(r => r.path)

describe('blueprintProblems', () => {
  it("finds none in the repository's render.yaml", () => {
    expect(blueprintProblems(blueprint, paths, siteProfile)).toEqual([])
  })

  it('names a page without its rule, a stale rule, a rewrite to a host the backend lacks and domains without the profile hosts', () => {
    const problems = blueprintProblems(
      blueprint,
      [...paths, '/extra'].filter(p => p !== '/about'),
      {
        siteUrl: 'https://other.example',
        apiUrl: 'https://api.other.example',
      },
    ).join('\n')
    expect(problems).toMatch(/missing or misplaced page rule \/extra/)
    expect(problems).toMatch(/not prerendered: \/about/)
    expect(problems).toMatch(/backend's domains lack the API's host api\.other\.example/)
    expect(problems).toMatch(/static site's domains lack the site's host other\.example/)
    const otherHost = blueprint.replace('destination: https://api.', 'destination: https://elsewhere.')
    expect(blueprintProblems(otherHost, paths, siteProfile).join()).toMatch(/proxies to elsewhere\./)
  })

  it('names services whose names are not the ones given', () => {
    expect(blueprintProblems(blueprint, paths, siteProfile, { backend: 'x-api', staticSite: 'x' })).toHaveLength(2)
  })
})
