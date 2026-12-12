/**
 * Keadaan data nyata (mode api): gunung, linimasa, zona, lokasi, paket, replay.
 * Logika diporting dari cabang dasbor-bpbd-api (src/main.ts) ke zustand.
 *
 * Lokasi + paket yang sudah dipetakan ke Site ditulis ke store Ari (useJangkau.sites) supaya
 * peta, panel, dan tabel lokasi Ari tetap dipakai tanpa diubah bentuknya.
 */
import { toast } from 'sonner'
import { create } from 'zustand'
import { useJangkau } from '../store'
import {
  ambil,
  ambilAtauNull,
  enc,
  GalatApi,
  minta,
  operator,
  pesanDari,
} from './client'
import { lokasiKeSite } from './mappers'
import { MODE_API } from './sumber'
import type {
  FiturZona,
  Gunung,
  HasilKirim,
  HasilLangkahReplay,
  Health,
  Kejadian,
  RespDiff,
  RespKejadian,
  RespLokasi,
  RespPaket,
  RingkasNotifikasi,
  StatusReplay,
} from './types'

const INTERVAL_SEGAR_MS = 20_000
/** Urutan gunung bawaan bila belum ada pilihan (yang punya fixture replay lebih dulu). */
const BAWAAN = ['LWK', 'KRA', 'AWU', 'DUK', 'SMR']
const KUNCI_GUNUNG = 'jangkau.gunung'

type Keadaan = {
  health: Health | null
  gunung: Gunung[]
  kode: string | null
  kejadian: RespKejadian | null
  zona: FiturZona | null
  lokasi: RespLokasi | null
  diff: RespDiff | null
  paket: RespPaket | null
  replay: StatusReplay | null
  /** Id paket yang dicentang untuk dikirim. */
  terpilih: string[]
  /** Tautan lembar dari kiriman terakhir. Hanya tampil sekali, tidak disimpan. */
  hasilKirim: HasilKirim[] | null
  /** Ringkasan notifikasi (Web Push/ntfy) dari kiriman terakhir. */
  notifKirim: RingkasNotifikasi | null
  galat: string | null
  memuat: boolean
  sibuk: boolean
  /** Dialog masuk operator. */
  bukaMasuk: boolean
}

type Aksi = {
  segarkan: (umumkan?: boolean) => Promise<void>
  pilihGunung: (kode: string) => Promise<void>
  setujuiZona: () => Promise<void>
  kirimLembar: () => Promise<void>
  langkahReplay: (badan: {
    n?: number
    jenis?: 'VAR' | 'VEN' | 'VONA'
    skenario?: string
  }) => Promise<void>
  ubahPilih: (ids: string[], pilih: boolean) => void
  tutupHasil: () => void
  setBukaMasuk: (v: boolean) => void
}

function kodeAwal(): string | null {
  try {
    return sessionStorage.getItem(KUNCI_GUNUNG)
  } catch {
    return null
  }
}

