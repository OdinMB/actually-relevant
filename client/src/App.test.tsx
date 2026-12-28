import { describe, it, expect, beforeAll, vi } from 'vitest'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import type { NonIndexRouteObject } from 'react-router-dom'
import { HelmetProvider } from 'react-helmet-async'
import { appRoutes } from './App'
import { SITE_NAME } from './config'
// A route behind React.lazy imports its page on first render, and vitest transforms that module on its first
// import, which under CPU load takes longer than findBy's 1s default. Importing here the lazy pages these tests
// reach does that work before any test starts, outside every timeout: the route's lazy import then resolves
// from the module cache, inside the act() that renders it.
import './pages/NewsletterPage'

function renderAt(path: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createMemoryRouter(appRoutes, { initialEntries: [path] })
  render(
    <HelmetProvider>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </HelmetProvider>,
  )
  return router
}

describe('appRoutes', () => {
  beforeAll(() => {
    // jsdom implements neither native <dialog> methods nor scrolling
    HTMLDialogElement.prototype.showModal = vi.fn()
    HTMLDialogElement.prototype.close = vi.fn()
    window.scrollTo = vi.fn() as unknown as typeof window.scrollTo
  })

  it('renders an unknown path as the not-found page inside the public layout', async () => {
    const router = renderAt('/no-such-page')
    const main = await screen.findByRole('main')
    expect(within(main).getByRole('heading', { level: 1 })).toBeTruthy()
    expect(screen.getByRole('banner')).toBeTruthy()
    const matches = router.state.matches
    expect(matches[matches.length - 1]!.route.path).toBe('*')
  })

  it('after an in-app page change, focuses the public main region and announces the new page title', async () => {
    const router = renderAt('/no-such-page')
    await screen.findByRole('main')
    await act(() => router.navigate('/another-missing-page'))

    expect(await screen.findByText(`Page Not Found - ${SITE_NAME}`, { selector: '[role="status"]' }, { timeout: 3000 })).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByRole('main'))
  })

  it('shows the branded error page, not the router default, when a route throws', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    function Boom(): never {
      throw new Error('render failed')
    }
    const root = appRoutes[0] as NonIndexRouteObject
    const router = createMemoryRouter([{ ...root, children: [...root.children!, { id: 'boom', path: '/boom', element: <Boom /> }] }], {
      initialEntries: ['/boom'],
    })
    render(
      <HelmetProvider>
        <QueryClientProvider client={new QueryClient()}>
          <RouterProvider router={router} />
        </QueryClientProvider>
      </HelmetProvider>,
    )
    expect(await screen.findByRole('heading', { level: 1, name: 'Something went wrong' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Go to the homepage' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Reload page' })).toBeTruthy()
    expect(screen.queryByText('render failed')).toBeNull()
    consoleError.mockRestore()
  })

  it('redirects the old newsletter archive URL to /newsletter, not to an issue page', async () => {
    // React finishes the redirect and the preloaded lazy page inside this act, so the checks below pass on their
    // first try rather than racing findBy's 1s against render time under load
    const router = await act(async () => renderAt('/newsletter/archive'))
    await waitFor(() => expect(router.state.location.pathname).toBe('/newsletter'))
    expect(await screen.findByRole('heading', { level: 1, name: 'Newsletter' })).toBeTruthy()
  })
})
