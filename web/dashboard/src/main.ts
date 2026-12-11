// Jangkau · Dashboard BPBD. Satu halaman: linimasa (kiri), peta zona + teks resmi (tengah),
// lokasi terdampak + pengiriman lembar (kanan). Data hanya dari backend Jangkau (/api).

import '@fontsource/ibm-plex-sans/latin-400.css';
import '@fontsource/ibm-plex-sans/latin-500.css';
import '@fontsource/ibm-plex-sans/latin-600.css';
import '@fontsource/ibm-plex-mono/latin-400.css';
import '@fontsource/ibm-plex-mono/latin-500.css';
import './style.css';

import { ambil, ambilAtauNull, enc, GalatApi, minta, operator } from './api';
import { ganti, h } from './dom';
import { angkaLevel, lencanaLevel } from './level';
import * as panel from './panel';
import { PetaZona } from './peta';
import type {
  FiturZona,
  Gunung,
  HasilKirim,
  Health,
  RespDiff,
  RespKejadian,
  RespLokasi,
  RespPaket,
  StatusReplay,
} from './types';
import { durasi, lengkap, menitSejak, terbaru } from './waktu';

const BATAS_USANG_MENIT = 15;
const INTERVAL_SEGAR_MS = 20_000;
const BAWAAN = ['LWK', 'KRA', 'AWU', 'DUK', 'SMR'];

interface Keadaan {
  health: Health | null;
  gunung: Gunung[];
  kode: string | null;
  kejadian: RespKejadian | null;
  zona: FiturZona | null;
  lokasi: RespLokasi | null;
  diff: RespDiff | null;
  paket: RespPaket | null;
  replay: StatusReplay | null;
  terpilih: Set<string>;
  hasilKirim: HasilKirim[] | null;
  galat: string | null;
  sibuk: boolean;
}

const k: Keadaan = {
  health: null,
  gunung: [],
  kode: null,
  kejadian: null,
  zona: null,
  lokasi: null,
  diff: null,
  paket: null,
  replay: null,
  terpilih: new Set(),
  hasilKirim: null,
  galat: null,
  sibuk: false,
};

// ---------------- kerangka DOM (dibuat sekali) ----------------

const akar = document.getElementById('app')!;
const elPilih = h('select', { id: 'pilih-gunung' });
const elStatusGunung = h('div', { class: 'status-gunung' });
const elReplay = h('div', { class: 'replay', hidden: true });
const elOperator = h('div', { class: 'operator' });
const elPita = h('div', { class: 'pita', role: 'contentinfo', 'aria-label': 'Sumber dan waktu data' });
const elLinimasa = h('div', { class: 'gulir', id: 'isi-linimasa' });
const elHitungKejadian = h('span', { class: 'hitung' });
const elPeta = h('div', { class: 'peta', role: 'region', 'aria-label': 'Peta zona rekomendasi' });
const elPetaLapis = h('div');
const elRek = h('div');
const elLokasi = h('div', { class: 'gulir' });
const elKirim = h('div', { class: 'gulir' });
const elUmumkan = h('div', { class: 'sr-only', 'aria-live': 'polite', role: 'status' });
const elGalat = h('div');

elPilih.addEventListener('change', () => pilihGunung(elPilih.value));

