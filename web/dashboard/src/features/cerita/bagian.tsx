import { type ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { angkaLevel, type Tahap, waktuWita } from './data'

const LEVEL = {
  1: { roman: 'I', label: 'Normal', cls: 'bg-level-1 text-white' },
  2: { roman: 'II', label: 'Waspada', cls: 'bg-level-2 text-black' },
  3: { roman: 'III', label: 'Siaga', cls: 'bg-level-3 text-black' },
  4: { roman: 'IV', label: 'Awas', cls: 'bg-level-4 text-white' },
} as const

/** Level selalu warna dan teks, seperti di dasbor. */
export function LevelChip({ teks }: { teks: string | null }) {
  const n = angkaLevel(teks)
  if (!n) return null
  const l = LEVEL[n]
  return (
    <span className={cn('inline-flex h-6 items-center rounded-full px-2.5 text-[11px] font-bold', l.cls)}>
      Level {l.roman} {l.label}
    </span>
  )
}

/** Teks butir 1 verbatim, frasa yang diurai parser dibungkus <mark>. */
function TeksSorot({ t }: { t: Tahap }) {
  const out: ReactNode[] = []
  let i = 0
  for (const [k, s] of [...t.sorotan].sort((a, b) => a.awal - b.awal).entries()) {
    if (s.awal > i) out.push(t.butir_1.slice(i, s.awal))
    out.push(<mark key={k}>{t.butir_1.slice(s.awal, s.akhir)}</mark>)
    i = s.akhir
  }
  out.push(t.butir_1.slice(i))
  return <>{out}</>
}

/** Satu tahap zona: tanggal asli, level, dan teks rekomendasi apa adanya. */
export function KartuTahap({ t, j, statis = false }: { t: Tahap; j: number; statis?: boolean }) {
  const w = waktuWita(t.waktu_terbit)
  return (
    <div data-tahap={statis ? undefined : j} className={cn(!statis && 'cerita-tahap')}>
      <div className='flex flex-wrap items-center gap-x-2 gap-y-1'>
        <span className='text-lg font-extrabold tracking-tight tnum md:text-xl'>{w.tanggal}</span>
        <span className='text-sm text-white/60 tnum'>{w.jam}</span>
        <LevelChip teks={t.level_teks} />
      </div>
      <p className='mt-1.5 flex flex-wrap items-center gap-x-2 text-[10px] font-semibold tracking-wider text-white/50 uppercase md:mt-2 md:text-[11px]'>
        <span>Rekomendasi PVMBG · VAR {t.nomor}</span>
        {t.perlu_cek && (
          <span
            className='rounded-full border border-white/25 px-2 py-px tracking-normal text-white/80 normal-case'
            title={t.alasan_cek}
          >
            Perlu cek operator
          </span>
        )}
      </p>
      <p className='mt-1 text-[13.5px] leading-snug text-white/90 md:mt-1.5 md:text-[15px] md:leading-relaxed'>
        <TeksSorot t={t} />
      </p>
    </div>
  )
}

/** Baris atribusi wajib (Peraturan MAGMA API Hack 2026 Bab 8 angka 1). */
export function Atribusi({ terbit, statis = false }: { terbit: { tanggal: string; jam: string }; statis?: boolean }) {
  return (
    <footer
      className={cn(
        'z-30 flex flex-wrap items-center gap-x-1.5 px-3 py-1.5 text-[9.5px] leading-snug text-white/70 md:px-6 md:py-2 md:text-[11px] md:leading-relaxed',
        statis ? 'relative' : 'fixed inset-x-0 bottom-0 bg-gradient-to-t from-black/60 to-transparent'
      )}
    >
      <span className='font-semibold text-white'>Sumber: MAGMA Indonesia, PVMBG</span>
      <span aria-hidden>·</span>
      <span className='tnum'>
        Terbit di MAGMA: <span data-terbit>{`${terbit.tanggal} ${terbit.jam}`}</span>
      </span>
      <span aria-hidden>·</span>
      <span>Bukan kanal peringatan resmi PVMBG</span>
    </footer>
  )
}
