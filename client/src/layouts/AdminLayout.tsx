import { useRef, useState, Suspense } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import { Dialog, DialogPanel } from '@headlessui/react'
import { useQuery } from '@tanstack/react-query'
import {
  Bars3Icon,
  XMarkIcon,
  HomeIcon,
  DocumentTextIcon,
  RssIcon,
  TagIcon,
  EnvelopeIcon,
  MicrophoneIcon,
  ClockIcon,
  UsersIcon,
  UserGroupIcon,
  ArrowRightStartOnRectangleIcon,
  Square3Stack3DIcon,
  ArrowTopRightOnSquareIcon,
  ChatBubbleLeftRightIcon,
  ChatBubbleLeftEllipsisIcon,
  GlobeAltIcon,
  BellAlertIcon,
  ChartBarIcon,
  BanknotesIcon,
  QueueListIcon,
  BookOpenIcon,
  SignalIcon,
} from '@heroicons/react/24/outline'
import { useAuth } from '../lib/auth'
import { adminApi } from '../lib/admin-api'
import { useServerTime } from '../hooks/useJobs'
import { useNoticeCount } from '../hooks/useNotices'
import { overviewsShown, useOverviewsState } from '../hooks/useOverviews'
import { useAdminScroll } from '../hooks/useAdminScroll'
import { feedbackBadge, noticeBadge, type BadgeKey, type NavBadge } from './navBadges'
import { LoadingSpinner } from '../components/ui/LoadingSpinner'
import { ToastProvider } from '../components/ui/Toast'
import { BackgroundTaskProvider } from '../hooks/useBackgroundTasks'
import { PodcastProgressProvider } from '../hooks/usePodcastProgress'
import { NewVersionBanner } from '../components/admin/NewVersionBanner'
import { RequireSession } from '../components/admin/RequireSession'

const navigation = [
  { name: 'Dashboard', href: '/admin', icon: HomeIcon, end: true },
  { name: 'Stories', href: '/admin/stories', icon: DocumentTextIcon },
  { name: 'Clusters', href: '/admin/clusters', icon: Square3Stack3DIcon },
  // Shown while the overview step is on or any overview exists (`useOverviewsState`)
  { name: 'Overviews', href: '/admin/overviews', icon: QueueListIcon, when: 'overviews' as const },
  { name: 'Glossary', href: '/admin/glossary', icon: BookOpenIcon },
  { name: 'Feeds', href: '/admin/feeds', icon: RssIcon },
  { name: 'Issues', href: '/admin/issues', icon: TagIcon },
  { name: 'Newsletters', href: '/admin/newsletters', icon: EnvelopeIcon },
  { name: 'Subscribers', href: '/admin/subscribers', icon: UserGroupIcon },
  { name: 'Podcasts', href: '/admin/podcasts', icon: MicrophoneIcon },
  { name: 'Bluesky', href: '/admin/bluesky', icon: ChatBubbleLeftRightIcon },
  { name: 'Mastodon', href: '/admin/mastodon', icon: GlobeAltIcon },
  { name: 'Feedback', href: '/admin/feedback', icon: ChatBubbleLeftEllipsisIcon, badge: 'feedback' as const },
  { name: 'Notices', href: '/admin/notices', icon: BellAlertIcon, badge: 'notices' as const },
  { name: 'Jobs', href: '/admin/jobs', icon: ClockIcon },
  { name: 'Users', href: '/admin/users', icon: UsersIcon },
  { name: 'Spending', href: '/admin/spending', icon: BanknotesIcon },
  { name: 'Stats', href: '/admin/stats', icon: ChartBarIcon },
  { name: 'API usage', href: '/admin/api-usage', icon: SignalIcon },
]

/** Nav items that show only while their feature is in use. */
type Optional = 'overviews'

export function NavItems({
  onClick,
  badgeCounts,
  shown = {},
}: {
  onClick?: () => void
  badgeCounts: Partial<Record<BadgeKey, NavBadge>>
  shown?: Partial<Record<Optional, boolean>>
}) {
  return (
    <>
      {navigation.map(item => {
        if ('when' in item && item.when && !shown[item.when]) return null
        const badge = item.badge ? badgeCounts[item.badge] : undefined
        return (
          <NavLink
            key={item.name}
            to={item.href}
            end={item.end}
            onClick={onClick}
            aria-label={badge ? `${item.name}, ${badge.description}` : undefined}
            className={({ isActive }) =>
              `flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors
              focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500
              ${isActive ? 'bg-brand-50 text-brand-700' : 'text-neutral-700 hover:bg-neutral-100 hover:text-neutral-900'}`
            }
          >
            <item.icon className="h-5 w-5 shrink-0" />
            {item.name}
            {badge && (
              <span
                aria-hidden="true"
                data-critical={badge.critical || undefined}
                className={`ml-auto inline-flex items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-bold text-white min-w-[1.25rem] ${
                  badge.critical ? 'bg-red-600' : 'bg-brand-600'
                }`}
              >
                {badge.count > 99 ? '99+' : badge.count}
              </span>
            )}
          </NavLink>
        )
      })}
    </>
  )
}

