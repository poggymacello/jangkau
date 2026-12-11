// Klien REST ke backend Jangkau. Satu-satunya pintu data; tidak ada panggilan ke MAGMA dari sini.

const KUNCI_SESI = 'jangkau.operator';

export interface SesiOperator {
  token: string;
  nama: string;
  kedaluwarsa: string;
}

export class GalatApi extends Error {
  constructor(public status: number, pesan: string) {
    super(pesan);
  }
}

let sesi: SesiOperator | null = bacaSesi();
const pendengarSesi = new Set<(s: SesiOperator | null) => void>();

function bacaSesi(): SesiOperator | null {
  try {
    const mentah = sessionStorage.getItem(KUNCI_SESI);
    if (!mentah) return null;
    const s = JSON.parse(mentah) as SesiOperator;
    if (!s.token || new Date(s.kedaluwarsa).getTime() < Date.now()) return null;
    return s;
  } catch {
    return null;
  }
}

function aturSesi(s: SesiOperator | null): void {
  sesi = s;
  if (s) sessionStorage.setItem(KUNCI_SESI, JSON.stringify(s));
  else sessionStorage.removeItem(KUNCI_SESI);
  pendengarSesi.forEach((f) => f(s));
}

export const operator = {
  get sesi(): SesiOperator | null {
    return sesi;
  },
  dengar(f: (s: SesiOperator | null) => void): void {
    pendengarSesi.add(f);
  },
  async masuk(nama: string, sandi: string): Promise<void> {
    const r = await minta<{ token: string; nama: string; kedaluwarsa: string }>('POST', '/api/operator/masuk', {
      nama,
      sandi,
    });
    aturSesi({ token: r.token, nama: r.nama, kedaluwarsa: r.kedaluwarsa });
  },
  async keluar(): Promise<void> {
    try {
      if (sesi) await minta('POST', '/api/operator/keluar');
    } finally {
      aturSesi(null);
    }
  },
};

async function pesanGalat(r: Response): Promise<string> {
  try {
    const b = (await r.json()) as { detail?: unknown };
    if (typeof b.detail === 'string') return b.detail;
    if (Array.isArray(b.detail)) return 'Isian tidak valid';
  } catch {
    /* bukan JSON */
  }
  return `Permintaan gagal (${r.status})`;
}

export async function minta<T>(metode: 'GET' | 'POST', jalur: string, badan?: unknown): Promise<T> {
  const kepala: Record<string, string> = { Accept: 'application/json' };
  if (badan !== undefined) kepala['Content-Type'] = 'application/json';
  if (sesi) kepala.Authorization = `Bearer ${sesi.token}`;
  const r = await fetch(jalur, {
    method: metode,
    headers: kepala,
    body: badan === undefined ? undefined : JSON.stringify(badan),
    credentials: 'omit',
    cache: 'no-store',
  });
  if (!r.ok) {
    const pesan = await pesanGalat(r);
    // sesi habis di server (mis. server dimulai ulang): bersihkan agar UI kembali ke formulir masuk
    if (r.status === 401 && sesi && !jalur.endsWith('/operator/masuk')) aturSesi(null);
    throw new GalatApi(r.status, pesan);
  }
  return (await r.json()) as T;
}

export const ambil = <T>(jalur: string): Promise<T> => minta<T>('GET', jalur);

/** GET yang mengembalikan null bila 404 (mis. gunung belum punya zona). */
export async function ambilAtauNull<T>(jalur: string): Promise<T | null> {
  try {
    return await ambil<T>(jalur);
  } catch (e) {
    if (e instanceof GalatApi && e.status === 404) return null;
    throw e;
  }
}

export const enc = encodeURIComponent;
