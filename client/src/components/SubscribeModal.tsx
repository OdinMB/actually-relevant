import type { NewsletterEdition } from '@shared/types'
import ModalDialog from './ModalDialog'
import SubscribeForm from './SubscribeForm'

interface SubscribeModalProps {
  open: boolean
  onClose: () => void
  /** The edition to preselect, when the page that opened it is about one */
  edition?: NewsletterEdition
}

/** The newsletter signup dialog. */
export default function SubscribeModal({ open, onClose, edition }: SubscribeModalProps) {
  return (
    <ModalDialog open={open} onClose={onClose} title="Stay informed">
      <SubscribeForm autoFocus onSuccess={onClose} onPastIssuesClick={onClose} idPrefix="subscribe-modal" edition={edition} />
    </ModalDialog>
  )
}
