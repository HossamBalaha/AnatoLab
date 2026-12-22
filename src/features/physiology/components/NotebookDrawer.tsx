import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, Download, FileArchive, FileJson, NotebookPen, Printer, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { fmtTime, notebookToMarkdown, useNotebookStore, NOTEBOOK_CAP, type NoteEntry } from '@/stores/notebook'
import { exportNotebookFhir } from '@/lib/fhirExport'
import { exportNotebookVault } from '@/lib/markdownExport'
import type { PhysiologyFile } from '@/types/content'
import { cn } from '@/lib/utils'

const KIND_STYLE: Record<NoteEntry['kind'], string> = {
  scenario: 'bg-primary-soft text-primary',
  params: 'bg-surface-2 text-ink-soft',
  measurement: 'bg-amber-soft text-amber',
  prediction: 'bg-accent-soft text-accent',
  selfcheck: 'bg-primary-soft text-primary',
  complete: 'bg-primary text-primary-ink',
  // the saved student clone (LAB-CLONE) — the same accent wash predictions wear
  'lab-clone': 'bg-accent-soft text-accent',
}

const EMPTY_ENTRIES: NoteEntry[] = []

/**
 * NotebookPanel — the take-home record of a lab session: every armed
 * scenario, logged reading, prediction verdict and self-check answer, in
 * chronological order. Exports as a Markdown lab report (and offers
 * print-to-PDF via the browser dialog). Renders as the Reference view's
 * third tab panel — the tab bar owns its visibility, so the old floating
 * toggle button is gone.
 */
