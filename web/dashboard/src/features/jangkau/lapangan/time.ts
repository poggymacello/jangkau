import { DAY0, scenarioNow } from '../store'

export { scenarioNow }

const MIN = 60_000
const WIB = 7 * 3600_000
const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
]

/** Jam "HH:MM" pada hari skenario (11 Des 2026) dalam ms epoch. `day` menggeser hari. */
export function at(hhmm: string, day = 0) {
  const [h, m] = hhmm.split(':').map(Number)
  return DAY0 + day * 86_400_000 + (h * 60 + m) * MIN
}

/** "HH:MM" dalam WIB. */
export function hhmm(ms: number) {
  return new Date(ms + WIB).toISOString().slice(11, 16)
}

/** "11 Des" dalam WIB. */
export function tanggal(ms: number) {
  const d = new Date(ms + WIB)
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`
}

/** Menit sejak `ms` menurut jam skenario, tidak pernah negatif. */
export function minutesAgo(ms: number, now = scenarioNow()) {
  return Math.max(0, Math.floor((now - ms) / MIN))
}

export function fmtAgo(ms: number, now = scenarioNow()) {
  const m = minutesAgo(ms, now)
  if (m < 1) return 'baru saja'
  if (m < 60) return `${m} mnt lalu`
  const h = Math.floor(m / 60)
  return m % 60 ? `${h} jam ${m % 60} mnt lalu` : `${h} jam lalu`
}

export const MINUTE = MIN
