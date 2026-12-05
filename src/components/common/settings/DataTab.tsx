import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AlertTriangle, Boxes, Check, Database, Download, FileClock, Images, Loader2, MonitorDown, RotateCcw, Stethoscope, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Tip } from '@/components/ui/tooltip'
import { Separator } from '@/components/ui/separator'
import {
  exportLocalData, formatQuota, importLocalData, lastExportDate, localDataHealth,
  resetAllLocalData, storageQuotaMb,
} from '@/lib/localData'
import { clearErrorLog, downloadErrorLog, errorLogCount } from '@/lib/errorLog'
import {
  clearPlateCache,
  downloadPlates,
  plateCacheStats,
  plateCacheSupported,
} from '@/lib/plateCache'
import {
  cachedPack,
  clearSystemPackCache,
  downloadSystemPacks,
  systemPackSupported,
} from '@/lib/systemPackCache'
import { readProgressSnapshots, restoreProgressSnapshot } from '@/stores/progress'
import { downloadTextFile, exportAllSrsDecks } from '@/lib/srsExport'
import { exportAllSrsDecksApkg, apkgExportSupported } from '@/lib/apkgExport'
import { SYSTEMS, type SystemId } from '@/lib/utils'
import { cn } from '@/lib/utils'

/** localStorage key that remembers when the user last exported a backup. */
export { LAST_EXPORT_KEY } from '@/lib/localData'

/** Capture the browser's install prompt so our button can trigger it. */
function useInstallPrompt() {
  const [deferred, setDeferred] = useState<Event | null>(null)
  const [installed, setInstalled] = useState(false)
  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault()
      setDeferred(e)
    }
    const onInstalled = () => {
      setInstalled(true)
      setDeferred(null)
    }
    window.addEventListener('beforeinstallprompt', onPrompt)
    window.addEventListener('appinstalled', onInstalled)
    if (window.matchMedia('(display-mode: standalone)').matches) setInstalled(true)
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])
  const install = async () => {
    const ev = deferred as (Event & { prompt?: () => Promise<void> }) | null
    if (ev?.prompt) {
      await ev.prompt()
      setDeferred(null)
      return true
    }
    return false
  }
  return { canInstall: !!deferred, installed, install }
}

/**
 * DataTab — local-data management: how much storage the app uses (with the
 * browser quota and a backup hint), export / import / reset, and the
 * install-as-an-app shortcut. Nothing ever leaves the device.
 */
