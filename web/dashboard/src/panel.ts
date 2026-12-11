// Isi tiap bagian dashboard. Semua teks dari API masuk sebagai text node (lihat dom.ts).

import { angka, h, urlTepercaya } from './dom';
import { GARIS_LEVEL, GARIS_NETRAL, lencanaLevel } from './level';
import type {
  FiturZona,
  HasilKirim,
  JenisLokasi,
  Kejadian,
  LokasiZona,
  PaketBaris,
  RespDiff,
  RespLokasi,
  RespPaket,
} from './types';
import { jam, lengkap, tanggal } from './waktu';

const HOST_RESMI = ['magma.esdm.go.id', 'esdm.go.id'];
const VAAC_DARWIN = 'https://www.bom.gov.au/aviation/volcanic-ash/';

function tautanResmi(url: string | null): HTMLElement | null {
  const sah = urlTepercaya(url, HOST_RESMI);
  return sah ? h('a', { class: 'tautan', href: sah, target: '_blank', rel: 'noopener noreferrer' }, 'Laporan resmi di MAGMA') : null;
}

/** Potong di batas kata. Teks lengkap tetap tersedia lewat <details>. */
function potong(teks: string, maks: number): { awal: string; terpotong: boolean } {
  const t = teks.trim();
  if (t.length <= maks) return { awal: t, terpotong: false };
  const i = t.lastIndexOf(' ', maks);
  return { awal: `${t.slice(0, i > maks * 0.6 ? i : maks)}…`, terpotong: true };
}

// ---------------- linimasa ----------------

const POLA_LEVEL = /^Level\s+(I|II|III|IV)\b/i;

interface CatatanStatus {
  tidakBerubah: boolean;
  dari: string | null;
}

/** Untuk tiap kejadian: apakah status gunung sama dengan kejadian sebelumnya (urut waktu). */
export function hitungStatus(kejadian: Kejadian[]): Map<string, CatatanStatus> {
  const hasil = new Map<string, CatatanStatus>();
  const urut = [...kejadian].sort((a, b) => a.waktu_terbit.localeCompare(b.waktu_terbit) || a.id.localeCompare(b.id));
  let sebelum: string | null = null;
  for (const k of urut) {
    const lv = k.level_teks && POLA_LEVEL.test(k.level_teks) ? k.level_teks.trim() : null;
    if (sebelum && lv && lv !== sebelum) hasil.set(k.id, { tidakBerubah: false, dari: sebelum });
    else if (sebelum && (k.jenis === 'VEN' || k.jenis === 'VONA')) hasil.set(k.id, { tidakBerubah: true, dari: null });
    if (lv) sebelum = lv;
  }
  return hasil;
}

export function linimasa(kejadian: Kejadian[], zonaKejadianId: string | null): HTMLElement {
  if (!kejadian.length) {
    return h(
      'div',
      { class: 'kosong' },
      h('b', null, 'Belum ada kejadian tersimpan untuk gunung ini.'),
      'VAR, VEN, dan VONA muncul di sini begitu diterima backend.',
    );
  }
  const status = hitungStatus(kejadian);
  return h(
    'ol',
    { class: 'linimasa' },
    kejadian.map((k) => {
      const st = status.get(k.id);
      const ringkas = (k.jenis === 'VAR' ? k.teks_ringkas : k.teks_ringkas || k.teks_rekomendasi) || '';
      const { awal, terpotong } = potong(ringkas, k.jenis === 'VONA' ? 400 : 170);
      const levelEl = POLA_LEVEL.test(k.level_teks || '')
        ? lencanaLevel(k.level_teks)
        : k.level_teks
          ? h('span', { class: 'kode-vona' }, k.level_teks)
          : null;
      return h(
        'li',
        { class: `kej${k.id === zonaKejadianId ? ' sumber-zona' : ''}` },
        h(
          'div',
          { class: 'kej-waktu' },
          h('time', { class: 'jam', datetime: k.waktu_terbit }, jam(k.waktu_terbit)),
          h('span', { class: 'tgl' }, `${tanggal(k.waktu_terbit)} WIB`),
        ),
        h(
          'div',
          { class: 'kej-isi' },
          h('div', { class: 'kej-baris' }, h('span', { class: `tag ${k.jenis}` }, k.jenis), levelEl),
          st?.tidakBerubah
            ? h('p', { class: 'tanda-status' }, 'Status tidak berubah · paket tetap dibuat')
            : st?.dari
              ? h('p', { class: 'tanda-status berubah' }, `Status berubah dari ${st.dari}`)
              : null,
          k.id === zonaKejadianId ? h('p', { class: 'tanda-zona' }, 'Sumber zona yang berlaku') : null,
          awal ? h('p', { class: 'kutipan' }, awal) : null,
          terpotong ? h('details', null, h('summary', null, 'Teks lengkap'), h('p', null, ringkas)) : null,
          k.jenis !== 'VAR' && k.teks_rekomendasi && k.teks_ringkas
            ? h('details', null, h('summary', null, 'Rekomendasi dalam laporan ini'), h('p', null, k.teks_rekomendasi))
            : null,
          tautanResmi(k.url_resmi),
        ),
      );
    }),
  );
}

