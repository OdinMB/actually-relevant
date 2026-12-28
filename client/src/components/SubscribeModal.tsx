import ModalDialog from './ModalDialog'
import SubscribeForm from './SubscribeForm'
import type { SignupSource } from '../lib/signupEvents'

interface SubscribeModalProps {
  open: boolean
  onClose: () => void
  /** The surface the dialog was opened from, counted when the signup completes. */
  source?: SignupSource
}

/** The newsletter signup dialog. */
export default function SubscribeModal({ open, onClose, source }: SubscribeModalProps) {
  return (
    <ModalDialog open={open} onClose={onClose} title="Stay informed">
      <SubscribeForm autoFocus onSuccess={onClose} onPastIssuesClick={onClose} idPrefix="subscribe-modal" source={source} />
    </ModalDialog>
  )
}
