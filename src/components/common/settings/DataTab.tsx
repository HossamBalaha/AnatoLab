import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { AlertTriangle, Boxes, Check, CloudDownload, CloudUpload, Cpu, Database, Download, FileArchive, FileClock, FileJson, Images, Loader2, MonitorDown, RotateCcw, Save, Send, Stethoscope, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Tip } from '@/components/ui/tooltip'
import { Separator } from '@/components/ui/separator'
import { SkeletonBlock } from '@/components/common/skeleton/SkeletonLoader'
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
import { exportAllLabDataFhir, BuildAllLabDataFhirBundle, LoadFhirTarget, PushFhirBundle, SaveFhirTarget } from '@/lib/fhirExport'
import { exportFullVault } from '@/lib/markdownExport'
import { ApplyPulledSnapshot, LoadSyncProfile, PullStateSync, PushStateSync, ReadSyncLast, SaveSyncProfile, StateSyncError, SyncProfile } from '@/lib/stateSync'
import { FlushOutbox, SubscribeOutboxFailures, clearOutboxDead, subscribeOutboxCount, type OutboxRow } from '@/lib/offlineQueue'
import { dicomWorkerStatus } from '@/lib/dicomWorkerClient'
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
  // EXPORT-FHIR / EXPORT-VAULT: the interoperability exports (the whole
  // lab record as FHIR R4, the study data as a Markdown vault) live HERE —
  // they are general data-management actions like the deck exports above
  const [exportingFhir, setExportingFhir] = useState(false)
  const [exportingVault, setExportingVault] = useState(false)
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
  // EXPORT-FHIR-PUSH: the user's own FHIR server target (URL + token, the
  // token never leaving this device beyond the push's own Bearer header)
  const [fhirUrl, setFhirUrl] = useState('')
  const [fhirToken, setFhirToken] = useState('')
  const [fhirPushing, setFhirPushing] = useState(false)
  const [fhirStatus, setFhirStatus] = useState<{ ok: boolean; message: string } | null>(null)
  // SYNC-E2E: the end-to-end encrypted WebDAV state sync — profile fields,
  // the busy button and the honest status line
  const [syncUrl, setSyncUrl] = useState('')
  const [syncUser, setSyncUser] = useState('')
  const [syncPass, setSyncPass] = useState('')
  const [syncPhrase, setSyncPhrase] = useState('')
  const [syncBusy, setSyncBusy] = useState<'push' | 'pull' | null>(null)
  const [syncStatus, setSyncStatus] = useState<{ ok: boolean; message: string } | null>(null)
  const [lastSync, setLastSync] = useState<string | null>(null)
  const [confirmPull, setConfirmPull] = useState(false)
  // CLASS-OFFLINE-BACKOFF: the failing-row warning the queue's failure hook
  // raises here (3+ attempts), with the dead-letter readout beside it
  const [outboxWarn, setOutboxWarn] = useState<OutboxRow | null>(null)
  const [outboxDepth, setOutboxDepth] = useState<{ pending: number; dead: number }>({ pending: 0, dead: 0 })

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
    // EXPORT-FHIR-PUSH: seed the target fields from the saved config
    const fhirTarget = LoadFhirTarget()
    if (fhirTarget != null) {
      setFhirUrl(fhirTarget.baseUrl)
      setFhirToken(fhirTarget.token ?? '')
    }
    // SYNC-E2E: seed the profile fields + the last-sync stamp
    const profile = LoadSyncProfile()
    if (profile != null) {
      setSyncUrl(profile.serverUrl)
      setSyncUser(profile.username)
      setSyncPass(profile.password)
      setSyncPhrase(profile.passphrase)
    }
    setLastSync(ReadSyncLast())
  }, [])

  // CLASS-OFFLINE-BACKOFF: live outbox depth + the failing-row warning
  useEffect(() => {
    const stopFailures = SubscribeOutboxFailures((row) => setOutboxWarn(row))
    const stopDepth = subscribeOutboxCount((_n, depth) => {
      setOutboxDepth(depth)
      // a queue that drained has nothing to warn about any more
      if (depth.pending === 0) setOutboxWarn(null)
    })
    return () => {
      stopFailures()
      stopDepth()
    }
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

  /** EXPORT-FHIR — every physiology notebook in one FHIR R4 bundle: logged
   *  readings become Observations (parsed value + unit), completed sessions
   *  become DiagnosticReports. An honest toast when nothing was logged. */
  const exportFhirAll = async () => {
    setExportingFhir(true)
    try {
      const count = await exportAllLabDataFhir()
      if (count === 0) {
        toast.info(t('export.fhirEmptyAll'))
        return
      }
      toast.success(t('export.fhirDone', { count }))
    } catch {
      toast.error(t('export.failed'))
    } finally {
      setExportingFhir(false)
    }
  }

  /** EXPORT-VAULT — the study data as one Markdown vault ZIP: lab reports,
   *  bookmarks, quiz history and authored cases, images hot-linked to their
   *  sources (no binary copies — the README inside says so). */
  const exportVaultAll = async () => {
    setExportingVault(true)
    try {
      const count = await exportFullVault()
      toast.success(t('export.vaultDone', { count }))
    } catch {
      toast.error(t('export.failed'))
    } finally {
      setExportingVault(false)
    }
  }

  /** EXPORT-FHIR-PUSH — POST the whole-lab FHIR bundle to the user's own
   *  server. The target saves first (URL + token, this device only), the
   *  push is an explicit 10-second POST, and the status line carries the
   *  honest verdict — a refused bundle says the server's own reason. */
  const pushFhirAll = async () => {
    const baseUrl = fhirUrl.trim()
    if (baseUrl.length === 0) {
      toast.error(t('platform.fhir.noTarget'))
      return
    }
    const target = { baseUrl, token: fhirToken.trim().length > 0 ? fhirToken.trim() : undefined }
    SaveFhirTarget(target)
    setFhirPushing(true)
    setFhirStatus(null)
    try {
      const bundle = await BuildAllLabDataFhirBundle()
      if (bundle.entry.length === 0) {
        const message = t('platform.fhir.pushEmpty')
        setFhirStatus({ ok: false, message })
        toast.info(message)
        return
      }
      const res = await PushFhirBundle(bundle, target)
      const message = res.ok
        ? `${t('platform.fhir.pushOk')} — ${res.message}`
        : t('platform.fhir.pushFailed', { message: res.message })
      setFhirStatus({ ok: res.ok, message })
      if (res.ok) toast.success(t('platform.fhir.pushOk'))
      else toast.error(message)
    } catch {
      setFhirStatus({ ok: false, message: t('export.failed') })
      toast.error(t('export.failed'))
    } finally {
      setFhirPushing(false)
    }
  }

  /** The current sync profile from the fields (saved with every action —
   *  the credentials stay on this device only). */
  const syncProfileFromFields = (): SyncProfile => ({
    serverUrl: syncUrl.trim(),
    username: syncUser.trim(),
    password: syncPass,
    passphrase: syncPhrase,
  })

  /** The honest sync-error mapping — the passphrase / empty / profile
   *  failures each get their own plain message, the transport ones keep
   *  the error's own text. */
  const showSyncError = (err: unknown) => {
    let message: string
    if (err instanceof StateSyncError) {
      if (err.kind === 'passphrase') message = t('platform.sync.wrongPassphrase')
      else if (err.kind === 'empty') message = t('platform.sync.pullEmpty')
      else if (err.kind === 'profile') message = t('platform.sync.noProfile')
      else message = t('platform.sync.transport', { message: err.message })
    } else {
      message = t('platform.sync.transport', { message: err instanceof Error ? err.message : t('export.failed') })
    }
    setSyncStatus({ ok: false, message })
    toast.error(message)
  }

  /** SYNC-E2E — Push: the whole local state, encrypted with the profile's
   *  passphrase, PUT to the user's own WebDAV folder. Explicit, never
   *  automatic. */
  const pushSyncNow = async () => {
    const profile = syncProfileFromFields()
    if (profile.serverUrl.length === 0 || profile.passphrase.length === 0) {
      toast.error(t('platform.sync.noProfile'))
      return
    }
    SaveSyncProfile(profile)
    setSyncBusy('push')
    setSyncStatus(null)
    try {
      const stamp = await PushStateSync(profile)
      const nice = new Date(stamp).toLocaleString()
      setLastSync(nice)
      const message = t('platform.sync.pushOk', { stamp: nice })
      setSyncStatus({ ok: true, message })
      toast.success(message)
    } catch (err) {
      showSyncError(err)
    } finally {
      setSyncBusy(null)
    }
  }

  /** SYNC-E2E — Pull: fetch + decrypt the snapshot, then apply it through
   *  the app's existing import path (which reloads the page). Two-step
   *  confirm — a pull REPLACES this device's study state. */
  const pullSyncNow = async () => {
    if (!confirmPull) {
      setConfirmPull(true)
      window.setTimeout(() => setConfirmPull(false), 3000)
      return
    }
    setConfirmPull(false)
    const profile = syncProfileFromFields()
    if (profile.serverUrl.length === 0 || profile.passphrase.length === 0) {
      toast.error(t('platform.sync.noProfile'))
      return
    }
    SaveSyncProfile(profile)
    setSyncBusy('pull')
    setSyncStatus(null)
    try {
      const json = await PullStateSync(profile)
      const message = t('platform.sync.pullOk')
      setSyncStatus({ ok: true, message })
      toast.success(message)
      // the import path validates the shape and reloads the page
      await ApplyPulledSnapshot(json)
    } catch (err) {
      showSyncError(err)
    } finally {
      setSyncBusy(null)
    }
  }

  /** CLASS-OFFLINE-BACKOFF — the manual retry: a FORCED flush that attempts
   *  every pending row immediately, whatever the backoff ladder says. */
  const retryOutboxNow = async () => {
    try {
      const count = await FlushOutbox(undefined, { force: true })
      setOutboxWarn(null)
      if (count > 0) toast.success(t('platform.outbox.retryDone', { count }))
      else toast.info(t('platform.outbox.retryStuck'))
    } catch {
      toast.error(t('platform.outbox.retryStuck'))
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

      {/* ——— the interoperability exports (EXPORT-FHIR / EXPORT-VAULT /
          EXPORT-BIDS + the DICOM worker readout): lab records in the
          formats other tools actually read ————————————————— */}
      <section className="grid gap-2" data-testid="settings-interop">
        <p className="mb-0 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink-faint">
          <FileJson className="size-3.5" />
          {t('export.dataTitle')}
        </p>
        <p className="mb-0 text-xs leading-relaxed text-ink-faint">{t('export.dataHint')}</p>
        <div className="flex flex-wrap items-center gap-2">
          <Tip label={t('export.fhirAll')} hint={t('export.fhirAllHint')}>
            <Button
              variant="soft"
              className="h-8 px-3 text-[0.6875rem]"
              disabled={exportingFhir || exportingVault}
              onClick={() => void exportFhirAll()}
            >
              {exportingFhir ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <FileJson className="size-3.5" />}
              {exportingFhir ? t('common.loading') : t('export.fhirAll')}
            </Button>
          </Tip>
          <Tip label={t('export.vaultAll')} hint={t('export.vaultAllHint')}>
            <Button
              variant="soft"
              className="h-8 px-3 text-[0.6875rem]"
              disabled={exportingFhir || exportingVault}
              onClick={() => void exportVaultAll()}
            >
              {exportingVault ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <FileArchive className="size-3.5" />}
              {exportingVault ? t('common.loading') : t('export.vaultAll')}
            </Button>
          </Tip>
          {/* EXPORT-BIDS lives in the DICOM viewer, where the sample series
              is loaded — this row points there instead of duplicating it */}
          <Tip label={t('export.bids')} hint={t('export.bidsHint')}>
            <Link
              to="/dicom"
              className="btn btn-soft btn-sm d-inline-flex align-items-center gap-1.5"
            >
              <Images className="size-3.5" aria-hidden />
              {t('export.bids')}
            </Link>
          </Tip>
        </div>
        {/* EXPORT-FHIR-PUSH — the user's own FHIR server: the target saves on
            this device (the note says where the token lives), the push is an
            explicit POST, and the status line under the buttons carries the
            honest verdict while a skeleton holds its place in flight */}
        <div className="grid gap-1.5" data-testid="settings-fhir-push">
          <p className="mb-0 text-[0.6875rem] font-bold uppercase tracking-wider text-ink-faint">
            {t('platform.fhir.pushTitle')}
          </p>
          <p className="mb-0 text-xs leading-relaxed text-ink-faint">{t('platform.fhir.pushHint')}</p>
          <label className="grid gap-1 text-[0.6875rem] font-bold text-ink-soft">
            {t('platform.fhir.serverLabel')}
            <input
              className="al-in w-full rounded-lg border border-line bg-surface px-2.5 py-1.5 font-mono text-xs"
              value={fhirUrl}
              placeholder={t('platform.fhir.serverPlaceholder')}
              onChange={(e) => setFhirUrl(e.target.value)}
              spellCheck={false}
              data-testid="fhir-url"
            />
          </label>
          <label className="grid gap-1 text-[0.6875rem] font-bold text-ink-soft">
            {t('platform.fhir.tokenLabel')}
            <input
              type="password"
              className="al-in w-full rounded-lg border border-line bg-surface px-2.5 py-1.5 font-mono text-xs"
              value={fhirToken}
              autoComplete="off"
              onChange={(e) => setFhirToken(e.target.value)}
              data-testid="fhir-token"
            />
          </label>
          <p className="mb-0 text-[0.625rem] font-semibold leading-relaxed text-ink-faint">{t('platform.fhir.tokenNote')}</p>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="soft"
              className="h-8 px-3 text-[0.6875rem]"
              disabled={fhirPushing || fhirUrl.trim().length === 0}
              onClick={() => void pushFhirAll()}
            >
              {fhirPushing ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <Send className="size-3.5" />}
              {fhirPushing ? t('platform.fhir.pushing') : t('platform.fhir.push')}
            </Button>
            <Button
              variant="ghost"
              className="h-8 px-3 text-[0.6875rem]"
              disabled={fhirUrl.trim().length === 0}
              onClick={() => {
                SaveFhirTarget({ baseUrl: fhirUrl.trim(), token: fhirToken.trim().length > 0 ? fhirToken.trim() : undefined })
                toast.success(t('platform.fhir.saved'))
              }}
            >
              <Save className="size-3.5" aria-hidden />
              {t('platform.fhir.saveTarget')}
            </Button>
          </div>
          {fhirPushing && (
            <div className="grid gap-1.5 px-1" role="status" aria-live="polite">
              <SkeletonBlock className="al-skel-line h-3 w-72 rounded-full" />
              <SkeletonBlock className="al-skel-line h-3 w-40 rounded-full" delay={60} />
            </div>
          )}
          {!fhirPushing && fhirStatus != null && (
            <p
              role={fhirStatus.ok ? 'status' : 'alert'}
              className={cn(
                'mb-0 rounded-2xl px-3 py-2 text-[0.6875rem] font-semibold leading-relaxed',
                fhirStatus.ok ? 'bg-surface-2/70 text-ink-soft' : 'border border-danger/30 bg-danger/5 text-danger',
              )}
              data-testid="fhir-push-status"
            >
              {fhirStatus.message}
            </p>
          )}
        </div>
        {/* the DICOM parse worker readout — background workers vs the
            honest main-thread fallback */}
        <p className="mb-0 flex items-start gap-1.5 rounded-2xl bg-surface-2/70 px-3 py-2 text-[0.6875rem] font-semibold leading-relaxed text-ink-soft">
          <Cpu className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden />
          {dicomWorkerStatus().supported ? t('export.dicomWorkerOn') : t('export.dicomWorkerOff')}
        </p>
      </section>

      <Separator />

      {/* ——— the end-to-end encrypted state sync (SYNC-E2E): the user's OWN
          WebDAV server carries the encrypted snapshot; credentials and the
          passphrase stay on this device; Push/Pull are explicit buttons —*/}
      <section className="grid gap-2" data-testid="settings-sync">
        <p className="mb-0 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink-faint">
          <CloudUpload className="size-3.5" />
          {t('platform.sync.title')}
        </p>
        <p className="mb-0 text-xs leading-relaxed text-ink-faint">{t('platform.sync.hint')}</p>
        <div className="grid gap-1.5 sm:grid-cols-2">
          <label className="grid gap-1 text-[0.6875rem] font-bold text-ink-soft sm:col-span-2">
            {t('platform.sync.serverLabel')}
            <input
              className="al-in w-full rounded-lg border border-line bg-surface px-2.5 py-1.5 font-mono text-xs"
              value={syncUrl}
              placeholder={t('platform.sync.serverPlaceholder')}
              onChange={(e) => setSyncUrl(e.target.value)}
              spellCheck={false}
              data-testid="sync-url"
            />
          </label>
          <label className="grid gap-1 text-[0.6875rem] font-bold text-ink-soft">
            {t('platform.sync.userLabel')}
            <input
              className="al-in w-full rounded-lg border border-line bg-surface px-2.5 py-1.5 font-mono text-xs"
              value={syncUser}
              autoComplete="off"
              onChange={(e) => setSyncUser(e.target.value)}
              data-testid="sync-user"
            />
          </label>
          <label className="grid gap-1 text-[0.6875rem] font-bold text-ink-soft">
            {t('platform.sync.passLabel')}
            <input
              type="password"
              className="al-in w-full rounded-lg border border-line bg-surface px-2.5 py-1.5 font-mono text-xs"
              value={syncPass}
              autoComplete="off"
              onChange={(e) => setSyncPass(e.target.value)}
              data-testid="sync-pass"
            />
          </label>
          <label className="grid gap-1 text-[0.6875rem] font-bold text-ink-soft sm:col-span-2">
            {t('platform.sync.phraseLabel')}
            <input
              type="password"
              className="al-in w-full rounded-lg border border-line bg-surface px-2.5 py-1.5 font-mono text-xs"
              value={syncPhrase}
              autoComplete="off"
              onChange={(e) => setSyncPhrase(e.target.value)}
              data-testid="sync-phrase"
            />
          </label>
        </div>
        <p className="mb-0 text-[0.625rem] font-semibold leading-relaxed text-ink-faint">{t('platform.sync.credNote')}</p>
        <div className="flex flex-wrap items-center gap-2">
          <Tip label={t('platform.sync.push')} hint={t('platform.sync.hint')}>
            <Button
              variant="soft"
              className="h-8 px-3 text-[0.6875rem]"
              disabled={syncBusy != null || syncUrl.trim().length === 0 || syncPhrase.length === 0}
              onClick={() => void pushSyncNow()}
            >
              {syncBusy === 'push' ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <CloudUpload className="size-3.5" />}
              {syncBusy === 'push' ? t('platform.sync.pushing') : t('platform.sync.push')}
            </Button>
          </Tip>
          <Tip label={confirmPull ? t('platform.sync.confirmPull') : t('platform.sync.pull')} hint={t('platform.sync.hint')}>
            <Button
              variant="ghost"
              className={cn('h-8 px-3 text-[0.6875rem]', confirmPull && 'text-danger hover:text-danger')}
              disabled={syncBusy != null || syncUrl.trim().length === 0 || syncPhrase.length === 0}
              onClick={() => void pullSyncNow()}
            >
              {syncBusy === 'pull' ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <CloudDownload className="size-3.5" />}
              {syncBusy === 'pull' ? t('platform.sync.pulling') : confirmPull ? t('platform.sync.confirmPull') : t('platform.sync.pull')}
            </Button>
          </Tip>
        </div>
        {syncStatus != null && (
          <p
            role={syncStatus.ok ? 'status' : 'alert'}
            className={cn(
              'mb-0 rounded-2xl px-3 py-2 text-[0.6875rem] font-semibold leading-relaxed',
              syncStatus.ok ? 'bg-surface-2/70 text-ink-soft' : 'border border-danger/30 bg-danger/5 text-danger',
            )}
            data-testid="sync-status"
          >
            {syncStatus.message}
          </p>
        )}
        <p className="mb-0 rounded-2xl bg-surface-2/70 px-3 py-2 text-[0.6875rem] font-semibold text-ink-soft">
          {lastSync != null ? t('platform.sync.lastSync', { stamp: new Date(lastSync).toLocaleString() }) : t('platform.sync.never')}
        </p>
      </section>

      <Separator />

      {/* ——— the background-sync queue warning (CLASS-OFFLINE-BACKOFF): the
          queue's failure hook raises the row here once it has hit three
          attempts; the dead-letter readout and its clear ride beside the
          manual retry —*/}
      {(outboxWarn != null || outboxDepth.dead > 0) && (
        <section className="grid gap-2" data-testid="settings-outbox-warning">
          <div
            role="alert"
            className="grid gap-1.5 rounded-2xl border border-danger/30 bg-danger/5 px-3 py-2.5 text-xs leading-relaxed text-ink-soft"
          >
            <p className="mb-0 flex items-center gap-1.5 font-bold text-danger">
              <AlertTriangle className="size-3.5" aria-hidden />
              {t('platform.outbox.failing')}
            </p>
            {outboxWarn != null && (
              <p className="mb-0 text-[0.6875rem] text-ink-faint">
                {t('platform.outbox.queued', { count: outboxDepth.pending })} — {outboxWarn.lastError ?? ''}
              </p>
            )}
            {outboxDepth.dead > 0 && (
              <p className="mb-0 text-[0.6875rem] font-semibold text-ink-soft">
                {t('platform.outbox.deadCount', { count: outboxDepth.dead })}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <Button variant="soft" className="h-7 px-2.5 text-[0.6875rem]" onClick={() => void retryOutboxNow()}>
                <RotateCcw className="size-3.5" aria-hidden />
                {t('platform.outbox.retryNow')}
              </Button>
              {outboxDepth.dead > 0 && (
                <Button
                  variant="ghost"
                  className="h-7 px-2.5 text-[0.6875rem]"
                  onClick={() => {
                    void clearOutboxDead().then(() => {
                      setOutboxDepth((d) => ({ ...d, dead: 0 }))
                      toast.success(t('platform.outbox.deadCleared'))
                    })
                  }}
                >
                  {t('platform.outbox.clearDead')}
                </Button>
              )}
            </div>
            <p className="mb-0 text-[0.625rem] text-ink-faint">{t('platform.outbox.hint')}</p>
          </div>
        </section>
      )}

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
