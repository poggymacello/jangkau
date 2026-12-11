import { cn } from '@/lib/utils'
import { VOLCANO } from '../data'
import { Fresh } from './fresh'

/** String atribusi wajib dari handover. */
export function Attribution({
  className,
  age,
}: {
  className?: string
  /** Ganti "Dicek Jangkau" dengan umur data lain, misalnya "Data di HP ini" di halaman pendaki. */
  age?: { label: string; stale: boolean }
}) {
  return (
    <div className={cn('space-y-0.5 text-[11px] leading-relaxed text-muted-foreground', className)}>
      <div className='flex flex-wrap items-center gap-x-2 gap-y-0.5'>
        <span className='font-semibold text-foreground'>Sumber: MAGMA Indonesia, PVMBG</span>
        <span aria-hidden>·</span>
        <span className='tnum'>
          Terbit di MAGMA: {VOLCANO.publishedDate} {VOLCANO.publishedAt} WIB
        </span>
        <span aria-hidden>·</span>
        {age ? <span className={cn('tnum', age.stale && 'font-semibold text-silent')}>{age.label}</span> : <Fresh />}
      </div>
      <div>Jangkau bukan kanal peringatan resmi PVMBG.</div>
    </div>
  )
}
