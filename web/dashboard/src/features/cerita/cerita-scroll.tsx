import { useEffect, useMemo, useRef } from 'react'
import { Link } from '@tanstack/react-router'
import { Check } from 'lucide-react'
import type { Map as MlMap } from 'maplibre-gl'
import { type Cerita, belumMenerima, fmtAngka, rentangTanggal, waktuWita } from './data'
import { arah, B2, BABAK, clamp, kameraPada, lerp, local, smoothstep, tahapPada } from './linimasa'
import { buatPeta, gayaLokasi, isiSumber, pasangLapisan, ZONA_KOSONG, zonaPenuh, zonaTumbuh } from './peta'
import { Atribusi, KartuTahap, LevelChip } from './bagian'

/** Teks dengan visibilitas dari jarak ke p: pusat c, setengah lebar w, dataran h. */
type Teks = { c: number; w: number; h?: number }
const T_JUDUL: Teks = { c: 0, w: 0.07, h: 0.035 }
const T_DESA: Teks = { c: 0.15, w: 0.07 }
const T_KARTU: Teks = { c: 0.435, w: 0.19, h: 0.17 }
const T_LEMBAR: Teks = { c: 0.69, w: 0.07 }
const T_TERIMA: Teks = { c: 0.825, w: 0.075 }
const T_AJAK: Teks = { c: 1, w: 0.1, h: 0.075 }

const attr = (t: Teks) => ({ 'data-c': t.c, 'data-w': t.w, 'data-h': t.h ?? t.w * 0.55 })

