import { cn } from '@/lib/utils'
import { type AckStatus } from '../data'
import { STATUS } from './status-meta'

export function StatusDot({
  status,
  className,
  ping,
}: {
  status: AckStatus
  className?: string
  ping?: boolean
}) {
  return (
    <span className={cn('relative inline-flex size-2.5 shrink-0', className)}>
      {ping && (
        <span className='animate-jk-ping absolute inset-0 rounded-full bg-level-3' />
      )}
      <span
        className={cn(
          'relative size-full rounded-full',
          status === 'unsent'
            ? 'border-[1.5px] border-unsent bg-background'
            : STATUS[status].dot
        )}
      />
    </span>
  )
}

const LEVELS = {
  1: { roman: 'I', label: 'Normal', cls: 'bg-level-1 text-white' },
  2: { roman: 'II', label: 'Waspada', cls: 'bg-level-2 text-black' },
  3: { roman: 'III', label: 'Siaga', cls: 'bg-level-3 text-black' },
  4: { roman: 'IV', label: 'Awas', cls: 'bg-level-4 text-white' },
} as const

/** Level selalu warna + teks (aturan handover). */
export function LevelBadge({
  level,
  className,
}: {
  level: 1 | 2 | 3 | 4
  className?: string
}) {
  const l = LEVELS[level]
  return (
    <span
      className={cn(
        'inline-flex h-7 items-center gap-1.5 rounded-full ps-1 pe-3 text-xs font-bold',
        l.cls,
        className
      )}
    >
      <span className='grid h-5 min-w-5 place-items-center rounded-full bg-black/15 px-1 text-[11px] tnum'>
        {l.roman}
      </span>
      {l.label}
    </span>
  )
}

/** Tanda kawah: segitiga berwarna level. */
export function CraterMark({ className }: { className?: string }) {
  return (
    <svg viewBox='0 0 24 24' className={cn('size-5 drop-shadow', className)} aria-hidden='true'>
      <path
        d='M12 3.5 22 20.5H2Z'
        fill='var(--level-3)'
        stroke='white'
        strokeWidth='2'
        strokeLinejoin='round'
      />
    </svg>
  )
}

const WARNA_LEVEL = {
  1: 'bg-level-1 text-white',
  2: 'bg-level-2 text-black',
  3: 'bg-level-3 text-black',
  4: 'bg-level-4 text-white',
} as const

/**
 * Lencana level untuk data nyata: teks status resmi ditampilkan verbatim dari backend,
 * angka level hanya dipakai untuk memilih warna.
 */
export function LevelTeks({
  teks,
  level,
  className,
}: {
  teks: string | null | undefined
  level: 1 | 2 | 3 | 4 | null
  className?: string
}) {
  return (
    <span
      className={cn(
        'inline-flex h-7 items-center rounded-full px-3 text-xs font-bold whitespace-nowrap',
        level ? WARNA_LEVEL[level] : 'border bg-muted text-foreground',
        className
      )}
    >
      {teks || 'Status tidak tersedia'}
    </span>
  )
}
