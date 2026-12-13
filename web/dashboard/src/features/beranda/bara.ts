/**
 * Bara api di kanvas 2D: sebagian menyembur dari kawah (posisi layar dari peta), sebagian naik
 * pelan dari tepi bawah. Warna mendingin dari kuning ke merah sepanjang umurnya.
 */
type Partikel = {
  x: number
  y: number
  vx: number
  vy: number
  umur: number
  hidup: number
  r: number
  s: number
}

const MAKS = 420
// kuning panas -> jingga -> merah tua
const WARNA: [number, number, number][] = [
  [255, 226, 160],
  [255, 150, 50],
  [214, 58, 22],
]

function warnaPada(u: number): string {
  const k = Math.min(1, Math.max(0, u)) * (WARNA.length - 1)
  const i = Math.min(WARNA.length - 2, Math.floor(k))
  const f = k - i
  const a = WARNA[i]
  const b = WARNA[i + 1]
  return `${Math.round(a[0] + (b[0] - a[0]) * f)},${Math.round(a[1] + (b[1] - a[1]) * f)},${Math.round(a[2] + (b[2] - a[2]) * f)}`
}

const acak = (a: number, b: number) => a + Math.random() * (b - a)

export function mulaiBara(
  canvas: HTMLCanvasElement,
  kawah: () => { x: number; y: number } | null
): () => void {
  const ctx = canvas.getContext('2d')
  if (!ctx) return () => {}
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5)
  let w = 0
  let h = 0
  const ukur = () => {
    w = canvas.clientWidth
    h = canvas.clientHeight
    canvas.width = Math.round(w * dpr)
    canvas.height = Math.round(h * dpr)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  }
  ukur()
  const ro = new ResizeObserver(ukur)
  ro.observe(canvas)

  const ps: Partikel[] = []
  let tabungK = 0
  let tabungA = 0
  let lalu = performance.now()
  let raf = 0

  const langkah = (now: number) => {
    const dt = Math.min(0.05, (now - lalu) / 1000)
    lalu = now
    const t = now / 1000
    const padat = 0.45 + 0.55 * Math.min(1, (w * h) / (1440 * 900))

    const k = kawah()
    const kawahTampak =
      k && k.x > -50 && k.x < w + 50 && k.y > -50 && k.y < h + 50
    if (kawahTampak) {
      // semburan tidak rata: kadang lebih deras
      const deras = 1 + 0.8 * Math.max(0, Math.sin(t * 0.9) * Math.sin(t * 2.3))
      tabungK += dt * 30 * padat * deras
      while (tabungK >= 1 && ps.length < MAKS) {
        tabungK--
        ps.push({
          x: k.x + acak(-7, 7),
          y: k.y - acak(2, 8),
          vx: acak(-26, 26),
          vy: -acak(60, 150),
          umur: 0,
          hidup: acak(1.8, 4.4),
          r: acak(0.7, 1.9),
          s: Math.random(),
        })
      }
    }
    tabungA += dt * 11 * padat
    while (tabungA >= 1 && ps.length < MAKS) {
      tabungA--
      ps.push({
        x: Math.random() * w,
        y: h + acak(4, 30),
        vx: acak(-8, 8),
        vy: -acak(18, 48),
        umur: 0,
        hidup: acak(7, 13),
        r: acak(0.5, 1.5),
        s: Math.random(),
      })
    }

    ctx.clearRect(0, 0, w, h)
    ctx.globalCompositeOperation = 'lighter'
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i]
      p.umur += dt
      if (p.umur >= p.hidup || p.y < -30) {
        ps[i] = ps[ps.length - 1]
        ps.pop()
        continue
      }
      const u = p.umur / p.hidup
      // angin ke kanan dengan pusaran kecil, gesekan udara, sedikit daya apung
      p.vx += (Math.sin(t * 0.8 + p.s * 6.28) * 16 + 10) * dt
      p.vy *= 1 - 0.45 * dt
      p.vy -= 7 * dt
      p.x += p.vx * dt
      p.y += p.vy * dt

      const kedip = 0.6 + 0.4 * Math.sin(t * (8 + p.s * 9) + p.s * 40)
      const a = Math.min(1, u * 8) * (1 - u) * kedip
      const c = warnaPada(u)
      ctx.fillStyle = `rgba(${c},${(a * 0.16).toFixed(3)})`
      ctx.beginPath()
      ctx.arc(p.x, p.y, p.r * 3.4, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = `rgba(${c},${a.toFixed(3)})`
      ctx.beginPath()
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2)
      ctx.fill()
    }
    raf = requestAnimationFrame(langkah)
  }
  raf = requestAnimationFrame(langkah)

  return () => {
    cancelAnimationFrame(raf)
    ro.disconnect()
  }
}
