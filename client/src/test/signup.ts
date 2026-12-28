import { expect } from 'vitest'
import { waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

/** Signs up through the signup form inside `region`, once its form token has loaded. */
export async function signUpIn(region: HTMLElement, address = 'hello@example.com') {
  const user = userEvent.setup()
  await waitFor(() => expect(within(region).getByRole('button', { name: 'Subscribe' })).toBeEnabled())
  await user.type(within(region).getByRole('textbox', { name: 'Email address' }), address)
  await user.click(within(region).getByRole('button', { name: 'Subscribe' }))
}
