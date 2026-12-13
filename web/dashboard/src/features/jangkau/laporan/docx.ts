/**
 * Draf DOCX: laporan harian untuk atasan dan rencana lapangan untuk petugas yang turun
 * (BPBD, TNI, atau instansi lain). Semua fakta diambil dari data Jangkau dan ditulis apa adanya:
 * status dan teks rekomendasi resmi, daftar lokasi, status penerimaan, catatan petugas.
 * Ringkasan boleh ditulis model bahasa open source lewat backend (lihat backend/app/api/laporan.py);
 * bila tidak tersedia, kalimat templat dipakai. Titik kumpul, jalur, dan pembagian tim dibiarkan
 * kosong untuk diisi BPBD: Jangkau tidak membuat rute.
 */
import { CHANNEL_LABEL, fmtKm, ORDER, type AckStatus, type Site } from '../data'

export type JenisLaporan = 'harian' | 'lapangan'

export type DataLaporan = {
  gunung: string
  levelTeks: string
  /** Waktu laporan, mis. "11 Des 2026 12:06 WIB". */
  waktu: string
  /** Tanggal untuk nama berkas dan judul, mis. "11 Des 2026". */
  tanggal: string
  rekomendasi: string[]
  /** Waktu terbit rekomendasi resmi, bila diketahui. */
  terbit?: string
  sites: Site[]
  kejadian: string[]
  simulasi: boolean
}

export type Narasi = { teks: string; model: string | null }

const STATUS_API: Record<AckStatus, string> = {
  received: 'menerima',
  waiting: 'menunggu',
  silent: 'tanpa_respons',
  escalated: 'dieskalasi',
  unsent: 'belum_dikirim',
}

const STATUS_TEKS: Record<AckStatus, string> = {
  received: 'Sudah menerima',
  waiting: 'Menunggu konfirmasi',
  silent: 'Belum merespons',
  escalated: 'Dieskalasi',
  unsent: 'Lembar belum dikirim',
}

export function urut(sites: Site[]) {
  return [...sites].sort(
    (a, b) => ORDER[a.status] - ORDER[b.status] || a.km - b.km
  )
}

function tindakan(s: Site): string {
  switch (s.status) {
    case 'silent':
      return 'Datangi atau hubungi langsung, pastikan rekomendasi resmi sampai, lalu catat konfirmasi.'
    case 'escalated':
      return `Koordinasi dengan ${s.escalatedTo ?? 'pihak eskalasi'}, pastikan informasi sampai.`
    case 'unsent':
      return `${s.zone === 'new' ? 'Baru masuk zona. ' : ''}Kirim lembar, lalu pastikan diterima.`
    case 'waiting':
      return 'Pantau konfirmasi, hubungi bila belum ada respons.'
    default:
      return 'Pastikan informasi diteruskan ke warga atau pengunjung.'
  }
}

function hitung(sites: Site[]) {
  const c: Record<AckStatus, number> = {
    received: 0,
    waiting: 0,
    silent: 0,
    escalated: 0,
    unsent: 0,
  }
  for (const s of sites) c[s.status]++
  return {
    ...c,
    total: sites.length,
    baru: sites.filter((s) => s.zone === 'new').length,
  }
}

function daftarNama(sites: Site[], maks = 5) {
  const nama = sites.slice(0, maks).map((s) => s.name)
  const sisa = sites.length - nama.length
  return sisa > 0
    ? `${nama.join(', ')}, dan ${sisa} lokasi lain`
    : nama.join(', ')
}

