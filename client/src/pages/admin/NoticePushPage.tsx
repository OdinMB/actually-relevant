import { Link } from 'react-router-dom'
import { Helmet } from 'react-helmet-async'
import { adminTitle } from '../../lib/adminTitle'
import { ADMIN_NOTICE_SOURCES, ApiError, type NoticePushKind, type NoticePushSettings, type PushDelivery, type PushPriority } from '../../lib/admin-api'
import { useNoticePush, useSendTestPush, useUpdateNoticeKind } from '../../hooks/useNoticePush'
import { useToast } from '../../components/ui/Toast'
import { PageHeader } from '../../components/ui/PageHeader'
import { LoadingSpinner } from '../../components/ui/LoadingSpinner'
import { ErrorState } from '../../components/ui/ErrorState'
import { Button } from '../../components/ui/Button'
import { Badge } from '../../components/ui/Badge'
import { Switch } from '../../components/ui/Switch'
import { NOTICE_SOURCE_LABELS, NoticeTime } from '../../components/admin/NoticeDisplay'

const SELECT_CLASS =
  'rounded-md border border-neutral-300 bg-white px-2 py-1 text-sm shadow-sm focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500'

const PRIORITIES: { value: PushPriority; label: string }[] = [
  { value: 1, label: '1 min' },
  { value: 2, label: '2 low' },
  { value: 3, label: '3 default' },
  { value: 4, label: '4 high' },
  { value: 5, label: '5 urgent' },
]

const DELIVERIES: { value: PushDelivery; label: string }[] = [
  { value: 'now', label: 'Now' },
  { value: 'bundled', label: 'Weekly digest' },
]

/** The highest priority the weekly digest takes: the server refuses `bundled` above it, and a priority above it for a bundled kind. */
const DIGEST_MAX_PRIORITY = 2

function toPriority(value: string): PushPriority | null {
  return PRIORITIES.find(p => String(p.value) === value)?.value ?? null
}

function toDelivery(value: string): PushDelivery | null {
  return DELIVERIES.find(d => d.value === value)?.value ?? null
}

/** Options the server would refuse are shown disabled: it stays the guard, a refused save shows the error toast. */
const priorityRefused = (item: NoticePushKind, priority: PushPriority) =>
  priority > item.maxPriority || (item.delivery === 'bundled' && priority > DIGEST_MAX_PRIORITY)

const deliveryRefused = (item: NoticePushKind, delivery: PushDelivery) => delivery === 'bundled' && item.priority > DIGEST_MAX_PRIORITY

/** Whether ntfy is set up, today's count against the cap, the last failure, and the test push. */
function PushStatus({ data }: { data: NoticePushSettings }) {
  const { toast } = useToast()
  const sendTest = useSendTestPush()

  const handleTest = () => {
    sendTest.mutate(undefined, {
      onSuccess: result => (result.ok ? toast('success', 'Test notification sent') : toast('error', `Test notification failed: ${result.reason}`)),
      onError: () => toast('error', 'Test notification failed'),
    })
  }

  return (
    <div className="mb-6 rounded-lg border border-neutral-200 bg-white px-4 py-3 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <dl className="space-y-1 text-sm">
          <div className="flex gap-2">
            <dt className="text-neutral-500">ntfy</dt>
            <dd className="text-neutral-900">{data.configured ? 'Configured' : 'Not configured: set NTFY_TOPIC and NTFY_TOKEN on the API service.'}</dd>
          </div>
          <div className="flex gap-2">
            <dt className="text-neutral-500">Today (UTC)</dt>
            <dd className="text-neutral-900">
              {data.cap.sent} of {data.cap.limit} pushes
            </dd>
          </div>
          <div className="flex gap-2">
            <dt className="text-neutral-500">Last failure</dt>
            <dd className="text-neutral-900">
              {data.lastFailure ? (
                <>
                  {data.lastFailure.reason}, <NoticeTime dateStr={data.lastFailure.at} />
                </>
              ) : (
                'None in the last 7 days'
              )}
            </dd>
          </div>
        </dl>
        <Button variant="secondary" size="sm" onClick={handleTest} loading={sendTest.isPending} disabled={!data.configured}>
          Send test notification
        </Button>
      </div>
    </div>
  )
}

