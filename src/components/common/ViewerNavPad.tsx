import { useTranslation } from 'react-i18next'
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Focus, ZoomIn, ZoomOut } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import type { SceneManager } from '@/three/scene/SceneManager'
import { cn } from '@/lib/utils'

/**
 * ViewerNavPad — mouse-free camera controls for the 3D viewer: orbit arrows,
 * zoom, and recenter. Every button is labelled, tooltipped and keyboard
 * accessible, mirroring the canvas key bindings (arrows / +− / 0). Sits in
 * the toolbar directly below the 3D viewport.
 */
export function ViewerNavPad({
  manager,
  className,
}: {
  manager: SceneManager | null
  className?: string
}) {
  const { t } = useTranslation()

  const tipBtn = (
    label: string,
    hint: string,
    icon: React.ReactNode,
    onClick: () => void,
  ) => (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="soft"
          size="icon-sm"
          aria-label={label}
          onClick={onClick}
        >
          {icon}
        </Button>
      </TooltipTrigger>
      <TooltipContent>
        <p className="font-bold">{label}</p>
        <p className="text-[0.6875rem] opacity-80">{hint}</p>
      </TooltipContent>
    </Tooltip>
  )

  return (
    <div className={cn('flex items-center gap-1', className)} role="group" aria-label={t('viewer.nav.camera')}>
      {tipBtn(t('viewer.nav.orbitLeft'), t('viewer.nav.orbitHint'), <ChevronLeft className="size-4" />, () =>
        manager?.nudgeOrbit(10, 0),
      )}
      {tipBtn(t('viewer.nav.tiltUp'), t('viewer.nav.orbitHint'), <ChevronUp className="size-4" />, () =>
        manager?.nudgeOrbit(0, 8),
      )}
      {tipBtn(t('viewer.nav.tiltDown'), t('viewer.nav.orbitHint'), <ChevronDown className="size-4" />, () =>
        manager?.nudgeOrbit(0, -8),
      )}
      {tipBtn(t('viewer.nav.orbitRight'), t('viewer.nav.orbitHint'), <ChevronRight className="size-4" />, () =>
        manager?.nudgeOrbit(-10, 0),
      )}
      {tipBtn(t('viewer.nav.zoomIn'), t('viewer.nav.zoomHint'), <ZoomIn className="size-4" />, () =>
        manager?.zoomBy(0.72),
      )}
      {tipBtn(t('viewer.nav.zoomOut'), t('viewer.nav.zoomHint'), <ZoomOut className="size-4" />, () =>
        manager?.zoomBy(1.4),
      )}
      {tipBtn(t('viewer.nav.recenter'), t('viewer.nav.recenterHint'), <Focus className="size-4" />, () =>
        manager?.resetView(),
      )}
    </div>
  )
}
