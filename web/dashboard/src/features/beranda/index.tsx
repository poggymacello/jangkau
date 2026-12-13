/**
 * Halaman depan: Lewotobi Laki-laki dalam 3D, kamera mengorbit, bara naik dari kawah, gelombang
 * jangkauan menyalakan desa satu per satu. Di atasnya hanya nama, satu kalimat, dan dua pilihan.
 * Tidak memuat data MAGMA, jadi tanpa baris atribusi MAGMA; atribusi medan dan desa tetap tampil.
 */
import { type CSSProperties, useEffect, useRef, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { mulaiBara } from './bara'
import './beranda.css'
import { mulaiLatar } from './latar'

export function BerandaPage() {
  const peta = useRef<HTMLDivElement>(null)
  const kanvas = useRef<HTMLCanvasElement>(null)
  const kawahEl = useRef<HTMLDivElement>(null)
  const [siap, setSiap] = useState(false)

  useEffect(() => {
    const elPeta = peta.current
    const elKanvas = kanvas.current
    if (!elPeta || !elKanvas) return
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const kawah = { x: 0, y: 0, ada: false }
    let hidup = true
    let hentiLatar = () => {}

    mulaiLatar(elPeta, {
      reduce,
      onSiap: () => hidup && setSiap(true),
      onKawah: (x, y) => {
        kawah.x = x
        kawah.y = y
        kawah.ada = true
        if (kawahEl.current)
          kawahEl.current.style.transform = `translate3d(${x}px, ${y}px, 0)`
      },
    })
      .then((henti) => {
        if (hidup) hentiLatar = henti
        else henti()
      })
      // tanpa WebGL: latar gelap dan bara dari bawah tetap jalan
      .catch(() => {})

    const hentiBara = reduce
      ? () => {}
      : mulaiBara(elKanvas, () => (kawah.ada ? kawah : null))
    return () => {
      hidup = false
      hentiLatar()
      hentiBara()
    }
  }, [])

  return (
    <main className='dark beranda relative flex min-h-svh flex-col items-center overflow-hidden bg-[#0a0605] px-6 text-center text-white'>
      <div ref={peta} className='beranda-peta' data-siap={siap} aria-hidden />
      <div className='beranda-tabir' aria-hidden />
      <div ref={kawahEl} className='beranda-kawah' data-siap={siap} aria-hidden>
        <span className='beranda-pijar' />
        <span className='beranda-label'>Lewotobi Laki-laki</span>
      </div>
      <canvas ref={kanvas} className='beranda-bara' aria-hidden />

      <div className='relative z-10 flex flex-col items-center pt-[13svh] md:pt-[12svh]'>
        <h1 className='beranda-muncul text-[clamp(4.5rem,16vw,12rem)] leading-[0.9] font-extrabold tracking-[-0.05em]'>
          <span className='beranda-judul'>Jangkau</span>
        </h1>
        <p
          className='beranda-muncul mt-8 max-w-md text-base text-balance text-[#f3dcc4]/75 md:mt-9 md:text-lg'
          style={{ '--t': '160ms' } as CSSProperties}
        >
          Dari satu kalimat PVMBG sampai ke setiap desa.
        </p>
        <nav
          className='beranda-muncul mt-9 flex flex-wrap items-center justify-center gap-3'
          style={{ '--t': '320ms' } as CSSProperties}
        >
          <Link
            to='/cerita'
            className='inline-flex h-12 items-center rounded-full bg-[#fbeee0] px-7 text-sm font-bold text-[#1a0d07] shadow-[0_0_40px_rgb(255_120_40/0.25)] transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white'
          >
            Lihat cerita
          </Link>
          <Link
            to='/dasbor'
            className='inline-flex h-12 items-center rounded-full border border-[#fbeee0]/30 bg-black/20 px-7 text-sm font-bold text-[#fbeee0]/90 backdrop-blur-sm transition-colors hover:border-[#fbeee0]/70 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white'
          >
            Buka dasbor
          </Link>
        </nav>
      </div>

      <p className='beranda-sumber' data-siap={siap}>
        Medan: Terrain Tiles (AWS) · Desa: COD-AB (BPS, OCHA)
      </p>
    </main>
  )
}
