import { cn } from '@/lib/utils'
import { useApi } from '../api/store'
import { useTampilSimulasi } from '../api/sumber'
import { lengkap } from '../api/waktu'
import { VOLCANO } from '../data'
import { Fresh } from './fresh'

/**
 * Waktu terbit laporan resmi terbaru (mode api). Mode simulasi menampilkan jam skenario dengan
 * label jelas, bukan "Terbit di MAGMA", karena skenario Merapi itu rekaan.
 */
function Terbit({ waktu }: { waktu?: string | null }) {
  const dariStore = useApi((s) => s.kejadian?.atribusi.waktu_terbit ?? null)
  const terbit = waktu === undefined ? dariStore : waktu
  const simulasi = useTampilSimulasi()
  if (simulasi && waktu === undefined)
    return (
      <span className='tnum'>
        Skenario simulasi, pukul {VOLCANO.publishedAt.replace(':', '.')} WIB
      </span>
    )
  return (
    <span className='tnum'>
      Terbit di MAGMA: {terbit ? lengkap(terbit) : 'belum ada laporan'}
    </span>
  )
}

/** String atribusi wajib dari handover. */
export function Attribution({
  className,
  age,
  terbit,
}: {
  className?: string
  /** Waktu terbit laporan (ISO) bila halaman tidak memakai store dasbor, mis. lembar bertoken. */
  terbit?: string | null
  /** Ganti "Dicek Jangkau" dengan umur data lain, misalnya "Data di HP ini" di halaman pendaki. */
  age?: { label: string; stale: boolean }
}) {
  const simulasi = useTampilSimulasi()
  const replay = useApi((s) => s.health?.mode === 'replay') && !simulasi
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
      <Terbit waktu={terbit} />
      <span aria-hidden>·</span>
      {age ? <span className={cn('tnum', age.stale && 'font-semibold text-silent')}>{age.label}</span> : <Fresh />}
      <span aria-hidden>·</span>
      <span>Bukan kanal peringatan resmi PVMBG</span>
      {replay && (
        <>
          <span aria-hidden>·</span>
          <span className='font-semibold text-foreground'>Mode replay: data historis dari fixture</span>
        </>
      )}
    </div>
  )
}
