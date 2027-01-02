import React, { StrictMode } from 'react'
import ReactDOM from 'react-dom/client'
import { createBrowserRouter, RouterProvider } from 'react-router-dom'
import { HelmetProvider } from 'react-helmet-async'
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClient } from './lib/query'
import { AuthProvider } from './lib/auth'
import { appRoutes } from './App'
import { logRouteError } from './pages/RouteErrorPage'
import { signalRenderComplete } from './lib/renderComplete'
import { captureBakedData } from './lib/bakedData'
import { siteStats } from './lib/analytics'
import './index.css'

// Before React replaces the static page: the data a prerendered page baked into it (lib/bakedData.tsx)
captureBakedData()

// Visitor statistics: this page, then each in-app navigation (lib/analytics.ts). Before the router exists, so none is missed
siteStats.start()

// A data router, so pages can block navigation (useBlocker) — browser Back included.
const router = createBrowserRouter(appRoutes)

// Accessibility: log a11y violations to console during development
if (import.meta.env.DEV) {
  import('@axe-core/react').then(axe => {
    axe.default(React, ReactDOM, 1000)
  })
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HelmetProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <RouterProvider router={router} onError={logRouteError} />
        </AuthProvider>
      </QueryClientProvider>
    </HelmetProvider>
  </StrictMode>,
)

signalRenderComplete()
