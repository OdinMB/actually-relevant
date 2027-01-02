import { lazy, Suspense } from 'react'
import { createRoutesFromElements, Navigate, Outlet, Route } from 'react-router-dom'
import type { RouteObject } from 'react-router-dom'
import PublicLayout from './layouts/PublicLayout'
import HomePage from './pages/HomePage'
import NotFoundPage from './pages/NotFoundPage'
import RouteErrorPage from './pages/RouteErrorPage'
import { LoadingSpinner } from './components/ui/LoadingSpinner'
import { ChunkErrorBoundary } from './components/ui/ChunkErrorBoundary'
import RouteAnnouncer from './components/RouteAnnouncer'
import { DefaultSeo } from './lib/seo'
import { routeFallbackProps } from './lib/renderComplete'

// Public pages — lazy-loaded to reduce homepage bundle size
// The prerenderer waits for their chunks: their fallbacks carry routeFallbackProps (lib/renderComplete)
const StoryPage = lazy(() => import('./pages/StoryPage'))
const IssuePage = lazy(() => import('./pages/IssuePage'))
const IssuesIndexPage = lazy(() => import('./pages/IssuesPage'))
const MethodologyPage = lazy(() => import('./pages/MethodologyPage'))
const AboutPage = lazy(() => import('./pages/AboutPage'))
const ImprintPage = lazy(() => import('./pages/ImprintPage'))
const PrivacyPage = lazy(() => import('./pages/PrivacyPage'))
const SearchPage = lazy(() => import('./pages/SearchPage'))
const SubscribedPage = lazy(() => import('./pages/SubscribedPage'))
const NewsletterEditionPage = lazy(() => import('./pages/NewsletterEditionPage'))
const DevelopersPage = lazy(() => import('./pages/DevelopersPage'))
const EmbedPage = lazy(() => import('./pages/EmbedPage'))
const WidgetGeneratorPage = lazy(() => import('./pages/WidgetGeneratorPage'))
const SavedPage = lazy(() => import('./pages/SavedPage'))
const ComparePage = lazy(() => import('./pages/ComparePage'))
const NoAdsNoTrackingPage = lazy(() => import('./pages/NoAdsNoTrackingPage'))
const NewsFatiguePage = lazy(() => import('./pages/NewsFatiguePage'))
const FreeApiPage = lazy(() => import('./pages/FreeApiPage'))
const StewardshipPage = lazy(() => import('./pages/StewardshipPage'))
const NewsletterPage = lazy(() => import('./pages/NewsletterPage'))
const NewsletterIssuePage = lazy(() => import('./pages/NewsletterIssuePage'))
const PodcastPage = lazy(() => import('./pages/PodcastPage'))
const PodcastTranscriptPage = lazy(() => import('./pages/PodcastTranscriptPage'))
const OverviewsIndexPage = lazy(() => import('./pages/OverviewsIndexPage'))
const OverviewPage = lazy(() => import('./pages/OverviewPage'))
const GlossaryIndexPage = lazy(() => import('./pages/GlossaryIndexPage'))
const GlossaryPage = lazy(() => import('./pages/GlossaryPage'))
const FeedbackPagePublic = lazy(() => import('./pages/FeedbackPage'))
const ThankYouPage = lazy(() => import('./pages/ThankYouPage'))
const UpliftingPage = lazy(() => import('./pages/UpliftingPage'))
const YearInReviewPage = lazy(() => import('./pages/YearInReviewPage'))