ganti(
  akar,
  h(
    'header',
    { class: 'kepala' },
    h('div', { class: 'merek' }, h('b', null, 'Jangkau'), h('span', null, 'Dashboard BPBD')),
    h('div', { class: 'pilih-gunung' }, h('label', { for: 'pilih-gunung' }, 'Gunung'), elPilih),
    elStatusGunung,
    h('div', { class: 'isi-kanan' }, elReplay, elOperator),
  ),
  elPita,
  h(
    'main',
    { class: 'kerja' },
    h(
      'section',
      { class: 'kolom', 'aria-labelledby': 'judul-linimasa' },
      h('h2', { class: 'judul-bagian', id: 'judul-linimasa' }, 'Linimasa kejadian', elHitungKejadian),
      elGalat,
      elLinimasa,
    ),
    h(
      'section',
      { class: 'kolom kolom-zona', 'aria-label': 'Zona rekomendasi' },
      h('div', { class: 'peta-wadah' }, elPeta, elPetaLapis),
      elRek,
    ),
    h(
      'div',
      { class: 'kolom kolom-kanan' },
      h('section', { 'aria-labelledby': 'judul-lokasi' }, h('h2', { class: 'judul-bagian', id: 'judul-lokasi' }, 'Lokasi dalam zona'), elLokasi),
      h('section', { 'aria-labelledby': 'judul-kirim' }, h('h2', { class: 'judul-bagian', id: 'judul-kirim' }, 'Pengiriman lembar'), elKirim),
    ),
  ),
  elUmumkan,
);

const peta = new PetaZona(elPeta);
new ResizeObserver(() => peta.ukurUlang()).observe(elPeta);

// ---------------- render ----------------

// Hindari render ulang yang tidak perlu (menjaga isian, <details> yang terbuka, dan posisi peta).
const jejak = new Map<string, string>();
function berubah(kunci: string, nilai: string): boolean {
  if (jejak.get(kunci) === nilai) return false;
  jejak.set(kunci, nilai);
  return true;
}

function gunungAktif(): Gunung | null {
  return k.kejadian?.gunung ?? k.gunung.find((g) => g.kode === k.kode) ?? null;
}

function renderPilih(): void {
  const nilai = k.kode ?? '';
  ganti(
    elPilih,
    k.gunung.length
      ? [...k.gunung]
          .sort((a, b) => a.nama.localeCompare(b.nama, 'id'))
          .map((g) => h('option', { value: g.kode, selected: g.kode === nilai }, `${g.nama} (${g.kode})${g.status_teks ? ` · ${g.status_teks}` : ''}`))
      : h('option', { value: '' }, 'Belum ada data gunung'),
  );
  elPilih.disabled = !k.gunung.length;
}

function renderStatusGunung(): void {
  const g = gunungAktif();
  if (!g) return ganti(elStatusGunung);
  ganti(
    elStatusGunung,
    lencanaLevel(g.status_teks, g.level),
    g.level_berlaku ? h('span', null, 'berlaku sejak ', h('span', { class: 'mono' }, g.level_berlaku)) : null,
  );
}

function renderPita(): void {
  const umur = k.health?.umur_data ?? {};
  const segar = terbaru([...Object.values(umur), k.kejadian?.atribusi.diambil_pada]);
  const menit = menitSejak(segar);
  const usang = menit === null || menit > BATAS_USANG_MENIT;
  const terbit = k.kejadian?.atribusi.waktu_terbit ?? null;
  const pisah = () => h('span', { class: 'pisah', 'aria-hidden': 'true' }, '·');
  ganti(
    elPita,
    h('span', null, 'Data terakhir: ', h('span', { class: 'mono' }, segar ? lengkap(segar) : 'belum ada')),
    pisah(),
    terbit ? [h('span', null, 'Laporan terbaru terbit: ', h('span', { class: 'mono' }, lengkap(terbit))), pisah()] : null,
    h('span', null, 'Sumber: MAGMA Indonesia, PVMBG'),
    pisah(),
    h('span', null, 'Bukan kanal peringatan resmi PVMBG'),
    usang
      ? h('span', { class: 'usang' }, menit === null ? 'Belum ada data dari sumber' : `Mungkin sudah usang: diambil ${durasi(menit)} lalu`)
      : null,
    k.health?.mode === 'replay' ? h('span', { class: 'mode' }, 'Mode replay: data historis dari fixture') : null,
  );
}

