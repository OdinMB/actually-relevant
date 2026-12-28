/**
 * The last touches the build gives each prerendered page before writing it (vite.config.ts,
 * `postProcess`). Kept free of browser code, so the build config can import it.
 */

/**
 * The page's file as it is written: led by a doctype, and the homepage's with its data preloaded and
 * no canonical. `dist/index.html` is the homepage's snapshot and also the file the static site's
 * catch-all serves for every address without a file or rule of its own (`/ongoing`, `/glossary`, …;
 * render.yaml), so a canonical there would name the homepage as the canonical of those pages before
 * their script runs, against the one their Helmet then sets. The homepage gets its canonical from
 * DefaultSeo once its script runs, like every page. Every other page keeps its canonical: only its
 * own address serves its file.
 */
export function finishPrerenderedPage(route: string, html: string, apiUrl: string | undefined): string {
  let page = html.startsWith('<!DOCTYPE') ? html : `<!DOCTYPE html>${html}`
  if (route === '/') {
    page = page.replace(/<link\b[^>]*\brel="canonical"[^>]*>\s*/gi, '')
    // Preload the homepage's API data to avoid the JS→API chain
    if (apiUrl) page = page.replace('</head>', `<link rel="preload" href="${apiUrl}/api/homepage" as="fetch" crossorigin />\n</head>`)
  }
  return page
}
