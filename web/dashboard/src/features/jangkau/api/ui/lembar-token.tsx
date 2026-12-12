/**
 * Lembar lokasi bertoken (/l/{token}) dari GET /api/lembar/{token}, dengan tampilan lembar Ari.
 * Tombol "Saya sudah menerima" memanggil POST /api/lembar/{token}/diterima.
 *
 * - Salinan terakhir disimpan di HP; tanpa sinyal, salinan itu tampil dengan label usang.
 * - Kutipan resmi bertanggal (F10), notifikasi Web Push (F12), cetak / simpan PDF (F13).
 */
import { useCallback, useEffect, useState } from 'react'
import {
  AlertTriangle,
  Bell,
  BellOff,
  Check,
  CloudOff,
  Printer,
} from 'lucide-react'
import { Logo } from '@/assets/logo'
import { Attribution } from '../../components/attribution'
import { LevelTeks } from '../../components/status'
import { ambil, enc, GalatApi, minta, pesanDari } from '../client'
import {
  bacaLembar,
  bacaTertunda,
  hapusTertunda,
  simpanLembar,
  simpanTertunda,
} from '../lembar-offline'
import { angkaLevel } from '../mappers'
import {
  aktifkanPush,
  keadaanPush,
  matikanPush,
  pushDidukung,
  type KeadaanPush,
} from '../push'
import type { LinimasaLembar, RespLembar } from '../types'
import { durasi, jam, lengkap, menitSejak } from '../waktu'
import { KartuKutipan } from './kutipan'

const PESAN_TOKEN: Record<number, string> = {
  404: 'Tautan tidak dikenal. Periksa kembali tautan yang Anda terima.',
  410: 'Tautan sudah kedaluwarsa. Minta tautan baru ke BPBD.',
  429: 'Terlalu banyak permintaan. Coba lagi sebentar.',
}

const pesanToken = (e: unknown) =>
  e instanceof GalatApi && PESAN_TOKEN[e.status]
    ? PESAN_TOKEN[e.status]
    : pesanDari(e)

export function Bingkai({ children }: { children: React.ReactNode }) {
  return (
    <div className='flex min-h-svh justify-center bg-muted/60 sm:items-start sm:py-8 dark:bg-black/40 print:block print:min-h-0 print:bg-white print:p-0'>
      <main className='flex min-h-svh w-full max-w-[420px] flex-col overflow-hidden bg-background px-6 py-6 sm:min-h-0 sm:rounded-[2rem] sm:border sm:shadow-2xl print:max-w-none print:min-h-0 print:rounded-none print:border-0 print:shadow-none'>
        <span className='inline-flex w-fit items-center gap-1.5 rounded-full bg-muted py-1 ps-1 pe-3 text-xs font-bold'>
          <Logo className='size-5' /> Jangkau
        </span>
        {children}
      </main>
    </div>
  )
}

/**
 * VEN/VONA/STATUS sejak rekomendasi ini terbit, terbaru dulu. Erupsi kecil berulang (saat zona
 * tidak berubah) masuk ke sini, bukan menjadi lembar baru. Teks resmi tetap verbatim.
 */
function KejadianSejak({ data }: { data: RespLembar['linimasa'] }) {
  if (!data || data.jumlah === 0) return null
  const lebih = data.jumlah - data.data.length
  const baris = (k: LinimasaLembar['data'][number]) => (
    <span className='tnum'>
      <span className='font-semibold'>{k.jenis}</span> {lengkap(k.waktu_terbit)}
      {k.level_teks ? ` · ${k.level_teks}` : ''}
    </span>
  )
  return (
    <section className='mt-4' aria-labelledby='judul-linimasa'>
      <h2
        id='judul-linimasa'
        className='text-[11px] font-bold tracking-wider text-muted-foreground uppercase'
      >
        {data.sampai ? 'Selama' : 'Sejak'} rekomendasi ini · {data.jumlah}{' '}
        kejadian
      </h2>
      <ol className='mt-1.5 divide-y rounded-2xl bg-muted/70 text-xs'>
        {data.data.map((k) => (
          <li key={`${k.jenis}:${k.nomor}`} className='px-4 py-2'>
            {k.teks_ringkas ? (
              <details>
                <summary className='cursor-pointer'>{baris(k)}</summary>
                <p
                  lang='id'
                  className='mt-1 whitespace-pre-line text-muted-foreground'
                >
                  {k.teks_ringkas}
                </p>
              </details>
            ) : (
              baris(k)
            )}
          </li>
        ))}
      </ol>
      {lebih > 0 && (
        <p className='mt-1 text-xs text-muted-foreground'>
          {lebih} kejadian lebih lama tidak ditampilkan.
        </p>
      )}
    </section>
  )
}

