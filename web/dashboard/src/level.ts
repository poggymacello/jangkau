// Warna tingkat aktivitas resmi (Level I-IV) hanya untuk lencana level dan garis zona.
// Teks status selalu verbatim dari API; fungsi ini hanya memilih warna.

import { h } from './dom';

const ROMAWI: Record<string, number> = { I: 1, II: 2, III: 3, IV: 4 };

export function angkaLevel(teks: string | null | undefined, cadangan?: number | null): number | null {
  const m = teks?.match(/Level\s+(IV|III|II|I)\b/i);
  if (m?.[1]) return ROMAWI[m[1].toUpperCase()] ?? null;
  return cadangan && cadangan >= 1 && cadangan <= 4 ? cadangan : null;
}

/** Warna garis zona di peta per level (sama dengan token --lv-N-garis di CSS). */
export const GARIS_LEVEL: Record<number, string> = {
  1: '#3B7A47',
  2: '#9C7A12',
  3: '#B9611C',
  4: '#A8261E',
};
export const GARIS_NETRAL = '#1F3A5F';

export function lencanaLevel(teks: string | null | undefined, cadangan?: number | null): HTMLElement {
  const n = angkaLevel(teks, cadangan);
  return h('span', { class: `lencana-level${n ? ` lv-${n}` : ''}` }, teks || 'Status tidak tersedia');
}
