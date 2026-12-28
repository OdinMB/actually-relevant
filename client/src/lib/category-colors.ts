import { topicColorName, type TopicColorName } from '../siteProfile'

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

/**
 * One palette per topic color the site profile may name (shared/site-profile.json), and the brand
 * pink for everything else. The classes are written out in full so Tailwind finds them; a new color
 * needs its palette here, its pattern (category-patterns.tsx), its hex on the server
 * (server/src/lib/topicColors.ts) and its name in the server's profile schema.
 */
const PALETTES: Record<TopicColorName, CategoryColor> = {
  amber: {
    border: 'border-amber-400',
    borderThick: 'border-l-[6px] border-amber-400',
    dot: 'text-amber-500',
    bg: 'bg-amber-50',
    dotBg: 'bg-amber-400',
    hex: '#fbbf24',
    textHex: '#b45309',
    bgTint: 'bg-amber-50/60',
  },
  teal: {
    border: 'border-teal-400',
    borderThick: 'border-l-[6px] border-teal-400',
    dot: 'text-teal-500',
    bg: 'bg-teal-50',
    dotBg: 'bg-teal-400',
    hex: '#2dd4bf',
    textHex: '#0f766e',
    bgTint: 'bg-teal-50/60',
  },
  red: {
    border: 'border-red-400',
    borderThick: 'border-l-[6px] border-red-400',
    dot: 'text-red-500',
    bg: 'bg-red-50',
    dotBg: 'bg-red-400',
    hex: '#f87171',
    textHex: '#b91c1c',
    bgTint: 'bg-red-50/60',
  },
  indigo: {
    border: 'border-indigo-400',
    borderThick: 'border-l-[6px] border-indigo-400',
    dot: 'text-indigo-500',
    bg: 'bg-indigo-50',
    dotBg: 'bg-indigo-400',
    hex: '#818cf8',
    textHex: '#4338ca',
    bgTint: 'bg-indigo-50/60',
  },
}

/** General news, a sub-area without its parent, and any slug that is not a top-level topic. */
const DEFAULT_COLOR: CategoryColor = {
  border: 'border-brand-400',
  borderThick: 'border-l-[6px] border-brand-400',
  dot: 'text-brand-500',
  bg: 'bg-brand-50',
  dotBg: 'bg-brand-400',
  hex: '#f472b6',
  textHex: '#b01a6a',
  bgTint: 'bg-brand-50/60',
}

/** A top-level topic's palette, by the color the site profile gives it; the brand pink for any other slug. */
export function getCategoryColor(issueSlug: string): CategoryColor {
  const color = topicColorName(issueSlug)
  return color ? PALETTES[color] : DEFAULT_COLOR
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
