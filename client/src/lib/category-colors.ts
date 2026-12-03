/**
 * Maps issue slugs to subtle accent colors for visual differentiation.
 * Used as thin borders, dots, and small accents — not backgrounds.
 */

export interface CategoryColor {
  /** Tailwind border class, e.g. "border-amber-500" */
  border: string
  /** Thick left border for horizontal cards */
  borderThick: string
  /** Tailwind text class for dot/accent, e.g. "text-amber-500" */
  dot: string
  /** Tailwind bg class for light accent, e.g. "bg-amber-50" */
  bg: string
  /** Tailwind bg class for the dot itself */
  dotBg: string
  /** Raw hex color for inline styles (CSS variables, hover effects) */
  hex: string
  /** The hue's 700 shade, for text in it on white: 4.5:1 or more, where `hex` is 1.7:1 to 3:1 (the active issue tab) */
  textHex: string
  /** Light tinted background for featured cards, e.g. "bg-amber-50/60" */
  bgTint: string
}

const CATEGORY_COLORS: Record<string, CategoryColor> = {
  'human-development': {
    border: 'border-amber-400',
    borderThick: 'border-l-[6px] border-amber-400',
    dot: 'text-amber-500',
    bg: 'bg-amber-50',
    dotBg: 'bg-amber-400',
    hex: '#fbbf24',
    textHex: '#b45309',
    bgTint: 'bg-amber-50/60',
  },
  'planet-climate': {
    border: 'border-teal-400',
    borderThick: 'border-l-[6px] border-teal-400',
    dot: 'text-teal-500',
    bg: 'bg-teal-50',
    dotBg: 'bg-teal-400',
    hex: '#2dd4bf',
    textHex: '#0f766e',
    bgTint: 'bg-teal-50/60',
  },
  'existential-threats': {
    border: 'border-red-400',
    borderThick: 'border-l-[6px] border-red-400',
    dot: 'text-red-500',
    bg: 'bg-red-50',
    dotBg: 'bg-red-400',
    hex: '#f87171',
    textHex: '#b91c1c',
    bgTint: 'bg-red-50/60',
  },
  'science-technology': {
    border: 'border-indigo-400',
    borderThick: 'border-l-[6px] border-indigo-400',
    dot: 'text-indigo-500',
    bg: 'bg-indigo-50',
    dotBg: 'bg-indigo-400',
    hex: '#818cf8',
    textHex: '#4338ca',
    bgTint: 'bg-indigo-50/60',
  },
  'general-news': {
    border: 'border-brand-400',
    borderThick: 'border-l-[6px] border-brand-400',
    dot: 'text-brand-500',
    bg: 'bg-brand-50',
    dotBg: 'bg-brand-400',
    hex: '#f472b6',
    textHex: '#b01a6a',
    bgTint: 'bg-brand-50/60',
  },
}

const DEFAULT_COLOR: CategoryColor = CATEGORY_COLORS['general-news']!

export function getCategoryColor(issueSlug: string): CategoryColor {
  return CATEGORY_COLORS[issueSlug] ?? DEFAULT_COLOR
}

/** An issue as a story names it: its slug and, for a sub-area, its parent. */
type SectionIssue = { slug: string; parent?: { slug: string } | null } | null | undefined

/**
 * The homepage section an issue belongs to, whose color and pattern it shows: its parent's slug for a
 * sub-area (Existential Threats' "Artificial Intelligence" is red, not the general pink), its own for a
 * top-level issue, `general-news` without one.
 */
export function sectionSlugOf(issue: SectionIssue): string {
  return issue?.parent?.slug ?? issue?.slug ?? 'general-news'
}

/** The color of the section an issue belongs to (`sectionSlugOf`). */
export function sectionColor(issue: SectionIssue): CategoryColor {
  return getCategoryColor(sectionSlugOf(issue))
}

/** Convert a hex color like '#fbbf24' to 'rgba(251,191,36,alpha)' */
export function hexToRgba(hex: string, alpha: number): string {
  const r = parseInt(hex.slice(1, 3), 16)
  const g = parseInt(hex.slice(3, 5), 16)
  const b = parseInt(hex.slice(5, 7), 16)
  return `rgba(${r},${g},${b},${alpha})`
}

/**
 * Shift a hex color's lightness by mixing it toward white (positive)
 * or black (negative). Amount is 0–1.
 */
export function shiftHex(hex: string, amount: number): string {
  const r = parseInt(hex.slice(1, 3), 16)
  const g = parseInt(hex.slice(3, 5), 16)
  const b = parseInt(hex.slice(5, 7), 16)
  const target = amount > 0 ? 255 : 0
  const t = Math.abs(amount)
  const mix = (c: number) => Math.round(c + (target - c) * t)
  return `#${[mix(r), mix(g), mix(b)].map(c => c.toString(16).padStart(2, '0')).join('')}`
}