// ---------------- zona: legenda + teks resmi ----------------

export function legenda(zona: FiturZona, level: number | null): HTMLElement {
  const warna = (level && GARIS_LEVEL[level]) || GARIS_NETRAL;
  return h(
    'div',
    { class: 'legenda' },
    h('span', { class: 'contoh', style: `color:${warna}`, 'aria-hidden': 'true' }),
    h('span', null, zona.properties.label),
  );
}

export function geomKosong(zona: FiturZona): boolean {
  const g = zona.geometry;
  return g.type === 'GeometryCollection' && g.geometries.length === 0;
}

interface OpsiRek {
  zona: FiturZona | null;
  kejadianZona: Kejadian | null;
  vonaTerakhir: Kejadian | null;
  bolehSetujui: boolean;
  setujui: () => void;
}

export function rekomendasi(o: OpsiRek): HTMLElement {
  const isi: (HTMLElement | null)[] = [];
  const kepala = h(
    'div',
    { class: 'rek-kepala' },
    h('h2', { id: 'judul-rek' }, 'Rekomendasi resmi PVMBG'),
    h('span', null, 'teks asli, tidak diubah'),
  );
  if (!o.zona) {
    isi.push(
      h(
        'div',
        { class: 'kosong' },
        h('b', null, 'Belum ada rekomendasi untuk gunung ini di data Jangkau.'),
        'Zona dibuat dari teks rekomendasi VAR. Peta hanya menampilkan titik kawah.',
      ),
    );
  } else {
    const p = o.zona.properties;
    const kz = o.kejadianZona;
    isi.push(
      h('p', { class: 'rek-label' }, p.label),
      h(
        'p',
        { class: 'rek-meta' },
        `Terbit ${lengkap(o.zona.atribusi.waktu_terbit)}`,
        kz?.level_teks ? ` · ${kz.level_teks}` : '',
        ' · ',
        tautanResmi(o.zona.atribusi.url_resmi) ?? 'tautan resmi tidak tersedia',
      ),
    );
    if (p.perlu_cek && !p.disetujui_oleh) {
      isi.push(
        h(
          'div',
          { class: 'pemberitahuan', role: 'note' },
          h(
            'div',
            null,
            h('b', null, 'Perlu dicek operator'),
            'Bentuk zona di peta belum tentu sesuai teks. Bandingkan dengan teks asli di bawah. Lembar baru bisa dikirim setelah zona disetujui.',
          ),
          o.bolehSetujui
            ? h('button', { type: 'button', onclick: () => o.setujui() }, 'Setujui zona')
            : h('span', { class: 'kecil' }, 'Masuk sebagai operator untuk menyetujui.'),
        ),
      );
    } else if (p.disetujui_oleh) {
      isi.push(h('p', { class: 'disetujui' }, `Zona disetujui oleh operator ${p.disetujui_oleh}.`));
    }
    isi.push(h('blockquote', { class: 'teks-asli', lang: 'id' }, o.zona.teks_asli || '(teks rekomendasi kosong di sumber)'));
    isi.push(h('p', { class: 'rek-catatan' }, p.catatan));
  }
  if (o.vonaTerakhir) {
    const v = o.vonaTerakhir;
    isi.push(
      h(
        'div',
        { class: 'vona' },
        h('h3', null, 'VONA terakhir (teks resmi)'),
        h('p', { class: 'mono' }, `${lengkap(v.waktu_terbit)} · ${v.nomor}${v.level_teks ? ` · ${v.level_teks}` : ''}`),
        h('blockquote', { class: 'teks-asli', lang: 'en' }, v.teks_ringkas || '(teks VONA kosong di sumber)'),
        h(
          'p',
          { class: 'kecil' },
          'Arah dan sebaran abu tidak dimodelkan Jangkau. ',
          tautanResmi(v.url_resmi),
          ' · ',
          h('a', { href: VAAC_DARWIN, target: '_blank', rel: 'noopener noreferrer' }, 'VAAC Darwin'),
        ),
      ),
    );
  }
  return h('div', { class: 'rek', role: 'region', 'aria-labelledby': 'judul-rek' }, kepala, isi);
}

