import { describe, expect, it } from 'vitest'
import { parseSiteInitArgs } from './args.js'

const required = [
  '--kit',
  'climate-solutions',
  '--name',
  'Climate Desk',
  '--site-url',
  'https://climatedesk.example',
  '--api-url',
  'https://api.climatedesk.example',
  '--github-repo',
  'https://github.com/example/climate-desk',
]

describe('parseSiteInitArgs', () => {
  it('reads the required flags, with nothing optional set', () => {
    expect(parseSiteInitArgs(required)).toEqual({
      command: 'init',
      options: {
        kit: { name: 'climate-solutions' },
        name: 'Climate Desk',
        siteUrl: 'https://climatedesk.example',
        apiUrl: 'https://api.climatedesk.example',
        githubRepo: 'https://github.com/example/climate-desk',
        operator: { address: [] },
        dryRun: false,
        force: false,
      },
    })
  })

  it('reads every optional flag, the operator address once per line, and drops a trailing slash from the addresses', () => {
    const args = parseSiteInitArgs([
      ...required.slice(2),
      '--kit-dir',
      '../my-kit',
      '--site-url',
      'https://climatedesk.example/',
      '--language',
      'es',
      '--tagline',
      'Climate News',
      '--claim',
      'Climate news that matters.',
      '--claim-support',
      'Sorted by AI.',
      '--uplifting-name',
      'Climate Bright Side',
      '--crawler-token',
      'ClimateDeskCrawler',
      '--operator-name',
      'Climate Desk e.V.',
      '--operator-email',
      'hello@climatedesk.example',
      '--operator-address',
      'Example Street 1',
      '--operator-address',
      '10115 Berlin',
      '--dry-run',
      '--force',
    ])
    expect(args).toMatchObject({
      command: 'init',
      options: {
        kit: { dir: '../my-kit' },
        siteUrl: 'https://climatedesk.example',
        language: 'es',
        tagline: 'Climate News',
        claim: 'Climate news that matters.',
        claimSupport: 'Sorted by AI.',
        upliftingName: 'Climate Bright Side',
        crawlerToken: 'ClimateDeskCrawler',
        operator: { name: 'Climate Desk e.V.', email: 'hello@climatedesk.example', address: ['Example Street 1', '10115 Berlin'] },
        dryRun: true,
        force: true,
      },
    })
  })

  it('names each required flag that is missing', () => {
    const args = parseSiteInitArgs(['--kit', 'climate-solutions', '--name', 'Climate Desk'])
    expect(args.command).toBe('error')
    if (args.command === 'error') expect(args.message).toMatch(/--site-url, --api-url, --github-repo/)
  })

  it('refuses an unknown flag, a flag without its value, and two kits', () => {
    expect(parseSiteInitArgs([...required, '--colour', 'red'])).toEqual({ command: 'error', message: 'unknown option --colour' })
    expect(parseSiteInitArgs([...required, '--language'])).toEqual({ command: 'error', message: '--language needs a value' })
    expect(parseSiteInitArgs([...required, '--claim', '--dry-run'])).toEqual({ command: 'error', message: '--claim needs a value' })
    expect(parseSiteInitArgs([...required, '--kit-dir', '../other'])).toEqual({ command: 'error', message: 'name one kit: --kit or --kit-dir, once' })
  })

  it('asks for help on --help, and on no arguments at all', () => {
    expect(parseSiteInitArgs(['--help'])).toEqual({ command: 'help' })
    expect(parseSiteInitArgs([])).toEqual({ command: 'help' })
  })
})
