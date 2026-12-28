import { describe, it, expect, vi, beforeAll, beforeEach } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import type { NewsletterEdition } from '@shared/types'
import SubscribeProvider, { useSubscribe } from './SubscribeProvider'
import { PositivityProvider } from '../contexts/PositivityContext'

const mockApi = vi.hoisted(() => ({ getSubscribeToken: vi.fn(), subscribe: vi.fn() }))
vi.mock('../lib/api', async importOriginal => ({
  ...(await importOriginal<typeof import('../lib/api')>()),
  publicApi: mockApi,
}))

// jsdom has no modal dialog support: opening and closing only toggle the `open` attribute here.
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.setAttribute('open', '')
  }
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.removeAttribute('open')
  }
})

beforeEach(() => {
  vi.clearAllMocks()
  mockApi.getSubscribeToken.mockResolvedValue({ token: 'form-token', editionChoice: true })
})

function Opener({ edition }: { edition?: NewsletterEdition }) {
  const { openSubscribe } = useSubscribe()
  return (
    <button type="button" onClick={() => openSubscribe(edition ? { edition } : undefined)}>
      Open {edition ?? 'plain'}
    </button>
  )
}

function renderOpeners() {
  render(
    <MemoryRouter>
      <PositivityProvider>
        <SubscribeProvider>
          <Opener edition="uplifting" />
          <Opener />
        </SubscribeProvider>
      </PositivityProvider>
    </MemoryRouter>,
  )
}

/** Which edition the open dialog's form has chosen, once its token has come. */
async function checkedEdition(): Promise<string | null> {
  const dialog = screen.getByRole('dialog', { name: 'Stay informed' })
  await waitFor(() => expect(within(dialog).getByRole('group', { name: 'Which edition?' })).toBeInTheDocument())
  return (
    within(dialog)
      .getAllByRole('radio')
      .find(radio => (radio as HTMLInputElement).checked)
      ?.getAttribute('value') ?? null
  )
}

describe('SubscribeProvider', () => {
  it('opens the dialog with the edition the opener names, and a plain open afterwards goes back to where the dial is', async () => {
    const user = userEvent.setup()
    renderOpeners()

    await user.click(screen.getByRole('button', { name: 'Open uplifting' }))
    expect(await checkedEdition()).toBe('uplifting')

    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' }))
    await user.click(screen.getByRole('button', { name: 'Open plain' }))
    expect(await checkedEdition()).toBe('full')
  })
})