// ---------------- lokasi terdampak ----------------

const NAMA_JENIS: Record<JenisLokasi, string> = {
  desa: 'Desa',
  jalur: 'Jalur pendakian',
  pos: 'Pos',
  pelabuhan: 'Pelabuhan dan dermaga',
  tambang: 'Tambang',
  wisata: 'Objek wisata',
  sekolah: 'Sekolah',
  faskes: 'Fasilitas kesehatan',
};
const URUT_NON_PENDUDUK: JenisLokasi[] = ['jalur', 'pos', 'pelabuhan', 'tambang', 'wisata', 'sekolah', 'faskes'];

function namaSel(x: LokasiZona, baru: boolean): HTMLElement {
  return h(
    'td',
    null,
    x.nama,
    baru ? h('span', { class: 'badge-baru' }, 'BARU MASUK') : null,
    x.perlu_verifikasi ? h('div', { class: 'kecil' }, 'Sebagian di dalam zona, verifikasi') : null,
  );
}

export function lokasi(lok: RespLokasi | null, diff: RespDiff | null, adaZona: boolean): HTMLElement {
  if (!adaZona) {
    return h('div', { class: 'kosong' }, 'Belum ada zona, jadi belum ada daftar lokasi.');
  }
  const data = lok?.data ?? [];
  if (lok && lok.data_lokasi_tersedia === false) {
    return h(
      'div',
      { class: 'kosong' },
      h('b', null, 'Data lokasi untuk gunung ini belum dimuat.'),
      'Daftar desa, penduduk, dan lokasi non-penduduk muncul setelah data pra-hitung (COD-AB, WorldPop, OSM) tersedia di server.',
    );
  }
  if (!data.length && !(diff?.keluar.length ?? 0)) {
    return h('div', { class: 'kosong' }, h('b', null, 'Tidak ada lokasi dalam data yang berada di dalam zona ini.'));
  }
  const baruIds = new Set((diff?.baru ?? []).map((x) => x.id));
  const desa = data.filter((x) => x.jenis === 'desa').sort((a, b) => a.jarak_km - b.jarak_km);
  const lain = data.filter((x) => x.jenis !== 'desa');

  const punyaPenduduk = desa.filter((x) => typeof x.penduduk === 'number');
  const total = punyaPenduduk.reduce((s, x) => s + (x.penduduk ?? 0), 0);
  const sumberPenduduk = [...new Set(punyaPenduduk.map((x) => x.sumber))].join('; ');

  const ringkas = h(
    'div',
    { class: 'ringkas' },
    h('b', null, String(desa.length)),
    ' desa · ',
    h('b', null, String(lain.length)),
    ' lokasi non-penduduk · ',
    h('b', null, String(baruIds.size)),
    ' baru masuk',
    punyaPenduduk.length
      ? h(
          'div',
          null,
          'Perkiraan penduduk: ',
          h('b', null, angka(total)),
          ` jiwa dari ${punyaPenduduk.length} desa yang punya data (${sumberPenduduk})`,
        )
      : null,
  );

  const baris: HTMLElement[] = [];
  if (desa.length) {
    baris.push(h('tr', { class: 'subjudul' }, h('td', { colspan: 4 }, `Desa (${desa.length})`)));
    for (const x of desa) {
      const b = baruIds.has(x.id);
      baris.push(
        h(
          'tr',
          { class: b ? 'baru' : '' },
          namaSel(x, b),
          h('td', { class: 'num' }, angka(x.jarak_km, 1)),
          h('td', { class: 'num' }, typeof x.penduduk === 'number' ? angka(x.penduduk) : '-'),
          h('td', { class: 'kecil' }, x.sumber),
        ),
      );
    }
  }
  for (const jenis of URUT_NON_PENDUDUK) {
    const grup = lain.filter((x) => x.jenis === jenis).sort((a, b) => a.jarak_km - b.jarak_km);
    if (!grup.length) continue;
    baris.push(h('tr', { class: 'subjudul' }, h('td', { colspan: 4 }, `${NAMA_JENIS[jenis]} (${grup.length})`)));
    for (const x of grup) {
      const b = baruIds.has(x.id);
      baris.push(
        h('tr', { class: b ? 'baru' : '' }, namaSel(x, b), h('td', { class: 'num' }, angka(x.jarak_km, 1)), h('td', { class: 'num' }, '-'), h('td', { class: 'kecil' }, x.sumber)),
      );
    }
  }

  const keluar = diff?.keluar ?? [];
  return h(
    'div',
    null,
    ringkas,
    h(
      'table',
      null,
      h('caption', { class: 'sr-only' }, 'Lokasi di dalam zona rekomendasi'),
      h('thead', null, h('tr', null, h('th', null, 'Nama'), h('th', { class: 'num' }, 'Jarak (km)'), h('th', { class: 'num' }, 'Penduduk'), h('th', null, 'Sumber'))),
      h('tbody', null, baris),
    ),
    keluar.length
      ? h(
          'details',
          { class: 'keluar' },
          h('summary', null, `Keluar zona dibanding rekomendasi sebelumnya (${keluar.length})`),
          h(
            'table',
            null,
            h('tbody', null, keluar.map((x) => h('tr', null, h('td', null, `${x.nama} `, h('span', { class: 'kecil' }, NAMA_JENIS[x.jenis])), h('td', { class: 'num' }, angka(x.jarak_km, 1))))),
          ),
          h('p', { class: 'kecil', style: 'padding:0 14px' }, 'Tidak termasuk radius rekomendasi saat ini.'),
        )
      : null,
  );
}

