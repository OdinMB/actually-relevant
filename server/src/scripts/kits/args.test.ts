import { describe, expect, it } from 'vitest'
import path from 'node:path'
import { kitFolderOf, parseSeedKitArgs } from './args.js'

describe('parseSeedKitArgs', () => {
  it('takes a kit by name, with the switches', () => {
    expect(parseSeedKitArgs(['climate-solutions', '--dry-run'])).toEqual({ command: 'seed', kit: { name: 'climate-solutions' }, dryRun: true, force: false })
    expect(parseSeedKitArgs(['--force', 'ai-policy'])).toEqual({ command: 'seed', kit: { name: 'ai-policy' }, dryRun: false, force: true })
  })

  it('takes a kit folder by path', () => {
    expect(parseSeedKitArgs(['--dir', '../my-kit'])).toEqual({ command: 'seed', kit: { dir: '../my-kit' }, dryRun: false, force: false })
  })

  it('resolves --dir against the folder npm was run from, not server/ (where npm --prefix runs the script)', () => {
    const from = path.resolve('/work/repo')
    expect(kitFolderOf('../my-kit', { INIT_CWD: from }, '/work/repo/server')).toBe(path.resolve('/work/my-kit'))
    expect(kitFolderOf('../my-kit', {}, '/work/repo/server')).toBe(path.resolve('/work/repo/my-kit'))
    expect(kitFolderOf(path.resolve('/elsewhere/kit'), { INIT_CWD: from }, '/work/repo/server')).toBe(path.resolve('/elsewhere/kit'))
  })

  it('lists the kits when asked or when given nothing', () => {
    expect(parseSeedKitArgs(['--list'])).toEqual({ command: 'list' })
    expect(parseSeedKitArgs([])).toEqual({ command: 'list' })
  })

  it('refuses unknown switches, two kits, and a --dir without a path', () => {
    expect(parseSeedKitArgs(['a', '--yes'])).toEqual({ command: 'error', message: 'unknown option --yes' })
    expect(parseSeedKitArgs(['a', 'b'])).toEqual({ command: 'error', message: 'name one kit, not several' })
    expect(parseSeedKitArgs(['a', '--dir', 'x'])).toEqual({ command: 'error', message: 'name one kit, not several' })
    expect(parseSeedKitArgs(['--dir'])).toEqual({ command: 'error', message: '--dir needs the path of a kit folder' })
  })
})