function renderOperator(): void {
  const s = operator.sesi;
  if (!berubah('operator', s?.nama ?? '')) return;
  if (s) {
    ganti(
      elOperator,
      h('span', { class: 'nama' }, 'Operator: ', h('b', null, s.nama), ' '),
      h('button', { type: 'button', class: 'kedua', onclick: () => void operator.keluar() }, 'Keluar'),
    );
    return;
  }
  const nama = h('input', { id: 'op-nama', name: 'nama', autocomplete: 'username', required: true, placeholder: 'nama' });
  const sandi = h('input', { id: 'op-sandi', name: 'sandi', type: 'password', autocomplete: 'current-password', required: true, placeholder: 'sandi' });
  const galat = h('span', { class: 'galat', role: 'alert' });
  const tombol = h('button', { type: 'submit' }, 'Masuk');
  const form = h(
    'form',
    { 'aria-label': 'Masuk operator' },
    h('label', { for: 'op-nama', class: 'sr-only' }, 'Nama operator'),
    nama,
    h('label', { for: 'op-sandi', class: 'sr-only' }, 'Sandi'),
    sandi,
    tombol,
    galat,
  );
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    tombol.disabled = true;
    galat.textContent = '';
    try {
      await operator.masuk(nama.value.trim(), sandi.value);
    } catch (err) {
      galat.textContent = err instanceof GalatApi ? err.message : 'Gagal menghubungi server';
      tombol.disabled = false;
    }
  });
  ganti(elOperator, form);
}

function renderReplay(): void {
  const r = k.replay;
  elReplay.hidden = !(k.health?.mode === 'replay' && operator.sesi && r);
  if (elReplay.hidden || !r) return;
  const pilih = h(
    'select',
    { id: 'pilih-skenario', 'aria-label': 'Skenario replay' },
    r.skenario_tersedia.map((s) => h('option', { value: s, selected: s === r.skenario }, s)),
  );
  pilih.addEventListener('change', () => void langkahReplay({ skenario: pilih.value, n: 1 }));
  const tombol = (teks: string, badan: Record<string, unknown>) =>
    h('button', { type: 'button', class: 'kedua', disabled: k.sibuk || !r.berikut, onclick: () => void langkahReplay(badan) }, teks);
  ganti(
    elReplay,
    h('span', { class: 'label' }, 'Replay'),
    pilih,
    h('span', { class: 'mono' }, `${r.posisi}/${r.total}`),
    tombol('Maju 1', { n: 1 }),
    tombol('Ke VEN', { jenis: 'VEN' }),
    tombol('Ke VONA', { jenis: 'VONA' }),
  );
}

function renderLinimasa(): void {
  const data = k.kejadian?.data ?? [];
  ganti(elGalat, k.galat ? h('div', { class: 'galat-muat', role: 'alert' }, k.galat) : null);
  if (!berubah('linimasa', `${k.kode}|${data.length}|${data[0]?.id}|${k.zona?.properties.kejadian_id}`)) return;
  elHitungKejadian.textContent = data.length ? String(data.length) : '';
  ganti(elLinimasa, panel.linimasa(data, k.zona?.properties.kejadian_id ?? null));
}

/** Warna garis zona mengikuti level pada laporan sumber zona (bukan level hari ini). */
function levelZona(): number | null {
  const sumber = k.kejadian?.data.find((x) => x.id === k.zona?.properties.kejadian_id);
  const g = gunungAktif();
  return angkaLevel(sumber?.level_teks) ?? (g ? angkaLevel(g.status_teks, g.level) : null);
}

function renderZona(): void {
  const g = gunungAktif();
  const lv = levelZona();
  const data = k.kejadian?.data ?? [];
  const vona = data.find((x) => x.jenis === 'VONA') ?? null;
  const p = k.zona?.properties;
  if (!berubah('zona', `${g?.kode}|${lv}|${k.zona?.id}|${p?.disetujui_oleh}|${vona?.id}|${!!operator.sesi}`)) return;
  if (g) void peta.tampilkan(g, k.zona, lv);
  ganti(
    elPetaLapis,
    k.zona ? panel.legenda(k.zona, lv) : null,
    k.zona && panel.geomKosong(k.zona)
      ? h('div', { class: 'peta-pesan', role: 'note' }, 'Bentuk zona tidak dapat digambar dari teks ini. Gunakan teks asli sebagai acuan.')
      : null,
  );
  ganti(
    elRek,
    panel.rekomendasi({
      zona: k.zona,
      kejadianZona: data.find((x) => x.id === k.zona?.properties.kejadian_id) ?? null,
      vonaTerakhir: vona,
      bolehSetujui: !!operator.sesi,
      setujui: () => void setujuiZona(),
    }),
  );
}

