import { createContext, useContext, useState } from 'react'
import type { NewsletterEdition } from '@shared/types'
import SubscribeModal from './SubscribeModal'

/** What an opener may say about the signup: the edition its page is about, preselected in the form. */
export interface SubscribeOptions {
  edition?: NewsletterEdition
}

const SubscribeContext = createContext<{ openSubscribe: (options?: SubscribeOptions) => void }>({
  openSubscribe: () => {},
})

export const useSubscribe = () => useContext(SubscribeContext)

/**
 * The site's one signup dialog. Each open takes the opener's options afresh, so an Actually
 * Uplifting issue's opener preselects that edition and a plain open after it follows the dial again.
 */
export default function SubscribeProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false)
  const [edition, setEdition] = useState<NewsletterEdition | undefined>(undefined)

  const openSubscribe = (options?: SubscribeOptions) => {
    setEdition(options?.edition)
    setOpen(true)
  }

  return (
    <SubscribeContext.Provider value={{ openSubscribe }}>
      {children}
      <SubscribeModal open={open} onClose={() => setOpen(false)} edition={edition} />
    </SubscribeContext.Provider>
  )
}
