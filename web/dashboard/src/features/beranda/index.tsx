/**
 * Halaman depan: Lewotobi Laki-laki dalam 3D dengan gaya peta Kontur dasbor, kamera mengorbit,
 * gelombang jingga dari kawah membuat tiap desa yang dilewati berubah hijau ("Diterima").
 * Di atasnya hanya nama, satu kalimat, dan dua pilihan. Warna dan tombol memakai token dasbor.
 * Tidak memuat data MAGMA, jadi tanpa baris atribusi MAGMA; atribusi medan dan desa tetap tampil.
 */
import { type CSSProperties, useEffect, useRef, useState } from 'react'
import { Link } from '@tanstack/react-router'
import './beranda.css'
import { mulaiLatar } from './latar'

export function BerandaPage() {
  const peta = useRef<HTMLDivElement>(null)
  const kawahEl = useRef<HTMLDivElement>(null)
  const [siap, setSiap] = useState(false)

  useEffect(() => {
    const elPeta = peta.current
    if (!elPeta) return
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let hidup = true
    let hentiLatar = () => {}

    mulaiLatar(elPeta, {
      reduce,
      onSiap: () => hidup && setSiap(true),
      onKawah: (x, y) => {
        if (kawahEl.current)
          kawahEl.current.style.transform = `translate3d(${x}px, ${y}px, 0)`
      },
    })
      .then((henti) => {
        if (hidup) hentiLatar = henti
        else henti()
      })
      // tanpa WebGL: latar polos, teks dan tombol tetap terbaca
      .catch(() => {})

    return () => {
      hidup = false
      hentiLatar()
    }
  }, [])

  return (
    <main className='beranda relative flex min-h-svh flex-col items-center overflow-hidden bg-background px-6 text-center text-foreground'>
      {/* gambar diam adegan pembuka (8 KB): tampil seketika selama tile peta dimuat, dan tetap
          jadi latar bila WebGL tidak tersedia */}
      <div className='beranda-poster' aria-hidden />
      <div ref={peta} className='beranda-peta' data-siap={siap} aria-hidden />
      <div className='beranda-tabir' aria-hidden />
      <div ref={kawahEl} className='beranda-kawah' data-siap={siap} aria-hidden>
        <svg className='beranda-segitiga' viewBox='0 0 16 14'>
          <path d='M8 1.2 15 12.8H1Z' />
        </svg>
        <span className='beranda-label'>Lewotobi Laki-laki</span>
      </div>

      <div className='relative z-10 flex flex-col items-center pt-[13svh] md:pt-[12svh]'>
        <h1 className='beranda-muncul text-[clamp(4.5rem,16vw,12rem)] leading-[0.9] font-extrabold tracking-[-0.05em]'>
          Jangkau
        </h1>
        <p
          className='beranda-muncul mt-7 max-w-md text-base font-medium text-balance text-foreground/75 md:mt-8 md:text-xl'
          style={{ '--t': '160ms' } as CSSProperties}
        >
          Peringatan gunung api, sampai ke setiap desa.
        </p>
        <nav
          className='beranda-muncul mt-9 flex flex-wrap items-center justify-center gap-3'
          style={{ '--t': '320ms' } as CSSProperties}
        >
          <Link
            to='/cerita'
            className='inline-flex h-12 items-center rounded-full bg-primary px-7 text-sm font-semibold text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none'
          >
            Lihat cerita
          </Link>
          <Link
            to='/dasbor'
            className='inline-flex h-12 items-center rounded-full border border-border bg-card/80 px-7 text-sm font-semibold text-foreground shadow-sm backdrop-blur-sm transition-colors hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none'
          >
            Buka dasbor
          </Link>
        </nav>
      </div>

      <p className='beranda-sumber' data-siap={siap}>
        Medan: Terrain Tiles (AWS) · Citra: Sentinel-2 cloudless 2016, EOX (CC
        BY 4.0, data Copernicus) · Desa: COD-AB (BPS, OCHA)
      </p>
    </main>
  )
}
