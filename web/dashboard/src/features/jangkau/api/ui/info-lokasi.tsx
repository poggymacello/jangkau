/**
 * Halaman info resmi publik per lokasi (/info/{lokasi_id}, PRD F10). Tanpa login, tanpa token.
 * Warga memindai QR yang ditempel di balai desa, pos, atau dermaga. Isinya status resmi,
 * teks rekomendasi verbatim, kutipan resmi bertanggal, dan riwayat laporan terakhir.
 * QR dibuat di peramban dengan uqr (MIT); tombol cetak menghasilkan poster A4.
 */
import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, ExternalLink, Printer } from 'lucide-react'
import { renderSVG } from 'uqr'
import { Attribution } from '../../components/attribution'
import { LevelTeks } from '../../components/status'
import { ambil, enc, GalatApi, pesanDari } from '../client'
import { angkaLevel } from '../mappers'
import type { RespInfo } from '../types'
import { durasi, lengkap, menitSejak } from '../waktu'
import { KartuKutipan } from './kutipan'
import { Bingkai } from './lembar-token'

function urlResmi(u: string | null): string | null {
  if (!u) return null
  try {
    const x = new URL(u)
    return x.protocol === 'https:' ? x.toString() : null
  } catch {
    return null
  }
}

function QrHalaman({ lokasiId }: { lokasiId: string }) {
  const url = `${window.location.origin}/info/${enc(lokasiId)}`
  const svg = useMemo(() => renderSVG(url, { border: 1 }), [url])
  return (
    <div className='mt-6 flex items-center gap-4 rounded-2xl border p-4 print:mt-10 print:border-2'>
      <div
        className='size-28 shrink-0 rounded-lg bg-white p-1 print:size-48 [&_svg]:size-full'
        role='img'
        aria-label='Kode QR menuju halaman info lokasi ini'
        dangerouslySetInnerHTML={{ __html: svg }}
      />
      <div className='min-w-0 text-sm'>
        <div className='font-bold'>Pindai untuk info terbaru</div>
        <p className='mt-1 text-muted-foreground'>
          Halaman ini selalu menampilkan rekomendasi resmi PVMBG yang berlaku
          dan waktu terbitnya.
        </p>
        <code className='mt-1 block truncate text-[11px] text-muted-foreground'>
          {url}
        </code>
      </div>
    </div>
  )
}

export function InfoLokasi({ lokasiId }: { lokasiId: string }) {
  const [data, setData] = useState<RespInfo | null>(null)
  const [galat, setGalat] = useState<string | null>(null)

  useEffect(() => {
    let hidup = true
    ambil<RespInfo>(`/api/info/${enc(lokasiId)}`)
      .then((r) => hidup && setData(r))
      .catch(
        (e) =>
          hidup &&
          setGalat(
            e instanceof GalatApi && e.status === 404
              ? 'Lokasi tidak ditemukan. Periksa kembali kode QR.'
              : pesanDari(e)
          )
      )
    return () => {
      hidup = false
    }
  }, [lokasiId])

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
          <p className='mt-6 text-sm text-muted-foreground'>Memuat info…</p>
        )}
        <Attribution className='mt-auto pt-8' terbit={null} />
      </Bingkai>
    )

  const g = data.gunung
  const menit = menitSejak(data.atribusi.diambil_pada)
  return (
    <Bingkai>
      <p className='mt-5 text-[11px] font-bold tracking-wider text-muted-foreground uppercase'>
        Info resmi untuk lokasi
      </p>
      <h1 className='mt-1 text-[1.6rem] leading-[1.15] font-extrabold tracking-tight text-balance'>
        {data.lokasi.nama}
      </h1>
      <div className='mt-3 flex flex-wrap items-center gap-2'>
        <span className='text-sm font-bold'>{g.nama}</span>
        <LevelTeks
          teks={g.status_teks}
          level={angkaLevel(g.status_teks, g.level)}
        />
      </div>
      <p className='mt-3 text-base font-semibold'>
        {data.keterangan_zona ?? 'Belum ada rekomendasi jarak yang terpetakan'}
      </p>
      {data.jarak_km != null && (
        <p className='mt-1 text-sm text-muted-foreground tnum'>
          {data.jarak_km.toLocaleString('id-ID', { maximumFractionDigits: 1 })}{' '}
          km dari kawah
        </p>
      )}

      {data.zona_aktif && (
        <figure className='mt-5 rounded-2xl bg-muted/70 p-4'>
          <figcaption className='text-[11px] font-bold tracking-wider text-muted-foreground uppercase'>
            Teks rekomendasi resmi PVMBG
          </figcaption>
          <blockquote
            lang='id'
            className='mt-1.5 text-[15px] leading-relaxed whitespace-pre-line'
          >
            {data.zona_aktif.teks_asli}
          </blockquote>
          <p className='mt-2 text-xs text-muted-foreground'>
            {data.zona_aktif.label}
          </p>
        </figure>
      )}

      <KartuKutipan data={data.kutipan_resmi} className='mt-3' />

      {data.kejadian_terakhir.length > 0 && (
        <section className='mt-5 print:hidden'>
          <h2 className='text-xs font-bold tracking-wider text-muted-foreground uppercase'>
            Laporan resmi terakhir
          </h2>
          <ul className='mt-2 divide-y text-sm'>
            {data.kejadian_terakhir.map((k) => {
              const url = urlResmi(k.url_resmi)
              return (
                <li
                  key={`${k.jenis}-${k.nomor}`}
                  className='flex items-baseline gap-2 py-1.5 tnum'
                >
                  <span className='w-12 shrink-0 font-bold'>{k.jenis}</span>
                  <span className='min-w-0 flex-1 text-muted-foreground'>
                    {lengkap(k.waktu_terbit)}
                    {k.level_teks ? ` · ${k.level_teks}` : ''}
                  </span>
                  {url && (
                    <a
                      href={url}
                      target='_blank'
                      rel='noopener noreferrer'
                      aria-label={`Laporan ${k.jenis} di MAGMA`}
                      className='text-xs font-semibold underline-offset-4 hover:underline'
                    >
                      <ExternalLink className='size-3.5' />
                    </a>
                  )}
                </li>
              )
            })}
          </ul>
        </section>
      )}

      <QrHalaman lokasiId={data.lokasi.id} />
      <button
        type='button'
        onClick={() => window.print()}
        className='mt-3 inline-flex h-10 w-fit items-center gap-2 rounded-xl border px-3 text-sm font-semibold print:hidden'
      >
        <Printer className='size-4' /> Cetak poster QR
      </button>
      <p className='mt-3 text-xs text-muted-foreground'>
        Ikuti arahan petugas dan BPBD setempat. Sumber data lokasi:{' '}
        {data.lokasi.sumber}.
      </p>

      <Attribution
        className='mt-auto pt-8'
        terbit={data.atribusi.waktu_terbit}
        age={{
          label:
            data.mode === 'replay'
              ? 'Mode replay: data historis PVMBG'
              : menit === null
                ? 'Dicek Jangkau: tidak diketahui'
                : `Dicek Jangkau: ${menit < 1 ? 'baru saja' : `${durasi(menit)} lalu`}`,
          stale: data.mode !== 'replay' && (menit === null || menit > 15),
        }}
      />
    </Bingkai>
  )
}