function renderLokasi(): void {
  if (!berubah('lokasi', `${k.zona?.id}|${k.lokasi?.zona_id}|${k.lokasi?.data.length}|${k.diff?.zona_id}`)) return;
  ganti(elLokasi, panel.lokasi(k.lokasi, k.diff, !!k.zona));
}

function namaLokasi(id: string): string {
  return k.paket?.data.find((x) => x.lokasi_id === id)?.lokasi?.nama ?? k.lokasi?.data.find((x) => x.id === id)?.nama ?? id;
}

function renderKirim(): void {
  const p = k.zona?.properties;
  ganti(
    elKirim,
    panel.pengiriman({
      masuk: !!operator.sesi,
      paket: k.paket,
      adaZona: !!k.zona,
      zonaTerkunci: !!p && p.perlu_cek && !p.disetujui_oleh,
      terpilih: k.terpilih,
      hasil: k.hasilKirim,
      namaLokasi,
      ubahPilih: renderKirim,
      kirim: () => void kirimLembar(),
      tutupHasil: () => {
        k.hasilKirim = null;
        renderKirim();
      },
    }),
  );
}

function renderSemua(): void {
  if (berubah('pilih', `${k.kode}|${k.gunung.map((g) => g.kode + g.status_teks).join(',')}`)) renderPilih();
  renderStatusGunung();
  renderPita();
  renderOperator();
  renderReplay();
  renderLinimasa();
  renderZona();
  renderLokasi();
  renderKirim();
}

// ---------------- data ----------------

function pesan(e: unknown): string {
  if (e instanceof GalatApi) return e.message;
  return 'Backend Jangkau tidak terjangkau. Periksa apakah server berjalan.';
}

async function muatHealth(): Promise<void> {
  try {
    k.health = await ambil<Health>('/api/health');
  } catch {
    k.health = null;
  }
}

async function muatReplay(): Promise<void> {
  if (k.health?.mode !== 'replay' || !operator.sesi) {
    k.replay = null;
    return;
  }
  k.replay = await ambilAtauNull<StatusReplay>('/api/replay/status').catch(() => null);
}

async function muatGunung(): Promise<void> {
  const r = await ambil<{ data: Gunung[] }>('/api/gunung');
  k.gunung = r.data;
  if (!k.kode || !k.gunung.some((g) => g.kode === k.kode)) {
    const dariHash = decodeURIComponent(location.hash.slice(1)).toUpperCase();
    k.kode =
      k.gunung.find((g) => g.kode === dariHash)?.kode ??
      BAWAAN.find((c) => k.gunung.some((g) => g.kode === c)) ??
      k.gunung[0]?.kode ??
      null;
  }
}

async function muatPaket(): Promise<void> {
  if (!operator.sesi || !k.zona) {
    k.paket = null;
    return;
  }
  try {
    k.paket = await ambil<RespPaket>(`/api/zona/${enc(k.zona.id)}/paket`);
    const ada = new Set(k.paket.data.map((x) => x.id));
    for (const id of k.terpilih) if (!ada.has(id)) k.terpilih.delete(id);
  } catch (e) {
    k.paket = null;
    if (!(e instanceof GalatApi && e.status === 401)) throw e;
  }
}