export function DataTab() {
  const { t } = useTranslation()
  const fileIn = useRef<HTMLInputElement>(null)
  const { canInstall, installed, install } = useInstallPrompt()
  const [quotaMb, setQuotaMb] = useState<number>(5)
  const [health, setHealth] = useState<{ kb: number } | null>(null)
  const [lastExport, setLastExport] = useState<string | null>(null)
  const [confirmReset, setConfirmReset] = useState(false)
  const [errors, setErrors] = useState(0)
  const [snapshots, setSnapshots] = useState<{ date: string }[]>([])
  // SR-DECKS-SETTINGS: the whole-library deck exports live HERE now — they
  // are general data-management actions, not a daily-progress concern (the
  // user asked for exactly this move from the progress page)
  const [exportingDecks, setExportingDecks] = useState(false)
  const [exportingApkg, setExportingApkg] = useState(false)
  // the offline plate cache (PLATE-CACHE-01): the opt-in sweep state — the
  // cached/total readout, the live progress and the running flag
  const [plates, setPlates] = useState<{ cached: number; total: number }>({ cached: 0, total: 0 })
  const [plateProgress, setPlateProgress] = useState<number | null>(null)
  // the offline system packs (SYS-PACK-01): per-system cached flags, the
  // running sweep ('all' or one system id), its live file progress and the
  // per-file failure list from the last sweep
  const [packsCached, setPacksCached] = useState<Record<SystemId, boolean>>({} as Record<SystemId, boolean>)
  const [packBusy, setPackBusy] = useState<'all' | SystemId | null>(null)
  const [packProgress, setPackProgress] = useState<{ done: number; total: number } | null>(null)
  const [packFailed, setPackFailed] = useState<string[]>([])

  const installApp = async () => {
    const ok = await install()
    if (!ok) {
      // Firefox / iOS Safari: no programmatic prompt — explain the way
      const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent)
      toast.info(isIos ? t('settings.install.iosHint') : t('settings.install.manualHint'))
    }
  }

  // data health — how much local storage is the app using?
  useEffect(() => {
    setHealth(localDataHealth())
    setLastExport(lastExportDate())
    void storageQuotaMb().then(setQuotaMb)
    setErrors(errorLogCount())
    setSnapshots(readProgressSnapshots().map((s) => ({ date: s.date })))
    void plateCacheStats().then(setPlates)
    // SYS-PACK-01: seed the per-system cached badges from the Cache API
    void Promise.all(SYSTEMS.map(async (s) => [s, await cachedPack(s)] as const)).then((rows) => {
      const next = {} as Record<SystemId, boolean>
      for (const [s, ok] of rows) next[s] = ok
      setPacksCached(next)
    })
  }, [])

  const exportData = () => {
    setLastExport(exportLocalData())
    toast.success(t('settings.data.exported'))
  }

  /** SR-DECKS-SETTINGS — the whole-library CSV: every system's three SM-2
   *  decks (structure + fact + lab cards, live SM-2 state included) rendered
   *  as one Anki-importable CSV and downloaded locally. */
  const exportDecksCsv = async () => {
    setExportingDecks(true)
    try {
      const { csv, count } = await exportAllSrsDecks()
      const stamp = new Date().toISOString().slice(0, 10)
      downloadTextFile(`anatolab-srs-all-${stamp}.csv`, csv)
      toast.success(t('progress.exportAllDone', { count }))
    } catch {
      toast.error(t('common.loadSlow'))
    } finally {
      setExportingDecks(false)
    }
  }

  /** SR-DECKS-SETTINGS — the REAL Anki binary: the same whole-library decks
   *  as a genuine .apkg (SQLite collection + ZIP, sql.js loaded at runtime
   *  from its official CDN). A CDN failure falls back to the CSV path with
   *  an honest note — never a silent failure. */
  const exportDecksApkg = async () => {
    setExportingApkg(true)
    try {
      const { count } = await exportAllSrsDecksApkg()
      if (count === 0) {
        toast.info(t('progress.exportAllEmpty'))
        return
      }
      toast.success(t('progress.exportApkgDone', { count }))
    } catch {
      toast.error(t('progress.exportApkgFallback'))
      await exportDecksCsv()
    } finally {
      setExportingApkg(false)
    }
  }

  /** the opt-in plate sweep — downloads every hot-linked plate (figures,
   *  diagrams, histology slides) into this device's Cache API storage so the
   *  study plates keep working offline. Nothing ships in the repo: the
   *  cache is the student's own copy, made explicitly. */
  const downloadOfflinePlates = async () => {
    if (!plateCacheSupported()) {
      toast.error(t('settings.data.platesUnsupported'))
      return
    }
    setPlateProgress(0)
    try {
      const res = await downloadPlates((done, total) => {
        setPlateProgress(Math.round((done / Math.max(1, total)) * 100))
      })
      if (res.failed > 0) {
        toast.info(t('settings.data.platesPartial', { ok: res.ok, failed: res.failed }))
      } else {
        toast.success(t('settings.data.platesDone', { count: res.ok }))
      }
    } catch {
      toast.error(t('settings.data.platesFailed'))
    } finally {
      setPlateProgress(null)
      void plateCacheStats().then(setPlates)
    }
  }

  const importData = (file: File) => {
    importLocalData(file)
      .then(() => toast.success(t('settings.data.imported')))
      .catch(() => toast.error(t('settings.data.importFailed')))
  }

  /** SYS-PACK-01 — refresh the per-system cached badges after a sweep. */
  const refreshPackBadges = async () => {
    const next = {} as Record<SystemId, boolean>
    await Promise.all(SYSTEMS.map(async (s) => { next[s] = await cachedPack(s) }))
    setPacksCached(next)
  }

  /** SYS-PACK-01 — the per-system / all-systems pack sweep: caches the GLB,
   *  the anatomy bundle and the quiz bank of each requested system into the
   *  Cache API. Failures degrade to a per-file warning list — never a dead
   *  spinner — and the badges refresh from the cache afterwards. */
  const downloadPacks = async (systems: readonly SystemId[], label: 'all' | SystemId) => {
    if (!systemPackSupported()) {
      toast.error(t('settings.data.packsUnsupported'))
      return
    }
    setPackBusy(label)
    setPackProgress({ done: 0, total: systems.length * 3 })
    setPackFailed([])
    try {
      const res = await downloadSystemPacks(systems, (done, total) => {
        setPackProgress({ done, total })
      })
      if (res.failed > 0) {
        setPackFailed(res.failedFiles)
        toast.info(t('settings.data.packsPartial', { ok: res.ok, failed: res.failed }))
      } else {
        toast.success(t('settings.data.packsDone', { count: res.ok, total: res.total }))
      }
    } catch {
      toast.error(t('settings.data.packsFailed'))
    } finally {
      setPackBusy(null)
      setPackProgress(null)
      void refreshPackBadges()
    }
  }

  return (
    <div className="grid gap-3">
      <section className="grid gap-2">
        <p className="mb-0 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink-faint">
          <Database className="size-3.5" />
          {t('settings.data.title')}
        </p>
        <p className="mb-0 text-xs leading-relaxed text-ink-faint">{t('settings.data.hint')}</p>
        {health && (
          <p className="mb-0 rounded-2xl bg-surface-2/70 px-3 py-2 text-[0.6875rem] font-semibold text-ink-soft">
            {t('settings.data.healthQuota', { kb: health.kb, quota: formatQuota(quotaMb) })}
            {lastExport
              ? ` · ${t('settings.data.lastBackup', { date: lastExport })}`
              : ` · ${t('settings.data.noBackup')}`}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Tip label={t('settings.data.export')} hint={t('settings.data.exportHint')}>
            <Button variant="soft" onClick={exportData}>
              <Download className="size-4" />
              {t('settings.data.export')}
            </Button>
          </Tip>
          <Tip label={t('settings.data.import')} hint={t('settings.data.importHint')}>
            <Button variant="soft" onClick={() => fileIn.current?.click()}>
              <Upload className="size-4" />
              {t('settings.data.import')}
            </Button>
          </Tip>
          <Tip label={t('settings.data.resetAll')} hint={t('settings.data.resetHint')}>
            <Button
              variant="ghost"
              className={cn(confirmReset && 'text-danger hover:text-danger')}
              onClick={() => {
                // two-step confirm — erasing all local study data must be deliberate
                if (!confirmReset) {
                  setConfirmReset(true)
                  window.setTimeout(() => setConfirmReset(false), 3000)
                  return
                }
                resetAllLocalData()
              }}
            >
              <RotateCcw className="size-4" />
              {confirmReset ? t('settings.data.resetConfirm') : t('settings.data.resetAll')}
            </Button>
          </Tip>
        </div>
        <input
          ref={fileIn}
          type="file"
          accept="application/json"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) importData(f)
            e.target.value = ''
          }}
        />
      </section>

      <Separator />

      {/* ——— the opt-in offline plate cache (PLATE-CACHE-01) ——— */}
      <section className="grid gap-2">
        <p className="mb-0 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink-faint">
          <Images className="size-3.5" />
          {t('settings.data.platesTitle')}
        </p>
        <p className="mb-0 text-xs leading-relaxed text-ink-faint">{t('settings.data.platesHint')}</p>
        <p className="mb-0 rounded-2xl bg-surface-2/70 px-3 py-2 text-[0.6875rem] font-semibold text-ink-soft">
          {plates.total > 0
            ? t('settings.data.platesCount', { cached: plates.cached, total: plates.total })
            : t('settings.data.platesNone')}
        </p>
        <div className="flex flex-wrap gap-2">
          <Tip label={t('settings.data.platesDownload')} hint={t('settings.data.platesHint')}>
            <Button variant="soft" onClick={() => void downloadOfflinePlates()} disabled={plateProgress != null}>
              <Download className="size-4" />
              {plateProgress != null
                ? t('settings.data.platesProgress', { pct: plateProgress })
                : t('settings.data.platesDownload')}
            </Button>
          </Tip>
          {plates.cached > 0 && (
            <Tip label={t('settings.data.platesClear')} hint={t('settings.data.platesClearHint')}>
              <Button
                variant="ghost"
                onClick={() => {
                  void clearPlateCache().then(() => {
                    setPlates({ cached: 0, total: plates.total })
                    toast.success(t('settings.data.platesCleared'))
                  })
                }}
              >
                <RotateCcw className="size-4" />
                {t('settings.data.platesClear')}
              </Button>
            </Tip>
          )}
        </div>
      </section>

      <Separator />

      {/* ——— the opt-in offline system packs (SYS-PACK-01) ——— */}
      <section className="grid gap-2" data-testid="settings-packs">
        <p className="mb-0 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink-faint">
          <Boxes className="size-3.5" />
          {t('settings.data.packsTitle')}
        </p>
        <p className="mb-0 text-xs leading-relaxed text-ink-faint">{t('settings.data.packsHint')}</p>
        {packFailed.length > 0 && (
          <div
            role="alert"
            className="grid gap-1 rounded-2xl border border-danger/30 bg-danger/5 px-3 py-2 text-xs leading-relaxed text-ink-soft"
            data-testid="pack-failed-list"
          >
            <p className="mb-0 flex items-center gap-1.5 font-bold text-danger">
              <AlertTriangle className="size-3.5" aria-hidden />
              {t('settings.data.packsFailedList')}
            </p>
            <ul className="mb-0 list-disc pl-5">
              {packFailed.map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
            <p className="mb-0 text-ink-faint">{t('settings.data.packsRetryNote')}</p>
          </div>
        )}
        {/* the compact per-system grid: name + cached badge + download button */}
        <div className="grid gap-1.5 sm:grid-cols-2">
          {SYSTEMS.map((s) => {
            const busyRow = packBusy === s
            return (
              <div
                key={s}
                className="flex items-center justify-between gap-2 rounded-xl border border-line bg-surface-2/40 px-3 py-1.5"
              >
                <span className="flex min-w-0 items-center gap-1.5 text-xs font-bold capitalize text-ink-soft">
                  {s.replace(/-/g, ' ')}
                  {packsCached[s] && (
                    <span
                      className="inline-flex shrink-0 items-center gap-1 rounded-full border border-primary/30 bg-primary-soft/50 px-1.5 py-px text-[0.5625rem] font-black uppercase tracking-wide text-primary"
                      title={t('settings.data.packCachedHint')}
                    >
                      <Check className="size-3" aria-hidden />
                      {t('settings.data.packCached')}
                    </span>
                  )}
                </span>
                <Button
                  variant="soft"
                  className="h-7 shrink-0 px-2.5 text-[0.6875rem]"
                  disabled={packBusy != null || packsCached[s]}
                  onClick={() => void downloadPacks([s], s)}
                >
                  {busyRow ? (
                    <Loader2 className="size-3.5 animate-spin" aria-hidden />
                  ) : (
                    <Download className="size-3.5" aria-hidden />
                  )}
                  {busyRow ? t('common.loading') : t('settings.data.packDownload')}
                </Button>
              </div>
            )
          })}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Tip label={t('settings.data.packsAll')} hint={t('settings.data.packsHint')}>
            <Button
              variant="soft"
              disabled={packBusy != null}
              onClick={() => void downloadPacks(SYSTEMS, 'all')}
            >
              {packBusy === 'all' ? (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              ) : (
                <Download className="size-4" aria-hidden />
              )}
              {packBusy === 'all' ? t('common.loading') : t('settings.data.packsAll')}
            </Button>
          </Tip>
          {packProgress != null && packBusy === 'all' && (
            <span
              role="status"
              aria-live="polite"
              className="inline-flex items-center gap-1.5 rounded-full bg-surface-2/70 px-3 py-1.5 text-[0.6875rem] font-semibold tabular-nums text-ink-soft"
              data-testid="pack-progress"
            >
              {t('settings.data.packsProgress', { done: packProgress.done, total: packProgress.total })}
            </span>
          )}
          {Object.values(packsCached).some(Boolean) && (
            <Tip label={t('settings.data.packsClear')} hint={t('settings.data.packsClearHint')}>
              <Button
                variant="ghost"
                onClick={() => {
                  void clearSystemPackCache().then(() => {
                    setPacksCached({} as Record<SystemId, boolean>)
                    toast.success(t('settings.data.packsCleared'))
                  })
                }}
              >
                <RotateCcw className="size-4" aria-hidden />
                {t('settings.data.packsClear')}
              </Button>
            </Tip>
          )}
        </div>
      </section>

      <Separator />

      {/* ——— local error diagnostics (privacy-clean breadcrumb) ——— */}
      <section className="grid gap-2">
        <p className="mb-0 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink-faint">
          <Stethoscope className="size-3.5" />
          {t('settings.data.diagnosticsTitle')}
        </p>
        <p className="mb-0 text-xs leading-relaxed text-ink-faint">{t('settings.data.diagnosticsHint')}</p>
        <p className="mb-0 rounded-2xl bg-surface-2/70 px-3 py-2 text-[0.6875rem] font-semibold text-ink-soft">
          {errors > 0
            ? t('settings.data.diagnosticsCount', { count: errors })
            : t('settings.data.diagnosticsNone')}
        </p>
        <div className="flex flex-wrap gap-2">
          <Tip label={t('settings.data.downloadDiagnostics')} hint={t('settings.data.diagnosticsHint')}>
            <Button
              variant="soft"
              onClick={() => {
                const n = downloadErrorLog()
                if (n === 0) toast.info(t('settings.data.diagnosticsNone'))
                else toast.success(t('settings.data.diagnosticsDownloaded', { count: n }))
              }}
            >
              <Download className="size-4" />
              {t('settings.data.downloadDiagnostics')}
            </Button>
          </Tip>
          {errors > 0 && (
            <Tip label={t('settings.data.clearDiagnostics')} hint={t('settings.data.diagnosticsHint')}>
              <Button
                variant="ghost"
                onClick={() => {
                  clearErrorLog()
                  setErrors(0)
                }}
              >
                <RotateCcw className="size-4" />
                {t('settings.data.clearDiagnostics')}
              </Button>
            </Tip>
          )}
        </div>
      </section>

      <Separator />

      {/* ——— automatic progress snapshots ——— */}
      <section className="grid gap-2">
        <p className="mb-0 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink-faint">
          <FileClock className="size-3.5" />
          {t('settings.data.snapshotsTitle')}
        </p>
        <p className="mb-0 text-xs leading-relaxed text-ink-faint">{t('settings.data.snapshotsHint')}</p>
        {snapshots.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2">
            {snapshots.map((s, i) => (
              <Button
                key={s.date + i}
                variant="soft"
                className="h-8 px-3 text-[0.6875rem]"
                onClick={() => restoreProgressSnapshot(i)}
              >
                <FileClock className="size-3.5" />
                {t('settings.data.snapshotRestore', { date: s.date })}
              </Button>
            ))}
          </div>
        ) : (
          <p className="mb-0 rounded-2xl bg-surface-2/70 px-3 py-2 text-[0.6875rem] font-semibold text-ink-soft">
            {t('settings.data.snapshotsNone')}
          </p>
        )}
      </section>

      <Separator />

      {/* ——— SR-DECKS-SETTINGS: the spaced-repetition decks — the whole-library
          exports moved here from the progress page's daily-rounds card (they
          are general data actions: every system's three SM-2 decks as one
          Anki-importable CSV, or as a REAL .apkg package), plus the browse
          hop into the flashcards hub where each system's deck runs. ——— */}
      <section className="grid gap-2" data-testid="settings-decks">
        <p className="mb-0 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink-faint">
          <Stethoscope className="size-3.5" />
          {t('settings.data.decksTitle')}
        </p>
        <p className="mb-0 text-xs leading-relaxed text-ink-faint">{t('settings.data.decksHint')}</p>
        <div className="flex flex-wrap items-center gap-2">
          <Tip label={t('progress.exportAllDecks')} hint={t('progress.exportAllDecksHint')}>
            <Button
              variant="soft"
              className="h-8 px-3 text-[0.6875rem]"
              disabled={exportingDecks || exportingApkg}
              onClick={() => void exportDecksCsv()}
            >
              <Download className="size-3.5" />
              {exportingDecks ? t('common.loading') : t('progress.exportAllDecks')}
            </Button>
          </Tip>
          {apkgExportSupported() && (
            <Tip label={t('progress.exportApkg')} hint={t('progress.exportApkgHint')}>
              <Button
                variant="soft"
                className="h-8 px-3 text-[0.6875rem]"
                disabled={exportingDecks || exportingApkg}
                onClick={() => void exportDecksApkg()}
              >
                <Images className="size-3.5" />
                {exportingApkg ? t('common.loading') : t('progress.exportApkg')}
              </Button>
            </Tip>
          )}
        </div>
      </section>

      <Separator />

      {/* ——— install as an app ——— */}
      {!installed && (
        <section className="grid gap-2">
          <p className="mb-0 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink-faint">
            <MonitorDown className="size-3.5" />
            {t('settings.install.title')}
          </p>
          <p className="mb-0 text-xs leading-relaxed text-ink-faint">{t('settings.install.hint')}</p>
          <div>
            <Tip label={t('settings.install.install')} hint={t('settings.install.hint')}>
              <Button variant="soft" onClick={installApp}>
                <MonitorDown className="size-4" />
                {canInstall ? t('settings.install.install') : t('settings.install.howTo')}
              </Button>
            </Tip>
          </div>
        </section>
      )}
    </div>
  )
}
