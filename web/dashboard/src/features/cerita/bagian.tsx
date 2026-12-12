import { type ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { angkaLevel, type Tahap, waktuWita } from './data'

const LEVEL = {
  1: { roman: 'I', label: 'Normal', titik: 'bg-level-1' },
  2: { roman: 'II', label: 'Waspada', titik: 'bg-level-2' },
  3: { roman: 'III', label: 'Siaga', titik: 'bg-level-3' },
  4: { roman: 'IV', label: 'Awas', titik: 'bg-level-4' },
} as const

/** Nomor butir di depan teks ("1.") tidak ikut ditampilkan; isi kalimat tetap verbatim. */
const awalIsi = (s: string) => /^\s*\d+\.\s*/.exec(s)?.[0].length ?? 0

/** Teks butir 1 verbatim, frasa yang diurai parser dibungkus <mark>. */
function TeksSorot({ t }: { t: Tahap }) {
  const out: ReactNode[] = []
  let i = awalIsi(t.butir_1)
  for (const [k, s] of [...t.sorotan].sort((a, b) => a.awal - b.awal).entries()) {
    if (s.awal > i) out.push(t.butir_1.slice(i, s.awal))
    out.push(<mark key={k}>{t.butir_1.slice(Math.max(i, s.awal), s.akhir)}</mark>)
    i = s.akhir
  }
  out.push(t.butir_1.slice(i))
  return <>{out}</>
}

/** Satu tahap zona: tanggal asli dan level sebagai subteks, kalimat rekomendasi sebagai teks utama. */
export function KartuTahap({ t, j, statis = false }: { t: Tahap; j: number; statis?: boolean }) {
  const n = angkaLevel(t.level_teks)
  return (
    <div data-tahap={statis ? undefined : j} className={cn(!statis && 'cerita-tahap')}>
      <p className='flex items-center gap-2 text-xs font-semibold tracking-[0.14em] text-white/70 uppercase tnum md:text-[13px]'>
        {n && <span className={cn('size-2 rounded-full', LEVEL[n].titik)} aria-hidden />}
        {waktuWita(t.waktu_terbit).tanggal}
        {n && ` · Level ${LEVEL[n].roman} ${LEVEL[n].label}`}
      </p>
      <p className='cerita-kalimat mt-3 text-[16px] leading-snug font-medium text-white md:mt-4 md:text-[24px] md:leading-[1.32]'>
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
