import { TEXT_LINK } from '../lib/control-classes'
import { useCopyWithStatus } from '../hooks/useCopyWithStatus'

const COPY_PAGE_LINK = { copied: 'Copied', failed: 'Could not copy. Please copy the address from your browser.', copiedVisibleMs: 2000 }

/**
 * An ask to pass a page on ("Know someone who'd like this issue?"), with a button inside the sentence
 * that copies the page's canonical address, and a status region beside it that is always on the page,
 * so the result is announced. The same address for every reader, with nothing added to it. Unlike
 * `ShareButtons`, it prefills nothing, so it carries no AI wording (`.context/public-website.md`,
 * "Cross-links"). `subject` names the page: "this issue".
 */
export default function PassItOn({ url, subject, className = '' }: { url: string; subject: string; className?: string }) {
  const { message, copy } = useCopyWithStatus(COPY_PAGE_LINK)
  return (
    <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-sm ${className}`}>
      <p className="text-neutral-600">
        Know someone who&apos;d like {subject}?{' '}
        <button type="button" onClick={() => void copy(url)} className={`inline-flex min-h-6 items-center ${TEXT_LINK}`}>
          Copy link
        </button>{' '}
        and send it to them.
      </p>
      <span role="status" className="font-medium text-neutral-800">
        {message}
      </span>
    </div>
  )
}
