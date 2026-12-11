import { Footprints, Map as MapIcon, Mountain, Rotate3d, Satellite } from 'lucide-react'
import { cn } from '@/lib/utils'
import { BASEMAPS, type Basemap } from '../map-style'
import { useLapangan } from '../lapangan/store'

const ICON = { peta: MapIcon, topo: Mountain, satelit: Satellite }

const shell = 'flex items-center rounded-full border bg-background/85 p-0.5 shadow-sm backdrop-blur'
const item =
  'inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground'
const on = 'bg-primary text-primary-foreground hover:text-primary-foreground'

export function BasemapSwitcher({
  base,
  onBase,
  threeD,
  onThreeD,
  className,
}: {
  base: Basemap
  onBase: (b: Basemap) => void
  threeD?: boolean
  onThreeD?: (v: boolean) => void
  className?: string
}) {
  return (
    <div className={cn('flex items-center gap-1.5', className)}>
      <div role='radiogroup' aria-label='Gaya peta' className={shell}>
        {BASEMAPS.map((b) => {
          const Icon = ICON[b.id]
          return (
            <button
              key={b.id}
              type='button'
              role='radio'
              aria-checked={base === b.id}
              onClick={() => onBase(b.id)}
              className={cn(item, base === b.id && on)}
            >
              <Icon className='size-3.5' />
              <span className='max-sm:sr-only'>{b.label}</span>
            </button>
          )
        })}
      </div>
      {onThreeD && (
        <div className={shell}>
          <button
            type='button'
            aria-pressed={threeD}
            onClick={() => onThreeD(!threeD)}
            className={cn(item, threeD && on)}
          >
            <Rotate3d className='size-3.5' /> 3D
          </button>
        </div>
      )}
    </div>
  )
}

/** Tombol lapisan "Pendaki & perangkat". */
export function FieldToggle({ className }: { className?: string }) {
  const layer = useLapangan((s) => s.layer)
  const setLayer = useLapangan((s) => s.setLayer)
  return (
    <div className={cn(shell, className)}>
      <button type='button' aria-pressed={layer} onClick={() => setLayer(!layer)} className={cn(item, layer && on)}>
        <Footprints className='size-3.5' />
        <span className='max-sm:sr-only'>Pendaki &amp; perangkat</span>
      </button>
    </div>
  )
}
