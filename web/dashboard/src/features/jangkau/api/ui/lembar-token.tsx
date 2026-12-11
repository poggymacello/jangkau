/**
 * Lembar lokasi bertoken (/l/{token}) dari GET /api/lembar/{token}, dengan tampilan lembar Ari.
 * Tombol "Saya sudah menerima" memanggil POST /api/lembar/{token}/diterima.
 */
import { useEffect, useState } from 'react'
import { AlertTriangle, Check } from 'lucide-react'
import { Logo } from '@/assets/logo'
import { Attribution } from '../../components/attribution'
import { LevelTeks } from '../../components/status'
import { ambil, enc, GalatApi, minta, pesanDari } from '../client'
import { angkaLevel } from '../mappers'
import type { RespLembar } from '../types'
import { durasi, jam, lengkap, menitSejak } from '../waktu'

const PESAN_TOKEN: Record<number, string> = {
  404: 'Tautan tidak dikenal. Periksa kembali tautan yang Anda terima.',
  410: 'Tautan sudah kedaluwarsa. Minta tautan baru ke BPBD.',
  429: 'Terlalu banyak permintaan. Coba lagi sebentar.',
}

function Bingkai({ children }: { children: React.ReactNode }) {
  return (
    <div className='flex min-h-svh justify-center bg-muted/60 sm:items-start sm:py-8 dark:bg-black/40'>
      <main className='flex min-h-svh w-full max-w-[420px] flex-col overflow-hidden bg-background px-6 py-6 sm:min-h-0 sm:rounded-[2rem] sm:border sm:shadow-2xl'>
        <span className='inline-flex w-fit items-center gap-1.5 rounded-full bg-muted py-1 ps-1 pe-3 text-xs font-bold'>
          <Logo className='size-5' /> Jangkau
        </span>
        {children}
      </main>
    </div>
  )
}

export function LembarToken({ token }: { token: string }) {
  const [data, setData] = useState<RespLembar | null>(null)
  const [galat, setGalat] = useState<string | null>(null)
  const [diterima, setDiterima] = useState<string | null>(null)
  const [sibuk, setSibuk] = useState(false)

  useEffect(() => {
    let hidup = true
    ambil<RespLembar>(`/api/lembar/${enc(token)}`)
      .then((r) => {
        if (!hidup) return
        setData(r)
        if (r.diterima_pada) setDiterima(r.diterima_pada)
      })
      .catch((e) => {
        if (!hidup) return
        setGalat(
          e instanceof GalatApi && PESAN_TOKEN[e.status]
            ? PESAN_TOKEN[e.status]
            : pesanDari(e)
        )
      })
    return () => {
      hidup = false
    }
  }, [token])

  const konfirmasi = async () => {
    setSibuk(true)
    try {
      const r = await minta<{ diterima_pada: string }>(
        'POST',
        `/api/lembar/${enc(token)}/diterima`
      )
      setDiterima(r.diterima_pada)
    } catch (e) {
      if (e instanceof GalatApi && e.status === 409)
        setDiterima(data?.diterima_pada ?? new Date().toISOString())
      else
        setGalat(
          e instanceof GalatApi && PESAN_TOKEN[e.status]
            ? PESAN_TOKEN[e.status]
            : pesanDari(e)
        )
    } finally {
      setSibuk(false)
    }
  }

  if (!data)
    return (
      <Bingkai>
        {galat ? (
          <div
            role='alert'
            className='mt-6 flex gap-3 rounded-2xl bg-silent/10 p-4 ring-1 ring-silent/30'
          >
            <AlertTriangle className='mt-0.5 size-5 shrink-0 text-silent' />
            <p className='text-sm font-semibold'>{galat}</p>
          </div>
        ) : (
          <p className='mt-6 text-sm text-muted-foreground'>Memuat lembar…</p>
        )}
        <Attribution className='mt-auto pt-8' terbit={null} />
      </Bingkai>
    )

  const g = data.gunung
  const menit = menitSejak(data.atribusi.diambil_pada)
  return (
    <Bingkai>
      <div className='mt-5 flex flex-wrap items-center gap-2'>
        <span className='text-sm font-bold'>{g.nama}</span>
        <LevelTeks
          teks={g.status_teks}
          level={angkaLevel(g.status_teks, g.level)}
        />
      </div>
      <p className='mt-4 text-sm font-semibold text-muted-foreground'>
        {data.lokasi.nama ?? data.lokasi.id}
      </p>
      <h1 className='mt-1 text-[1.6rem] leading-[1.15] font-extrabold tracking-tight text-balance'>
        {data.keterangan_zona ??
          'Status lokasi terhadap zona belum dapat dihitung'}
      </h1>
      <p className='mt-2 text-sm text-muted-foreground tnum'>
        {data.jarak_km != null &&
          `${data.jarak_km.toLocaleString('id-ID', { maximumFractionDigits: 1 })} km dari kawah · `}
        {data.rekomendasi.label}
      </p>

      <figure className='mt-5 rounded-2xl bg-muted/70 p-4'>
        <figcaption className='text-[11px] font-bold tracking-wider text-muted-foreground uppercase'>
          Teks rekomendasi resmi PVMBG
        </figcaption>
        <blockquote
          lang='id'
          className='mt-1.5 text-[15px] leading-relaxed whitespace-pre-line'
        >
          {data.rekomendasi.teks_asli || '(teks rekomendasi kosong di sumber)'}
        </blockquote>
        {data.zona_aktif &&
          data.zona_aktif.label !== data.rekomendasi.label && (
            <p className='mt-3 border-t pt-2 text-xs text-muted-foreground'>
              Rekomendasi yang berlaku sekarang: {data.zona_aktif.label}.{' '}
              {data.zona_aktif.teks_asli}
            </p>
          )}
      </figure>

      {data.kejadian && (
        <p className='mt-3 text-xs text-muted-foreground tnum'>
          Pemicu: {data.kejadian.jenis} {lengkap(data.kejadian.waktu_terbit)}
          {data.kejadian.level_teks ? ` · ${data.kejadian.level_teks}` : ''}
        </p>
      )}

      <div className='mt-6'>
        {diterima ? (
          <div
            role='status'
            className='flex h-16 items-center justify-center gap-2.5 rounded-2xl bg-received text-base font-extrabold text-white'
          >
            <span className='grid size-7 place-items-center rounded-full bg-white/25'>
              <Check className='size-4' strokeWidth={3} />
            </span>
            Diterima {jam(diterima)} WIB
          </div>
        ) : (
          <button
            type='button'
            disabled={sibuk}
            onClick={() => void konfirmasi()}
            className='h-16 w-full rounded-2xl bg-primary text-base font-extrabold tracking-wide text-primary-foreground shadow-lg transition-transform active:scale-[0.98] disabled:opacity-60'
          >
            SAYA SUDAH MENERIMA
          </button>
        )}
        {galat && (
          <p role='alert' className='mt-2 text-xs text-destructive'>
            {galat}
          </p>
        )}
        <p className='mt-2 text-center text-[11px] text-muted-foreground'>
          Tautan berlaku sampai {lengkap(data.kedaluwarsa)}
        </p>
      </div>

      <Attribution
        className='mt-auto pt-8'
        terbit={data.atribusi.waktu_terbit}
        age={{
          label:
            menit === null
              ? 'Dicek Jangkau: tidak diketahui'
              : `Dicek Jangkau: ${menit < 1 ? 'baru saja' : `${durasi(menit)} lalu`}`,
          stale: menit === null || menit > 15,
        }}
      />
    </Bingkai>
  )
}