const LABEL_PUSH: Record<KeadaanPush, string> = {
  'tidak-didukung': 'Peramban ini tidak mendukung notifikasi.',
  'belum-dikonfigurasi': 'Notifikasi belum diaktifkan oleh BPBD.',
  ditolak:
    'Izin notifikasi ditolak. Ubah di pengaturan peramban bila ingin mengaktifkan.',
  mati: '',
  aktif: 'Notifikasi aktif. Lembar berikutnya untuk lokasi ini akan muncul di HP ini.',
}

function TombolNotifikasi({ token }: { token: string }) {
  const [keadaan, setKeadaan] = useState<KeadaanPush | null>(null)
  const [sibuk, setSibuk] = useState(false)
  const [galat, setGalat] = useState<string | null>(null)

  useEffect(() => {
    let hidup = true
    void keadaanPush().then((k) => hidup && setKeadaan(k))
    return () => {
      hidup = false
    }
  }, [])

  if (!pushDidukung() || keadaan === null || keadaan === 'tidak-didukung')
    return null
  const aktif = keadaan === 'aktif'
  const ubah = async () => {
    setSibuk(true)
    setGalat(null)
    try {
      setKeadaan(aktif ? await matikanPush(token) : await aktifkanPush(token))
    } catch (e) {
      setGalat(pesanToken(e))
    } finally {
      setSibuk(false)
    }
  }
  return (
    <div className='mt-4 print:hidden'>
      <button
        type='button'
        disabled={sibuk || keadaan === 'ditolak'}
        onClick={() => void ubah()}
        className='inline-flex h-10 items-center gap-2 rounded-xl border px-3 text-sm font-semibold disabled:opacity-60'
      >
        {aktif ? <BellOff className='size-4' /> : <Bell className='size-4' />}
        {aktif ? 'Matikan notifikasi' : 'Beri tahu saya bila ada lembar baru'}
      </button>
      {(LABEL_PUSH[keadaan] || galat) && (
        <p className='mt-1.5 text-xs text-muted-foreground' role='status'>
          {galat ?? LABEL_PUSH[keadaan]}
        </p>
      )}
    </div>
  )
}

