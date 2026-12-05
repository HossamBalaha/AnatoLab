import { useEffect, useMemo, useState } from "react"
import { useTranslation } from "react-i18next"
import {
  AudioWaveform,
  BookOpen,
  Feather,
  Gauge,
  GraduationCap,
  Mic,
  Moon,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Stethoscope,
  Sun,
  Users,
  Volume1,
  Volume2,
  VolumeX,
  Waves,
  Wind,
  Zap,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Slider } from "@/components/ui/slider"
import { Switch } from "@/components/ui/switch"
import { SkeletonSettingsPanel } from "@/components/common/skeleton/SkeletonVariants"
import { listVoices, previewVoice, previewVoiceProfile, profileEngineName, speechSupported, getVoiceProfile, setVoiceProfile, VOICE_STYLES, VOICE_PROFILES, type VoiceInfo, type VoiceProfile, type VoiceProfileId, type VoiceStyle } from "@/lib/speech"
import { useThemeStore, type VoicePerson } from "@/stores/theme"
import { cn } from "@/lib/utils"

/** One icon per reading style chip. */
const STYLE_ICONS: Record<VoiceStyle, typeof Waves> = {
  natural: Waves,
  warm: Sun,
  bright: Zap,
  calm: Feather,
  narrator: BookOpen,
  lively: Sparkles,
  gentle: Moon,
  scholarly: GraduationCap,
  crisp: Wind,
  custom: SlidersHorizontal,
}

const PERSONS: { id: VoicePerson; key: string }[] = [
  { id: "any", key: "voiceAny" },
  { id: "female", key: "voiceFemale" },
  { id: "male", key: "voiceMale" },
]

/** One icon per narrator profile card. */
const PROFILE_ICONS: Record<Exclude<VoiceProfileId, "none">, typeof Users> = {
  hale: BookOpen,
  reyes: Sun,
  maya: Zap,
  sam: Waves,
  grace: Feather,
  eli: Stethoscope,
  june: Sparkles,
  theo: Mic,
  iris: Moon,
  noor: GraduationCap,
  nova: Sparkles,
  atlas: BookOpen,
  sage: Mic,
  wren: Wind,
}

/** One narrator-profile card: name, description, resolved engine voice
 *  ("via Samantha" / graceful fallback note) and a preview button. */
function ProfileCard({
  profile,
  active,
  compact,
  onSelect,
}: {
  profile: VoiceProfile
  active: boolean
  compact: boolean
  onSelect: () => void
}) {
  const { t } = useTranslation()
  const Icon = PROFILE_ICONS[profile.id]
  const engine = profileEngineName(profile)
  return (
    <div
      className={cn(
        "flex items-center gap-2.5 rounded-xl border transition-colors",
        compact ? "p-2" : "p-2.5",
        active ? "border-primary bg-primary-soft text-primary" : "border-line bg-surface text-ink-soft hover:border-primary/50",
      )}
      role="radio"
      aria-checked={active}
    >
      <button type="button" onClick={onSelect} className="grid min-w-0 flex-1 gap-0.5 text-left">
        <span className="flex items-center gap-1.5 text-xs font-bold leading-tight">
          <Icon className={cn("size-3.5 shrink-0", active ? "text-primary" : "text-ink-faint")} aria-hidden />
          {t(profile.nameKey)}
        </span>
        {!compact && <span className="pl-0.5 text-[0.625rem] leading-snug text-ink-faint">{t(profile.descKey)}</span>}
        {/* the engine the profile resolved onto — or the honest fallback note */}
        <span className="pl-0.5 text-[0.5625rem] font-semibold text-ink-faint">
          {engine
            ? t("voice.profileVia", { name: engine })
            : t("voice.profileFallback")}{" "}
          · {profile.rate.toFixed(2)}× · {profile.pitch.toFixed(2)}
        </span>
      </button>
      <button
        type="button"
        onClick={() => previewVoiceProfile(profile, t("voice.profileSample"))}
        aria-label={t("voice.profilePreview", { name: t(profile.nameKey) })}
        title={t("voice.profilePreview", { name: t(profile.nameKey) })}
        className={cn(
          "grid size-7 shrink-0 place-items-center rounded-lg transition-colors",
          active ? "bg-primary text-primary-ink" : "bg-surface-2 text-ink-faint hover:bg-primary-soft hover:text-primary",
        )}
      >
        <Play className="size-3.5" />
      </button>
    </div>
  )
}

