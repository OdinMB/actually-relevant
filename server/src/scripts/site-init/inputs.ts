/**
 * What `site:init` refuses in its flags before it builds anything, beyond what the profile's schema
 * refuses: a name the files it writes cannot carry safely, and addresses render.yaml cannot serve.
 */
import { siteDomains } from './identity.js'

/**
 * Problems with the site's name: widget.js puts it into the markup of the pages that embed the widget
 * (`innerHTML`), so no `<` or `>`, and it sits in single-line strings, so no control character or line
 * or paragraph separator.
 */
export function nameProblems(name: string): string[] {
  const problems: string[] = []
  if (name.trim() === '') problems.push('--name is empty')
  if (/[<>]/.test(name)) problems.push('--name has < or >, which widget.js would put as markup into the pages that embed it')
  if (/[\p{Cc}\u2028\u2029]/u.test(name)) problems.push('--name has a line break, tab or other control character')
  return problems
}

/** A host as DNS names are written: letters, digits and hyphens in dot-separated labels. */
const HOST = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/

/** Problems with one address: https on a custom domain of its own, nothing after the host. */
function addressProblem(flag: string, address: string): string[] {
  let url: URL
  try {
    url = new URL(address)
  } catch {
    return [`${flag} is not an address: ${address} (write it as https://<host>)`]
  }
  const problems: string[] = []
  if (url.protocol !== 'https:') problems.push(`${flag} must start with https:// (Render serves custom domains over https)`)
  if (url.port !== '' || url.pathname !== '/' || url.search !== '' || url.hash !== '' || url.username !== '' || url.password !== '')
    problems.push(`${flag} must be the host alone, with no port, path or query: ${address}`)
  if (!HOST.test(url.hostname)) problems.push(`${flag} has a host that is not a domain name: ${url.hostname}`)
  // Render's own address of a service is not a custom domain: render.yaml's domains cannot list it,
  // and the static site's renderSubdomainPolicy: disabled switches it off
  if (/(^|\.)onrender\.com$/.test(url.hostname))
    problems.push(
      `${flag} is a Render onrender.com address; site:init needs the custom domain you will serve from (render.yaml lists it, and switches the onrender.com address off)`,
    )
  return problems
}

/** Problems with the site's and the API's addresses, each and together. */
export function addressProblems(siteUrl: string, apiUrl: string): string[] {
  const problems = [...addressProblem('--site-url', siteUrl), ...addressProblem('--api-url', apiUrl)]
  if (problems.length > 0) return problems
  const apiHost = new URL(apiUrl).hostname
  if (siteDomains(siteUrl).includes(apiHost)) problems.push(`--api-url must be a host of its own, not one of the site's domains (${apiHost})`)
  return problems
}