export function NotebookPanel({ file }: { file: PhysiologyFile }) {
  const { t } = useTranslation()
  // two-step erase (SET-11): the first click arms, the second within the
  // timeout window erases — one click can never wipe the whole notebook.
  const [confirmClear, setConfirmClear] = useState(false)
  const book = useNotebookStore((s) => s.books[file.topic])
  const entries = book ?? EMPTY_ENTRIES
  const clear = useNotebookStore((s) => s.clear)

  // the cap banner shows from 90% of the cap (SET-12) — auto-logging pauses
  // (oldest entries kept, not trimmed) once the notebook is full
  const nearCap = entries.length >= Math.floor(NOTEBOOK_CAP * 0.9)

  const exportMd = () => {
    const md = notebookToMarkdown(file.topic, file.title.en, entries)
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `anatolab-report-${file.topic}.md`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  /** EXPORT-FHIR — the session as a FHIR R4 bundle: every logged reading
   *  becomes an Observation (parsed value + unit), every completion a
   *  DiagnosticReport. An honest toast when nothing exportable was logged. */
  const exportFhir = () => {
    try {
      const count = exportNotebookFhir(file.topic, file.title.en, entries)
      if (count === 0) toast.info(t('export.fhirNoResources'))
      else toast.success(t('export.fhirDone', { count }))
    } catch {
      toast.error(t('export.failed'))
    }
  }

  /** EXPORT-VAULT — the session as a scoped Obsidian-style folder: the lab
   *  report plus a README inside one ZIP, hot-linked images included. */
  const exportVault = () => {
    try {
      const count = exportNotebookVault(file.topic, file.title.en, entries)
      toast.success(t('export.vaultDone', { count }))
    } catch {
      toast.error(t('export.failed'))
    }
  }

  const printReport = () => {
    // Build a printable window with just the report, then open the print
    // dialog — the user chooses "Save as PDF" as the destination.
    const md = notebookToMarkdown(file.topic, file.title.en, entries)
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>AnatoLab — ${file.title.en}</title>
<style>body{font-family:Georgia,serif;max-width:46rem;margin:2rem auto;padding:0 1.5rem;line-height:1.6;color:#20261f}
h1{font-size:1.6rem}h2{font-size:1.15rem;border-bottom:1px solid #ddd;padding-bottom:.3rem}
li{margin:.35rem 0}code{background:#f3f1ea;padding:.1rem .3rem;border-radius:4px}
@media print{body{margin:1rem}}</style></head><body>${mdToHtml(md)}</body></html>`
    const w = window.open('', '_blank')
    if (!w) return
    w.document.write(html)
    w.document.close()
    w.focus()
    window.setTimeout(() => w.print(), 350)
  }

  return (
    <div className="al-lab-card grid gap-2.5 rounded-2xl p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-[0.8125rem] font-bold uppercase tracking-wider text-ink-faint">
          <NotebookPen className="size-4 text-primary" />
          {t('physio.notebookTitle', { lab: file.title.en })}
        </h3>
        <div className="flex items-center gap-1.5">
          <Tooltip>
            <TooltipTrigger asChild>
              <span className="cursor-help rounded-full bg-surface-2 px-2 py-0.5 font-mono text-[0.6875rem] font-bold text-ink-faint">
                {entries.length} / {NOTEBOOK_CAP}
              </span>
            </TooltipTrigger>
            <TooltipContent>{t('physio.notebookCapHint', { count: NOTEBOOK_CAP })}</TooltipContent>
          </Tooltip>
          {entries.length > 0 && (
            <>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button variant="soft" size="sm" onClick={exportMd}>
                    <Download className="size-3.5" />
                    Markdown
                  </Button>
                </TooltipTrigger>
                <TooltipContent>{t('physio.notebookExportHint')}</TooltipContent>
              </Tooltip>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button variant="soft" size="sm" onClick={exportFhir}>
                    <FileJson className="size-3.5" />
                    {t('export.fhir')}
                  </Button>
                </TooltipTrigger>
                <TooltipContent>{t('export.fhirHint')}</TooltipContent>
              </Tooltip>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button variant="soft" size="sm" onClick={exportVault}>
                    <FileArchive className="size-3.5" />
                    {t('export.vault')}
                  </Button>
                </TooltipTrigger>
                <TooltipContent>{t('export.vaultHint')}</TooltipContent>
              </Tooltip>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button variant="soft" size="sm" onClick={printReport}>
                    <Printer className="size-3.5" />
                    PDF
                  </Button>
                </TooltipTrigger>
                <TooltipContent>{t('physio.notebookPrintHint')}</TooltipContent>
              </Tooltip>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="sm"
                    className={cn(
                      "gap-1.5",
                      confirmClear && "border border-danger/40 bg-danger/10 text-danger hover:text-danger",
                    )}
                    onBlur={() => {
                      // clicking away disarms the armed erase (SET-11)
                      setConfirmClear(false)
                    }}
                    onClick={() => {
                      // two-step confirm — erasing the session record is deliberate
                      if (!confirmClear) {
                        setConfirmClear(true)
                        window.setTimeout(() => setConfirmClear(false), 4000)
                        return
                      }
                      clear(file.topic)
                      setConfirmClear(false)
                    }}
                    aria-label={confirmClear ? t('physio.notebookClearConfirm') : t('physio.notebookClear')}
                  >
                    <Trash2 className="size-3.5" />
                    {confirmClear && t('physio.notebookClearConfirm')}
                  </Button>
                </TooltipTrigger>
                <TooltipContent>{t('physio.notebookClear')}</TooltipContent>
              </Tooltip>
            </>
          )}
        </div>
      </div>

      {entries.length === 0 ? (
        <p className="py-4 text-center text-[0.8125rem] leading-relaxed text-ink-faint">
          {t('physio.notebookEmpty')}
        </p>
      ) : (
        <ol className="al-scroll-soft grid max-h-[420px] gap-1.5 overflow-y-auto pr-1">
          {entries.map((e) => (
            <li
              key={e.id}
              className="grid gap-0.5 rounded-xl border border-line bg-surface-2/40 px-3 py-1.5"
            >
              <p className="flex items-center gap-2">
                <span
                  className={cn(
                    'rounded-full px-1.5 py-0.5 text-[0.6875rem] font-black uppercase tracking-wide',
                    KIND_STYLE[e.kind],
                  )}
                >
                  {t(`notebook.kind.${e.kind}`)}
                </span>
                <span className="min-w-0 flex-1 truncate text-[0.8125rem] font-bold text-ink">{e.label}</span>
                <span className="shrink-0 font-mono text-[0.6875rem] font-bold text-ink-faint">
                  {fmtTime(e.at)}
                </span>
              </p>
              {e.detail && (
                <p className="pl-1 text-[0.75rem] leading-relaxed text-ink-soft">{e.detail}</p>
              )}
            </li>
          ))}
        </ol>
      )}
      {/* near-cap warning (SET-12) — the store pauses auto-logging at the
          cap instead of trimming, so the user must export or clear */}
      {nearCap && (
        <p
          role="status"
          className="flex items-start gap-2 rounded-xl border border-amber/50 bg-amber-soft px-3 py-2 text-[0.6875rem] font-semibold leading-relaxed text-amber"
        >
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          {t('physio.notebookCapWarning', { count: NOTEBOOK_CAP })}
        </p>
      )}
      <p className="text-[0.6875rem] leading-relaxed text-ink-faint">
        {t('physio.notebookNote')}
      </p>
    </div>
  )
}

/** Tiny Markdown-to-HTML for the printable report (headings, bold, lists). */
function mdToHtml(md: string): string {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  const lines = esc(md).split('\n')
  const out: string[] = []
  let inList = false
  const closeList = () => {
    if (inList) {
      out.push('</ul>')
      inList = false
    }
  }
  for (const line of lines) {
    if (line.startsWith('# ')) {
      closeList()
      out.push(`<h1>${line.slice(2)}</h1>`)
    } else if (line.startsWith('## ')) {
      closeList()
      out.push(`<h2>${line.slice(3)}</h2>`)
    } else if (line.startsWith('---')) {
      closeList()
      out.push('<hr>')
    } else if (line.startsWith('- ')) {
      if (!inList) {
        out.push('<ul>')
        inList = true
      }
      out.push(`<li>${inline(line.slice(2))}</li>`)
    } else if (line.trim() === '') {
      closeList()
    } else {
      closeList()
      out.push(`<p>${inline(line)}</p>`)
    }
  }
  closeList()
  return out.join('\n')
}

function inline(s: string): string {
  return s
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/_([^_]+)_/g, '<em>$1</em>')
}
