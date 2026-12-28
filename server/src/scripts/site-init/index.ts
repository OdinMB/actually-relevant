/**
 * Make this clone a new site: its profile from a starter kit and a few flags, and the files tests
 * hold to the profile (`siteInit.ts`; docs/run-your-own.md, "Before you go public"):
 *
 *   npm run site:init --prefix server -- --kit climate-solutions --name "Climate Desk" \
 *     --site-url https://climatedesk.example --api-url https://api.climatedesk.example \
 *     --github-repo https://github.com/example/climate-desk [--dry-run]
 *
 * Writes files only, in this repository; touches no database and no service.
 */
import { fileURLToPath, pathToFileURL } from 'url'
import { gitOriginUrl, isUpstreamRepository } from '../../lib/upstreamSite.js'
import { runSiteInit } from './siteInit.js'

/** The repository's root: four levels up from this file. */
const REPO_ROOT = fileURLToPath(new URL('../../../../', import.meta.url))

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = runSiteInit(process.argv.slice(2), {
    repoRoot: REPO_ROOT,
    upstreamRepository: isUpstreamRepository(process.env, gitOriginUrl()),
    log: line => console.log(line),
  })
}
