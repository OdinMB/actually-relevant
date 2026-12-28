/**
 * Holds the no-keys demo (`demo/`, docs/run-your-own.md) and the synthetic run line in
 * .context/database-migrations.md to server/env.example: every variable there that reaches an
 * outside service (a credential, its address, or a switch that makes it send) must get a placeholder
 * in both, because the server also loads a developer's real server/.env. A variable added to
 * env.example fails here until it is in both places or in SAFE_TO_INHERIT with its reason.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { join, resolve } from 'path'
import { fileURLToPath } from 'url'

const REPO_ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '..', '..')
const readRepoFile = (...parts: string[]) => readFileSync(join(REPO_ROOT, ...parts), 'utf8').replace(/\r\n/g, '\n')

const reasons = (reason: string, names: string[]) => Object.fromEntries(names.map(name => [name, reason]))

/** Variables of server/env.example a demo or synthetic run may take from server/.env: none reaches an outside service. */
const SAFE_TO_INHERIT: Record<string, string> = {
  ...reasons("this server's own addresses and port", ['API_URL', 'SITE_URL', 'CLIENT_URL', 'FRONTEND_URL', 'PORT']),
  ...reasons('secrets that guard this server, sent nowhere', ['JWT_SECRET', 'PUBLIC_API_KEY', 'FORM_TOKEN_SECRET', 'FEEDBACK_IP_HASH_SECRET']),
  ...reasons('each run names its own local database', ['DATABASE_URL']),
  ...reasons('local behavior and tuning', ['AUTH_COOKIE_SAMESITE', 'TRUST_PROXY', 'SKIP_DB_PREPARE', 'SCHEDULER_ENABLED', 'LOG_LEVEL']),
  ...reasons('model names, sent only to the OpenAI address above with its placeholder key', [
    'OPENAI_MODEL_SMALL',
    'OPENAI_MODEL_MEDIUM',
    'OPENAI_MODEL_LARGE',
    'EMBEDDING_MODEL',
  ]),
  ...reasons('tuning of steps that need a credential above', ['STORY_CONTEXT_PLACEMENT', 'EXTRACTION_API']),
  ...reasons('Plunk details useless without PLUNK_SECRET_KEY, which is a placeholder', [
    'PLUNK_FROM_NAME',
    'PLUNK_FULL_EDITION_SEGMENT_ID',
    'PLUNK_UPLIFTING_SEGMENT_ID',
  ]),
  ...reasons('opens a show; its sending needs the ElevenLabs and Bunny placeholders above', ['PODCAST_UPLIFTING_ENABLED']),
}
/** Tunables by family, so a new one in a family needs no entry. */
const SAFE_PREFIXES = ['JOB_LEASE_', 'RESEARCH_', 'CONCURRENCY_', 'SUBSCRIBE_']

const isSafe = (name: string) => name in SAFE_TO_INHERIT || SAFE_PREFIXES.some(prefix => name.startsWith(prefix))

/** Every `NAME=` in env.example, set or commented. */
const templateNames = (text: string) => [...text.matchAll(/^#?\s*([A-Z][A-Z0-9_]*)=/gm)].map(m => m[1] as string)

/** Every `NAME=` assignment in shell text outside comments. */
const assignedNames = (shell: string) =>
  new Set(
    shell
      .split('\n')
      .filter(line => !line.trim().startsWith('#'))
      .flatMap(line => [...line.matchAll(/(?:^|\s)([A-Z][A-Z0-9_]*)=/g)].map(m => m[1] as string)),
  )

/** The command of the fenced bash block in the doc's section that starts the server (backslash lines joined). */
function syntheticServerLine(doc: string): string {
  const section = doc.split('\n## Run Locally with Synthetic Data\n')[1]?.split('\n## ')[0] ?? ''
  const block = /```bash\n([\s\S]*?)```/.exec(section)?.[1] ?? ''
  return (
    block
      .replace(/\\\n/g, ' ')
      .split('\n')
      .find(line => line.includes('npm run dev --prefix server')) ?? ''
  )
}

describe('demo and synthetic run placeholders', () => {
  const required = templateNames(readRepoFile('server', 'env.example')).filter(name => !isSafe(name))

  it('finds the outside services in env.example (sanity check on the scan)', () => {
    expect(required).toEqual(expect.arrayContaining(['OPENAI_API_KEY', 'PLUNK_SECRET_KEY', 'NTFY_TOPIC', 'TURNSTILE_SECRET_KEY']))
  })

  it('demo/start.sh replaces every one of them', () => {
    const covered = assignedNames(readRepoFile('demo', 'start.sh'))
    expect(required.filter(name => !covered.has(name))).toEqual([])
  })

  it('the synthetic run line in .context/database-migrations.md replaces every one of them', () => {
    const line = syntheticServerLine(readRepoFile('.context', 'database-migrations.md'))
    expect(line).toContain('npm run dev --prefix server')
    const covered = assignedNames(line)
    expect(required.filter(name => !covered.has(name))).toEqual([])
  })

  it('names only variables env.example has in SAFE_TO_INHERIT', () => {
    const listed = new Set(templateNames(readRepoFile('server', 'env.example')))
    expect(Object.keys(SAFE_TO_INHERIT).filter(name => !listed.has(name))).toEqual([])
  })
})

describe('demo image', () => {
  it('runs the Node version of .node-version', () => {
    const pinned = readRepoFile('.node-version').trim()
    expect(readRepoFile('demo', 'Dockerfile')).toMatch(new RegExp(`^FROM node:${pinned.replace(/\./g, '\\.')}-`, 'm'))
  })
})