/** Ringkasan cadangan bila model bahasa tidak tersedia atau jawabannya ditolak pemeriksa. */
export function narasiTemplat(jenis: JenisLaporan, d: DataLaporan): string {
  const c = hitung(d.sites)
  const perlu = urut(d.sites.filter((s) => s.status !== 'received'))
  if (jenis === 'harian') {
    const p1 = `Status ${d.gunung} ${d.levelTeks} menurut data MAGMA Indonesia per ${d.waktu}. Rekomendasi resmi PVMBG dikutip lengkap pada bagian 1.`
    const p2 =
      `Dari ${c.total} lokasi di dalam zona, ${c.received} sudah menerima informasi.` +
      (perlu.length
        ? ` ${perlu.length} lokasi perlu tindak lanjut: ${daftarNama(perlu)}.`
        : '') +
      (c.baru
        ? ` ${c.baru} lokasi baru masuk zona setelah perubahan rekomendasi.`
        : '')
    return `${p1}\n\n${p2}`
  }
  return (
    `Status ${d.gunung} ${d.levelTeks} per ${d.waktu}. Wilayah tugas mencakup ${c.total} lokasi di dalam zona.` +
    (perlu.length
      ? ` Prioritas pertama adalah ${perlu.length} lokasi yang belum memastikan penerimaan: ${daftarNama(perlu)}.`
      : ' Semua lokasi sudah menerima informasi; tugas lapangan adalah memastikan informasi diteruskan ke warga.') +
    ' Isi pesan kepada warga hanya mengutip rekomendasi resmi pada bagian 1.'
  )
}

/** Minta ringkasan ke backend. null bila server tidak punya model, gagal, atau menolak jawaban. */
export async function mintaNarasi(
  jenis: JenisLaporan,
  d: DataLaporan
): Promise<Narasi | null> {
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), 75_000)
  try {
    const r = await fetch('/api/laporan/narasi', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: ctrl.signal,
      body: JSON.stringify({
        jenis,
        gunung: d.gunung,
        level_teks: d.levelTeks,
        waktu: d.waktu,
        rekomendasi: d.rekomendasi.slice(0, 8),
        lokasi: d.sites.slice(0, 300).map((s) => ({
          nama: s.name,
          jenis: s.type,
          desa: s.desa,
          jarak_km: Math.round(s.km * 10) / 10,
          status: STATUS_API[s.status],
          baru_masuk: s.zone === 'new',
          catatan: s.note ?? '',
        })),
      }),
    })
    if (!r.ok) return null
    const j = (await r.json()) as { narasi?: string; model?: string }
    return j.narasi ? { teks: j.narasi, model: j.model ?? null } : null
  } catch {
    return null
  } finally {
    clearTimeout(t)
  }
}

// ---------- DOCX ----------

const LEBAR = 9354 // A4 dikurangi margin kiri 2,5 cm dan kanan 2 cm, dalam twip
const ABU = 'EDEAE6'
const TEKS = '1B1612'
const PUDAR = '69625D'