// Admin pages — lazy-loaded so public visitors never download admin code
const AdminLayout = lazy(() => import('./layouts/AdminLayout'))
const LoginPage = lazy(() => import('./pages/admin/LoginPage'))
const DashboardPage = lazy(() => import('./pages/admin/DashboardPage'))
const StoriesPage = lazy(() => import('./pages/admin/StoriesPage'))
const StoryDetailPage = lazy(() => import('./pages/admin/StoryDetailPage'))
const FeedsPage = lazy(() => import('./pages/admin/FeedsPage'))
const IssuesPage = lazy(() => import('./pages/admin/IssuesPage'))
const IssueEditPage = lazy(() => import('./pages/admin/IssueEditPage'))
const NewslettersPage = lazy(() => import('./pages/admin/NewslettersPage'))
const NewsletterDetailPage = lazy(() => import('./pages/admin/NewsletterDetailPage'))
const SubscribersPage = lazy(() => import('./pages/admin/SubscribersPage'))
const PodcastsPage = lazy(() => import('./pages/admin/PodcastsPage'))
const PodcastDetailPage = lazy(() => import('./pages/admin/PodcastDetailPage'))
const NotesPage = lazy(() => import('./pages/admin/NotesPage'))
const JobsPage = lazy(() => import('./pages/admin/JobsPage'))
const UsersPage = lazy(() => import('./pages/admin/UsersPage'))
const ClustersPage = lazy(() => import('./pages/admin/ClustersPage'))
const OverviewsPage = lazy(() => import('./pages/admin/OverviewsPage'))
const GlossaryAdminPage = lazy(() => import('./pages/admin/GlossaryAdminPage'))
const OverviewDetailPage = lazy(() => import('./pages/admin/OverviewDetailPage'))
const BlueskyPage = lazy(() => import('./pages/admin/BlueskyPage'))
const MastodonPage = lazy(() => import('./pages/admin/MastodonPage'))
const FeedbackPage = lazy(() => import('./pages/admin/FeedbackPage'))
const NoticesPage = lazy(() => import('./pages/admin/NoticesPage'))
const NoticePushPage = lazy(() => import('./pages/admin/NoticePushPage'))
const StatsPage = lazy(() => import('./pages/admin/StatsPage'))
const SpendingPage = lazy(() => import('./pages/admin/SpendingPage'))
const ApiUsagePage = lazy(() => import('./pages/admin/ApiUsagePage'))

/** Preload the admin layout and dashboard chunks (call from LoginPage). */
export function preloadAdminChunks() {
  import('./layouts/AdminLayout')
  import('./pages/admin/DashboardPage')
}

function PageFallback() {
  return (
    <div className="flex min-h-screen items-center justify-center" {...routeFallbackProps}>
      <LoadingSpinner size="lg" />
    </div>
  )
}

function StandalonePageFallback() {
  return (
    <main className="flex min-h-screen items-center justify-center" {...routeFallbackProps}>
      <h1 className="sr-only">Loading</h1>
      <LoadingSpinner size="lg" />
    </main>
  )
}

/** Wrap lazy-loaded page in Suspense with error boundary */
function LazyPage({ children }: { children: React.ReactNode }) {
  return (
    <ChunkErrorBoundary>
      <Suspense fallback={<PageFallback />}>{children}</Suspense>
    </ChunkErrorBoundary>
  )
}

/**
 * The root of every route: site-wide head defaults (pages override them with their own Helmet tags),
 * the announcer that tells screen readers about in-app page changes (it lives here, above both
 * public layouts and the standalone pages, so moving between them counts too), then the matched route.
 */
function RootLayout() {
  return (
    <>
      <DefaultSeo />
      <RouteAnnouncer />
      <Outlet />
    </>
  )
}

/**
 * Every route of the app, for react-router's data router: `main.tsx` builds the browser router
 * from it, tests a memory router. No route loaders and no route-level `lazy`, so the router is
 * ready synchronously and the first render (and prerendering) happens as soon as it mounts.
 * Whatever a route throws that no ChunkErrorBoundary catches lands on the root's `RouteErrorPage`.
 */
