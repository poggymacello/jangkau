import { createContext, useContext } from 'react'

/**
 * Sumber data dasbor, dipilih saat build lewat VITE_JANGKAU_SUMBER.
 *
 * - `api` (bawaan): semua data MAGMA lewat backend Jangkau (/api). Browser tidak pernah
 *   memanggil MAGMA langsung.
 * - `simulasi`: skenario Merapi rekaan milik Ari (data.ts, store.ts). Selalu berlabel
 *   "SIMULASI — bukan data MAGMA".
 */
export type Sumber = 'api' | 'simulasi'

export const SUMBER: Sumber =
  import.meta.env.VITE_JANGKAU_SUMBER === 'simulasi' ? 'simulasi' : 'api'

export const MODE_API = SUMBER === 'api'

export const LABEL_SIMULASI = 'SIMULASI — bukan data MAGMA'

/**
 * Konteks "tampilan ini simulasi" untuk halaman yang memakai skenario Merapi walau dasbor
 * berjalan di mode api (modul pendaki, LoRa, medan 3D, pratinjau lembar).
 */
export const KonteksSimulasi = createContext(false)

/** True bila komponen harus memakai data simulasi (mode simulasi, atau di dalam SimulasiScope). */
export function useTampilSimulasi(): boolean {
  return useContext(KonteksSimulasi) || !MODE_API
}
