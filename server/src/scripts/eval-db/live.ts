/**
 * The live export's address (`.context/database-migrations.md`, "Export from the live database"),
 * the way the owner's shared-database script takes a password: copied in the password manager,
 * read from the clipboard, never shown, stored or written, and wiped from the clipboard at once.
 * The owner runs it at his own terminal on Windows; it refuses inside Claude Code and without a
 * terminal, so no agent ever holds the address.
 */
import { spawnSync } from 'node:child_process'
import { createInterface } from 'node:readline/promises'
import { classifyDb } from '../eval/readOnlyDb.js'
import { READER_LOGIN } from './access.js'

/** Why the live export will not run here, or null when it may. */
export function liveRefusal(env: NodeJS.ProcessEnv, interactive: boolean, platform: NodeJS.Platform): string | null {
  if (env.CLAUDECODE || env.CLAUDE_UNWATCHED) return 'the live export is for the owner, in a terminal of his own; it does not run inside Claude Code'
  if (!interactive) return 'the live export needs a person at a terminal'
  if (platform !== 'win32') return 'the live export reads the address from the Windows clipboard and runs on Windows only'
  return null
}

/**
 * The read-only login's address from what the clipboard held: one `postgresql://` address with a
 * login and a password, for a host other than this machine, with `sslmode=require` (Render shows
 * its external address without one, and libpq would otherwise fall back to an unencrypted
 * connection). A refusal never repeats what was pasted.
 */
export function liveAddress(text: string): string {
  const pasted = text.trim()
  const refuse = (why: string) => new Error(`the clipboard did not hold the reader's address (${why}); nothing was read`)
  if (!pasted) throw refuse('it was empty')
  if (/\s/.test(pasted)) throw refuse('it held more than one line or word')
  let url: URL
  try {
    url = new URL(pasted)
  } catch {
    throw refuse('it is not an address')
  }
  if (url.protocol !== 'postgresql:' && url.protocol !== 'postgres:') throw refuse('it is not a postgresql:// address')
  if (!url.username || !url.password) throw refuse('it names no login or no password')
  if (!url.pathname.replace(/^\//, '')) throw refuse('it names no database')
  if (classifyDb(pasted) === 'local') throw refuse('it is this machine; the local export needs no --live')
  url.searchParams.set('sslmode', 'require')
  return url.toString()
}

/** The login an address names: the only part of it the command prints. */
export const loginOf = (address: string): string => decodeURIComponent(new URL(address).username)

const powershell = (script: string): string => {
  // Windows PowerShell 5.1, which every Windows has on its PATH, and not `pwsh`, which may be missing.
  const exe = 'powershell.exe'
  // Inherited from PowerShell 7, PSModulePath makes 5.1 load modules it cannot run.
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^PSModulePath$/i.test(k)))
  const result = spawnSync(exe, ['-NoProfile', '-NonInteractive', '-STA', '-Command', script], { env, encoding: 'utf8', timeout: 20_000, windowsHide: true })
  if (result.error || result.status !== 0) throw new Error('Windows did not give access to the clipboard; nothing was read')
  return result.stdout
}

const READ = `$ErrorActionPreference = 'Stop'; Add-Type -AssemblyName System.Windows.Forms; [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false; [Console]::Out.Write([System.Windows.Forms.Clipboard]::GetText())`
const CLEAR = `$ErrorActionPreference = 'Stop'; Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.Clipboard]::Clear()`

/** Waits for the owner to copy the reader's address, takes it from the clipboard and wipes the clipboard, whatever the address turns out to be. */
export async function addressFromClipboard(say: (line: string) => void): Promise<string> {
  const prompt = createInterface({ input: process.stdin, output: process.stdout })
  try {
    await prompt.question(`Copy the ${READER_LOGIN} address in your password manager (do not paste it), then press Enter here. `)
  } finally {
    prompt.close()
  }
  let text: string
  try {
    text = powershell(READ)
  } finally {
    try {
      powershell(CLEAR)
      say('clipboard wiped')
    } catch {
      say('WARNING: the clipboard could not be cleared and may still hold the address. Copy something else now.')
    }
  }
  return liveAddress(text)
}
