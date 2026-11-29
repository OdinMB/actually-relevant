import { describe, it, expect } from 'vitest'
import { failedCallsSection } from './failedCalls.js'
import type { CallRecord } from './types.js'

const rec = (extra: Partial<CallRecord>): CallRecord => ({
  key: 'k',
  arm: 'gpt-6.1-sol@high',
  schema: 'overview-context-fields#ab12cd34',
  outcome: 'error',
  parsed: null,
  content: '',
  finishReason: null,
  usage: { input: 0, cached: 0, output: 0, reasoning: 0 },
  costUsd: 0,
  latencyMs: 17_000,
  at: '',
  ...extra,
})

describe('failedCallsSection', () => {
  it('lists each failed call with why and what its failed attempts settled at, those a retry answered too', () => {
    const busy = { status: 503, type: 'server_error', message: 'Overloaded | try later', settledUsd: 1.31 }
    const text = failedCallsSection([
      rec({ outcome: 'skipped', error: 'stopped at the spend cap', failure: busy, failedAttempts: [busy] }),
      rec({ failure: { status: null, type: 'UND_ERR_SOCKET', message: 'fetch failed: other side closed' } }),
      rec({ outcome: 'ok', schema: 'overview-context-needs#00', failedAttempts: [busy, busy] }),
    ])
    expect(text).toContain('3 calls this run failed or had an attempt fail; 3 failed attempts settled at $3.93 against the task cap')
    expect(text).toContain(
      '| gpt-6.1-sol@high overview-context-fields#ab12cd34 | skipped: stopped at the spend cap | 503 server_error: Overloaded / try later | 1 ($1.31) |',
    )
    expect(text).toContain('| gpt-6.1-sol@high overview-context-fields#ab12cd34 | error | no answer UND_ERR_SOCKET: fetch failed: other side closed | none |')
    expect(text).toContain('| gpt-6.1-sol@high overview-context-needs#00 | ok | 503 server_error: Overloaded / try later | 2 ($2.62) |')
  })

  it('says so when no call failed', () => {
    expect(failedCallsSection([])).toContain('None this run.')
  })
})
