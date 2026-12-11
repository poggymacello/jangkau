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
    // Satu baris: sumber, waktu terbit, umur data, dan keterangan bukan kanal resmi
    // (keempatnya wajib, Peraturan MAGMA API Hack 2026 Bab 8 angka 1).
    <div
      className={cn(
        'flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] leading-relaxed text-muted-foreground',
        className
      )}
    >
      <span className='font-semibold text-foreground'>Sumber: MAGMA Indonesia, PVMBG</span>
      <span aria-hidden>·</span>
      <span className='tnum'>
        Terbit di MAGMA: {VOLCANO.publishedDate.replace(/ \d{4}$/, '')} {VOLCANO.publishedAt} WIB
      </span>
      <span aria-hidden>·</span>
      {age ? <span className={cn('tnum', age.stale && 'font-semibold text-silent')}>{age.label}</span> : <Fresh />}
      <span aria-hidden>·</span>
      <span>Bukan kanal peringatan resmi PVMBG</span>
    </div>
  )
}
