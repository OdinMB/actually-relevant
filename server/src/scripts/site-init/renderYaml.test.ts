import { describe, expect, it } from 'vitest'
import { rewriteRenderYaml } from './renderYaml.js'

const blueprint = (api: { name: string; domains: string[] }, site: { name: string; domains: string[] }, routes: string[]) =>
  [
    'services:',
    '  # Backend',
    '  - type: web',
    '    runtime: node',
    `    name: ${api.name}`,
    '    domains:',
    ...api.domains.map(d => `      - ${d}`),
    '    envVars:',
    '      # Set to strict once VITE_API_URL points at api.old.example (ADR-0019)',
    '      - key: API_URL',
    '        sync: false',
    '',
    '  - type: web',
    '    runtime: static',
    `    name: ${site.name}`,
    '    domains:',
    ...site.domains.map(d => `      - ${d}`),
    '    renderSubdomainPolicy: disabled',
    '    routes:',
    ...routes,
    '',
  ].join('\n')

const rule = (source: string, destination: string) => [`      - type: rewrite`, `        source: ${source}`, `        destination: ${destination}`]

const oldRoutes = [
  ...rule('/sitemap.xml', 'https://api.old.example/api/sitemap.xml'),
  ...rule('/issues', '/issues/index.html'),
  ...rule('/issues/old-a', '/issues/old-a/index.html'),
  '      # a comment between rules stays',
  ...rule('/issues/old-b', '/issues/old-b/index.html'),
  ...rule('/about', '/about/index.html'),
  ...rule('/issues/*', 'https://api.old.example/api/page/issues/*'),
  ...rule('/*', '/index.html'),
]

const change = {
  serviceName: 'climate-desk',
  apiHost: 'api.climatedesk.example',
  siteDomains: ['climatedesk.example', 'www.climatedesk.example'],
  topicSlugs: ['x', 'y', 'z'],
}

describe('rewriteRenderYaml', () => {
  const before = blueprint({ name: 'old-api', domains: ['api.old.example'] }, { name: 'old', domains: ['old.example', 'www.old.example'] }, oldRoutes)

  it("renames both services, lists the new domains, points every mention of the API's old host at the new one and replaces the topic page rules in place", () => {
    const expected = blueprint(
      { name: 'climate-desk-api', domains: ['api.climatedesk.example'] },
      { name: 'climate-desk', domains: ['climatedesk.example', 'www.climatedesk.example'] },
      [
        ...rule('/sitemap.xml', 'https://api.climatedesk.example/api/sitemap.xml'),
        ...rule('/issues', '/issues/index.html'),
        ...rule('/issues/x', '/issues/x/index.html'),
        ...rule('/issues/y', '/issues/y/index.html'),
        ...rule('/issues/z', '/issues/z/index.html'),
        '      # a comment between rules stays',
        ...rule('/about', '/about/index.html'),
        ...rule('/issues/*', 'https://api.climatedesk.example/api/page/issues/*'),
        ...rule('/*', '/index.html'),
      ],
    ).replace('points at api.old.example', 'points at api.climatedesk.example')
    expect(rewriteRenderYaml(before, change)).toBe(expected)
  })

  it('gives the same file when run again with the same values', () => {
    const once = rewriteRenderYaml(before, change)
    expect(rewriteRenderYaml(once, change)).toBe(once)
  })

  it('puts the topic pages after /issues when the file has none', () => {
    const without = blueprint({ name: 'a', domains: ['api.old.example'] }, { name: 'b', domains: ['old.example'] }, [
      ...rule('/issues', '/issues/index.html'),
      ...rule('/*', '/index.html'),
    ])
    expect(rewriteRenderYaml(without, { ...change, topicSlugs: ['x'] })).toContain(
      [...rule('/issues', '/issues/index.html'), ...rule('/issues/x', '/issues/x/index.html'), ...rule('/*', '/index.html')].join('\n'),
    )
  })

  it('reads quoted sources, destinations and domains, and a rule whose destination comes first', () => {
    const quoted = blueprint({ name: 'a', domains: ['"api.old.example"'] }, { name: 'b', domains: ["'old.example'"] }, [
      ...rule('/sitemap.xml', '"https://api.old.example/api/sitemap.xml"'),
      ...rule('"/issues"', '"/issues/index.html"'),
      ...rule('"/issues/old-a"', "'/issues/old-a/index.html'"),
      '      - type: rewrite',
      '        destination: /issues/old-b/index.html',
      '        source: /issues/old-b',
      ...rule('/*', '/index.html'),
    ])
    const after = rewriteRenderYaml(quoted, change)
    expect(after).not.toMatch(/old-a|old-b|old\.example/)
    expect(after).toContain(['      - api.climatedesk.example', '    envVars:'].join('\n'))
    expect(after).toContain(
      [...rule('"/issues"', '"/issues/index.html"'), ...rule('/issues/x', '/issues/x/index.html'), ...rule('/issues/y', '/issues/y/index.html')].join('\n'),
    )
  })

  it('names a service that had no name line', () => {
    const unnamed = before.replace('    name: old\n', '')
    expect(rewriteRenderYaml(unnamed, change)).toContain(['    runtime: static', '    name: climate-desk'].join('\n'))
  })

  it('writes a host with a $ in it as it is', () => {
    expect(rewriteRenderYaml(before, { ...change, apiHost: 'api.$&.example' })).toContain('destination: https://api.$&.example/api/sitemap.xml')
  })

  it('throws when a service or its domains are not where the blueprint keeps them', () => {
    const noStatic = before.replace('runtime: static', 'runtime: docker')
    expect(() => rewriteRenderYaml(noStatic, change)).toThrow(/render\.yaml.*static/)
    const noDomains = before.replace('    domains:\n      - api.old.example\n', '')
    expect(() => rewriteRenderYaml(noDomains, change)).toThrow(/render\.yaml.*domains/)
  })
})
