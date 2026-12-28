import type { NewsletterEdition } from '@shared/types'
import ModalDialog from './ModalDialog'
import SubscribeForm from './SubscribeForm'
import type { SignupSource } from '../lib/signupEvents'

interface SubscribeModalProps {
  open: boolean
  onClose: () => void
  /** The surface the dialog was opened from, counted when the signup completes. */
  source?: SignupSource
  /** The edition to preselect, when the page that opened it is about one */
  edition?: NewsletterEdition
}

/** The newsletter signup dialog. */
export default function SubscribeModal({ open, onClose, source, edition }: SubscribeModalProps) {
  return (
    <ModalDialog open={open} onClose={onClose} title="Stay informed">
      <SubscribeForm autoFocus onSuccess={onClose} onPastIssuesClick={onClose} idPrefix="subscribe-modal" source={source} edition={edition} />
    </ModalDialog>
  )
}
