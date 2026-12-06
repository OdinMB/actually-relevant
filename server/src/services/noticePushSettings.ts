/**
 * The owner's per-kind push settings (`notice_push_settings`, `.context/admin-notices.md`, "Push"):
 * overrides of the catalog's defaults (`lib/noticeKinds.ts`). A kind without a row pushes by its
 * default, so a new kind needs no migration; a row for a kind no longer in the catalog is ignored.
 */
import prisma from '../lib/prisma.js'
import { NOTICE_KINDS, NOTICE_KIND_IDS, isNoticeKind, kindDefault, type NoticeKind, type PushPriority, type PushSetting } from '../lib/noticeKinds.js'
import { NotFoundError } from '../utils/errors.js'
import type { NoticeSeverity, NoticeSource } from './adminNotices.js'

/** One row of the settings page: the kind, what it is, and how it pushes. */
export interface KindPushSetting extends PushSetting {
  kind: NoticeKind
  group: NoticeSource
  label: string
  description: string
  severity: NoticeSeverity
  /** No override: the catalog's default. */
  isDefault: boolean
  updatedBy: { name: string } | null
  updatedAt: Date | null
}

interface OverrideRow {
  kind: string
  enabled: boolean
  priority: number
  updatedAt: Date
  updatedBy: { name: string } | null
}

const OVERRIDE_SELECT = { kind: true, enabled: true, priority: true, updatedAt: true, updatedBy: { select: { name: true } } } as const

function isPushPriority(value: number): value is PushPriority {
  return Number.isInteger(value) && value >= 1 && value <= 5
}

/** A stored override as a setting; a priority outside 1–5 (the CHECK forbids it) falls back to the default's. */
function overrideSetting(kind: NoticeKind, row: Pick<OverrideRow, 'enabled' | 'priority'>): PushSetting {
  return { enabled: row.enabled, priority: isPushPriority(row.priority) ? row.priority : kindDefault(kind).priority }
}

function merged(kind: NoticeKind, row: OverrideRow | undefined): KindPushSetting {
  const { group, label, description, severity } = NOTICE_KINDS[kind]
  return {
    kind,
    group,
    label,
    description,
    severity,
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
let lastRead = new Map<string, Pick<OverrideRow, 'enabled' | 'priority'>>()

function remember(rows: Pick<OverrideRow, 'kind' | 'enabled' | 'priority'>[]): void {
  lastRead = new Map(rows.map(({ kind, enabled, priority }) => [kind, { enabled, priority }]))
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
  remember(await prisma.noticePushSetting.findMany({ select: { kind: true, enabled: true, priority: true } }))
  return cachedPushSettingFor(kind)
}

/** Every catalogued kind, in catalog order, with its override or default. */
export async function listPushSettings(): Promise<KindPushSetting[]> {
  const rows: OverrideRow[] = await prisma.noticePushSetting.findMany({ select: OVERRIDE_SELECT })
  remember(rows)
  const byKind = new Map(rows.map(row => [row.kind, row]))
  return NOTICE_KIND_IDS.map(kind => merged(kind, byKind.get(kind)))
}

/** Override one kind's push; a kind outside the catalog is a NotFoundError. */
export async function updatePushSetting(kind: string, value: PushSetting, userId: string): Promise<KindPushSetting> {
  if (!isNoticeKind(kind)) throw new NotFoundError('Unknown notice kind')
  const { enabled, priority } = value
  const row: OverrideRow = await prisma.noticePushSetting.upsert({
    where: { kind },
    create: { kind, enabled, priority, updatedById: userId },
    update: { enabled, priority, updatedById: userId },
    select: OVERRIDE_SELECT,
  })
  lastRead.set(kind, { enabled: row.enabled, priority: row.priority })
  return merged(kind, row)
}
