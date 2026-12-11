import { useApi } from './store'
import { menitSejak, terbaru } from './waktu'

/** Batas umur data sebelum ditandai mungkin usang (mode api). */
export const BATAS_USANG_MENIT = 15

/** Umur data dari backend: waktu terakhir Jangkau mengambil data dari MAGMA. */
export function useUmurData() {
  const umur = useApi((s) => s.health?.umur_data)
  const diambil = useApi((s) => s.kejadian?.atribusi.diambil_pada)
  const segar = terbaru([...Object.values(umur ?? {}), diambil])
  const menit = menitSejak(segar)
  return { segar, menit, stale: menit === null || menit > BATAS_USANG_MENIT }
}

