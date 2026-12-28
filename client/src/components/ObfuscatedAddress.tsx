import { useEffect, useRef } from 'react'

/**
 * Renders a postal address that is assembled client-side to deter naive bots: a person's name and
 * address lines from the site profile's operator (`ImprintPage`). Pre-hydration HTML shows a generic
 * placeholder; after hydration the real address is inserted via DOM manipulation.
 */
export default function ObfuscatedAddress({ lines, className }: { lines: string[]; className?: string }) {
  const ref = useRef<HTMLElement>(null)

  useEffect(() => {
    if (!ref.current) return
    ref.current.innerHTML = ''
    lines.forEach((line, i) => {
      if (i > 0) ref.current?.append(document.createElement('br'))
      ref.current?.append(line)
    })
  }, [lines])

  return (
    <address ref={ref} className={className}>
      [address available with JavaScript enabled]
    </address>
  )
}
