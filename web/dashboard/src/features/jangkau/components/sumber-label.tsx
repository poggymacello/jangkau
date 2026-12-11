import { FlaskConical } from 'lucide-react'
import { cn } from '@/lib/utils'
import { KonteksSimulasi, LABEL_SIMULASI } from '../api/sumber'

/**
 * Pita permanen untuk tampilan yang tidak memakai data MAGMA: skenario Merapi (mode simulasi),
 * modul pendaki, dan lapisan LoRa. Tidak bisa ditutup.
 */
export function SimulasiStrip({
  className,
  teks = LABEL_SIMULASI,
}: {
  className?: string
  teks?: string
}) {
  return (
    <div
      role='note'
      className={cn(
        'flex items-center justify-center gap-2 border-b stale-stripes px-4 py-1.5 text-center text-[11px] font-extrabold tracking-wider text-foreground uppercase',
        className
      )}
    >
      <FlaskConical className='size-3.5 shrink-0' aria-hidden />
      <span>{teks}</span>
    </div>
  )
}

/** Versi kecil untuk di atas peta. */
export function SimulasiChip({
  teks = 'Simulasi',
  className,
}: {
  teks?: string
  className?: string
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border bg-background/85 px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap text-muted-foreground shadow-sm backdrop-blur',
        className
      )}
    >
      <FlaskConical className='size-3' /> {teks}
    </span>
  )
}

/**
 * Bungkus halaman yang datanya simulasi: pita permanen + Attribution/Fresh/PageHeader di
 * dalamnya memakai nilai skenario, bukan data backend.
 */
export function SimulasiScope({
  children,
  teks,
}: {
  children: React.ReactNode
  teks?: string
}) {
  return (
    <KonteksSimulasi.Provider value>
      <SimulasiStrip teks={teks} />
      {children}
    </KonteksSimulasi.Provider>
  )
}
