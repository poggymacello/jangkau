/**
 * Halaman depan: nama, satu kalimat, dua pilihan. Cincin yang melebar di belakang nama
 * menggambarkan "jangkauan" zona dari puncak. Tidak memuat data MAGMA, jadi tanpa baris atribusi.
 */
import type { CSSProperties } from 'react'
import { Link } from '@tanstack/react-router'
import './beranda.css'

const CINCIN = [0, 1, 2, 3, 4]

export function BerandaPage() {
  return (
    <main className='dark beranda relative flex min-h-svh flex-col items-center justify-center overflow-hidden bg-[#141210] px-6 text-center text-white'>
      <svg
        className='beranda-cincin'
        viewBox='-100 -100 200 200'
        preserveAspectRatio='xMidYMid slice'
        aria-hidden
      >
        {CINCIN.map((i) => (
          <circle key={i} r={100} style={{ '--i': i } as CSSProperties} />
        ))}
      </svg>

      <h1 className='beranda-muncul relative text-[clamp(4.5rem,17vw,13rem)] leading-[0.9] font-extrabold tracking-[-0.05em]'>
        Jangkau
      </h1>
      <p
        className='beranda-muncul relative mt-8 max-w-md text-base text-balance text-white/60 md:mt-10 md:text-lg'
        style={{ '--t': '140ms' } as CSSProperties}
      >
        Dari satu kalimat PVMBG sampai ke setiap desa.
      </p>
      <nav
        className='beranda-muncul relative mt-10 flex flex-wrap items-center justify-center gap-3'
        style={{ '--t': '280ms' } as CSSProperties}
      >
        <Link
          to='/cerita'
          className='inline-flex h-12 items-center rounded-full bg-white px-7 text-sm font-bold text-[#141210] transition-colors hover:bg-white/85 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white'
        >
          Lihat cerita
        </Link>
        <Link
          to='/dasbor'
          className='inline-flex h-12 items-center rounded-full border border-white/25 px-7 text-sm font-bold text-white/85 transition-colors hover:border-white/60 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white'
        >
          Buka dasbor
        </Link>
      </nav>
    </main>
  )
}