export function CeritaScroll({ c, awalP }: { c: Cerita; awalP?: number }) {
  const peta = useRef<HTMLDivElement>(null)
  const root = useRef<HTMLDivElement>(null)
  const belum = useMemo(() => belumMenerima(c.akhir), [c.akhir])
  const t0 = c.tahap[0]
  const S = c.gunung.puncak

  useEffect(() => {
    const el = root.current
    const wadah = peta.current
    if (!el || !wadah) return
    const q = <T extends Element>(s: string) => Array.from(el.querySelectorAll<T>(s))
    const satu = <T extends HTMLElement>(s: string) => el.querySelector<T>(s)!

    const teks = q<HTMLElement>('[data-c]').map((e) => ({
      e,
      c: Number(e.dataset.c),
      w: Number(e.dataset.w),
      h: Number(e.dataset.h),
    }))
    const tahapEl = q<HTMLElement>('[data-tahap]')
    const mark0 = q<HTMLElement>('[data-tahap="0"] mark')
    const terbang = q<HTMLElement>('[data-terbang]')
    const busur = q<SVGPathElement>('[data-busur]')
    const ujung = q<SVGCircleElement>('[data-ujung]')
    const chip = q<HTMLElement>('[data-chip]')
    const svg = satu<HTMLElement>('[data-svg]')
    const veil = satu<HTMLElement>('[data-veil]')
    const muat = satu<HTMLElement>('[data-muat]')
    const bar = satu<HTMLElement>('[data-bar]')
    const terbit = satu<HTMLElement>('[data-terbit]')
    const labelPuncak = satu<HTMLElement>('[data-label-puncak]')
    const angka = (k: string) => satu<HTMLElement>(`[data-angka="${k}"]`)
    const nDesa = angka('desa')
    const nJiwa = angka('jiwa')
    const nLokasi = angka('lokasi')
    const nLembar = angka('lembar')
    const nTerima = angka('terima')
    const kotakAngka = satu<HTMLElement>('[data-kotak-angka]')
    const keterangan = satu<HTMLElement>('[data-keterangan]')
    const asalLembar = satu<HTMLElement>('[data-asal-lembar]')

    // bagian tahap 0 -> frasa yang menumbuhkannya (urut teks)
    const frasa0 = t0.sorotan.length
    const frasaBagian = t0.bagian.map((b) => {
      const k = t0.sorotan.findIndex(
        (s) => s.jenis === b.jenis && s.km === b.km && (b.jenis === 'radius' || s.arah?.includes(b.arah ?? ''))
      )
      return k >= 0 ? k : frasa0 - 1
    })
    const sasaran = t0.bagian.map((b) => {
      if (b.jenis === 'radius') return arah(S, b.km, 205)
      const busurPts = b.geom.coordinates[0].filter((p) => Math.abs(p[0] - S[0]) + Math.abs(p[1] - S[1]) > 1e-6)
      const m = busurPts[Math.floor(busurPts.length / 2)]
      return [m[0], m[1]] as [number, number]
    })
    const sasaranFrasa = t0.sorotan.map((_, k) => sasaran[Math.max(0, frasaBagian.indexOf(k))] ?? S)

    let map: MlMap | null = null
    let siap = false
    let prefetch = true
    let mati = false
    let raf = 0
    let target = awalP ?? 0
    let p = target
    let last = performance.now()
    const mt = { x: 0, y: 0 }
    const m = { x: 0, y: 0 }
    let zoomBias = 0
    let mobile = false
    const prev = { p: -1, mx: 9, my: 9, zonaKey: '', terap: -9, akhir: false, lamaI: -1, lamaOp: -1, opLok: -1, terbitI: -1 }

    const bacaGulir = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight
      target = max > 0 ? clamp(window.scrollY / max) : 0
    }
    const ukur = () => {
      mobile = window.innerWidth < 768
      zoomBias = clamp(Math.log2(Math.min(window.innerWidth, window.innerHeight * 1.5) / 1200), -0.55, 0.3)
      if (map) {
        const kiri = mobile ? 0 : Math.min(460, window.innerWidth * 0.38)
        map.setPadding({ left: kiri, right: 0, top: 0, bottom: mobile ? window.innerHeight * 0.4 : 0 })
      }
      prev.p = -1
    }
    const gerak = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return
      mt.x = (e.clientX / window.innerWidth) * 2 - 1
      mt.y = (e.clientY / window.innerHeight) * 2 - 1
    }

    const kamera = (pp: number) => {
      if (!map) return
      const k = kameraPada(pp, S)
      map.jumpTo({
        center: [k.lng, k.lat],
        zoom: k.zoom + zoomBias,
        pitch: clamp(k.pitch - m.y * 5, 0, 78),
        bearing: k.bearing + m.x * 7,
      })
    }

    const proyeksi = (ll: [number, number]) => {
      const pt = map!.project(ll)
      return { x: pt.x, y: pt.y }
    }

    function gambar(pp: number) {
      // teks: vis, arah geser, blur lewat variabel CSS
      for (const t of teks) {
        const d = pp - t.c
        const v = 1 - smoothstep(t.h, t.w, Math.abs(d))
        t.e.style.setProperty('--v', v.toFixed(3))
        t.e.style.setProperty('--d', (clamp(d / t.w, -1, 1) * (1 - v)).toFixed(3))
        t.e.style.visibility = v < 0.004 ? 'hidden' : 'visible'
      }
      bar.style.transform = `scaleX(${pp.toFixed(4)})`
      veil.style.opacity = prefetch
        ? '1'
        : Math.max(0.55 * (1 - smoothstep(0.02, 0.08, pp)), 0.5 * smoothstep(0.92, 0.975, pp)).toFixed(3)

      if (!map || !siap) return
      kamera(pp)

      const n = c.tahap.length
      const st = tahapPada(pp, n, frasa0)
      const t = c.tahap[st.i]

      // ----- zona -----
      let tumbuh: number[]
      if (pp < BABAK[3]) {
        tumbuh = t0.bagian.map((_, bi) => {
          const [a, b] = B2.terbang(frasaBagian[bi])
          return smoothstep(lerp(a, b, 0.55), b, pp)
        })
      } else {
        const sebelum = c.tahap[st.i - 1]
        const rLama = sebelum?.radius_km ?? 0
        tumbuh = t.bagian.map((b) => {
          const ada = sebelum?.bagian.some((x) => x.jenis === b.jenis && x.km === b.km && x.arah === b.arah)
          if (ada || !sebelum) return 1
          return lerp(Math.min(1, rLama / b.km), 1, st.g)
        })
      }
      const zonaKey = `${st.i}|${tumbuh.map((f) => f.toFixed(3)).join(',')}`
      if (zonaKey !== prev.zonaKey) {
        prev.zonaKey = zonaKey
        isiSumber(map, 'zona', zonaTumbuh(t, tumbuh, S))
      }
      // zona tahap sebelumnya: garis putus-putus saat berganti
      const lamaI = pp >= BABAK[3] && st.g < 1 ? st.i - 1 : -1
      if (lamaI !== prev.lamaI) {
        prev.lamaI = lamaI
        isiSumber(map, 'zona-lama', lamaI >= 0 ? zonaPenuh(c.tahap[lamaI]) : ZONA_KOSONG)
      }
      const lamaOp = Math.round((lamaI >= 0 ? 1 - st.g : 0) * 50) / 50
      if (lamaOp !== prev.lamaOp) {
        prev.lamaOp = lamaOp
        map.setPaintProperty('zona-lama-garis', 'line-opacity', lamaOp * 0.9)
      }

      // ----- lokasi -----
      const akhir = pp >= BABAK[4]
      if (st.terap !== prev.terap || akhir !== prev.akhir) {
        prev.terap = st.terap
        prev.akhir = akhir
        gayaLokasi(map, st.terap, akhir)
      }
      const op = Math.round(smoothstep(0.09, 0.16, pp) * 50) / 50
      const redup = Math.round((1 - 0.7 * smoothstep(BABAK[4], BABAK[4] + 0.03, pp)) * 50) / 50
      const opKey = op * 100 + redup
      if (opKey !== prev.opLok) {
        prev.opLok = opKey
        const e = ['case', ['get', 'akhir'], op, op * redup] as unknown as number
        map.setPaintProperty('lokasi-titik', 'circle-opacity', e)
        map.setPaintProperty('lokasi-titik', 'circle-stroke-opacity', e)
      }

      // ----- kartu tahap -----
      const gT = smoothstep(0.15, 0.55, st.g)
      tahapEl.forEach((e) => {
        const j = Number(e.dataset.tahap)
        const w = j === st.i ? (st.i === 0 || pp < BABAK[3] ? 1 : gT) : j === st.i - 1 && pp >= BABAK[3] ? 1 - gT : 0
        e.style.setProperty('--t', w.toFixed(3))
        e.style.visibility = w < 0.004 ? 'hidden' : 'visible'
      })
      mark0.forEach((e, k) => {
        const a = B2.sorot(k)
        e.style.setProperty('--s', (pp >= BABAK[3] ? 1 : smoothstep(a, a + 0.012, pp)).toFixed(3))
      })
      const akhirFrasa = B2.terbang(frasa0 - 1)[1]
      const ko = smoothstep(akhirFrasa - 0.01, akhirFrasa + 0.005, pp) * (1 - smoothstep(BABAK[3], BABAK[3] + 0.015, pp))
      keterangan.style.opacity = ko.toFixed(3)
      keterangan.style.maxHeight = `${(ko * 3.2).toFixed(2)}em`

      // angka naik bertahap mengikuti p
      const R = c.ringkas
      const a = st.i > 0 && pp >= BABAK[3] ? R[st.i - 1] : R[0]
      const b = R[st.i]
      const g = pp >= BABAK[3] ? st.g : 1
      nDesa.textContent = fmtAngka(lerp(a.desa, b.desa, g))
      nJiwa.textContent = fmtAngka(lerp(a.jiwa, b.jiwa, g))
      nLokasi.textContent = fmtAngka(lerp(a.lokasi, b.lokasi, g))
      kotakAngka.style.opacity = smoothstep(akhirFrasa, akhirFrasa + 0.012, pp).toFixed(3)

      const ti = st.terap >= 0 ? st.terap : 0
      if (ti !== prev.terbitI) {
        prev.terbitI = ti
        const w = waktuWita(c.tahap[ti].waktu_terbit)
        terbit.textContent = `${w.tanggal} ${w.jam}`
      }

      // ----- frasa terbang ke medan (babak 2) -----
      terbang.forEach((e, k) => {
        const [a2, b2] = B2.terbang(k)
        if (pp < a2 || pp > b2) {
          e.style.visibility = 'hidden'
          mark0[k]?.style.setProperty('--o', '1')
          return
        }
        const u = local(a2, b2, pp)
        const r = mark0[k]?.getBoundingClientRect()
        const dari = r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : { x: 0, y: 0 }
        const ke = proyeksi(sasaranFrasa[k])
        const ease = smoothstep(0, 1, u)
        const x = lerp(dari.x, ke.x, ease)
        const y = lerp(dari.y, ke.y, ease) - Math.sin(Math.PI * ease) * 70
        e.style.visibility = 'visible'
        e.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%) scale(${lerp(1, 0.7, ease).toFixed(3)})`
        e.style.opacity = (1 - smoothstep(0.75, 1, u)).toFixed(3)
        mark0[k]?.style.setProperty('--o', (0.35 + 0.65 * smoothstep(0.8, 1, u)).toFixed(3))
      })

      // ----- busur lembar (babak 4) -----
      const svgOp = smoothstep(BABAK[4] - 0.005, BABAK[4] + 0.01, pp) * (1 - smoothstep(BABAK[5] + 0.005, BABAK[5] + 0.03, pp))
      svg.style.opacity = svgOp.toFixed(3)
      let tiba = 0
      const N = c.akhir.length
      if (svgOp > 0.001) {
        const ar = asalLembar.getBoundingClientRect()
        const asal = mobile ? { x: ar.left + ar.width / 2, y: ar.top } : { x: ar.right, y: ar.top + ar.height / 2 }
        c.akhir.forEach((l, j) => {
          const mulai = BABAK[4] + 0.012 + (j / N) * 0.075
          const pr = local(mulai, mulai + 0.035, pp)
          if (pr >= 0.999) tiba++
          const ke = proyeksi(l.titik)
          const dx = ke.x - asal.x
          const dy = ke.y - asal.y
          const cx = asal.x + dx * 0.5
          const cy = asal.y + dy * 0.5 - Math.hypot(dx, dy) * 0.32
          busur[j].setAttribute('d', `M${asal.x.toFixed(1)} ${asal.y.toFixed(1)} Q${cx.toFixed(1)} ${cy.toFixed(1)} ${ke.x.toFixed(1)} ${ke.y.toFixed(1)}`)
          busur[j].style.strokeDashoffset = (1 - pr).toFixed(3)
          busur[j].style.opacity = pr > 0 ? '1' : '0'
          ujung[j].setAttribute('cx', ke.x.toFixed(1))
          ujung[j].setAttribute('cy', ke.y.toFixed(1))
          ujung[j].style.opacity = smoothstep(0.92, 1, pr).toFixed(3)
        })
      } else if (pp > BABAK[5]) tiba = N
      nLembar.textContent = fmtAngka(tiba)

      // ----- chip Diterima (babak 5) -----
      let terima = 0
      const chipOp = smoothstep(BABAK[5] - 0.005, BABAK[5] + 0.01, pp) * (1 - smoothstep(0.955, 0.985, pp))
      c.akhir.forEach((l, j) => {
        const e = chip[j]
        const muncul = BABAK[5] + 0.012 + (j / N) * 0.1
        const v = smoothstep(muncul, muncul + 0.008, pp) * chipOp
        if (v < 0.004) {
          e.style.visibility = 'hidden'
          return
        }
        if (!belum.has(l.id) && pp >= muncul + 0.004) terima++
        const pt = proyeksi(l.titik)
        e.style.visibility = 'visible'
        e.style.opacity = v.toFixed(3)
        e.style.transform = `translate3d(${pt.x.toFixed(1)}px, ${pt.y.toFixed(1)}px, 0) translate(-50%, -125%) scale(${lerp(0.6, 1, v).toFixed(3)})`
      })
      nTerima.textContent = fmtAngka(pp > 0.955 ? N - belum.size : terima)

      // label puncak
      const lp = smoothstep(0.1, 0.16, pp) * (1 - smoothstep(BABAK[4] - 0.03, BABAK[4], pp))
      if (lp > 0.004) {
        const pt = proyeksi(S)
        labelPuncak.style.visibility = 'visible'
        labelPuncak.style.opacity = lp.toFixed(3)
        labelPuncak.style.transform = `translate3d(${pt.x.toFixed(1)}px, ${pt.y.toFixed(1)}px, 0) translate(-50%, -180%)`
      } else labelPuncak.style.visibility = 'hidden'
    }

    function bingkai(t: number) {
      const dt = Math.min(0.05, (t - last) / 1000)
      last = t
      p += (target - p) * (1 - Math.exp(-dt * 2.5))
      if (Math.abs(target - p) < 1e-5) p = target
      m.x += (mt.x - m.x) * (1 - Math.exp(-dt * 3))
      m.y += (mt.y - m.y) * (1 - Math.exp(-dt * 3))
      const berubah =
        Math.abs(p - prev.p) > 1e-6 || Math.abs(m.x - prev.mx) > 1e-4 || Math.abs(m.y - prev.my) > 1e-4
      if (berubah && !prefetch) {
        prev.p = p
        prev.mx = m.x
        prev.my = m.y
        gambar(p)
      } else if (prefetch) gambar(p)
      raf = requestAnimationFrame(bingkai)
    }
    const mulaiLoop = () => {
      cancelAnimationFrame(raf)
      last = performance.now()
      raf = requestAnimationFrame(bingkai)
    }
    const visibilitas = () => {
      if (document.hidden) cancelAnimationFrame(raf)
      else mulaiLoop()
    }

    /** Muat tile di sepanjang jalur terbang selagi kartu judul menutupi peta. */
    async function muatJalur() {
      if (!map) return
      const sampel: number[] = []
      for (let s = BABAK[1] + 0.02; s <= 1.0001; s += 0.06) sampel.push(s)
      for (let k = 0; k < sampel.length; k++) {
        if (mati || target > 0.05) break
        kamera(sampel[k])
        await new Promise<void>((res) => {
          const to = window.setTimeout(res, 1200)
          map!.once('idle', () => {
            window.clearTimeout(to)
            res()
          })
        })
        muat.textContent = `Memuat medan ${Math.round(((k + 1) / sampel.length) * 100)}%`
      }
      muat.textContent = ''
      prefetch = false
      prev.p = -1
    }

    // ?p= untuk debug: lompat langsung ke posisi itu
    if (awalP !== undefined) {
      const max = document.documentElement.scrollHeight - window.innerHeight
      window.scrollTo(0, awalP * max)
    }
    ukur()
    window.addEventListener('scroll', bacaGulir, { passive: true })
    window.addEventListener('resize', ukur)
    window.addEventListener('pointermove', gerak)
    document.addEventListener('visibilitychange', visibilitas)
    mulaiLoop()

    buatPeta(wadah)
      .then((mp) => {
        if (mati) {
          mp.remove()
          return
        }
        map = mp
        if (import.meta.env.DEV) (window as unknown as { __cerita?: MlMap }).__cerita = mp
        ukur()
        mp.once('load', () => {
          pasangLapisan(mp, c)
          siap = true
          kamera(p)
          if ((awalP ?? 0) > 0.05) {
            prefetch = false
            muat.textContent = ''
          } else void muatJalur()
        })
      })
      .catch(() => {
        muat.textContent = 'Peta tidak bisa dimuat'
      })

    return () => {
      mati = true
      cancelAnimationFrame(raf)
      window.removeEventListener('scroll', bacaGulir)
      window.removeEventListener('resize', ukur)
      window.removeEventListener('pointermove', gerak)
      document.removeEventListener('visibilitychange', visibilitas)
      map?.remove()
    }
  }, [c, awalP, belum, t0, S])

  const akhirT = c.tahap[c.tahap.length - 1]

  return (
    <div ref={root} className='dark cerita relative bg-[#141210] text-foreground'>
      <div ref={peta} className='fixed inset-0' aria-hidden />
      <div data-veil className='pointer-events-none fixed inset-0 bg-[#141210]' />
      <div className='cerita-bayang pointer-events-none fixed inset-0' />

      <div className='fixed inset-x-0 top-0 z-30 h-0.5 bg-white/10'>
        <div data-bar className='h-full origin-left bg-[#F08A1C]' style={{ transform: 'scaleX(0)' }} />
      </div>
      <header className='fixed inset-x-0 top-0 z-30 flex items-center justify-between px-4 py-3 md:px-6'>
        <span className='text-sm font-extrabold tracking-tight'>Jangkau</span>
        <Link to='/' className='rounded-full px-3 py-1.5 text-xs font-semibold text-white/80 hover:bg-white/10 hover:text-white'>
          Buka dasbor
        </Link>
      </header>

      {/* label dan elemen yang diproyeksikan dari posisi 3D */}
      <div data-label-puncak className='cerita-proyeksi text-xs font-bold whitespace-nowrap text-white'>
        {c.gunung.nama}
      </div>
      {t0.sorotan.map((s, k) => (
        <span key={k} data-terbang className='cerita-proyeksi cerita-frasa'>
          {t0.butir_1.slice(s.awal, s.akhir)}
        </span>
      ))}
      <svg data-svg className='pointer-events-none fixed inset-0 z-10 h-full w-full opacity-0' aria-hidden>
        {c.akhir.map((l) => (
          <g key={l.id}>
            <path data-busur pathLength={1} className='cerita-busur' />
            <circle data-ujung r={4} className='fill-[#F08A1C]' style={{ opacity: 0 }} />
          </g>
        ))}
      </svg>
      {c.akhir.map((l) =>
        belum.has(l.id) ? (
          <span key={l.id} data-chip className='cerita-proyeksi cerita-chip cerita-chip-belum cerita-denyut'>
            Belum
          </span>
        ) : (
          <span key={l.id} data-chip className='cerita-proyeksi cerita-chip cerita-terima' aria-label='Diterima'>
            <Check className='size-3' strokeWidth={3} />
          </span>
        )
      )}

      {/* babak 0: judul */}
      <section {...attr(T_JUDUL)} className='cerita-teks fixed inset-0 z-20 flex flex-col items-center justify-center px-6 text-center'>
        <p className='text-xs font-semibold tracking-[0.18em] text-white/70 uppercase'>
          {c.gunung.nama} · {rentangTanggal(t0.waktu_terbit, akhirT.waktu_terbit)}
        </p>
        <h1 className='mt-4 max-w-3xl text-5xl leading-[1.02] font-extrabold tracking-tight text-balance md:text-7xl'>
          Satu kalimat dari PVMBG
        </h1>
        <p data-muat className='mt-8 h-4 text-xs text-white/60 tnum' aria-live='polite' />
        <p className='mt-2 text-xs text-white/60'>Gulir</p>
      </section>

      {/* babak 1: medan dan desa */}
      <section {...attr(T_DESA)} className='cerita-teks cerita-kolom'>
        <p className='text-6xl font-extrabold tracking-tight tnum md:text-7xl'>{fmtAngka(c.semua.desa)} desa</p>
        <p className='mt-3 text-lg text-white/85'>
          dalam {fmtAngka(c.radius_data_km)} km dari puncak {c.gunung.nama}
          {c.wilayah ? `, ${c.wilayah.split(',')[0]}` : ''}
        </p>
        <p className='mt-2 text-sm text-white/60 tnum'>
          {fmtAngka(c.semua.jiwa)} jiwa · {fmtAngka(c.semua.lain)} sekolah, faskes, dan lokasi lain
        </p>
      </section>

      {/* babak 2 dan 3: teks VAR verbatim, lalu waktu */}
      <section {...attr(T_KARTU)} className='cerita-teks cerita-kolom'>
        <div className='cerita-kartu'>
          <div className='grid'>
            {c.tahap.map((t, j) => (
              <KartuTahap key={t.nomor} t={t} j={j} />
            ))}
          </div>
          <p data-keterangan className='overflow-hidden pt-2 text-xs font-semibold text-[#F5B266] md:pt-3 md:text-sm' style={{ opacity: 0, maxHeight: 0 }}>
            Jangkau membaca jaraknya, lalu menggambarnya.
          </p>
          <dl data-kotak-angka className='mt-3 grid grid-cols-3 gap-2 border-t border-white/10 pt-3 md:mt-4 md:pt-4' style={{ opacity: 0 }}>
            <div>
              <dd data-angka='desa' className='text-xl font-extrabold tnum md:text-3xl'>0</dd>
              <dt className='text-xs text-white/60'>desa</dt>
            </div>
            <div>
              <dd data-angka='jiwa' className='text-xl font-extrabold tnum md:text-3xl'>0</dd>
              <dt className='text-xs text-white/60'>jiwa</dt>
            </div>
            <div>
              <dd data-angka='lokasi' className='text-xl font-extrabold tnum md:text-3xl'>0</dd>
              <dt className='text-xs text-white/60'>lokasi di zona</dt>
            </div>
          </dl>
        </div>
      </section>

      {/* babak 4: lembar */}
      <section {...attr(T_LEMBAR)} className='cerita-teks cerita-kolom'>
        <div>
          <p data-asal-lembar className='w-fit pe-3 text-6xl font-extrabold tracking-tight tnum md:text-7xl'>
            <span data-angka='lembar'>0</span>
          </p>
          <p className='mt-2 text-2xl font-bold'>lembar terkirim</p>
          <p className='mt-2 text-sm text-white/65'>Satu untuk setiap desa dan lokasi di zona.</p>
        </div>
      </section>

      {/* babak 5: diterima */}
      <section {...attr(T_TERIMA)} className='cerita-teks cerita-kolom'>
        <p className='text-6xl font-extrabold tracking-tight tnum md:text-7xl'>
          <span data-angka='terima'>0</span>
          <span className='text-white/45'>/{fmtAngka(c.akhir.length)}</span>
        </p>
        <p className='mt-2 text-2xl font-bold'>menekan Diterima</p>
        <p className='mt-2 flex items-center gap-2 text-sm text-white/65'>
          <span className='cerita-denyut inline-block size-2.5 rounded-full bg-waiting' />
          Yang belum, terlihat di dasbor.
        </p>
      </section>

      {/* babak 6: ajakan */}
      <section {...attr(T_AJAK)} className='cerita-teks fixed inset-0 z-20 flex flex-col items-center justify-center px-6 text-center'>
        <h2 className='max-w-2xl text-4xl leading-tight font-extrabold tracking-tight text-balance md:text-6xl'>
          Dari satu kalimat, sampai ke setiap desa.
        </h2>
        <div className='mt-4 flex items-center gap-2 text-sm text-white/70'>
          <LevelChip teks={akhirT.level_teks} />
          <span className='tnum'>{fmtAngka(c.ringkas[c.ringkas.length - 1].desa)} desa · {fmtAngka(c.akhir.length)} lokasi</span>
        </div>
        <Link
          to='/'
          className='pointer-events-auto mt-8 inline-flex h-12 items-center rounded-full bg-white px-7 text-base font-bold text-[#141210] shadow-lg hover:bg-white/90'
        >
          Buka dasbor
        </Link>
      </section>

      <Atribusi terbit={waktuWita(t0.waktu_terbit)} />

      <div style={{ height: '1000vh' }} aria-hidden />
    </div>
  )
}
