import type { ReactNode } from 'react'
import { Helmet } from 'react-helmet-async'
import { useSearchParams } from 'react-router-dom'
import type { ApiUsageDayRow, ApiUsageOverview } from '@shared/types'
import { Card } from '../../components/ui/Card'
import { ErrorState } from '../../components/ui/ErrorState'
import { LoadingSpinner } from '../../components/ui/LoadingSpinner'
import { PageHeader } from '../../components/ui/PageHeader'
import { useApiUsage } from '../../hooks/useApiUsage'
import { adminTitle } from '../../lib/adminTitle'

const RANGES = [7, 30, 90]
const DEFAULT_RANGE = 30

const fmt = (n: number) => n.toLocaleString('en-US')
const share = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : '--')

const TH = 'py-2 px-3 font-medium text-neutral-500 whitespace-nowrap'
const TD = 'py-2 px-3 text-right tabular-nums text-neutral-700 whitespace-nowrap'

interface Column<Row> {
  label: string
  cell: (row: Row) => ReactNode
}

/** A titled table: its first column names the row, the others are numbers. */
function UsageTable<Row>({
  title,
  columns,
  rows,
  rowKey,
  empty,
}: {
  title: string
  columns: Column<Row>[]
  rows: Row[]
  rowKey: (row: Row) => string
  empty: string
}) {
  return (
    <Card title={title}>
      {rows.length === 0 ? (
        <p className="text-sm text-neutral-500">{empty}</p>
      ) : (
        <div className="overflow-x-auto -mx-4 -my-3 max-h-[32rem] overflow-y-auto">
          <table className="min-w-full text-sm">
            <caption className="sr-only">{title}</caption>
            <thead className="sticky top-0 bg-white">
              <tr className="border-b border-neutral-200">
                {columns.map((column, i) => (
                  <th key={column.label} scope="col" className={`${TH} ${i === 0 ? 'text-left' : 'text-right'}`}>
                    {column.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(row => (
                <tr key={rowKey(row)} className="border-b border-neutral-100 last:border-0">
                  {columns.map((column, i) =>
                    i === 0 ? (
                      <th key={column.label} scope="row" className="py-2 px-3 text-left font-medium text-neutral-900">
                        {column.cell(row)}
                      </th>
                    ) : (
                      <td key={column.label} className={TD}>
                        {column.cell(row)}
                      </td>
                    ),
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  )
}

const DAY_COLUMNS: Column<ApiUsageDayRow>[] = [
  { label: 'Day (UTC)', cell: day => day.day },
  { label: 'API calls', cell: day => fmt(day.requests) },
  { label: 'Rate-limited', cell: day => fmt(day.limited) },
  { label: 'Callers', cell: day => (day.addresses > 0 ? `${fmt(day.addresses)}+` : '--') },
  {
    label: 'Busiest caller',
    cell: ({ busiest, requests }) => (busiest ? `${fmt(busiest.requests)} (${share(busiest.requests, requests)}), ${busiest.program}` : '--'),
  },
  { label: 'Widget views', cell: day => fmt(day.widgetViews) },
]

type Caller = ApiUsageOverview['callers'][number]
const callerColumns = (total: number): Column<Caller>[] => [
  { label: 'Program', cell: row => row.program },
  { label: 'Website', cell: row => (row.caller === 'direct' ? 'none' : row.caller) },
  { label: 'API calls', cell: row => fmt(row.requests) },
  { label: 'Share', cell: row => share(row.requests, total) },
  { label: 'Rate-limited', cell: row => fmt(row.limited) },
]

function Usage({ usage }: { usage: ApiUsageOverview }) {
  const total = usage.days.reduce((sum, day) => sum + day.requests, 0)
  return (
    <div className="space-y-8">
      <UsageTable title="By day" columns={DAY_COLUMNS} rows={usage.days} rowKey={day => day.day} empty="" />
      <UsageTable
        title="Who calls"
        columns={callerColumns(total)}
        rows={usage.callers}
        rowKey={row => `${row.caller} ${row.program}`}
        empty="No API calls in this time."
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <UsageTable
          title="What they call"
          columns={[
            { label: 'Address', cell: row => <code className="text-xs">{row.route}</code> },
            { label: 'API calls', cell: row => fmt(row.requests) },
          ]}
          rows={usage.routes}
          rowKey={row => row.route}
          empty="No API calls in this time."
        />
        <UsageTable
          title="Sites with the widget"
          columns={[
            { label: 'Website', cell: row => (row.site === 'direct' ? 'unknown' : row.site) },
            { label: 'Views', cell: row => fmt(row.views) },
          ]}
          rows={usage.widgetSites}
          rowKey={row => row.site}
          empty="No widget views in this time."
        />
      </div>
      <p className="text-sm text-neutral-500">
        Our own site&apos;s calls and browsers that ask not to be tracked are left out. Callers are told apart by network address, which is never stored, so
        their number and the busiest one&apos;s calls are lower bounds: a restart of the server starts both anew. A program can give any name it likes.
      </p>
    </div>
  )
}

export default function ApiUsagePage() {
  const [params, setParams] = useSearchParams()
  const asked = Number(params.get('days'))
  const days = RANGES.includes(asked) ? asked : DEFAULT_RANGE
  const query = useApiUsage(days)

  return (
    <>
      <Helmet>
        <title>{adminTitle('API usage')}</title>
      </Helmet>

      <PageHeader
        title="API usage"
        description="Calls of the public API and views of the news widget by others, up to a minute ago"
        actions={
          <div role="group" aria-label="Time range" className="flex gap-1">
            {RANGES.map(range => (
              <button
                key={range}
                type="button"
                aria-pressed={range === days}
                onClick={() => setParams(range === DEFAULT_RANGE ? {} : { days: String(range) }, { replace: true })}
                className={`rounded px-3 py-1.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${range === days ? 'bg-brand-100 font-medium text-brand-800' : 'text-neutral-600 hover:bg-neutral-100'}`}
              >
                {range} days
              </button>
            ))}
          </div>
        }
      />

      {query.isLoading && (
        <div className="flex justify-center py-8">
          <LoadingSpinner />
        </div>
      )}
      {query.error && <ErrorState message="Failed to load API usage" onRetry={() => query.refetch()} />}
      {query.data && <Usage usage={query.data} />}
    </>
  )
}
