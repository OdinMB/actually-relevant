/**
 * The owner's per-kind push settings (`notice_push_settings`, `.context/admin-notices.md`, "Push"):
 * overrides of the catalog's defaults (`lib/noticeKinds.ts`). A kind without a row pushes by its
 * default, so a new kind needs no migration; a row for a kind no longer in the catalog is ignored.
 *
 * Three rules hold whatever is stored: no kind pushes above `MAX_PRIORITY` (4), a kind the public
 * can raise never pushes above `QUIET_PRIORITY`, so a bot can never make the phone ring, and a kind
 * above it always pushes now, never in the weekly digest. A change that breaks one is refused; a row stored before
 * the rules is read clamped.
 */
import prisma from '../lib/prisma.js'
import {
  NOTICE_KINDS,
  MAX_PRIORITY,
  NOTICE_KIND_IDS,
  PUSH_DELIVERIES,
  QUIET_PRIORITY,
  isGoodNewsKind,
  isNoticeKind,
  isPublicKind,
  kindDefault,
  maxPriorityOf,
  type NoticeKind,
  type PushDelivery,
  type PushPriority,
  type PushSetting,
} from '../lib/noticeKinds.js'
import { BadRequestError, NotFoundError } from '../utils/errors.js'
import type { NoticeSource } from './adminNotices.js'

/** One row of the settings page: the kind, what it is, how it pushes, and how loud it may. */
export interface KindPushSetting extends PushSetting {
  kind: NoticeKind
  group: NoticeSource
  label: string
  description: string
  /** The highest priority the server accepts for it: `QUIET_PRIORITY` for a kind the public can raise, else `MAX_PRIORITY`. */
  maxPriority: PushPriority
  /** Its early pings and milestones push at `QUIET_PRIORITY` whatever its priority says. */
  goodNews: boolean
  /** No override: the catalog's default. */
  isDefault: boolean
  updatedBy: { name: string } | null
  updatedAt: Date | null
}

interface OverrideRow {
  kind: string
  enabled: boolean
  priority: number
  /** null: the kind's default delivery. */
  delivery: string | null
  updatedAt: Date
  updatedBy: { name: string } | null
}

type StoredSetting = Pick<OverrideRow, 'enabled' | 'priority' | 'delivery'>

const OVERRIDE_SELECT = { kind: true, enabled: true, priority: true, delivery: true, updatedAt: true, updatedBy: { select: { name: true } } } as const

function isPushPriority(value: number): value is PushPriority {
  return Number.isInteger(value) && value >= 1 && value <= 5
}

function isPushDelivery(value: string | null): value is PushDelivery {
  return (PUSH_DELIVERIES as readonly (string | null)[]).includes(value)
}

/**
 * A stored override as a setting, under the rules: its priority capped at `maxPriorityOf` (4, or
 * `QUIET_PRIORITY` for a public kind), and anything louder than `QUIET_PRIORITY` pushed now. A priority outside 1–5 or a delivery the CHECK
 * forbids falls back to the default's.
 */
function overrideSetting(kind: NoticeKind, row: StoredSetting): PushSetting {
  const fallback = kindDefault(kind)
  const stored = isPushPriority(row.priority) ? row.priority : fallback.priority
  const max = maxPriorityOf(kind)
  const priority = stored > max ? max : stored
  const delivery = priority > QUIET_PRIORITY ? 'now' : isPushDelivery(row.delivery) ? row.delivery : fallback.delivery
  return { enabled: row.enabled, priority, delivery }
}

function merged(kind: NoticeKind, row: OverrideRow | undefined): KindPushSetting {
  const { group, label, description } = NOTICE_KINDS[kind]
  return {
    kind,
    group,
    label,
    description,
    maxPriority: maxPriorityOf(kind),
    goodNews: isGoodNewsKind(kind),
    ...(row ? overrideSetting(kind, row) : kindDefault(kind)),
    isDefault: !row,
    updatedBy: row?.updatedBy ?? null,
    updatedAt: row?.updatedAt ?? null,
  }
}

/**
 * The overrides as this process last read them, for a push the database cannot answer for in time
 * (`cachedPushSettingFor`: a settings read error, a crash past its deadline). Empty until the first
 * read, so every kind has its default; every read of the overrides replaces it, and a change made
 * here updates it.
 */
let lastRead = new Map<string, StoredSetting>()

function remember(rows: Pick<OverrideRow, 'kind' | 'enabled' | 'priority' | 'delivery'>[]): void {
  lastRead = new Map(rows.map(({ kind, enabled, priority, delivery }) => [kind, { enabled, priority, delivery }]))
}

/** Test-only: forget the overrides last read. */
export function _resetPushSettingsCache(): void {
  lastRead = new Map()
}

/**
 * How one kind pushes by the overrides this process last read, without asking the database. An
 * override changed since in another process is missed.
 */
export function cachedPushSettingFor(kind: NoticeKind): PushSetting {
  const row = lastRead.get(kind)
  return row ? overrideSetting(kind, row) : kindDefault(kind)
}

/**
 * How one kind pushes now. Reads every override (a few dozen rows at most) so the copy kept for
 * `cachedPushSettingFor` is whole. A database error is thrown, for the caller to fall back on that copy.
 */
export async function pushSettingFor(kind: NoticeKind): Promise<PushSetting> {
  remember(await prisma.noticePushSetting.findMany({ select: { kind: true, enabled: true, priority: true, delivery: true } }))
  return cachedPushSettingFor(kind)
}

/** Every catalogued kind, in catalog order, with its override or default. */
export async function listPushSettings(): Promise<KindPushSetting[]> {
  const rows: OverrideRow[] = await prisma.noticePushSetting.findMany({ select: OVERRIDE_SELECT })
  remember(rows)
  const byKind = new Map(rows.map(row => [row.kind, row]))
  return NOTICE_KIND_IDS.map(kind => merged(kind, byKind.get(kind)))
}

/** A change of one kind's push; without `delivery`, its stored delivery stays (its default on a new row). */
export interface PushSettingChange {
  enabled: boolean
  priority: PushPriority
  delivery?: PushDelivery
}

/**
 * Override one kind's push. A kind outside the catalog is a NotFoundError; a priority above
 * `MAX_PRIORITY`, one above `QUIET_PRIORITY` for a kind the public can raise, or the weekly digest for a
 * kind above it, a BadRequestError.
 */
export async function updatePushSetting(kind: string, value: PushSettingChange, userId: string): Promise<KindPushSetting> {
  if (!isNoticeKind(kind)) throw new NotFoundError('Unknown notice kind')
  const { enabled, priority, delivery } = value
  if (priority > maxPriorityOf(kind)) {
    throw new BadRequestError(
      isPublicKind(kind)
        ? `The public can raise this notice, so it pushes at priority ${QUIET_PRIORITY} at most.`
        : `Notices push at priority ${MAX_PRIORITY} at most.`,
    )
  }
  if (delivery === 'bundled' && priority > QUIET_PRIORITY) {
    throw new BadRequestError(`Only notices at priority ${QUIET_PRIORITY} or lower can go in the weekly digest.`)
  }
  const row: OverrideRow = await prisma.noticePushSetting.upsert({
    where: { kind },
    create: { kind, enabled, priority, delivery: delivery ?? null, updatedById: userId },
    update: { enabled, priority, delivery, updatedById: userId },
    select: OVERRIDE_SELECT,
  })
  lastRead.set(kind, { enabled: row.enabled, priority: row.priority, delivery: row.delivery })
  return merged(kind, row)
}