/** Section heading for a voice-gender group. */
function GroupHeading({ label, count }: { label: string; count: number }) {
  return (
    <p className="mb-0 flex items-center gap-2 pb-1 pt-2 text-[0.625rem] font-black uppercase tracking-wider text-ink-faint">
      {label}
      <span className="rounded-full bg-surface-2 px-1.5 py-0.5 text-[0.5625rem] font-bold tabular-nums">{count}</span>
    </p>
  )
}

/** One label + readout + slider card (rate / pitch / volume rows). */
function TuneRow({
  icon,
  label,
  hint,
  readout,
  compact,
  children,
}: {
  icon: React.ReactNode
  label: string
  hint: string
  readout: React.ReactNode
  compact: boolean
  children: React.ReactNode
}) {
  return (
    <div
      className={cn("grid gap-1 rounded-2xl border border-line bg-surface-2/50", compact ? "p-2.5" : "p-3")}
      role="group"
      aria-label={label}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="grid min-w-0">
          <span className="flex items-center gap-1.5 text-xs font-bold leading-tight">
            {icon}
            {label}
          </span>
          {!compact && <span className="text-[0.625rem] leading-tight text-ink-faint">{hint}</span>}
        </span>
        <span className="flex shrink-0 items-center gap-1.5">{readout}</span>
      </div>
      {children}
    </div>
  )
}

/**
 * VoicePicker — the single, shared read-aloud control surface: the named
 * narrator profiles (curated personas that pair a preferred engine voice
 * with their own pace and pitch), the reading style presets (humanized
 * rate/pitch pairs), precise rate / pitch / volume sliders, the natural
 * sentence-breathing toggle, the narrator voice person (any / female /
 * male) and the voice engine list itself. Every English voice the browser
 * ships is listed, grouped by inferred gender, with engine-quality badges
 * (HD / Google / Microsoft) and a one-click preview that plays with the
 * current style so the choice is audible, not guesswork. Used by the
 * Settings → Voice tab.
 */
