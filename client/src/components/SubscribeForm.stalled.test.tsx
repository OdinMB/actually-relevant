import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import { READ_RESPONSE_TIMEOUT_MS } from '../lib/api'
import { stalledFetch, type FetchMock } from '../test/fetch'
import SubscribeForm from './SubscribeForm'

// The real API client: the form token request goes to a connection that never answers.
let fetchMock: FetchMock

async function wait(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}

const UNREACHABLE_NOTE = "The signup form can't load right now. Please reload the page or try again later."

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubEnv('VITE_TURNSTILE_SITE_KEY', '')
  fetchMock = stalledFetch()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('SubscribeForm on a connection that never answers', () => {
  it('says the form cannot load once both token attempts have given up, instead of "Loading..." for good', async () => {
    render(<SubscribeForm idPrefix="test" />)

    await wait(2 * READ_RESPONSE_TIMEOUT_MS - 1)
    expect(screen.getByRole('button', { name: 'Loading...' })).toBeDisabled()
    expect(screen.queryByText(UNREACHABLE_NOTE)).toBeNull()

    await wait(1)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(screen.getByText(UNREACHABLE_NOTE)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Subscribe' })).toBeDisabled()
    expect(screen.getByRole('textbox', { name: /email/i })).toHaveAccessibleDescription(expect.stringContaining(UNREACHABLE_NOTE))
  })
})