/** Muat linimasa + zona untuk gunung terpilih. Kembalikan id kejadian terbaru. */
async function muatGunungTerpilih(): Promise<string | null> {
  if (!k.kode) {
    k.kejadian = k.zona = k.lokasi = k.diff = k.paket = null;
    return null;
  }
  const kode = k.kode;
  const kej = await ambil<RespKejadian>(`/api/gunung/${enc(kode)}/kejadian?limit=200`);
  if (kode !== k.kode) return null; // pengguna sudah pindah gunung
  k.kejadian = kej;
  const zid = kej.zona_aktif_id;
  if (!zid) {
    k.zona = k.lokasi = k.diff = k.paket = null;
  } else if (zid !== k.zona?.id || !k.lokasi) {
    const [z, l, d] = await Promise.all([
      ambil<FiturZona>(`/api/zona/${enc(zid)}`),
      ambil<RespLokasi>(`/api/zona/${enc(zid)}/lokasi`),
      ambil<RespDiff>(`/api/zona/${enc(zid)}/diff`),
    ]);
    if (kode !== k.kode) return null;
    k.zona = z;
    k.lokasi = l;
    k.diff = d;
    k.terpilih.clear();
  }
  await muatPaket();
  return kej.data[0]?.id ?? null;
}

let idTerakhir: string | null = null;

async function segarkan(umumkan: boolean): Promise<void> {
  try {
    await muatHealth();
    await muatReplay();
    await muatGunung();
    const id = await muatGunungTerpilih();
    k.galat = null;
    if (umumkan && id && idTerakhir && id !== idTerakhir) {
      const baru = k.kejadian?.data[0];
      if (baru) elUmumkan.textContent = `Kejadian baru ${baru.jenis} ${gunungAktif()?.nama ?? ''}, ${lengkap(baru.waktu_terbit)}`;
    }
    idTerakhir = id;
  } catch (e) {
    k.galat = pesan(e);
  }
  renderSemua();
}

async function pilihGunung(kode: string): Promise<void> {
  if (!kode || kode === k.kode) return;
  k.kode = kode;
  history.replaceState(null, '', `#${kode}`);
  k.kejadian = k.zona = k.lokasi = k.diff = k.paket = null;
  k.hasilKirim = null;
  k.terpilih.clear();
  idTerakhir = null;
  renderSemua();
  await segarkan(false);
}

// ---------------- aksi operator ----------------

async function setujuiZona(): Promise<void> {
  if (!k.zona) return;
  try {
    k.zona = await minta<FiturZona>('POST', `/api/zona/${enc(k.zona.id)}/setujui`);
    elUmumkan.textContent = 'Zona disetujui.';
    await muatPaket();
  } catch (e) {
    k.galat = pesan(e);
  }
  renderSemua();
}

async function kirimLembar(): Promise<void> {
  if (!k.terpilih.size) return;
  try {
    const r = await minta<{ data: HasilKirim[] }>('POST', '/api/paket/kirim', { paket_ids: [...k.terpilih] });
    k.hasilKirim = r.data;
    k.terpilih.clear();
    elUmumkan.textContent = `${r.data.length} lembar dikirim.`;
    await muatPaket();
  } catch (e) {
    k.galat = pesan(e);
  }
  renderSemua();
}

async function langkahReplay(badan: Record<string, unknown>): Promise<void> {
  k.sibuk = true;
  renderReplay();
  try {
    const r = await minta<{ baru: string[] }>('POST', '/api/replay/langkah', badan);
    // pindah ke gunung kejadian terakhir yang baru diputar, agar operator langsung melihatnya
    const kode = r.baru.at(-1)?.split(':')[1];
    if (kode && kode !== k.kode) {
      k.kode = kode;
      history.replaceState(null, '', `#${kode}`);
      k.zona = k.lokasi = k.diff = k.paket = null;
    }
  } catch (e) {
    k.galat = pesan(e);
  } finally {
    k.sibuk = false;
  }
  await segarkan(true);
}

// ---------------- mulai ----------------

operator.dengar(() => {
  k.hasilKirim = null;
  k.terpilih.clear();
  void segarkan(false);
});

renderSemua();
void segarkan(false);
setInterval(() => {
  if (!document.hidden && !k.sibuk) void segarkan(true);
}, INTERVAL_SEGAR_MS);