export async function buatDocx(
  jenis: JenisLaporan,
  d: DataLaporan,
  narasi: Narasi
): Promise<Blob> {
  const x = await import('docx')
  const {
    AlignmentType,
    BorderStyle,
    Document,
    Footer,
    Header,
    HeadingLevel,
    HighlightColor,
    Packer,
    PageNumber,
    Paragraph,
    ShadingType,
    Table,
    TableBorders,
    TableCell,
    TableRow,
    TextRun,
    WidthType,
  } = x

  type Run = InstanceType<typeof TextRun>
  const run = (
    text: string,
    o: Partial<{
      bold: boolean
      italics: boolean
      size: number
      color: string
    }> = {}
  ) => new TextRun({ text, ...o })
  const isian = (text = 'diisi petugas') =>
    new TextRun({ text: `[${text}]`, highlight: HighlightColor.YELLOW })
  const p = (children: Run[] | string, o: Record<string, unknown> = {}) =>
    new Paragraph({
      children: typeof children === 'string' ? [run(children)] : children,
      spacing: { after: 100 },
      ...o,
    })
  const judul = (t: string) =>
    new Paragraph({ heading: HeadingLevel.HEADING_2, children: [run(t)] })
  const kecil = (t: string) =>
    p([run(t, { size: 16, color: PUDAR, italics: true })])

  const garis = { style: BorderStyle.SINGLE, size: 4, color: 'C9C4BE' }
  const sel = (
    isi: Run[] | string,
    lebar: number,
    o: { kepala?: boolean; isi?: boolean } = {}
  ) =>
    new TableCell({
      width: { size: lebar, type: WidthType.DXA },
      margins: { top: 50, bottom: 50, left: 90, right: 90 },
      shading: o.kepala
        ? { type: ShadingType.CLEAR, fill: ABU, color: 'auto' }
        : undefined,
      children: [
        new Paragraph({
          children:
            typeof isi === 'string'
              ? [
                  o.isi && !isi
                    ? isian('isi')
                    : run(isi, { bold: o.kepala, size: 18 }),
                ]
              : isi,
        }),
      ],
    })
  const tabel = (
    lebar: number[],
    kepala: string[],
    baris: (Run[] | string)[][],
    kosong = false
  ) =>
    new Table({
      width: { size: LEBAR, type: WidthType.DXA },
      columnWidths: lebar,
      borders: {
        top: garis,
        bottom: garis,
        left: garis,
        right: garis,
        insideHorizontal: garis,
        insideVertical: garis,
      },
      rows: [
        new TableRow({
          tableHeader: true,
          children: kepala.map((k, i) => sel(k, lebar[i], { kepala: true })),
        }),
        ...baris.map(
          (b) =>
            new TableRow({
              children: b.map((v, i) => sel(v, lebar[i], { isi: kosong })),
            })
        ),
      ],
    })
  const meta = (pasangan: [string, Run[]][]) =>
    new Table({
      width: { size: LEBAR, type: WidthType.DXA },
      columnWidths: [2200, LEBAR - 2200],
      borders: TableBorders.NONE,
      rows: pasangan.map(
        ([k, v]) =>
          new TableRow({
            children: [
              new TableCell({
                width: { size: 2200, type: WidthType.DXA },
                children: [p(k)],
              }),
              new TableCell({
                width: { size: LEBAR - 2200, type: WidthType.DXA },
                children: [p([run(': '), ...v])],
              }),
            ],
          })
      ),
    })

  const c = hitung(d.sites)
  const semua = urut(d.sites)
  const perlu = semua.filter((s) => s.status !== 'received')
  const sudah = semua.filter((s) => s.status === 'received')

  const situasi = [
    p([run('Status: ', { bold: true }), run(d.levelTeks)]),
    p([run('Rekomendasi PVMBG (dikutip apa adanya):', { bold: true })]),
    ...d.rekomendasi.map((r, i) =>
      p([run(`${i + 1}. `), run(r, { italics: true })], {
        indent: { left: 360, hanging: 280 },
      })
    ),
    kecil(
      `Sumber: MAGMA Indonesia, PVMBG${d.terbit ? `, terbit ${d.terbit}` : ''}.`
    ),
  ]

  const ringkasan = [
    ...narasi.teks
      .split(/\n\s*\n/)
      .map((t) => p(t.trim(), { alignment: AlignmentType.JUSTIFIED })),
    ...(narasi.model
      ? [
          kecil(
            `Ringkasan disusun AI (${narasi.model}) dari data di dokumen ini. Periksa sebelum dipakai.`
          ),
        ]
      : []),
  ]

  function tabelTtd() {
    const kol = (atas: string) =>
      new TableCell({
        width: { size: LEBAR / 2, type: WidthType.DXA },
        children: [
          p(atas, { alignment: AlignmentType.CENTER }),
          new Paragraph({
            spacing: { before: 700 },
            alignment: AlignmentType.CENTER,
            children: [isian('nama, jabatan')],
          }),
        ],
      })
    return new Table({
      width: { size: LEBAR, type: WidthType.DXA },
      columnWidths: [LEBAR / 2, LEBAR / 2],
      borders: TableBorders.NONE,
      rows: [
        new TableRow({ children: [kol('Disusun oleh,'), kol('Mengetahui,')] }),
      ],
    })
  }

  const isiHarian = [
    meta([
      ['Kepada', [isian('atasan, jabatan')]],
      ['Dari', [run('Pusdalops BPBD '), isian('kabupaten/kota')]],
      ['Waktu', [run(d.waktu)]],
      ['Perihal', [run(`Laporan harian penyampaian informasi ${d.gunung}`)]],
    ]),
    judul('1. Status dan rekomendasi resmi'),
    ...situasi,
    judul('2. Ringkasan'),
    ...ringkasan,
    judul('3. Rekap penyampaian'),
    tabel(
      [LEBAR - 1800, 1800],
      ['Uraian', 'Jumlah'],
      [
        ['Lokasi di dalam zona', String(c.total)],
        ['Sudah menerima', String(c.received)],
        ['Menunggu konfirmasi', String(c.waiting)],
        ['Belum merespons', String(c.silent)],
        ['Dieskalasi', String(c.escalated)],
        ['Lembar belum dikirim', String(c.unsent)],
        ...(c.baru ? [['Baru masuk zona', String(c.baru)]] : []),
      ]
    ),
    judul('4. Rincian per lokasi'),
    tabel(
      [420, 2100, 1050, 1500, 780, 1500, 2004],
      [
        'No',
        'Lokasi',
        'Jenis',
        'Desa',
        'Jarak',
        'Status',
        'Diterima / catatan',
      ],
      semua.map((s, i) => [
        String(i + 1),
        s.name,
        s.type,
        s.desa,
        `${fmtKm(s.km)} km`,
        STATUS_TEKS[s.status],
        [
          s.status === 'received' && s.ackAt
            ? `${s.ackAt}${s.channel ? `, ${CHANNEL_LABEL[s.channel]}` : ''}`
            : '',
          s.escalatedTo ? `ke ${s.escalatedTo}` : '',
          s.note ?? '',
        ]
          .filter(Boolean)
          .join('. '),
      ])
    ),
    ...(d.kejadian.length
      ? [
          judul('5. Kejadian'),
          ...d.kejadian.map((k) => p(k, { bullet: { level: 0 } })),
        ]
      : []),
    judul(`${d.kejadian.length ? 6 : 5}. Tindak lanjut`),
    ...(perlu.length
      ? perlu.map((s) =>
          p([run(`${s.name}: `, { bold: true }), run(tindakan(s))], {
            bullet: { level: 0 },
          })
        )
      : [p('Semua lokasi sudah menerima informasi.')]),
    p([run('Tindak lanjut lain: '), isian()]),
    new Paragraph({ spacing: { before: 400 }, children: [] }),
    tabelTtd(),
  ]

  const isiLapangan = [
    meta([
      ['Untuk', [run('Tim lapangan '), isian('BPBD, TNI, Polri, relawan')]],
      ['Disiapkan oleh', [run('Pusdalops BPBD '), isian('kabupaten/kota')]],
      ['Berlaku', [run(`${d.waktu} sampai `), isian('waktu')]],
    ]),
    judul('1. Situasi'),
    ...situasi,
    judul('2. Ringkasan untuk briefing'),
    ...ringkasan,
    judul('3. Sasaran'),
    p(
      'Setiap lokasi di dalam zona menerima dan memahami rekomendasi resmi PVMBG, dan konfirmasinya tercatat di Jangkau lewat tautan lembar atau laporan ke Pusdalops.'
    ),
    judul('4. Lokasi prioritas'),
    perlu.length
      ? tabel(
          [420, 1900, 1000, 1400, 760, 1300, 1774, 800],
          [
            'No',
            'Lokasi',
            'Jenis',
            'Desa',
            'Jarak',
            'Status',
            'Tindakan',
            'Tim',
          ],
          perlu.map((s, i) => [
            String(i + 1),
            s.name,
            s.type,
            s.desa,
            `${fmtKm(s.km)} km`,
            STATUS_TEKS[s.status],
            tindakan(s),
            [isian('tim')],
          ])
        )
      : p('Tidak ada. Semua lokasi sudah menerima informasi.'),
    ...(sudah.length
      ? [
          p(
            [
              run(`Sudah menerima (${sudah.length} lokasi, tetap dipantau)`, {
                bold: true,
              }),
            ],
            {
              spacing: { before: 200, after: 100 },
            }
          ),
          tabel(
            [420, 2600, 2200, 1000, LEBAR - 6220],
            ['No', 'Lokasi', 'Desa', 'Jarak', 'Diterima'],
            sudah.map((s, i) => [
              String(i + 1),
              s.name,
              s.desa,
              `${fmtKm(s.km)} km`,
              `${s.ackAt ?? ''}${s.channel ? `, ${CHANNEL_LABEL[s.channel]}` : ''}`,
            ])
          ),
        ]
      : []),
    judul('5. Titik kumpul dan jalur'),
    kecil(
      'Diisi dari rencana kontinjensi BPBD. Jangkau tidak membuat rute atau titik kumpul.'
    ),
    tabel(
      [2300, 2600, 1300, LEBAR - 6200],
      ['Titik kumpul', 'Lokasi', 'Kapasitas', 'Jalur menuju'],
      [0, 1, 2].map(() => ['', '', '', '']),
      true
    ),
    judul('6. Pembagian tim'),
    tabel(
      [1500, 1900, 2600, LEBAR - 6000],
      ['Tim', 'Instansi', 'Ketua dan kontak', 'Lokasi tugas'],
      [0, 1, 2, 3].map(() => ['', '', '', '']),
      true
    ),
    judul('7. Komunikasi dan pelaporan'),
    p([run('Kanal radio atau telepon Pusdalops: '), isian()], {
      bullet: { level: 0 },
    }),
    p(
      'Laporkan setiap konfirmasi penerimaan ke Pusdalops atau lewat tautan lembar lokasi.',
      { bullet: { level: 0 } }
    ),
    p(
      'Isi pesan kepada warga hanya mengutip rekomendasi resmi PVMBG pada bagian 1.',
      { bullet: { level: 0 } }
    ),
    new Paragraph({ spacing: { before: 400 }, children: [] }),
    tabelTtd(),
  ]

  const harian = jenis === 'harian'
  const doc = new Document({
    creator: 'Jangkau',
    title: `${harian ? 'Laporan harian' : 'Rencana lapangan'} ${d.gunung} ${d.tanggal}`,
    styles: {
      default: { document: { run: { font: 'Arial', size: 21, color: TEKS } } },
      paragraphStyles: [
        {
          id: 'Heading2',
          name: 'Heading 2',
          basedOn: 'Normal',
          next: 'Normal',
          quickFormat: true,
          run: { font: 'Arial', size: 23, bold: true, color: TEKS },
          paragraph: { spacing: { before: 280, after: 120 }, keepNext: true },
        },
      ],
    },
    sections: [
      {
        properties: {
          page: {
            size: { width: 11906, height: 16838 },
            margin: { top: 1134, bottom: 1134, left: 1418, right: 1134 },
          },
        },
        headers: {
          default: new Header({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  run(`DRAF${d.simulasi ? ' · DATA SKENARIO SIMULASI' : ''}`, {
                    size: 16,
                    bold: true,
                    color: PUDAR,
                  }),
                ],
              }),
            ],
          }),
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                children: [
                  run(
                    'Sumber status dan rekomendasi: MAGMA Indonesia, PVMBG. Bukan kanal peringatan resmi PVMBG. Draf dari Jangkau, periksa dan sunting sebelum dipakai.',
                    { size: 15, color: PUDAR }
                  ),
                ],
              }),
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({
                    children: [
                      'Hal. ',
                      PageNumber.CURRENT,
                      ' dari ',
                      PageNumber.TOTAL_PAGES,
                    ],
                    size: 15,
                    color: PUDAR,
                  }),
                ],
              }),
            ],
          }),
        },
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 60 },
            children: [
              run(harian ? 'LAPORAN HARIAN' : 'RENCANA LAPANGAN', {
                bold: true,
                size: 30,
              }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 60 },
            children: [
              run(
                harian
                  ? 'Penyampaian Informasi Rekomendasi Gunung Api'
                  : 'Penyampaian dan Pemastian Informasi Rekomendasi Gunung Api',
                { size: 22 }
              ),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 280 },
            children: [
              run(`${d.gunung} · ${d.tanggal}`, { size: 20, color: PUDAR }),
            ],
          }),
          ...(harian ? isiHarian : isiLapangan),
        ],
      },
    ],
  })
  return Packer.toBlob(doc)
}

export function namaBerkas(jenis: JenisLaporan, d: DataLaporan) {
  const g = d.gunung
    .toLowerCase()
    .replace(/^gunung\s+/, '')
    .replace(/[^a-z0-9]+/g, '-')
  const t = d.tanggal.toLowerCase().replace(/[^a-z0-9]+/g, '-')
  return `jangkau-${jenis === 'harian' ? 'laporan-harian' : 'rencana-lapangan'}-${g}-${t}.docx`
}
