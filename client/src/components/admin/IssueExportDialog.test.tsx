import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { ToastProvider } from '../ui/Toast'
import { IssueExportDialog } from './IssueExportDialog'
import type { ExportableIssue } from './issueExport'

const mockDownload = vi.hoisted(() => ({ downloadFile: vi.fn() }))
vi.mock('../../lib/download', () => mockDownload)

const issue: ExportableIssue = {
  id: 'i-planet',
  name: 'Planet & Climate',
  slug: 'planet-climate',
  parentId: null,
  description: 'Climate.',
  promptFactors: 'Factors',
  promptAntifactors: '',
  promptRatings: '',
  minPreRating: null,
  intro: '',
  evaluationIntro: '',
  evaluationCriteria: [],
  makeADifference: [],
  publishedStoryCount: 3,
  sourceNames: ['Grist'],
}

function stubClipboard() {
  const writeText = vi.fn((_text: string) => Promise.resolve())
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
  return writeText
}

function renderDialog() {
  return render(
    <ToastProvider>
      <IssueExportDialog open onClose={() => {}} issues={[issue]} />
    </ToastProvider>,
  )
}

describe('IssueExportDialog', () => {
  beforeEach(() => {
    mockDownload.downloadFile.mockReset()
  })

  it('downloads the export as a dated JSON file', () => {
    renderDialog()
    fireEvent.click(screen.getByRole('button', { name: 'Download JSON' }))
    expect(mockDownload.downloadFile).toHaveBeenCalledTimes(1)
    const [name, text, type] = mockDownload.downloadFile.mock.calls[0] as [string, string, string]
    expect(name).toMatch(/^issues-\d{4}-\d{2}-\d{2}\.json$/)
    expect(type).toBe('application/json')
    expect((JSON.parse(text) as { issues: { slug: string }[] }).issues.map(i => i.slug)).toEqual(['planet-climate'])
  })

  it('copies the JSON and the review prompt', async () => {
    const writeText = stubClipboard()
    renderDialog()

    fireEvent.click(screen.getByRole('button', { name: 'Copy JSON' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1))
    expect(JSON.parse(writeText.mock.calls[0]![0])).toHaveProperty('issues')

    fireEvent.click(screen.getByRole('button', { name: 'Copy prompt: Review issues' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(2))
    expect(writeText.mock.calls[1]![0]).toContain('You are reviewing the issues of Actually Relevant')
    expect(await screen.findByText('Review prompt copied')).toBeInTheDocument()
  })

  it('says so when the clipboard refuses', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('denied')) }, configurable: true })
    renderDialog()
    fireEvent.click(screen.getByRole('button', { name: 'Copy JSON' }))
    expect(await screen.findByText('Could not copy to the clipboard')).toBeInTheDocument()
  })
})
