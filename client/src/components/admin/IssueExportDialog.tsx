import { Description, Dialog, DialogPanel, DialogTitle } from '@headlessui/react'
import { downloadFile } from '../../lib/download'
import { Button } from '../ui/Button'
import { useToast } from '../ui/Toast'
import { buildIssueExport, buildReviewIssuesPrompt, issueExportFileName, type ExportableIssue } from './issueExport'

interface IssueExportDialogProps {
  open: boolean
  onClose: () => void
  issues: ExportableIssue[]
}

/**
 * The issue export (`issueExport.ts`): every issue's texts as JSON, to download or copy, and a
 * prompt for an AI agent with the export inside, which answers with edits to paste into the edit
 * form (`.context/admin-dashboard.md`, "Issue export").
 */
export function IssueExportDialog({ open, onClose, issues }: IssueExportDialogProps) {
  const { toast } = useToast()

  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text)
      toast('success', `${what} copied`)
    } catch {
      toast('error', 'Could not copy to the clipboard')
    }
  }

  /** Built at the moment of the action, so the export carries that time. */
  const exportJson = (now: Date) => JSON.stringify(buildIssueExport(issues, now), null, 2)

  return (
    <Dialog open={open} onClose={onClose} className="relative z-50">
      <div className="fixed inset-0 bg-black/30" aria-hidden="true" />
      <div className="fixed inset-0 flex items-center justify-center p-4">
        <DialogPanel className="mx-auto max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-lg bg-white p-6 shadow-xl">
          <DialogTitle className="text-base font-semibold text-neutral-900">Export issues</DialogTitle>
          <Description className="mt-2 text-sm text-neutral-600">
            Export all {issues.length} issues as JSON with their descriptions, rating texts and public page content, or copy a prompt for an AI agent with the
            export inside.
          </Description>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button
              variant="secondary"
              onClick={() => {
                const now = new Date()
                downloadFile(issueExportFileName(now), exportJson(now), 'application/json')
              }}
            >
              Download JSON
            </Button>
            <Button variant="secondary" onClick={() => copy(exportJson(new Date()), 'JSON')}>
              Copy JSON
            </Button>
          </div>

          <section aria-labelledby="issue-export-prompt" className="mt-6 border-t border-neutral-200 pt-4">
            <div className="flex flex-wrap items-start justify-between gap-2 rounded-md border border-neutral-200 p-3">
              <div className="min-w-0 flex-1">
                <h3 id="issue-export-prompt" className="text-sm font-medium text-neutral-800">
                  Review issues
                </h3>
                <p className="text-xs text-neutral-500">
                  Checks each issue&apos;s texts against the stories the site published and missed, and suggests edits as whole field texts to paste into the
                  issue&apos;s edit form.
                </p>
              </div>
              <Button
                variant="secondary"
                size="sm"
                aria-label="Copy prompt: Review issues"
                onClick={() => copy(buildReviewIssuesPrompt(issues, new Date()), 'Review prompt')}
              >
                Copy prompt
              </Button>
            </div>
          </section>

          <div className="mt-6 flex justify-end">
            <Button variant="secondary" onClick={onClose}>
              Close
            </Button>
          </div>
        </DialogPanel>
      </div>
    </Dialog>
  )
}
