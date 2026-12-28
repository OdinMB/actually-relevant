import { createContext, useContext, useState } from 'react'
import type { NewsletterEdition } from '@shared/types'
import SubscribeModal from './SubscribeModal'
import type { SignupSource } from '../lib/signupEvents'

/**
 * What an opener may say about the signup. `source`: the surface the dialog is opened from, counted
 * when the signup completes (lib/signupEvents; `other` when left out). `edition`: the edition its
 * page is about, preselected in the form.
 */
export interface SubscribeOptions {
  source?: SignupSource
  edition?: NewsletterEdition
}

const SubscribeContext = createContext<{ openSubscribe: (options?: SubscribeOptions) => void }>({
  openSubscribe: () => {},
})

export const useSubscribe = () => useContext(SubscribeContext)

/**
 * The site's one signup dialog. Each open takes the opener's options afresh, so an Actually
 * Uplifting issue's opener preselects that edition and a plain open after it follows the dial again,
 * and each signup is counted for the surface that opened the dialog that time.
 */
export default function SubscribeProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false)
  const [options, setOptions] = useState<SubscribeOptions>({})

  const openSubscribe = (next: SubscribeOptions = {}) => {
    setOptions(next)
    setOpen(true)
  }

  return (
    <SubscribeContext.Provider value={{ openSubscribe }}>
      {children}
      <SubscribeModal open={open} onClose={() => setOpen(false)} source={options.source ?? 'other'} edition={options.edition} />
    </SubscribeContext.Provider>
  )
}
