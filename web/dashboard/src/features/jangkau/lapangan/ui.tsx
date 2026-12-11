import { RadioTower, Smartphone } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { Position } from './schema'
import { ageOf } from './store'
import { fmtAgo } from './time'

const TONE = {
  ok: 'bg-received/12 text-received ring-received/30',
  warn: 'bg-waiting/15 text-[color-mix(in_oklab,var(--waiting)_65%,var(--foreground))] ring-waiting/40',
  bad: 'bg-silent/12 text-silent ring-silent/30',
  muted: 'bg-muted text-muted-foreground ring-border',
  stale: 'stale-stripes bg-background text-silent ring-silent/30',
}
export type Tone = keyof typeof TONE

export function Chip({
  tone,
  children,
  className,
}: {
  tone: Tone
  children: React.ReactNode
  className?: string
}) {
  return (
    <span
      className={cn(
        'inline-flex h-6 items-center gap-1 rounded-full px-2 text-[11px] font-semibold whitespace-nowrap ring-1 ring-inset',
        TONE[tone],
        className
      )}
    >
      {children}
    </span>
  )
}

/** "X mnt lalu" dengan ikon sumber. Lewat 30 menit memakai gaya data basi. */
export function LastPos({
  p,
  className,
}: {
  p: Position | undefined
  className?: string
}) {
  if (!p)
    return (
      <span className={cn('text-muted-foreground', className)}>
        Belum ada posisi
      </span>
    )
  const age = ageOf(p.recordedAt)
  const Icon = p.source === 'lora' ? RadioTower : Smartphone
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap tnum',
        age === 'aging' &&
          'text-[color-mix(in_oklab,var(--waiting)_65%,var(--foreground))]',
        age === 'stale' &&
          'rounded stale-stripes px-1 font-semibold text-silent',
        className
      )}
      title={p.source === 'lora' ? 'Lewat pelacak LoRa' : 'Lewat HP pendaki'}
    >
      <Icon
        className='size-3.5 shrink-0'
        aria-label={p.source === 'lora' ? 'LoRa' : 'HP'}
      />
      {fmtAgo(p.recordedAt)}
    </span>
  )
}
