import { useEffect, useMemo, useRef } from 'react'
import { Link } from '@tanstack/react-router'
import type { Map as MlMap } from 'maplibre-gl'
import { type Cerita, belumMenerima, fmtAngka, rentangTanggal, waktuWita } from './data'
import { Atribusi, KartuTahap } from './bagian'
import { kameraPada } from './linimasa'
import { buatPeta, gayaLokasi, isiSumber, pasangLapisan, zonaPenuh } from './peta'

/** prefers-reduced-motion: bagian-bagian cerita bertumpuk, tanpa gerak kamera. */
export function CeritaStatis({ c }: { c: Cerita }) {
  const peta = useRef<HTMLDivElement>(null)
  const belum = useMemo(() => belumMenerima(c.akhir), [c.akhir])
  const t0 = c.tahap[0]
  const akhirT = c.tahap[c.tahap.length - 1]

  useEffect(() => {
    const el = peta.current
    if (!el) return
    let map: MlMap | null = null
    let mati = false
    void buatPeta(el).then((mp) => {
      if (mati) return mp.remove()
      map = mp
      mp.once('load', () => {
        pasangLapisan(mp, c)
        isiSumber(mp, 'zona', zonaPenuh(akhirT))
        gayaLokasi(mp, c.tahap.length - 1, false)
        mp.setFilter('lokasi-baru', ['==', ['get', 'masuk'], -2])
        mp.setPaintProperty('lokasi-titik', 'circle-opacity', 1)
        mp.setPaintProperty('lokasi-titik', 'circle-stroke-opacity', 1)
        const k = kameraPada(0.6, c.gunung.puncak)
        mp.jumpTo({ center: [k.lng, k.lat], zoom: k.zoom - 0.6, pitch: k.pitch, bearing: k.bearing })
      })
    })
    return () => {
      mati = true
      map?.remove()
    }
  }, [c, akhirT])

  return (
    <div className='dark min-h-svh bg-[#141210] text-foreground'>
      <header className='flex items-center justify-between px-4 py-3 md:px-6'>
        <span className='text-sm font-extrabold tracking-tight'>Jangkau</span>
        <Link to='/' className='rounded-full px-3 py-1.5 text-xs font-semibold text-white/80 hover:bg-white/10'>
          Buka dasbor
        </Link>
      </header>
      <main className='mx-auto flex max-w-2xl flex-col gap-12 px-4 pb-12 md:px-6'>
        <section className='pt-10 text-center'>
          <p className='text-xs font-semibold tracking-[0.18em] text-white/70 uppercase'>
            {c.gunung.nama} · {rentangTanggal(t0.waktu_terbit, akhirT.waktu_terbit)}
          </p>
          <h1 className='mt-4 text-5xl leading-[1.02] font-extrabold tracking-tight text-balance'>
            Satu kalimat dari PVMBG
          </h1>
        </section>

        <div ref={peta} className='h-[55svh] overflow-hidden rounded-2xl border border-white/10' />

        <section>
          <p className='text-5xl font-extrabold tracking-tight tnum'>{fmtAngka(c.semua.desa)} desa</p>
          <p className='mt-2 text-lg text-white/85'>
            dalam {fmtAngka(c.radius_data_km)} km dari puncak {c.gunung.nama}
            {c.wilayah ? `, ${c.wilayah.split(',')[0]}` : ''}
          </p>
          <p className='mt-1 text-sm text-white/60 tnum'>
            {fmtAngka(c.semua.jiwa)} jiwa · {fmtAngka(c.semua.lain)} sekolah, faskes, dan lokasi lain
          </p>
        </section>

        <section className='flex flex-col gap-4'>
          {c.tahap.map((t, j) => (
            <div key={t.nomor} className='cerita-kartu'>
              <KartuTahap t={t} j={j} statis />
              <p className='mt-3 border-t border-white/10 pt-3 text-sm text-white/75 tnum'>
                {fmtAngka(c.ringkas[j].desa)} desa · {fmtAngka(c.ringkas[j].jiwa)} jiwa ·{' '}
                {fmtAngka(c.ringkas[j].lokasi)} lokasi di zona
              </p>
            </div>
          ))}
        </section>

        <section>
          <p className='text-5xl font-extrabold tracking-tight tnum'>{fmtAngka(akhirT.paket)}</p>
          <p className='mt-1 text-2xl font-bold'>lembar terkirim</p>
          <p className='mt-1 text-sm text-white/65'>Satu untuk setiap desa dan lokasi di zona.</p>
        </section>

        <section>
          <p className='text-5xl font-extrabold tracking-tight tnum'>
            {fmtAngka(c.akhir.length - belum.size)}
            <span className='text-white/45'>/{fmtAngka(c.akhir.length)}</span>
          </p>
          <p className='mt-1 text-2xl font-bold'>menekan Diterima</p>
          <p className='mt-1 text-sm text-white/65'>Yang belum, terlihat di dasbor.</p>
        </section>

        <section className='text-center'>
          <h2 className='text-4xl leading-tight font-extrabold tracking-tight text-balance'>
            Dari satu kalimat, sampai ke setiap desa.
          </h2>
          <Link
            to='/'
            className='mt-6 inline-flex h-12 items-center rounded-full bg-white px-7 text-base font-bold text-[#141210] hover:bg-white/90'
          >
            Buka dasbor
          </Link>
        </section>
      </main>
      <Atribusi terbit={waktuWita(akhirT.waktu_terbit)} statis />
    </div>
  )
}
