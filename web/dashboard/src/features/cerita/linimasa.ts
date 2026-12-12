/**
 * Linimasa cerita: semua yang tampil adalah fungsi murni dari progres gulir p (0..1),
 * jadi gulir mundur memutar balik cerita tanpa status tambahan.
 */

export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x))
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export function smoothstep(a: number, b: number, x: number) {
  const t = clamp((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}
/** Posisi lokal 0..1 dari x di rentang [a, b]. */
export const local = (a: number, b: number, x: number) => clamp((x - a) / (b - a))

/** Batas babak. Babak 0 judul, 1 terbang, 2 teks VAR, 3 waktu, 4 lembar, 5 diterima, 6 ajakan. */
export const BABAK = [0, 0.07, 0.22, 0.4, 0.62, 0.75, 0.9, 1] as const

/** Sub-linimasa babak 2: teks muncul, frasa disorot, lalu terbang satu per satu. */
export const B2 = {
  sorot: (k: number) => 0.262 + k * 0.012,
  terbang: (k: number) => [0.3 + k * 0.022, 0.3 + k * 0.022 + 0.03] as const,
}

/**
 * Tahap zona yang tampil pada p.
 * `i`: indeks tahap, `g`: pertumbuhan 0..1 dari tahap sebelumnya ke tahap i,
 * `terap`: tahap yang warnanya sudah diterapkan ke lokasi (-1 = belum ada zona).
 */
export function tahapPada(p: number, jumlah: number, frasa: number) {
  const akhir2 = B2.terbang(Math.max(0, frasa - 1))[1]
  if (p < BABAK[3]) {
    return { i: 0, g: 1, terap: p >= akhir2 ? 0 : -1 }
  }
  const n = jumlah - 1
  const u = local(BABAK[3], BABAK[4] - 0.02, p) * n
  const k = Math.min(n - 1, Math.floor(u))
  const f = u - k
  const i = n === 0 ? 0 : k + 1
  const g = n === 0 ? 1 : u >= n ? 1 : smoothstep(0, 0.45, f)
  return { i, g, terap: g > 0.6 ? i : i - 1 }
}

export type Pose = { lng: number; lat: number; zoom: number; pitch: number; bearing: number }

const KM_LAT = 110.574
/** Titik km ke timur dan utara dari pusat. */
export function geser(pusat: [number, number], timur: number, utara: number): [number, number] {
  const kmLng = 111.32 * Math.cos((pusat[1] * Math.PI) / 180)
  return [pusat[0] + timur / kmLng, pusat[1] + utara / KM_LAT]
}
/** Titik pada jarak km dan azimut (derajat dari utara). */
export function arah(pusat: [number, number], km: number, az: number): [number, number] {
  const r = (az * Math.PI) / 180
  return geser(pusat, km * Math.sin(r), km * Math.cos(r))
}

function pose(c: [number, number], zoom: number, pitch: number, bearing: number): Pose {
  return { lng: c[0], lat: c[1], zoom, pitch, bearing }
}

/** Satu fungsi kamera analitik per babak; t = posisi lokal di babak itu. */
function kameraBabak(b: number, t: number, s: [number, number]): Pose {
  const e = smoothstep(0, 1, t)
  switch (b) {
    case 0: // pandangan lebar dari barat daya, di atas laut
      return pose(geser(s, -9 + 2 * t, -11 + 2 * t), 10.1 + 0.15 * t, 52, 38 + 2 * t)
    case 1: {
      // terbang rendah menyusuri medan menuju puncak
      const c = geser(s, lerp(-7, -1.2, e), lerp(-9, -1.6, e))
      return pose(c, lerp(10.25, 12.35, e), lerp(54, 70, e), lerp(40, 28, e))
    }
    case 2: // puncak dan cincin pertama (3 sampai 5 km, condong ke timur laut)
      return pose(geser(s, 0.8, 0.9), lerp(11.75, 11.85, e), lerp(58, 54, e), lerp(18, 10, e))
    case 3: // zona melebar sampai 9 km ke barat
      return pose(geser(s, lerp(0.8, -1.2, e), lerp(0.9, 0.2, e)), lerp(11.85, 11.05, e), lerp(54, 50, e), lerp(10, -8, e))
    case 4:
      return pose(geser(s, -0.8, 0.4), lerp(11.0, 10.95, e), lerp(48, 44, e), lerp(-8, -18, e))
    case 5:
      return pose(geser(s, -0.6, 0.6), lerp(10.95, 11.15, e), lerp(44, 48, e), lerp(-18, -26, e))
    default: // keluar, puncak di tengah
      return pose(geser(s, lerp(-0.6, 0, e), lerp(0.6, 1.5, e)), lerp(11.15, 9.6, e), lerp(48, 30, e), lerp(-26, -14, e))
  }
}

const SAMBUNG = 0.025

/** Kamera pada p: fungsi babak aktif, di-blend dengan babak tetangga di sekitar batas. */
export function kameraPada(p: number, s: [number, number]): Pose {
  let b = 0
  while (b < BABAK.length - 2 && p >= BABAK[b + 1]) b++
  const di = (k: number) => kameraBabak(k, local(BABAK[k], BABAK[k + 1], p), s)
  const sekarang = di(b)
  // dekat batas atas: blend ke babak berikut; dekat batas bawah: blend dari babak sebelumnya
  if (b < BABAK.length - 2 && p > BABAK[b + 1] - SAMBUNG) {
    const w = smoothstep(BABAK[b + 1] - SAMBUNG, BABAK[b + 1] + SAMBUNG, p)
    return campur(sekarang, kameraBabak(b + 1, 0, s), w)
  }
  if (b > 0 && p < BABAK[b] + SAMBUNG) {
    const w = smoothstep(BABAK[b] - SAMBUNG, BABAK[b] + SAMBUNG, p)
    return campur(kameraBabak(b - 1, 1, s), sekarang, w)
  }
  return sekarang
}

function campur(a: Pose, b: Pose, t: number): Pose {
  return {
    lng: lerp(a.lng, b.lng, t),
    lat: lerp(a.lat, b.lat, t),
    zoom: lerp(a.zoom, b.zoom, t),
    pitch: lerp(a.pitch, b.pitch, t),
    bearing: lerp(a.bearing, b.bearing, t),
  }
}

/** Visibilitas teks dengan pusat c dan setengah lebar w: 1 di tengah, 0 di luar. */
export function vis(p: number, c: number, w: number) {
  return 1 - smoothstep(w * 0.55, w, Math.abs(p - c))
}