export function VoicePicker({ compact = false }: { compact?: boolean }) {
  const { t } = useTranslation()
  const store = useThemeStore()
  const [voices, setVoices] = useState<VoiceInfo[]>([])
  // the active narrator profile — mirrored from speech.ts's own persisted
  // state so selecting a card re-renders this surface immediately
  const [profileId, setProfileId] = useState<VoiceProfileId>(() => getVoiceProfile())
  // settles once the speech engine has reported its voice list.
  const [listReady, setListReady] = useState(false)
  // flips after the 200 ms minimum hold so the skeleton never flashes.
  const [holdDone, setHoldDone] = useState(false)

  // voice lists load asynchronously in most engines — keep collecting; the
  // first non-empty enumeration settles the skeleton, and a grace timer
  // settles it too when the engine simply ships no English voices at all
  useEffect(() => {
    const grace = setTimeout(() => setListReady(true), 800)
    const stop = listVoices((vs) => {
      setVoices(vs)
      if (vs.length > 0) setListReady(true)
    })
    return () => {
      clearTimeout(grace)
      stop()
    }
  }, [])

  // the minimum 200 ms hold keeps the skeleton rows from sub-perceptual flashing.
  useEffect(() => {
    const timer = setTimeout(() => setHoldDone(true), 200)
    return () => clearTimeout(timer)
  }, [])

  // the real voice list shows only once enumerated AND past the minimum hold.
  const showVoiceList = listReady && holdDone

  const person = store.voicePerson
  const filtered = useMemo(
    () => (person === "any" ? voices : voices.filter((v) => v.gender === person || v.gender === "unknown")),
    [voices, person],
  )
  const grouped = useMemo(
    () => ({
      female: filtered.filter((v) => v.gender === "female"),
      male: filtered.filter((v) => v.gender === "male"),
      unknown: filtered.filter((v) => v.gender === "unknown"),
    }),
    [filtered],
  )

  // the live narrator profile (null when off) — it REPLACES the style
  // preset's rate/pitch while active, so the sliders display what the ears
  // will actually hear
  const profile = profileId === "none" ? null : VOICE_PROFILES.find((p) => p.id === profileId) ?? null
  // the live preset (null when the style is "custom") — its values REPLACE
  // the raw sliders while active, so the sliders always display what the
  // ears will actually hear
  const preset = profile ? null : VOICE_STYLES.find((s) => s.id === store.speechStyle)
  const effRate = profile ? profile.rate : preset ? preset.rate : store.speechRate
  const effPitch = profile ? profile.pitch : preset ? preset.pitch : store.speechPitch

  if (!speechSupported()) {
    return <p className="mb-0 p-4 text-center text-xs text-ink-soft">{t("settings.a11y.voiceUnsupported")}</p>
  }

  const pickPerson = (id: VoicePerson) => {
    store.setPref("voicePerson", id)
    // clear an explicit voice that no longer matches the filter
    const current = voices.find((vv) => vv.uri === store.voiceURI)
    const stillShown = id === "any" || current == null || current.gender === id || current.gender === "unknown"
    if (!stillShown) store.setPref("voiceURI", null)
  }

  /** Select a narrator profile ("none" turns profiles off); the choice is
   *  applied to the speech engine and persisted under al-voice-profile. */
  const selectProfile = (id: VoiceProfileId) => {
    setVoiceProfile(id)
    setProfileId(id)
  }

  /** Select a reading style; a preset also writes its values into the raw
   *  sliders so a later switch to Custom starts from what was just heard.
   *  Choosing a style hands the tuning back from a narrator profile. */
  const selectStyle = (id: VoiceStyle) => {
    if (profileId !== "none") selectProfile("none")
    if (id === "custom") {
      // seed the sliders with the live preset so Custom continues seamlessly
      if (preset) {
        store.setPref("speechRate", preset.rate)
        store.setPref("speechPitch", preset.pitch)
      }
      store.setPref("speechStyle", "custom")
      return
    }
    const next = VOICE_STYLES.find((s) => s.id === id)
    if (next) {
      store.setPref("speechRate", next.rate)
      store.setPref("speechPitch", next.pitch)
    }
    store.setPref("speechStyle", id)
  }

  /** Dragging a slider claims Custom — the user is fine-tuning by hand, so
   *  any narrator profile steps aside. */
  const tuneRate = (v: number) => {
    if (profileId !== "none") selectProfile("none")
    if (store.speechStyle !== "custom") store.setPref("speechStyle", "custom")
    store.setPref("speechRate", v)
  }

  const tunePitch = (v: number) => {
    if (profileId !== "none") selectProfile("none")
    if (store.speechStyle !== "custom") store.setPref("speechStyle", "custom")
    store.setPref("speechPitch", v)
  }

  /** Resetting one row also claims Custom (a preset owns its own values). */
  const resetRate = () => tuneRate(1)
  const resetPitch = () => tunePitch(1)

  // the chip grid shows the five presets plus a Custom entry mirroring the
  // raw slider values
  const styleOptions: { id: VoiceStyle; rate: number; pitch: number }[] = [
    ...VOICE_STYLES,
    { id: "custom", rate: store.speechRate, pitch: store.speechPitch },
  ]

  const VolumeIcon = store.speechVolume <= 0 ? VolumeX : store.speechVolume < 0.5 ? Volume1 : Volume2

  const voiceRow = (v: VoiceInfo) => (
    <div
      key={v.uri}
      className={cn(
        "flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left text-[0.6875rem] font-bold transition-colors",
        store.voiceURI === v.uri
          ? "border-primary bg-primary-soft text-primary"
          : "border-line text-ink-soft hover:border-primary/50",
      )}
    >
      <button
        type="button"
        role="radio"
        aria-checked={store.voiceURI === v.uri}
        onClick={() => store.setPref("voiceURI", v.uri)}
        className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
        title={v.name}
      >
        <span className="min-w-0 truncate">{v.name}</span>
        {/* engine-quality badges — HD (neural/natural) plus Google/Microsoft */}
        {v.badges.map((b) =>
          b === "hd" ? (
            <span
              key="hd"
              title={t("voice.badgeHdTitle")}
              className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-primary-soft px-1.5 py-0.5 text-[0.5rem] font-black uppercase tracking-wide text-primary"
            >
              <Waves className="size-2.5" aria-hidden />
              {t("voice.badgeHd")}
            </span>
          ) : (
            <span
              key={b}
              className="shrink-0 rounded-full border border-line bg-surface-2 px-1.5 py-0.5 text-[0.5rem] font-bold uppercase tracking-wide text-ink-faint"
            >
              {t(b === "google" ? "voice.badgeGoogle" : "voice.badgeMicrosoft")}
            </span>
          ),
        )}
      </button>
      {/* VOICE-LANG: non-English voices join the list (Arabic/French/… for
          non-English UIs) — their language chip carries a primary tint so a
          foreign voice is unmistakable from the English rows. */}
      <span
        className={cn(
          "shrink-0 font-mono text-[0.5625rem] font-semibold",
          v.lang.toLowerCase().startsWith("en") ? "text-ink-faint" : "rounded-full bg-primary-soft px-1.5 py-0.5 text-primary",
        )}
      >
        {v.lang}
      </span>
      <button
        type="button"
        onClick={() => previewVoice(v.uri, t("voice.profileSample"))}
        aria-label={t("settings.a11y.voicePreview", { name: v.name })}
        className="grid size-5 shrink-0 place-items-center rounded-md text-ink-faint transition-colors hover:bg-surface-2 hover:text-primary"
      >
        <Play className="size-3" />
      </button>
    </div>
  )

  return (
    <div className={cn("grid", compact ? "gap-2" : "gap-3")}>
      {/* narrator profiles — named humanized reading personas */}
      <div
        className={cn("grid gap-2 rounded-2xl border border-line bg-surface-2/50", compact ? "p-2.5" : "p-3")}
        role="radiogroup"
        aria-label={t("voice.profilesTitle")}
      >
        <span className="grid min-w-0">
          <span className="flex items-center gap-1.5 text-xs font-bold leading-tight">
            <Users className="size-3.5 text-primary" />
            {t("voice.profilesTitle")}
          </span>
          {!compact && (
            <span className="text-[0.625rem] leading-tight text-ink-faint">{t("voice.profilesHint")}</span>
          )}
        </span>
        {/* the off state — style presets and the engine choice take over */}
        <button
          type="button"
          role="radio"
          aria-checked={profileId === "none"}
          onClick={() => selectProfile("none")}
          className={cn(
            "flex items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 text-left text-[0.6875rem] font-bold transition-colors",
            profileId === "none"
              ? "border-primary bg-primary-soft text-primary"
              : "border-line text-ink-soft hover:border-primary/50",
          )}
        >
          {t("voice.profileNone")}
          <SlidersHorizontal className="size-3.5 shrink-0 text-ink-faint" aria-hidden />
        </button>
        <div className={cn("grid gap-1.5", compact ? "" : "sm:grid-cols-2")}>
          {VOICE_PROFILES.map((p) => (
            <ProfileCard
              key={p.id}
              profile={p}
              active={profileId === p.id}
              compact={compact}
              onSelect={() => selectProfile(p.id)}
            />
          ))}
        </div>
      </div>

      {/* reading style — humanized presets */}
      <div
        className={cn("grid gap-2 rounded-2xl border border-line bg-surface-2/50", compact ? "p-2.5" : "p-3")}
        role="group"
        aria-label={t("voice.styleLabel")}
      >
        <span className="grid min-w-0">
          <span className="flex items-center gap-1.5 text-xs font-bold leading-tight">
            <Sparkles className="size-3.5 text-primary" />
            {t("voice.styleLabel")}
          </span>
          {!compact && <span className="text-[0.625rem] leading-tight text-ink-faint">{t("voice.styleHint")}</span>}
        </span>
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
          {styleOptions.map(({ id, rate, pitch }) => {
            const Icon = STYLE_ICONS[id]
            // while a narrator profile is active it owns the tuning, so no
            // style chip is lit until the user picks one again
            const active = profileId === "none" && store.speechStyle === id
            const styleLabelKey = `voice.style${id.charAt(0).toUpperCase()}${id.slice(1)}`
            const label = t(styleLabelKey)
            const hint = t(`${styleLabelKey}Hint`)
            return (
              <button
                key={id}
                type="button"
                onClick={() => selectStyle(id)}
                aria-pressed={active}
                title={hint}
                className={cn(
                  "grid gap-0.5 rounded-xl border p-2 text-left transition-colors",
                  active
                    ? "border-primary bg-primary-soft text-primary"
                    : "border-line bg-surface text-ink-soft hover:border-primary/50",
                )}
              >
                <span className="flex items-center gap-1.5 text-[0.6875rem] font-bold leading-tight">
                  <Icon className={cn("size-3.5 shrink-0", active ? "text-primary" : "text-ink-faint")} aria-hidden />
                  {label}
                </span>
                <span className="pl-0.5 font-mono text-[0.5625rem] font-semibold tabular-nums text-ink-faint">
                  {rate.toFixed(2)}× · {pitch.toFixed(2)}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      {/* reading speed — precise slider + reset */}
      <TuneRow
        icon={<Gauge className="size-3.5 text-primary" />}
        label={t("voice.rateLabel")}
        hint={t("voice.rateHint")}
        compact={compact}
        readout={
          <>
            <span className="text-xs font-bold tabular-nums text-primary">{effRate.toFixed(2)}×</span>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t("voice.resetRate")}
              disabled={Math.abs(effRate - 1) < 0.001}
              onClick={resetRate}
            >
              <RotateCcw className="size-3" />
            </Button>
          </>
        }
      >
        <Slider
          value={[effRate]}
          min={0.5}
          max={1.5}
          step={0.05}
          onValueChange={(n) => tuneRate(n[0] ?? 1)}
          aria-label={t("voice.rateLabel")}
        />
      </TuneRow>

      {/* voice pitch — precise slider + reset */}
      <TuneRow
        icon={<AudioWaveform className="size-3.5 text-primary" />}
        label={t("voice.pitchLabel")}
        hint={t("voice.pitchHint")}
        compact={compact}
        readout={
          <>
            <span className="text-xs font-bold tabular-nums text-primary">{effPitch.toFixed(2)}</span>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t("voice.resetPitch")}
              disabled={Math.abs(effPitch - 1) < 0.001}
              onClick={resetPitch}
            >
              <RotateCcw className="size-3" />
            </Button>
          </>
        }
      >
        <Slider
          value={[effPitch]}
          min={0.5}
          max={1.5}
          step={0.05}
          onValueChange={(n) => tunePitch(n[0] ?? 1)}
          aria-label={t("voice.pitchLabel")}
        />
      </TuneRow>

      {/* volume */}
      <TuneRow
        icon={<VolumeIcon className="size-3.5 text-primary" />}
        label={t("voice.volumeLabel")}
        hint={t("voice.volumeHint")}
        compact={compact}
        readout={<span className="text-xs font-bold tabular-nums text-primary">{Math.round(store.speechVolume * 100)}%</span>}
      >
        <Slider
          value={[store.speechVolume]}
          min={0}
          max={1}
          step={0.05}
          onValueChange={(n) => store.setPref("speechVolume", n[0] ?? 1)}
          aria-label={t("voice.volumeLabel")}
        />
      </TuneRow>

      {/* natural pauses — sentence-boundary breathing */}
      <div className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-line bg-surface-2/50 p-3 transition-colors hover:border-primary/50">
        <span className="grid min-w-0 gap-0.5" onClick={() => store.setPref("speechPauses", !store.speechPauses)}>
          <span className="flex items-center gap-1.5 text-xs font-bold leading-tight">
            <Wind className="size-3.5 text-primary" />
            {t("voice.pausesLabel")}
          </span>
          {!compact && (
            <span className="text-[0.625rem] leading-relaxed text-ink-faint">{t("voice.pausesHint")}</span>
          )}
        </span>
        <Switch
          checked={store.speechPauses}
          onCheckedChange={(v) => store.setPref("speechPauses", v)}
          aria-label={t("voice.pausesLabel")}
        />
      </div>

      {/* voice person + the grouped voice list */}
      <div
        className={cn(
          "grid gap-2 rounded-2xl border border-line bg-surface-2/50",
          compact ? "p-2.5" : "gap-2.5 p-3",
        )}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="grid min-w-0">
            <span className="flex items-center gap-1.5 text-xs font-bold leading-tight">
              <Mic className="size-3.5 text-primary" />
              {t("settings.a11y.voicePerson.label")}
            </span>
            {!compact && (
              <span className="text-[0.625rem] leading-tight text-ink-faint">
                {t("settings.a11y.voicePerson.hint")}
              </span>
            )}
          </span>
          <div className="flex shrink-0 items-center gap-0.5 rounded-lg border border-line bg-surface-2 p-0.5">
            {PERSONS.map(({ id, key }) => (
              <button
                key={id}
                type="button"
                onClick={() => pickPerson(id)}
                aria-pressed={person === id}
                className={cn(
                  "rounded-md px-2 py-1 text-[0.625rem] font-bold transition-colors",
                  person === id ? "bg-primary text-primary-ink shadow-sm" : "text-ink-faint hover:text-ink",
                )}
              >
                {t(`settings.a11y.voicePerson.${key}`)}
              </button>
            ))}
          </div>
        </div>
        <p className="mb-0 flex items-center gap-1.5 text-[0.625rem] font-black uppercase tracking-wider text-ink-faint">
          {t("voice.enginesTitle")}
        </p>
        <div
          className={cn("al-scroll-soft grid gap-0.5 overflow-y-auto pr-1", compact ? "max-h-36" : "max-h-64")}
          role="radiogroup"
          aria-label={t("settings.a11y.voicePerson.label")}
          aria-busy={!showVoiceList}
        >
          {!showVoiceList ? (
            // skeleton rows hold the list area while the engine enumerates voices.
            <SkeletonSettingsPanel groups={compact ? 3 : 5} className="py-1" />
          ) : (
            // the fresh voice list fades in over the skeleton footprint.
            <div className="al-content-reveal grid gap-0.5">
              <button
                type="button"
                role="radio"
                aria-checked={store.voiceURI == null}
                onClick={() => store.setPref("voiceURI", null)}
                className={cn(
                  "flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-left text-[0.6875rem] font-bold transition-colors",
                  store.voiceURI == null
                    ? "border-primary bg-primary-soft text-primary"
                    : "border-line text-ink-soft hover:border-primary/50",
                )}
              >
                {t("settings.a11y.voicePerson.voiceDefault")}
              </button>
              {grouped.female.length > 0 && (
                <GroupHeading label={t("settings.a11y.voicePerson.voiceFemale")} count={grouped.female.length} />
              )}
              {grouped.female.map(voiceRow)}
              {grouped.male.length > 0 && (
                <GroupHeading label={t("settings.a11y.voicePerson.voiceMale")} count={grouped.male.length} />
              )}
              {grouped.male.map(voiceRow)}
              {grouped.unknown.length > 0 && (
                <GroupHeading label={t("settings.a11y.voiceOther")} count={grouped.unknown.length} />
              )}
              {grouped.unknown.map(voiceRow)}
              {filtered.length === 0 && (
                <p className="mb-0 p-2 text-[0.625rem] leading-relaxed text-ink-faint">
                  {t("settings.a11y.voiceEmpty")}
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
