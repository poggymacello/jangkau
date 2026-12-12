import { cn } from '@/lib/utils'
import { useTampilSimulasi } from '../api/sumber'
import { useUmurData } from '../api/umur'
import { durasi } from '../api/waktu'
import { useJangkau } from '../store'

/** Umur data. Live: hijau berdenyut. Basi: merah. */
export function Fresh({ className }: { className?: string }) {
  return useTampilSimulasi() ? (
    <FreshSimulasi className={className} />
  ) : (
    <FreshApi className={className} />
  )
}

function Titik({ stale }: { stale: boolean }) {
  return (
    <span className='relative inline-flex size-1.5'>
      {!stale && (
        <span className='absolute inset-0 animate-jk-ping rounded-full bg-received' />
      )}
      <span
        className={cn(
          'relative size-full rounded-full',
          stale ? 'bg-silent' : 'bg-received'
        )}
      />
    </span>
  )
}

function FreshSimulasi({ className }: { className?: string }) {
  const stale = useJangkau((s) => s.mode === 'stale')
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5',
        stale && 'font-semibold text-silent',
        className
      )}
    >
      <Titik stale={stale} />
      {/* Tanpa umur data palsu: skenario rekaan tidak pernah dicek dari MAGMA. */}
      {stale ? 'Data skenario rekaan, contoh data usang' : 'Data skenario rekaan'}
    </span>
  )
}

function FreshApi({ className }: { className?: string }) {
  const { menit, stale } = useUmurData()
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5',
        stale && 'font-semibold text-silent',
        className
      )}
    >
      <Titik stale={stale} />
      {menit === null
        ? 'Dicek Jangkau: belum ada data dari sumber'
        : `Dicek Jangkau: ${menit < 1 ? 'baru saja' : `${durasi(menit)} lalu`}${stale ? ', mungkin usang' : ''}`}
    </span>
  )
}
