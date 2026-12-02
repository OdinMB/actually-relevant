/**
 * The "Failed calls" section every eval command's report ends with, before its spend cap: each call of
 * this run that failed or had an attempt fail (`EvalContext.failures`), with why (the HTTP status, the
 * error's type and a sanitized message, `lib/requestFailure.ts`) and what its failed attempts settled
 * at against the task cap. A failed large-tier attempt can settle at its whole reservation, about
 * $1.31, so this is where a cap that ran out early says why. Pure.
 */
import type { RequestFailure } from '../../lib/requestFailure.js'
import type { CallRecord } from './types.js'

const MAX_LISTED = 30

const cell = (s: string) => s.replace(/\|/g, '/').replace(/\s+/g, ' ').trim()
const dollars = (v: number) => `$${v.toFixed(2)}`

const why = (f: RequestFailure | undefined) => (f ? cell(`${f.status ?? 'no answer'} ${f.type}: ${f.message}`) : '')

function row(r: CallRecord): string {
  const attempts = r.failedAttempts ?? []
  const settled = attempts.reduce((sum, a) => sum + a.settledUsd, 0)
  const outcome = r.outcome === 'skipped' && r.error ? `skipped: ${cell(r.error)}` : r.outcome
  return `| ${cell(`${r.arm} ${r.schema}`)} | ${outcome} | ${why(r.failure ?? attempts.at(-1))} | ${attempts.length === 0 ? 'none' : `${attempts.length} (${dollars(settled)})`} |`
}

export function failedCallsSection(records: CallRecord[]): string {
  const attempts = records.flatMap(r => r.failedAttempts ?? [])
  const settled = attempts.reduce((sum, a) => sum + a.settledUsd, 0)
  const more = records.length - MAX_LISTED
  const lines =
    records.length === 0
      ? ['None this run.']
      : [
          `${records.length} call${records.length === 1 ? '' : 's'} this run failed or had an attempt fail; ${attempts.length} failed attempt${attempts.length === 1 ? '' : 's'} settled at ${dollars(settled)} against the task cap (a server error, a timeout or a lost connection settles at its whole reservation). Each is in \`.cache/failures.jsonl\`.`,
          '',
          '| Call | Outcome | Why | Failed attempts (settled at) |',
          '|---|---|---|---|',
          ...records.slice(0, MAX_LISTED).map(row),
          ...(more > 0 ? ['', `And ${more} more in \`.cache/failures.jsonl\`.`] : []),
        ]
  return ['', '## Failed calls', '', ...lines, ''].join('\n')
}