function ServerClock() {
  const serverTime = useServerTime()
  if (!serverTime) return null

  return (
    <div className="border-t border-neutral-200 px-6 py-2 text-center">
      <span className="font-mono tabular-nums text-xs text-neutral-500">{serverTime.time}</span>
      <span className="ml-1 text-[10px] text-neutral-500">{serverTime.timezone}</span>
    </div>
  )
}

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const { user, logout } = useAuth()
  const feedbackCountQuery = useQuery({
    queryKey: ['feedbackCount'],
    queryFn: () => adminApi.feedback.count(),
    refetchInterval: 60_000,
    staleTime: 30_000,
  })
  const noticeCountQuery = useNoticeCount()
  const overviews = useOverviewsState()
  const badgeCounts = {
    feedback: feedbackBadge(feedbackCountQuery.data?.unreadCount),
    notices: noticeBadge(noticeCountQuery.data),
  }

  return (
    <div className="flex min-h-full flex-col">
      <div className="px-4 py-5 border-b border-neutral-200">
        <span className="text-lg font-bold text-neutral-900">Admin</span>
      </div>
      <nav className="flex-1 space-y-1 px-3 py-4" aria-label="Admin navigation">
        <NavItems onClick={onNavigate} badgeCounts={badgeCounts} shown={{ overviews: overviewsShown(overviews.data) }} />
      </nav>
      <ServerClock />
      <div className="border-t border-neutral-200 px-3 py-3">
        <a
          href="/"
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-100 hover:text-neutral-900 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 mb-1"
        >
          <ArrowTopRightOnSquareIcon className="h-5 w-5 shrink-0" />
          View Website
          <span className="sr-only">(opens in new tab)</span>
        </a>
        {user && (
          <div className="px-3 py-2 mb-1">
            <p className="text-sm font-medium text-neutral-900 truncate">{user.name}</p>
            <p className="text-xs text-neutral-500 truncate">{user.email}</p>
          </div>
        )}
        <button
          onClick={logout}
          className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-100 hover:text-neutral-900 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
        >
          <ArrowRightStartOnRectangleIcon className="h-5 w-5 shrink-0" />
          Logout
        </button>
      </div>
    </div>
  )
}

export default function AdminLayout() {
  return (
    <RequireSession>
      <AdminShell />
    </RequireSession>
  )
}

function AdminShell() {
  const [mobileOpen, setMobileOpen] = useState(false)
  // <main> is the admin's scroll box: each page starts at the top, Back finds a page where it was
  const mainRef = useRef<HTMLElement>(null)
  useAdminScroll(mainRef)

  return (
    <ToastProvider>
      <PodcastProgressProvider>
        <BackgroundTaskProvider>
          <div className="flex h-screen bg-neutral-50">
            {/* Desktop sidebar */}
            {/* Scrolls on its own when the window is shorter than the nav, so the shell stays one screen tall;
                `relative` keeps the visually hidden link text inside that scroll box instead of lengthening the page */}
            <aside className="relative hidden lg:flex lg:w-60 lg:shrink-0 lg:flex-col lg:overflow-y-auto lg:border-r lg:border-neutral-200 lg:bg-white">
              <Sidebar />
            </aside>

            {/* Mobile sidebar */}
            <Dialog open={mobileOpen} onClose={setMobileOpen} className="relative z-40 lg:hidden">
              <div className="fixed inset-0 bg-black/30" aria-hidden="true" />
              <DialogPanel className="fixed inset-y-0 left-0 z-50 w-60 overflow-y-auto bg-white shadow-xl">
                <div className="absolute right-2 top-2">
                  <button
                    onClick={() => setMobileOpen(false)}
                    className="rounded-md p-2 text-neutral-500 hover:text-neutral-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                    aria-label="Close menu"
                  >
                    <XMarkIcon className="h-5 w-5" />
                  </button>
                </div>
                <Sidebar onNavigate={() => setMobileOpen(false)} />
              </DialogPanel>
            </Dialog>

            {/* Main content */}
            <div className="flex flex-1 flex-col overflow-hidden">
              {/* Mobile top bar: a banner landmark, so its "Admin" label sits inside one (axe "region") */}
              <header className="flex items-center border-b border-neutral-200 bg-white px-4 py-3 lg:hidden">
                <button
                  onClick={() => setMobileOpen(true)}
                  className="rounded-md p-2 text-neutral-500 hover:text-neutral-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                  aria-label="Open menu"
                >
                  <Bars3Icon className="h-5 w-5" />
                </button>
                <span className="ml-3 text-lg font-bold text-neutral-900">Admin</span>
              </header>

              <NewVersionBanner />

              {/* `relative` makes this scroll box the containing block for visually hidden (absolutely positioned)
                  text such as table captions; without it that text escapes to the document and makes the
                  window scroll past the one-screen shell into blank space */}
              <main ref={mainRef} className="relative flex-1 overflow-y-auto p-4 lg:p-6">
                <Suspense
                  fallback={
                    <div className="flex justify-center py-12">
                      <h1 className="sr-only">Loading</h1>
                      <LoadingSpinner />
                    </div>
                  }
                >
                  <Outlet />
                </Suspense>
              </main>
            </div>
          </div>
        </BackgroundTaskProvider>
      </PodcastProgressProvider>
    </ToastProvider>
  )
}