/** One kind: what it is, its on/off switch, priority and delivery, saved at once. */
function KindRow({ item }: { item: NoticePushKind }) {
  const { toast } = useToast()
  const update = useUpdateNoticeKind()

  const save = (enabled: boolean, priority: PushPriority, delivery: PushDelivery) => {
    update.mutate(
      { kind: item.kind, enabled, priority, delivery },
      {
        onSuccess: () =>
          toast('success', `${item.label}: ${enabled ? `push on, priority ${priority}${delivery === 'bundled' ? ', weekly digest' : ''}` : 'push off'}`),
        onError: () => toast('error', `${item.label}: the change could not be saved`),
      },
    )
  }

  return (
    <li className="flex flex-wrap items-start gap-4 px-4 py-3">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium text-neutral-900">{item.label}</span>
          {item.isDefault && <Badge>default</Badge>}
        </div>
        <p className="mt-1 text-sm text-neutral-600">{item.description}</p>
        {item.goodNews && (
          <p className="mt-1 text-sm text-neutral-600">
            The first 10 and each milestone after them (25, 50, 100, 250, …) push at once at priority 2, whatever the priority here says. Your team&apos;s own
            addresses are not counted.
          </p>
        )}
        {!item.isDefault && item.updatedBy && item.updatedAt && (
          <p className="mt-1 text-xs text-neutral-500">
            Set by {item.updatedBy.name}, <NoticeTime dateStr={item.updatedAt} />
          </p>
        )}
      </div>
      <div className="flex items-center gap-3">
        <select
          value={item.priority}
          onChange={e => {
            const priority = toPriority(e.target.value)
            if (priority) save(item.enabled, priority, item.delivery)
          }}
          disabled={update.isPending}
          className={SELECT_CLASS}
          aria-label={`Priority for ${item.label}`}
        >
          {PRIORITIES.map(p => (
            <option key={p.value} value={p.value} disabled={priorityRefused(item, p.value)}>
              {p.label}
            </option>
          ))}
        </select>
        <select
          value={item.delivery}
          onChange={e => {
            const delivery = toDelivery(e.target.value)
            if (delivery) save(item.enabled, item.priority, delivery)
          }}
          disabled={update.isPending}
          className={SELECT_CLASS}
          aria-label={`Delivery for ${item.label}`}
        >
          {DELIVERIES.map(d => (
            <option key={d.value} value={d.value} disabled={deliveryRefused(item, d.value)}>
              {d.label}
            </option>
          ))}
        </select>
        <Switch
          on={item.enabled}
          label={`${item.enabled ? 'Turn off' : 'Turn on'} push for ${item.label}`}
          onToggle={() => save(!item.enabled, item.priority, item.delivery)}
          disabled={update.isPending}
        />
      </div>
    </li>
  )
}

/** The push settings page (admins only; .context/admin-notices.md, "Push"): which notices reach the owner's devices, and how loudly. */
export default function NoticePushPage() {
  const query = useNoticePush()
  const forbidden = query.error instanceof ApiError && query.error.status === 403
  const kinds = query.data?.kinds ?? []
  const groups = ADMIN_NOTICE_SOURCES.map(source => ({ source, items: kinds.filter(k => k.group === source) })).filter(g => g.items.length > 0)

  return (
    <>
      <Helmet>
        <title>{adminTitle('Push settings')}</title>
      </Helmet>

      <PageHeader
        title="Push settings"
        description="Which notices also reach your phone and desktop through ntfy, and how loudly. Every notice is still kept on the Notices page."
        actions={
          <Link to="/admin/notices" className="text-sm text-brand-600 hover:text-brand-700 hover:underline">
            Back to Notices
          </Link>
        }
      />

      {query.isLoading && (
        <div className="flex justify-center py-12">
          <LoadingSpinner />
        </div>
      )}
      {forbidden && <p className="text-sm text-neutral-700">Push settings are for admins only.</p>}
      {query.error && !forbidden && <ErrorState message="Failed to load push settings" onRetry={() => query.refetch()} />}
      {query.data && (
        <>
          <PushStatus data={query.data} />
          <div className="space-y-6">
            {groups.map(({ source, items }) => (
              <section key={source} aria-labelledby={`push-group-${source}`} className="overflow-hidden rounded-lg border border-neutral-200 bg-white">
                <h2 id={`push-group-${source}`} className="border-b border-neutral-200 px-4 py-3 text-sm font-semibold text-neutral-900">
                  {NOTICE_SOURCE_LABELS[source]}
                </h2>
                <ul className="divide-y divide-neutral-200">
                  {items.map(item => (
                    <KindRow key={item.kind} item={item} />
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </>
      )}
    </>
  )
}
