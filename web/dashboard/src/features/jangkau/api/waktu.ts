// Waktu ditampilkan dalam WIB (Asia/Jakarta). Diporting dari cabang dasbor-bpbd-api (web/dashboard/src/waktu.ts).

const fmt = new Intl.DateTimeFormat('id-ID', {
  timeZone: 'Asia/Jakarta',
  year: 'numeric',
  month: 'short',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

function bagian(iso: string): Record<string, string> | null {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return null
  const out: Record<string, string> = {}
  for (const p of fmt.formatToParts(d)) out[p.type] = p.value
  return out
}

/** "14:05" */
export function jam(iso: string | null | undefined): string {
  const p = iso ? bagian(iso) : null
  return p ? `${p.hour}:${p.minute}` : '--:--'
}

/** "11 Nov 2024" */
export function tanggal(iso: string | null | undefined): string {
  const p = iso ? bagian(iso) : null
  return p ? `${p.day} ${p.month?.replace('.', '')} ${p.year}` : '-'
}

/** "11 Nov 2024 14:05 WIB" */
export function lengkap(iso: string | null | undefined): string {
  if (!iso) return '-'
  return `${tanggal(iso)} ${jam(iso)} WIB`
}

export function menitSejak(iso: string | null | undefined): number | null {
  if (!iso) return null
  const t = new Date(iso).getTime()
  if (Number.isNaN(t)) return null
  return Math.max(0, Math.floor((Date.now() - t) / 60000))
}

export function durasi(menit: number): string {
  if (menit < 60) return `${menit} menit`
  const j = Math.floor(menit / 60)
  if (j < 48) return `${j} jam`
  return `${Math.floor(j / 24)} hari`
}

export function terbaru(daftar: (string | null | undefined)[]): string | null {
  let best: string | null = null
  let bestT = -Infinity
  for (const s of daftar) {
    if (!s) continue
    const t = new Date(s).getTime()
    if (!Number.isNaN(t) && t > bestT) {
      bestT = t
      best = s
    }
  }
  return best
}