export const useApi = create<Keadaan & Aksi>()((set, get) => {
  let idTerakhir: string | null = null
  let antre: Promise<void> | null = null

  async function muatPaket(): Promise<RespPaket | null> {
    const z = get().zona
    if (!operator.sesi || !z) return null
    try {
      return await ambil<RespPaket>(`/api/zona/${enc(z.id)}/paket`)
    } catch (e) {
      if (e instanceof GalatApi && e.status === 401) return null
      throw e
    }
  }

  async function muatSemua(umumkan: boolean) {
    const health = await ambil<Health>('/api/health').catch(() => null)
    set({ health })
    const replay =
      health?.mode === 'replay' && operator.sesi
        ? await ambilAtauNull<StatusReplay>('/api/replay/status').catch(
            () => null
          )
        : null
    const { data: gunung } = await ambil<{ data: Gunung[] }>('/api/gunung')
    let kode = get().kode ?? kodeAwal()
    if (!kode || !gunung.some((g) => g.kode === kode))
      kode =
        BAWAAN.find((c) => gunung.some((g) => g.kode === c)) ??
        gunung[0]?.kode ??
        null
    set({ gunung, replay, kode })
    if (!kode) {
      set({ kejadian: null, zona: null, lokasi: null, diff: null, paket: null })
      return
    }
    const kej = await ambil<RespKejadian>(
      `/api/gunung/${enc(kode)}/kejadian?limit=200`
    )
    if (kode !== get().kode) return // pengguna sudah pindah gunung
    set({ kejadian: kej })
    const zid = kej.zona_aktif_id
    if (!zid) {
      set({ zona: null, lokasi: null, diff: null, paket: null, terpilih: [] })
    } else if (zid !== get().zona?.id || !get().lokasi) {
      const [zona, lokasi, diff] = await Promise.all([
        ambil<FiturZona>(`/api/zona/${enc(zid)}`),
        ambil<RespLokasi>(`/api/zona/${enc(zid)}/lokasi`),
        ambil<RespDiff>(`/api/zona/${enc(zid)}/diff`),
      ])
      if (kode !== get().kode) return
      set({ zona, lokasi, diff, terpilih: [] })
    }
    const paket = await muatPaket()
    const ada = new Set(paket?.data.map((x) => x.id) ?? [])
    set({ paket, terpilih: get().terpilih.filter((id) => ada.has(id)) })

    const id = kej.data[0]?.id ?? null
    if (umumkan && id && idTerakhir && id !== idTerakhir) {
      const baru = kej.data[0]
      const nama = gunung.find((g) => g.kode === kode)?.nama ?? kode
      toast(`Kejadian baru ${baru.jenis} ${nama}`, {
        description: 'Lihat linimasa untuk teks resmi.',
      })
    }
    idTerakhir = id
  }

  return {
    health: null,
    gunung: [],
    kode: null,
    kejadian: null,
    zona: null,
    lokasi: null,
    diff: null,
    paket: null,
    replay: null,
    terpilih: [],
    hasilKirim: null,
    notifKirim: null,
    galat: null,
    memuat: true,
    sibuk: false,
    bukaMasuk: false,

    segarkan: async (umumkan = false) => {
      // satu penyegaran sekaligus; panggilan lain menunggu yang sedang jalan
      if (antre) return antre
      antre = (async () => {
        try {
          await muatSemua(umumkan)
          set({ galat: null })
        } catch (e) {
          set({ galat: pesanDari(e) })
        } finally {
          set({ memuat: false })
          antre = null
        }
      })()
      return antre
    },

    pilihGunung: async (kode) => {
      if (!kode || kode === get().kode) return
      try {
        sessionStorage.setItem(KUNCI_GUNUNG, kode)
      } catch {
        // abaikan
      }
      idTerakhir = null
      set({
        kode,
        kejadian: null,
        zona: null,
        lokasi: null,
        diff: null,
        paket: null,
        terpilih: [],
        hasilKirim: null,
        memuat: true,
      })
      if (antre) await antre
      await get().segarkan(false)
    },

    setujuiZona: async () => {
      const z = get().zona
      if (!z) return
      try {
        const zona = await minta<FiturZona>(
          'POST',
          `/api/zona/${enc(z.id)}/setujui`
        )
        set({ zona })
        toast.success('Zona disetujui')
        set({ paket: await muatPaket() })
      } catch (e) {
        toast.error(pesanDari(e))
      }
    },

    kirimLembar: async () => {
      const ids = get().terpilih
      if (!ids.length) return
      set({ sibuk: true })
      try {
        const r = await minta<{
          data: HasilKirim[]
          notifikasi?: RingkasNotifikasi
        }>(
          'POST',
          '/api/paket/kirim',
          {
            paket_ids: ids,
          }
        )
        set({
          hasilKirim: r.data,
          notifKirim: r.notifikasi ?? null,
          terpilih: [],
        })
        const ulang = r.data.filter((x) => x.ulang).length
        toast.success(
          ulang
            ? `${r.data.length} tautan lembar dibuat (${ulang} kirim ulang)`
            : `${r.data.length} tautan lembar dibuat`
        )
        set({ paket: await muatPaket() })
      } catch (e) {
        toast.error(pesanDari(e))
      } finally {
        set({ sibuk: false })
      }
    },

    langkahReplay: async (badan) => {
      set({ sibuk: true })
      try {
        const r = await minta<HasilLangkahReplay>(
          'POST',
          '/api/replay/langkah',
          badan
        )
        // pindah ke gunung kejadian terakhir yang baru diputar
        const kode = r.baru[r.baru.length - 1]?.split(':')[1]
        if (kode && kode !== get().kode) {
          idTerakhir = null
          set({ kode, zona: null, lokasi: null, diff: null, paket: null })
        }
        if (r.galat.length) toast.error(r.galat.join('; '))
        else if (!r.langkah) toast('Replay sudah habis untuk skenario ini')
      } catch (e) {
        toast.error(pesanDari(e))
      } finally {
        set({ sibuk: false })
      }
      await get().segarkan(true)
    },

    ubahPilih: (ids, pilih) => {
      const s = new Set(get().terpilih)
      ids.forEach((id) => (pilih ? s.add(id) : s.delete(id)))
      set({ terpilih: [...s] })
    },
    tutupHasil: () => set({ hasilKirim: null, notifKirim: null }),
    setBukaMasuk: (bukaMasuk) => set({ bukaMasuk }),
  }
})

/** Gunung yang sedang dipilih. */
export function gunungAktif(s: Keadaan): Gunung | null {
  return s.kejadian?.gunung ?? s.gunung.find((g) => g.kode === s.kode) ?? null
}

/**
 * Mode replay: level yang tampil harus level pada laporan replay terakhir (mis. Lewotobi Nov 2024),
 * bukan level hari ini dari /gunung. Mengembalikan objek kejadian dari store (referensi stabil).
 */
export function kejadianLevelReplay(s: Keadaan): Kejadian | null {
  if (s.health?.mode !== 'replay' || !s.kejadian) return null
  return (
    s.kejadian.data.find(
      (k) => k.jenis !== 'VONA' && (k.level_teks ?? '').startsWith('Level'),
    ) ?? null
  )
}

let mulai = false

/**
 * Mulai polling backend (sekali per halaman). Lokasi hasil pemetaan ditulis ke store Ari.
 * Mengembalikan fungsi berhenti.
 */
export function mulaiApi(): () => void {
  if (!MODE_API || mulai) return () => {}
  mulai = true
  const sinkronSites = (s: Keadaan) =>
    useJangkau.setState({ sites: lokasiKeSite(s.lokasi, s.diff, s.paket) })
  const lepas = useApi.subscribe((s, lama) => {
    if (
      s.lokasi !== lama.lokasi ||
      s.diff !== lama.diff ||
      s.paket !== lama.paket
    )
      sinkronSites(s)
  })
  const lepasSesi = operator.dengar(() => {
    useApi.setState({ hasilKirim: null, terpilih: [] })
    void useApi.getState().segarkan(false)
  })
  void useApi.getState().segarkan(false)
  const t = setInterval(() => {
    if (!document.hidden && !useApi.getState().sibuk)
      void useApi.getState().segarkan(true)
  }, INTERVAL_SEGAR_MS)
  return () => {
    clearInterval(t)
    lepas()
    lepasSesi()
    mulai = false
  }
}
