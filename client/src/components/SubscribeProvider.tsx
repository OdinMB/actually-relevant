import { createContext, useContext, useState } from 'react'
import SubscribeModal from './SubscribeModal'
import type { SignupSource } from '../lib/signupEvents'

/** `source`: the surface the dialog is opened from, counted when the signup completes (lib/signupEvents). */
const SubscribeContext = createContext<{ openSubscribe: (source?: SignupSource) => void }>({
  openSubscribe: () => {},
})

export const useSubscribe = () => useContext(SubscribeContext)

export default function SubscribeProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false)
  const [source, setSource] = useState<SignupSource>('other')

  const openSubscribe = (from: SignupSource = 'other') => {
    setSource(from)
    setOpen(true)
  }

  return (
    <SubscribeContext.Provider value={{ openSubscribe }}>
      {children}
      <SubscribeModal open={open} onClose={() => setOpen(false)} source={source} />
    </SubscribeContext.Provider>
  )
}
