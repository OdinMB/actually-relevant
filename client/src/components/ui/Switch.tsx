/** An on/off switch that acts at once (no form to submit); `label` names what it switches. */
export function Switch({ on, label, onToggle, disabled }: { on: boolean; label: string; onToggle: () => void; disabled?: boolean }) {
  return (
    <button
      onClick={onToggle}
      disabled={disabled}
      // align-middle: on the text baseline, an inline switch sits a few pixels above the row's other content
      className={`relative inline-flex h-5 w-9 items-center rounded-full align-middle transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2 disabled:opacity-50 ${
        on ? 'bg-brand-600' : 'bg-neutral-300'
      }`}
      role="switch"
      aria-checked={on}
      aria-label={label}
    >
      <span className={`inline-block h-3.5 w-3.5 rounded-full bg-white transition-transform ${on ? 'translate-x-[18px]' : 'translate-x-1'}`} />
    </button>
  )
}
