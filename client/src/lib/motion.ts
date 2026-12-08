/**
 * How a script scrolls the page: smoothly, unless the reader's system asks for less motion
 * (`prefers-reduced-motion: reduce`, WCAG 2.3.3), then at once. The stylesheet's reduced-motion rule
 * cannot reach a `scrollTo` option, so a scripted scroll passes this rather than `'smooth'`
 * (.context/accessibility.md, "Motion").
 */
export function scrollBehavior(): ScrollBehavior {
  const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  return reduce ? 'auto' : 'smooth'
}