export function LembarToken({ token }: { token: string }) {
  const [data, setData] = useState<RespLembar | null>(null)
  const [dariSalinan, setDariSalinan] = useState<string | null>(null)
  const [galat, setGalat] = useState<string | null>(null)
  const [diterima, setDiterima] = useState<string | null>(null)
  const [sibuk, setSibuk] = useState(false)

  useEffect(() => {
    let hidup = true
    ambil<RespLembar>(`/api/lembar/${enc(token)}`)
      .then((r) => {
        if (!hidup) return
        setData(r)
        setDariSalinan(null)
        if (r.diterima_pada) setDiterima(r.diterima_pada)
        void simpanLembar(token, r)
      })
      .catch(async (e) => {
        if (!hidup) return
        // Tanpa sinyal (status 0): tampilkan salinan terakhir di HP bila ada.
        if (e instanceof GalatApi && e.status === 0) {
          const s = await bacaLembar(token)
          if (!hidup) return
          if (s) {
            setData(s.data)
            setDariSalinan(s.disimpan_pada)
            if (s.data.diterima_pada) setDiterima(s.data.diterima_pada)
            return
          }
        }
        setGalat(pesanToken(e))
      })
    return () => {
      hidup = false
    }
  }, [token])

  /** Jam tombol ditekan saat belum ada sinyal; dikirim ulang otomatis. */
  const [tertunda, setTertunda] = useState<string | null>(null)

  const tandaiDiterima = useCallback(
    (waktu: string) => {
      setDiterima(waktu)
      setTertunda(null)
      void hapusTertunda(token)
      setData((d) => {
        if (d)
          void simpanLembar(token, {
            ...d,
            sudah_diterima: true,
            diterima_pada: waktu,
          })
        return d
      })
    },
    [token]
  )

  /** Kirim konfirmasi. `ditekanPada` diisi bila ini kiriman ulang dari antrean di HP. */
  const kirimKonfirmasi = useCallback(
    async (ditekanPada: string | null) => {
      try {
        const r = await minta<{ diterima_pada: string }>(
          'POST',
          `/api/lembar/${enc(token)}/diterima`,
          ditekanPada ? { ditekan_pada: ditekanPada } : undefined
        )
        tandaiDiterima(r.diterima_pada)
        setGalat(null)
      } catch (e) {
        if (e instanceof GalatApi && e.status === 409) {
          // sudah tercatat di server (mis. kiriman ulang sebelumnya sampai)
          tandaiDiterima(ditekanPada ?? new Date().toISOString())
        } else if (e instanceof GalatApi && e.status === 0) {
          const jamTekan = ditekanPada ?? new Date().toISOString()
          setTertunda(jamTekan)
          void simpanTertunda(token, jamTekan)
        } else {
          setTertunda(null)
          void hapusTertunda(token)
          setGalat(pesanToken(e))
        }
      }
    },
    [token, tandaiDiterima]
  )

  const konfirmasi = async () => {
    setSibuk(true)
    setGalat(null)
    try {
      await kirimKonfirmasi(null)
    } finally {
      setSibuk(false)
    }
  }

  // Antrean dari kunjungan sebelumnya (tombol ditekan tanpa sinyal, lalu halaman ditutup).
  useEffect(() => {
    let hidup = true
    void bacaTertunda(token).then((t) => {
      if (hidup && t) setTertunda(t)
    })
    return () => {
      hidup = false
    }
  }, [token])

  // Kirim ulang saat sinyal kembali, dan berkala selama masih tertunda.
  useEffect(() => {
    if (!tertunda || diterima) return
    const coba = () => void kirimKonfirmasi(tertunda)
    coba()
    window.addEventListener('online', coba)
    const id = window.setInterval(coba, 15_000)
    return () => {
      window.removeEventListener('online', coba)
      window.clearInterval(id)
    }
  }, [tertunda, diterima, kirimKonfirmasi])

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
  const menit = menitSejak(dariSalinan ?? data.atribusi.diambil_pada)
  return (
    <Bingkai>
      {dariSalinan && (
        <div
          role='status'
          className='mt-4 flex gap-2 rounded-xl bg-silent/10 p-3 text-xs ring-1 ring-silent/30'
        >
          <AlertTriangle className='size-4 shrink-0 text-silent' />
          <span>
            Tidak ada sinyal. Ini salinan di HP dari {lengkap(dariSalinan)},
            mungkin sudah usang.
          </span>
        </div>
      )}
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

      <KartuKutipan data={data.kutipan_resmi ?? []} className='mt-3' />

      {data.kejadian && (
        <p className='mt-3 text-xs text-muted-foreground tnum'>
          Pemicu: {data.kejadian.jenis} {lengkap(data.kejadian.waktu_terbit)}
          {data.kejadian.level_teks ? ` · ${data.kejadian.level_teks}` : ''}
        </p>
      )}

      <KejadianSejak data={data.linimasa} />

      <div className='mt-6'>
        {diterima ? (
          <div
            role='status'
            className='flex h-16 items-center justify-center gap-2.5 rounded-2xl bg-received text-base font-extrabold text-white print:h-auto print:bg-transparent print:text-black'
          >
            <span className='grid size-7 place-items-center rounded-full bg-white/25 print:hidden'>
              <Check className='size-4' strokeWidth={3} />
            </span>
            Diterima {jam(diterima)} WIB
          </div>
        ) : tertunda ? (
          <div
            role='status'
            className='flex gap-3 rounded-2xl bg-silent/10 p-4 ring-1 ring-silent/30'
          >
            <CloudOff className='mt-0.5 size-5 shrink-0 text-silent' />
            <div className='text-sm'>
              <p className='font-bold'>
                Tersimpan di HP pukul {jam(tertunda)} WIB
              </p>
              <p className='mt-0.5 text-muted-foreground'>
                Belum ada sinyal. Konfirmasi terkirim otomatis begitu sinyal
                kembali, dengan jam tekan ini. Tidak perlu menekan lagi.
              </p>
            </div>
          </div>
        ) : (
          <button
            type='button'
            disabled={sibuk}
            onClick={() => void konfirmasi()}
            className='h-16 w-full rounded-2xl bg-primary text-base font-extrabold tracking-wide text-primary-foreground shadow-lg transition-transform active:scale-[0.98] disabled:opacity-60 print:hidden'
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

      <TombolNotifikasi token={token} />
      <button
        type='button'
        onClick={() => window.print()}
        className='mt-3 inline-flex h-10 w-fit items-center gap-2 rounded-xl border px-3 text-sm font-semibold print:hidden'
      >
        <Printer className='size-4' /> Cetak atau simpan PDF
      </button>

      <Attribution
        className='mt-auto pt-8'
        terbit={data.atribusi.waktu_terbit}
        age={{
          label: dariSalinan
            ? `Salinan di HP: ${menit === null || menit < 1 ? 'baru saja' : `${durasi(menit)} lalu`}`
            : data.mode === 'replay'
              ? 'Mode replay: data historis PVMBG'
              : menit === null
                ? 'Dicek Jangkau: tidak diketahui'
                : `Dicek Jangkau: ${menit < 1 ? 'baru saja' : `${durasi(menit)} lalu`}`,
          stale:
            dariSalinan !== null ||
            (data.mode !== 'replay' && (menit === null || menit > 15)),
        }}
      />
    </Bingkai>
  )
}
