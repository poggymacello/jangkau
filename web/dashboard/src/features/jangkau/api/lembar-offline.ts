/**
 * Salinan lembar terakhir di HP (IndexedDB), agar lembar tetap terbuka tanpa sinyal (PRD F7).
 * Kunci memakai hash SHA-256 token, jadi token mentah tidak ikut tersimpan sebagai kunci.
 * Salinan dibuang setelah tautan kedaluwarsa.
 */
import { idb } from '../offline/idb'
import type { RespLembar } from './types'

export interface LembarTersimpan {
  data: RespLembar
  disimpan_pada: string
}

async function kunci(token: string): Promise<string> {
  const h = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(token)
  )
  const hex = Array.from(new Uint8Array(h), (b) =>
    b.toString(16).padStart(2, '0')
  ).join('')
  return `lembar:${hex.slice(0, 32)}`
}

export async function simpanLembar(token: string, data: RespLembar) {
  try {
    await idb.set(await kunci(token), {
      data,
      disimpan_pada: new Date().toISOString(),
    } satisfies LembarTersimpan)
  } catch {
    // IndexedDB tidak tersedia (mode privat): lembar tetap tampil, hanya tidak tersimpan
  }
}

export async function bacaLembar(
  token: string
): Promise<LembarTersimpan | null> {
  try {
    const k = await kunci(token)
    const s = await idb.get<LembarTersimpan>(k)
    if (!s) return null
    if (new Date(s.data.kedaluwarsa).getTime() < Date.now()) {
      await idb.del(k)
      return null
    }
    return s
  } catch {
    return null
  }
}
