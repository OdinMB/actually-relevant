/**
 * The check the client build runs on its output as written (vite.config.ts): the two files others
 * rely on, as the prerender left them. A broken guarantee fails the build, so it never deploys.
 * Kept free of browser code, so the build config can import it.
 */
import type { Plugin } from 'vite'

/** The app shell the prerender writes beside the pages (its `fallback` option in vite.config.ts; ADR-0091). */
export const SHELL_FILE = 'index-shell.html'
/** The homepage's prerendered file, which the static site's catch-all also serves at other addresses. */
const HOMEPAGE_FILE = 'index.html'

export interface BuildOutputFindings {
  /** Each fails the build. */
  errors: string[]
  /** Each is printed, and the build goes on. */
  warnings: string[]
}

const EMPTY_ROOT = /<div id="root"[^>]*>\s*<\/div>/
const CANONICAL = /<link\b[^>]*\brel=["']?canonical\b/i

/**
 * What is wrong with the written files (undefined: not written).
 * - The shell must exist with an empty `#root`: the backend's link-preview pages fetch it and inject
 *   each page's head into it (server config `storyPreview.shellUrl`; .context/seo.md, "Story link previews").
 * - The homepage's file must name no canonical: the catch-all serves it at addresses that are not the
 *   homepage (.context/seo.md, "Head Tags").
 * - A build against the API (`apiUrl`) should preload the homepage's data there; a build without one
 *   (CI) has nothing to preload. Only a warning: the page works without it.
 */
export function checkBuildOutput(files: { homepage?: string; shell?: string }, apiUrl: string | undefined): BuildOutputFindings {
  const errors: string[] = []
  const warnings: string[] = []
  if (files.shell === undefined) {
    errors.push(
      `dist/${SHELL_FILE} was not written: the backend's link-preview pages fetch it as their shell (the prerender's "fallback" option in vite.config.ts)`,
    )
  } else if (!EMPTY_ROOT.test(files.shell)) {
    errors.push(`dist/${SHELL_FILE} has no empty #root: the link-preview pages would carry another page's body`)
  }
  if (files.homepage === undefined) {
    errors.push(`dist/${HOMEPAGE_FILE} was not written`)
  } else {
    if (CANONICAL.test(files.homepage)) {
      errors.push(
        `dist/${HOMEPAGE_FILE} names a canonical: the static site's catch-all serves this file at other addresses, where it would name the homepage as their canonical (finishPrerenderedPage strips it)`,
      )
    }
    if (apiUrl && !files.homepage.includes(`href="${apiUrl}/api/homepage"`)) {
      warnings.push(`dist/${HOMEPAGE_FILE} has no preload of ${apiUrl}/api/homepage, so the homepage fetches its data only once its script runs`)
    }
  }
  return { errors, warnings }
}

/** The Vite plugin that runs `checkBuildOutput` once the build's files are written. */
export function buildOutputCheck(apiUrl: string | undefined): Plugin {
  return {
    name: 'build-output-check',
    apply: 'build',
    writeBundle(_options, bundle) {
      const text = (fileName: string): string | undefined => {
        const file = bundle[fileName]
        if (file?.type !== 'asset') return undefined
        return typeof file.source === 'string' ? file.source : new TextDecoder().decode(file.source)
      }
      const { errors, warnings } = checkBuildOutput({ homepage: text(HOMEPAGE_FILE), shell: text(SHELL_FILE) }, apiUrl)
      for (const warning of warnings) this.warn(warning)
      if (errors.length > 0) this.error(`The build's output breaks what the site relies on:\n- ${errors.join('\n- ')}`)
    },
  }
}
