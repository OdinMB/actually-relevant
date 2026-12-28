/** The command line of `npm run db:seed:kit` (`index.ts`). */

export type SeedKitArgs =
  { command: 'seed'; kit: { name: string } | { dir: string }; dryRun: boolean; force: boolean } | { command: 'list' } | { command: 'error'; message: string }

export function parseSeedKitArgs(argv: string[]): SeedKitArgs {
  const kits: ({ name: string } | { dir: string })[] = []
  let dryRun = false
  let force = false
  let list = false
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i] as string
    if (arg === '--dry-run') dryRun = true
    else if (arg === '--force') force = true
    else if (arg === '--list') list = true
    else if (arg === '--dir') {
      const dir = argv[++i]
      if (dir === undefined || dir.startsWith('--')) return { command: 'error', message: '--dir needs the path of a kit folder' }
      kits.push({ dir })
    } else if (arg.startsWith('-')) return { command: 'error', message: `unknown option ${arg}` }
    else kits.push({ name: arg })
  }
  if (kits.length > 1) return { command: 'error', message: 'name one kit, not several' }
  const [kit] = kits
  if (list || kit === undefined) return { command: 'list' }
  return { command: 'seed', kit, dryRun, force }
}
