import { useState } from 'react'
import { ChevronDown, FileText } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { gunungAktif, kejadianLevelReplay, useApi } from '../api/store'
import { MODE_API } from '../api/sumber'
import { lengkap, tanggal } from '../api/waktu'
import { RECOMMENDATION, VOLCANO } from '../data'
import { scenarioNow, useJangkau } from '../store'
import {
  buatDocx,
  mintaNarasi,
  namaBerkas,
  narasiTemplat,
  type DataLaporan,
  type JenisLaporan,
} from './docx'

const LEVEL_TEKS: Record<number, string> = {
  1: 'Level I (Normal)',
  2: 'Level II (Waspada)',
  3: 'Level III (Siaga)',
  4: 'Level IV (Awas)',
}

/** Fakta laporan dari data yang sedang tampil di dasbor (simulasi atau backend). */
function kumpulkan(): DataLaporan | null {
  const { sites, events } = useJangkau.getState()
  if (!MODE_API) {
    const kini = new Date(scenarioNow()).toISOString()
    return {
      gunung: VOLCANO.name,
      levelTeks: LEVEL_TEKS[VOLCANO.level],
      waktu: lengkap(kini),
      tanggal: tanggal(kini),
      rekomendasi: RECOMMENDATION,
      terbit: `${VOLCANO.publishedDate} ${VOLCANO.publishedAt} WIB`,
      sites,
      kejadian: [...events]
        .reverse()
        .slice(-30)
        .map((e) => `${e.time} ${e.title}${e.detail ? `. ${e.detail}` : ''}`),
      simulasi: true,
    }
  }
  const s = useApi.getState()
  const g = gunungAktif(s)
  const teks = s.zona?.teks_asli ?? s.lokasi?.teks_asli
  if (!g || !teks) return null
  const kini = new Date().toISOString()
  return {
    gunung: g.nama,
    levelTeks: kejadianLevelReplay(s)?.level_teks ?? g.status_teks ?? '-',
    waktu: lengkap(kini),
    tanggal: tanggal(kini),
    rekomendasi: teks
      .split(/\n+/)
      .map((t) => t.trim())
      .filter(Boolean),
    terbit: s.zona?.atribusi.waktu_terbit
      ? lengkap(s.zona.atribusi.waktu_terbit)
      : undefined,
    sites,
    kejadian: (s.kejadian?.data ?? [])
      .slice(0, 10)
      .reverse()
      .map(
        (k) =>
          `${lengkap(k.waktu_terbit)} ${k.jenis}${k.level_teks ? `, ${k.level_teks}` : ''}`
      ),
    simulasi: false,
  }
}

function unduh(blob: Blob, nama: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = nama
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

export function TombolLaporan() {
  const [sibuk, setSibuk] = useState(false)
  const adaData = useJangkau((s) => s.sites.length > 0)

  const buat = async (jenis: JenisLaporan) => {
    const d = kumpulkan()
    if (!d) {
      toast.error('Belum ada zona rekomendasi untuk dilaporkan')
      return
    }
    setSibuk(true)
    const id = toast.loading('Menyusun draf…')
    try {
      const ai = await mintaNarasi(jenis, d)
      const blob = await buatDocx(
        jenis,
        d,
        ai ?? { teks: narasiTemplat(jenis, d), model: null }
      )
      unduh(blob, namaBerkas(jenis, d))
      toast.success(
        jenis === 'harian'
          ? 'Draf laporan harian diunduh'
          : 'Draf rencana lapangan diunduh',
        {
          id,
          description: ai
            ? `Ringkasan ditulis AI (${ai.model}). Periksa dan sunting sebelum dipakai.`
            : 'Periksa dan sunting sebelum dipakai.',
        }
      )
    } catch {
      toast.error('Draf gagal disusun', { id })
    } finally {
      setSibuk(false)
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant='outline' disabled={sibuk || !adaData}>
          <FileText /> {sibuk ? 'Menyusun…' : 'Buat laporan'}{' '}
          <ChevronDown className='opacity-60' />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align='end'>
        <DropdownMenuItem onSelect={() => void buat('harian')}>
          <div>
            <div className='font-medium'>Laporan harian</div>
            <div className='text-xs text-muted-foreground'>
              Untuk atasan, DOCX
            </div>
          </div>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void buat('lapangan')}>
          <div>
            <div className='font-medium'>Rencana lapangan</div>
            <div className='text-xs text-muted-foreground'>
              Untuk petugas BPBD, TNI, dan instansi lain, DOCX
            </div>
          </div>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