// ---------------- pengiriman lembar ----------------

/** Satu baris per lokasi: paket terbaru. */
export function paketTerbaru(p: RespPaket): PaketBaris[] {
  const per = new Map<string, PaketBaris>();
  for (const x of p.data) {
    const ada = per.get(x.lokasi_id);
    if (!ada || x.dibuat_pada > ada.dibuat_pada) per.set(x.lokasi_id, x);
  }
  return [...per.values()].sort((a, b) => (a.jarak_km ?? 999) - (b.jarak_km ?? 999));
}

interface OpsiKirim {
  masuk: boolean;
  paket: RespPaket | null;
  adaZona: boolean;
  zonaTerkunci: boolean;
  terpilih: Set<string>;
  hasil: HasilKirim[] | null;
  namaLokasi: (id: string) => string;
  ubahPilih: () => void;
  kirim: () => void;
  tutupHasil: () => void;
}

export function pengiriman(o: OpsiKirim): HTMLElement {
  if (!o.masuk) {
    return h('div', { class: 'kosong' }, h('b', null, 'Masuk sebagai operator'), 'untuk melihat status lembar dan mengirim ke lokasi.');
  }
  if (!o.adaZona) return h('div', { class: 'kosong' }, 'Belum ada zona, belum ada paket.');
  if (!o.paket) return h('div', { class: 'kosong' }, 'Memuat paket…');

  const daftar = paketTerbaru(o.paket);
  const j = o.paket.jumlah;
  const hasilEl = o.hasil
    ? h(
        'div',
        { class: 'hasil-kirim', role: 'region', 'aria-label': 'Tautan lembar yang baru dibuat' },
        h('p', null, h('b', null, `${o.hasil.length} tautan lembar dibuat. `), 'Tautan hanya tampil sekali. Salin sekarang lalu teruskan ke penanggung jawab lokasi.'),
        h(
          'ul',
          null,
          o.hasil.map((x) => {
            const url = new URL(x.tautan, window.location.origin).toString();
            return h(
              'li',
              null,
              h('span', null, o.namaLokasi(x.lokasi_id)),
              h('code', null, url),
              h(
                'button',
                {
                  type: 'button',
                  class: 'kedua',
                  onclick: (e: Event) => {
                    const t = e.currentTarget as HTMLButtonElement;
                    navigator.clipboard.writeText(url).then(
                      () => (t.textContent = 'Tersalin'),
                      () => (t.textContent = 'Gagal, salin manual'),
                    );
                  },
                },
                'Salin',
              ),
            );
          }),
        ),
        h('button', { type: 'button', class: 'kedua', onclick: () => o.tutupHasil() }, 'Tutup dan hapus dari layar'),
      )
    : null;

  if (!daftar.length) {
    return h(
      'div',
      null,
      h('div', { class: 'kosong' }, h('b', null, 'Belum ada paket untuk zona ini.'), 'Paket dibuat per lokasi di dalam zona. Tanpa data lokasi, belum ada paket.'),
      hasilEl,
    );
  }

  const semuaTerpilih = daftar.every((x) => o.terpilih.has(x.id));
  const baris = daftar.map((x) =>
    h(
      'tr',
      { class: x.status === 'baru' ? 'baru' : '' },
      h(
        'td',
        null,
        h('input', {
          type: 'checkbox',
          'aria-label': `Pilih ${x.lokasi?.nama ?? x.lokasi_id}`,
          checked: o.terpilih.has(x.id),
          onchange: (e: Event) => {
            const c = (e.target as HTMLInputElement).checked;
            if (c) o.terpilih.add(x.id);
            else o.terpilih.delete(x.id);
            o.ubahPilih();
          },
        }),
      ),
      h(
        'td',
        null,
        x.lokasi?.nama ?? x.lokasi_id,
        x.status === 'baru' ? h('span', { class: 'badge-baru' }, 'BARU MASUK') : null,
        h('div', { class: 'kecil' }, `${x.lokasi ? NAMA_JENIS[x.lokasi.jenis] : 'lokasi'} · pemicu ${x.kejadian_id.split(':')[0] ?? ''}`),
      ),
      h('td', { class: 'mono' }, x.terkirim_pada ? jam(x.terkirim_pada) : '-'),
      h('td', { class: 'mono' }, x.diterima_pada ? jam(x.diterima_pada) : x.terkirim_pada ? h('span', { class: 'belum' }, 'belum') : '-'),
    ),
  );

  const dapatKirim = o.terpilih.size > 0 && !o.zonaTerkunci;
  return h(
    'div',
    { class: 'isi-kirim' },
    h(
      'div',
      { class: 'ringkas' },
      'Diterima ',
      h('b', null, String(j.diterima)),
      ' · Belum ',
      h('b', { class: j.belum ? 'belum' : '' }, String(j.belum)),
      ' · Belum dikirim ',
      h('b', null, String(daftar.filter((x) => !x.terkirim_pada).length)),
      ` · ${daftar.length} lokasi`,
    ),
    h(
      'table',
      null,
      h('caption', { class: 'sr-only' }, 'Status lembar per lokasi'),
      h(
        'thead',
        null,
        h(
          'tr',
          null,
          h(
            'th',
            null,
            h('input', {
              type: 'checkbox',
              'aria-label': 'Pilih semua lokasi',
              checked: semuaTerpilih,
              onchange: (e: Event) => {
                const c = (e.target as HTMLInputElement).checked;
                daftar.forEach((x) => (c ? o.terpilih.add(x.id) : o.terpilih.delete(x.id)));
                o.ubahPilih();
              },
            }),
          ),
          h('th', null, 'Lokasi'),
          h('th', null, 'Terkirim'),
          h('th', null, 'Diterima'),
        ),
      ),
      h('tbody', null, baris),
    ),
    h(
      'div',
      { class: 'aksi-kirim' },
      h('span', null, o.zonaTerkunci ? 'Setujui zona dulu sebelum mengirim.' : `${o.terpilih.size} dipilih`),
      h('button', { type: 'button', disabled: !dapatKirim, onclick: () => o.kirim() }, 'Kirim lembar'),
    ),
    hasilEl,
  );
}