export const appRoutes: RouteObject[] = createRoutesFromElements(
  <Route element={<RootLayout />} errorElement={<RouteErrorPage />}>
    {/* Public routes — homepage static, others lazy-loaded */}
    <Route element={<PublicLayout />}>
      <Route path="/" element={<HomePage />} />
      {/* The Actually Uplifting edition's landing page; its path sets the dial (PositivityProvider) */}
      <Route
        path="/uplifting"
        element={
          <LazyPage>
            <UpliftingPage />
          </LazyPage>
        }
      />
      <Route
        path="/stories/:slug"
        element={
          <LazyPage>
            <StoryPage />
          </LazyPage>
        }
      />
      <Route
        path="/issues"
        element={
          <LazyPage>
            <IssuesIndexPage />
          </LazyPage>
        }
      />
      <Route
        path="/issues/:slug"
        element={
          <LazyPage>
            <IssuePage />
          </LazyPage>
        }
      />
      <Route
        path="/methodology"
        element={
          <LazyPage>
            <MethodologyPage />
          </LazyPage>
        }
      />
      <Route
        path="/about"
        element={
          <LazyPage>
            <AboutPage />
          </LazyPage>
        }
      />
      <Route
        path="/imprint"
        element={
          <LazyPage>
            <ImprintPage />
          </LazyPage>
        }
      />
      <Route
        path="/privacy"
        element={
          <LazyPage>
            <PrivacyPage />
          </LazyPage>
        }
      />
      <Route
        path="/search"
        element={
          <LazyPage>
            <SearchPage />
          </LazyPage>
        }
      />
      <Route
        path="/subscribed"
        element={
          <LazyPage>
            <SubscribedPage />
          </LazyPage>
        }
      />
      <Route
        path="/newsletter-edition"
        element={
          <LazyPage>
            <NewsletterEditionPage />
          </LazyPage>
        }
      />
      {/* DevelopersPage moved outside PublicLayout — Scalar styles clash with site theme */}
      <Route
        path="/widgets"
        element={
          <LazyPage>
            <WidgetGeneratorPage />
          </LazyPage>
        }
      />
      <Route
        path="/embed-widget"
        element={
          <LazyPage>
            <WidgetGeneratorPage />
          </LazyPage>
        }
      />
      <Route
        path="/saved"
        element={
          <LazyPage>
            <SavedPage />
          </LazyPage>
        }
      />
      <Route
        path="/compare"
        element={
          <LazyPage>
            <ComparePage />
          </LazyPage>
        }
      />
      <Route
        path="/no-ads-no-tracking"
        element={
          <LazyPage>
            <NoAdsNoTrackingPage />
          </LazyPage>
        }
      />
      <Route
        path="/news-fatigue"
        element={
          <LazyPage>
            <NewsFatiguePage />
          </LazyPage>
        }
      />
      <Route
        path="/free-api"
        element={
          <LazyPage>
            <FreeApiPage />
          </LazyPage>
        }
      />
      <Route
        path="/stewardship"
        element={
          <LazyPage>
            <StewardshipPage />
          </LazyPage>
        }
      />
      <Route
        path="/newsletter"
        element={
          <LazyPage>
            <NewsletterPage />
          </LazyPage>
        }
      />
      {/* The archive moved onto /newsletter; the old URL (emails, bookmarks) keeps working. Must stay above /newsletter/:slug. */}
      <Route path="/newsletter/archive" element={<Navigate to="/newsletter" replace />} />
      <Route
        path="/newsletter/:slug"
        element={
          <LazyPage>
            <NewsletterIssuePage />
          </LazyPage>
        }
      />
      <Route
        path="/podcast"
        element={
          <LazyPage>
            <PodcastPage />
          </LazyPage>
        }
      />
      {/* Actually Uplifting's show: not prerendered, "Page not found" while the show is switched off */}
      <Route
        path="/podcast/uplifting"
        element={
          <LazyPage>
            <PodcastPage edition="uplifting" />
          </LazyPage>
        }
      />
      <Route
        path="/podcast/:id/transcript"
        element={
          <LazyPage>
            <PodcastTranscriptPage />
          </LazyPage>
        }
      />
      {/* Ongoing stories: not prerendered, "not found" while overviews are switched off (.context/overviews.md, "Public") */}
      <Route
        path="/ongoing"
        element={
          <LazyPage>
            <OverviewsIndexPage />
          </LazyPage>
        }
      />
      <Route
        path="/ongoing/:slug"
        element={
          <LazyPage>
            <OverviewPage />
          </LazyPage>
        }
      />
      {/* The glossary: not prerendered, "not found" while it is switched off or shows no entry (.context/glossary.md, "Public") */}
      <Route
        path="/glossary"
        element={
          <LazyPage>
            <GlossaryIndexPage />
          </LazyPage>
        }
      />
      <Route
        path="/glossary/:slug"
        element={
          <LazyPage>
            <GlossaryPage />
          </LazyPage>
        }
      />
      <Route
        path="/feedback"
        element={
          <LazyPage>
            <FeedbackPagePublic />
          </LazyPage>
        }
      />
      <Route
        path="/thank-you"
        element={
          <LazyPage>
            <ThankYouPage />
          </LazyPage>
        }
      />
      {/* The year in review: /year/2026 is a static page (shared/routes.json); another year is "not found" */}
      <Route
        path="/year/:year"
        element={
          <LazyPage>
            <YearInReviewPage />
          </LazyPage>
        }
      />
    </Route>

    {/* Embed page — no layout wrapper */}
    <Route
      path="/embed"
      element={
        <LazyPage>
          <EmbedPage />
        </LazyPage>
      }
    />

    {/* Developers page — standalone to avoid site theme clashing with Scalar styles */}
    <Route
      path="/developers"
      element={
        <LazyPage>
          <DevelopersPage />
        </LazyPage>
      }
    />

    {/* Admin routes — lazy-loaded with error boundary for chunk failures */}
    <Route
      path="/admin/login"
      element={
        <ChunkErrorBoundary>
          <Suspense fallback={<StandalonePageFallback />}>
            <LoginPage />
          </Suspense>
        </ChunkErrorBoundary>
      }
    />
    <Route
      path="/admin"
      element={
        <ChunkErrorBoundary>
          <Suspense fallback={<StandalonePageFallback />}>
            <AdminLayout />
          </Suspense>
        </ChunkErrorBoundary>
      }
    >
      <Route index element={<DashboardPage />} />
      <Route path="stories" element={<StoriesPage />} />
      <Route path="stories/:id" element={<StoryDetailPage />} />
      <Route path="feeds" element={<FeedsPage />} />
      <Route path="issues" element={<IssuesPage />} />
      <Route path="issues/new" element={<IssueEditPage />} />
      <Route path="issues/:id/edit" element={<IssueEditPage />} />
      <Route path="newsletters" element={<NewslettersPage />} />
      <Route path="newsletters/:id" element={<NewsletterDetailPage />} />
      <Route path="subscribers" element={<SubscribersPage />} />
      <Route path="podcasts" element={<PodcastsPage />} />
      <Route path="podcasts/:id" element={<PodcastDetailPage />} />
      <Route path="notes" element={<NotesPage />} />
      <Route path="jobs" element={<JobsPage />} />
      <Route path="clusters" element={<ClustersPage />} />
      <Route path="overviews" element={<OverviewsPage />} />
      <Route path="overviews/:id" element={<OverviewDetailPage />} />
      <Route path="glossary" element={<GlossaryAdminPage />} />
      <Route path="bluesky" element={<BlueskyPage />} />
      <Route path="mastodon" element={<MastodonPage />} />
      <Route path="users" element={<UsersPage />} />
      <Route path="feedback" element={<FeedbackPage />} />
      <Route path="notices" element={<NoticesPage />} />
      <Route path="notices/push" element={<NoticePushPage />} />
      <Route path="stats" element={<StatsPage />} />
      <Route path="spending" element={<SpendingPage />} />
      <Route path="api-usage" element={<ApiUsagePage />} />
    </Route>

    {/* Catch-all */}
    <Route element={<PublicLayout />}>
      <Route path="*" element={<NotFoundPage />} />
    </Route>
  </Route>,
)
