import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Square, Volume2 } from 'lucide-react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { onSpeechChange, speak, speechSupported, stopSpeech } from '@/lib/speech'

/**
 * SpeakButton — the little speaker icon that reads a piece of content aloud
 * (element names with their Latin term, summaries, step narrations, …).
 * Click again to stop; clicking another one swaps the playback.
 * Hidden automatically in browsers without the Web Speech API. An optional
 * `lang` hint (BCP-47) routes the utterance through speech.ts's voice
 * resolution for that locale — quiz rounds pass the app language so spoken
 * rounds follow the interface language.
 */
export function SpeakButton({
  id,
  text,
  label,
  size = 'md',
  className,
  lang,
}: {
  id: string
  text: string
  label?: string
  size?: 'sm' | 'md'
  className?: string
  lang?: string
}) {
  const { t } = useTranslation()
  const [active, setActive] = useState(false)

  useEffect(() => onSpeechChange((a) => setActive(a === id)), [id])

  if (!speechSupported() || !text.trim()) return null

  const aria = active ? t('common.stopVoice') : (label ?? t('common.readAloud'))

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          onClick={() => (active ? stopSpeech() : speak(id, text, { lang }))}
          aria-label={aria}
          aria-pressed={active}
          className={cn(
            'grid shrink-0 place-items-center rounded-lg transition-all print:hidden',
            size === 'sm' ? 'size-7' : 'size-8',
            active
              ? 'bg-primary text-primary-ink shadow-sm'
              : 'text-ink-faint hover:bg-primary-soft hover:text-primary',
            className,
          )}
        >
          {active ? (
            <Square className={size === 'sm' ? 'size-3' : 'size-3.5'} />
          ) : (
            <Volume2 className={size === 'sm' ? 'size-3.5' : 'size-4'} />
          )}
        </button>
      </TooltipTrigger>
      <TooltipContent>{aria}</TooltipContent>
    </Tooltip>
  )
}
