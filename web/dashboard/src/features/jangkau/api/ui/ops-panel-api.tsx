/**
 * Panel operasi (mode api): versi OpsPanel Ari yang diisi data backend. Komponen, warna, dan
 * susunan mengikuti OpsPanel; yang berbeda hanya sumber datanya.
 */
import { useMemo, useState } from 'react'
import {
  AlertTriangle,
  Check,
  Copy,
  ExternalLink,
  KeyRound,
  Send,
  ShieldCheck,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Fresh } from '../../components/fresh'
import { Bar, SiteRow } from '../../components/ops-panel'
import { CraterMark, LevelTeks, StatusDot } from '../../components/status'
import { STATUS } from '../../components/status-meta'
import { ORDER } from '../../data'
import { countSites, useJangkau } from '../../store'
import { useSesiOperator } from '../client'
import {
  angkaLevel,
  NAMA_JENIS,
  paketKeAck,
  paketTerbaru,
  urlResmi,
  VAAC_DARWIN,
} from '../mappers'
import { gunungAktif, kejadianLevelReplay, useApi } from '../store'
import type { HasilKirim, PaketBaris } from '../types'
import { lengkap } from '../waktu'
import { KutipanGunung } from './kutipan'
import { ReplayControls } from './replay'

function PilihGunung() {
  const gunung = useApi((s) => s.gunung)
  const kode = useApi((s) => s.kode)
  const pilih = useApi((s) => s.pilihGunung)
  // Mode replay: level hari ini dari /gunung tidak dicampur dengan laporan historis
  const replay = useApi((s) => s.health?.mode === 'replay')
  const urut = useMemo(
    () => [...gunung].sort((a, b) => a.nama.localeCompare(b.nama, 'id')),
    [gunung]
  )
  return (
    <Select
      value={kode ?? ''}
      onValueChange={(v) => void pilih(v)}
      disabled={!gunung.length}
    >
      <SelectTrigger
        className='h-auto w-full min-w-0 border-0 px-0 py-0 text-lg font-bold tracking-tight shadow-none focus-visible:ring-0 [&>span]:truncate'
        aria-label='Pilih gunung'
      >
        <SelectValue placeholder='Belum ada data gunung' />
      </SelectTrigger>
      <SelectContent className='max-h-80'>
        {urut.map((g) => (
          <SelectItem key={g.kode} value={g.kode}>
            <span className='truncate'>
              {g.nama} ({g.kode})
            </span>
            {g.status_teks && !replay && (
              <span className='ms-1 text-xs text-muted-foreground'>
                · {g.status_teks}
              </span>
            )}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

function Kosong({
  judul,
  children,
}: {
  judul: string
  children?: React.ReactNode
}) {
  return (
    <div className='rounded-xl border border-dashed px-4 py-5 text-sm'>
      <div className='font-semibold'>{judul}</div>
      {children && (
        <p className='mt-1 text-xs text-muted-foreground'>{children}</p>
      )}
    </div>
  )
}

/** Label zona + status persetujuan operator. */
function Zona() {
  const zona = useApi((s) => s.zona)
  const setujui = useApi((s) => s.setujuiZona)
  const setBuka = useApi((s) => s.setBukaMasuk)
  const sesi = useSesiOperator()
  if (!zona)
    return (
      <Kosong judul='Belum ada rekomendasi untuk gunung ini di data Jangkau.'>
        Zona dibuat dari teks rekomendasi VAR. Peta hanya menampilkan titik
        kawah.
      </Kosong>
    )
  const p = zona.properties
  return (
    <div className='space-y-2'>
      <div className='flex items-center gap-2 text-sm font-semibold'>
        <span
          aria-hidden
          className='w-4 shrink-0 border-t-2 border-dashed border-level-3'
        />
        {p.label}
      </div>
      {p.perlu_cek && !p.disetujui_oleh ? (
        <div className='flex items-start gap-3 rounded-xl bg-level-3/12 p-3 ring-1 ring-level-3/30'>
          <AlertTriangle className='mt-0.5 size-4 shrink-0 text-level-3' />
          <div className='min-w-0 flex-1 text-xs'>
            <div className='text-sm font-semibold'>Perlu dicek operator</div>
            <p className='mt-0.5 text-muted-foreground'>
              Bentuk zona di peta belum tentu sesuai teks. Bandingkan dengan
              teks asli. Lembar baru bisa dikirim setelah zona disetujui.
            </p>
            {p.alasan_cek ? (
              <ul className='mt-1.5 list-disc space-y-0.5 pl-4 text-muted-foreground'>
                {p.alasan_cek.split('; ').map((a) => (
                  <li key={a}>{a}</li>
                ))}
              </ul>
            ) : null}
            <div className='mt-2'>
              {sesi ? (
                <Button
                  size='sm'
                  className='h-8'
                  onClick={() => void setujui()}
                >
                  <ShieldCheck /> Setujui zona
                </Button>
              ) : (
                <Button
                  size='sm'
                  variant='outline'
                  className='h-8'
                  onClick={() => setBuka(true)}
                >
                  <KeyRound /> Masuk untuk menyetujui
                </Button>
              )}
            </div>
          </div>
        </div>
      ) : p.disetujui_oleh ? (
        <p className='inline-flex items-center gap-1.5 text-xs text-received'>
          <Check className='size-3.5' /> Zona disetujui oleh operator{' '}
          {p.disetujui_oleh}.
        </p>
      ) : null}
    </div>
  )
}

function HasilKirimBox({ hasil }: { hasil: HasilKirim[] }) {
  const tutup = useApi((s) => s.tutupHasil)
  const paket = useApi((s) => s.paket)
  const lokasi = useApi((s) => s.lokasi)
  const notif = useApi((s) => s.notifKirim)
  const [tersalin, setTersalin] = useState<Record<string, boolean>>({})
  const nama = (id: string) =>
    paket?.data.find((x) => x.lokasi_id === id)?.lokasi?.nama ??
    lokasi?.data.find((x) => x.id === id)?.nama ??
    id
  return (
    <div
      className='mx-5 mt-4 rounded-xl border bg-muted/40 p-3 text-xs'
      role='region'
      aria-label='Tautan lembar yang baru dibuat'
    >
      <p>
        <span className='font-semibold'>
          {hasil.length} tautan lembar dibuat.
        </span>{' '}
        Tautan hanya tampil sekali. Salin sekarang lalu teruskan ke penanggung
        jawab lokasi.
      </p>
      {notif && (notif.webpush || notif.ntfy) && (
        <p className='mt-1 text-muted-foreground'>
          {notif.webpush &&
            `Notifikasi Web Push dikirim ke ${notif.perangkat_berlangganan} perangkat berlangganan.`}
          {notif.webpush && notif.ntfy && ' '}
          {notif.ntfy && 'Pemberitahuan ntfy dikirim ke topik tiap lokasi.'}
        </p>
      )}
      <ul className='mt-2 space-y-1.5'>
        {hasil.map((x) => {
          const url = new URL(x.tautan, window.location.origin).toString()
          return (
            <li key={x.konfirmasi_id} className='flex items-center gap-2'>
              <span className='min-w-0 flex-1'>
                <span className='block truncate font-medium'>
                  {nama(x.lokasi_id)}
                </span>
                <code className='block truncate text-[11px] text-muted-foreground'>
                  {url}
                </code>
              </span>
              <a
                href={`/info/${encodeURIComponent(x.lokasi_id)}`}
                target='_blank'
                rel='noopener noreferrer'
                className='shrink-0 text-[11px] font-semibold underline-offset-4 hover:underline'
                title='Halaman info publik + poster QR untuk lokasi ini'
              >
                QR info
              </a>
              <Button
                size='sm'
                variant='outline'
                className='h-7 px-2 text-xs'
                onClick={() =>
                  navigator.clipboard.writeText(url).then(
                    () =>
                      setTersalin((t) => ({ ...t, [x.konfirmasi_id]: true })),
                    () =>
                      setTersalin((t) => ({ ...t, [x.konfirmasi_id]: false }))
                  )
                }
              >
                {tersalin[x.konfirmasi_id] ? <Check /> : <Copy />}
                {tersalin[x.konfirmasi_id] === false
                  ? 'Salin manual'
                  : tersalin[x.konfirmasi_id]
                    ? 'Tersalin'
                    : 'Salin'}
              </Button>
            </li>
          )
        })}
      </ul>
      <Button
        size='sm'
        variant='ghost'
        className='mt-2 h-7 px-2 text-xs'
        onClick={tutup}
      >
        Tutup dan hapus dari layar
      </Button>
    </div>
  )
}

/** Daftar paket per lokasi dengan kotak centang untuk dikirim (operator). */
function DaftarKirim() {
  const paket = useApi((s) => s.paket)
  const zona = useApi((s) => s.zona)
  const terpilih = useApi((s) => s.terpilih)
  const ubahPilih = useApi((s) => s.ubahPilih)
  const kirim = useApi((s) => s.kirimLembar)
  const sibuk = useApi((s) => s.sibuk)
  const daftar = useMemo(
    () =>
      [...paketTerbaru(paket).values()].sort(
        (a, b) => (a.jarak_km ?? 999) - (b.jarak_km ?? 999)
      ),
    [paket]
  )
  if (!paket)
    return (
      <p className='px-3 py-6 text-center text-sm text-muted-foreground'>
        Memuat paket…
      </p>
    )
  if (!daftar.length)
    return (
      <div className='px-3 py-4'>
        <Kosong judul='Belum ada paket untuk zona ini.'>
          Paket dibuat per lokasi di dalam zona. Tanpa data lokasi, belum ada
          paket.
        </Kosong>
      </div>
    )
  const terkunci =
    !!zona && zona.properties.perlu_cek && !zona.properties.disetujui_oleh
  const pilih = new Set(terpilih)
  const semua = daftar.every((x) => pilih.has(x.id))
  const baris = (x: PaketBaris) => {
    const ack = paketKeAck(x)
    return (
      <li key={x.id}>
        <label className='flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2 hover:bg-accent'>
          <Checkbox
            checked={pilih.has(x.id)}
            onCheckedChange={(c) => ubahPilih([x.id], c === true)}
            aria-label={`Pilih ${x.lokasi?.nama ?? x.lokasi_id}`}
          />
          <span className='min-w-0 flex-1'>
            <span className='block truncate text-sm font-medium'>
              {x.lokasi?.nama ?? x.lokasi_id}
              {x.status === 'baru' && (
                <span className='ms-1.5 rounded-full bg-level-3/15 px-1.5 py-0.5 text-[10px] font-semibold text-level-3'>
                  baru
                </span>
              )}
            </span>
            <span className='block truncate text-xs text-muted-foreground'>
              {x.lokasi ? NAMA_JENIS[x.lokasi.jenis] : 'lokasi'} · pemicu{' '}
              {x.kejadian_id.split(':')[0]}
            </span>
          </span>
          <span className='inline-flex shrink-0 items-center gap-1.5 text-xs'>
            <StatusDot status={ack.status} />
            <span className={STATUS[ack.status].text}>
              {STATUS[ack.status].label}
              {ack.ackAt
                ? ` ${ack.ackAt}`
                : ack.sentAt
                  ? ` · ${ack.sentAt}`
                  : ''}
            </span>
          </span>
        </label>
      </li>
    )
  }
  return (
    <div className='pb-2'>
      <label className='flex items-center gap-3 px-3 py-2 text-xs text-muted-foreground'>
        <Checkbox
          checked={semua}
          onCheckedChange={(c) =>
            ubahPilih(
              daftar.map((x) => x.id),
              c === true
            )
          }
          aria-label='Pilih semua lokasi'
        />
        Pilih semua ({daftar.length})
      </label>
      <ul>{daftar.map(baris)}</ul>
      <div className='sticky bottom-0 flex items-center gap-3 bg-card px-3 pt-2'>
        <span className='flex-1 text-xs text-muted-foreground'>
          {terkunci
            ? 'Setujui zona dulu sebelum mengirim.'
            : `${pilih.size} dipilih`}
        </span>
        <Button
          size='sm'
          disabled={terkunci || !pilih.size || sibuk}
          onClick={() => void kirim()}
        >
          <Send /> Kirim lembar
        </Button>
      </div>
    </div>
  )
}

function TeksResmi() {
  const kode = useApi((s) => s.kode)
  const sesi = useSesiOperator()
  const zona = useApi((s) => s.zona)
  const kejadian = useApi((s) => s.kejadian?.data)
  const vona = kejadian?.find((x) => x.jenis === 'VONA') ?? null
  const kz = kejadian?.find((x) => x.id === zona?.properties.kejadian_id)
  const tautan = urlResmi(zona?.atribusi.url_resmi)
  const tautanVona = urlResmi(vona?.url_resmi)
  if (!zona && !vona && !kode) return null
  return (
    <footer className='max-h-[45%] shrink-0 overflow-y-auto border-t px-5 py-4'>
      {zona && (
        <>
          <div className='flex items-center justify-between gap-2 text-xs'>
            <span className='font-semibold'>Teks rekomendasi resmi PVMBG</span>
            <span className='text-muted-foreground tnum'>
              {lengkap(zona.atribusi.waktu_terbit)}
            </span>
          </div>
          {kz?.level_teks && (
            <p className='mt-0.5 text-xs text-muted-foreground'>
              {kz.level_teks}
            </p>
          )}
          <blockquote
            lang='id'
            className='mt-1.5 text-[13px] leading-relaxed whitespace-pre-line text-muted-foreground'
          >
            {zona.teks_asli || '(teks rekomendasi kosong di sumber)'}
          </blockquote>
          <p className='mt-2 text-[11px] text-muted-foreground'>
            {zona.properties.catatan}
          </p>
          {tautan && (
            <a
              href={tautan}
              target='_blank'
              rel='noopener noreferrer'
              className='mt-1 inline-flex items-center gap-1 text-xs font-semibold underline-offset-4 hover:underline'
            >
              Laporan resmi di MAGMA <ExternalLink className='size-3' />
            </a>
          )}
        </>
      )}
      {vona && (
        <div className={cn(zona && 'mt-4 border-t pt-3')}>
          <div className='text-xs font-semibold'>
            VONA terakhir (teks resmi)
          </div>
          <p className='mt-0.5 text-xs text-muted-foreground tnum'>
            {lengkap(vona.waktu_terbit)} · {vona.nomor}
            {vona.level_teks ? ` · ${vona.level_teks}` : ''}
          </p>
          <blockquote
            lang='en'
            className='mt-1.5 text-[13px] leading-relaxed whitespace-pre-line text-muted-foreground'
          >
            {vona.teks_ringkas || '(teks VONA kosong di sumber)'}
          </blockquote>
          <p className='mt-1.5 text-[11px] text-muted-foreground'>
            Arah dan sebaran abu tidak dimodelkan Jangkau.{' '}
            {tautanVona && (
              <>
                <a
                  href={tautanVona}
                  target='_blank'
                  rel='noopener noreferrer'
                  className='font-semibold underline-offset-4 hover:underline'
                >
                  Laporan resmi di MAGMA
                </a>
                {' · '}
              </>
            )}
            <a
              href={VAAC_DARWIN}
              target='_blank'
              rel='noopener noreferrer'
              className='font-semibold underline-offset-4 hover:underline'
            >
              VAAC Darwin
            </a>
          </p>
        </div>
      )}
      {kode && <KutipanGunung kode={kode} operator={sesi !== null} />}
    </footer>
  )
}

export function ApiOpsPanel({ className }: { className?: string }) {
  const sites = useJangkau((s) => s.sites)
  const g = useApi(gunungAktif)
  const lvReplay = useApi(kejadianLevelReplay)
  const galat = useApi((s) => s.galat)
  const memuat = useApi((s) => s.memuat)
  const zona = useApi((s) => s.zona)
  const lokasi = useApi((s) => s.lokasi)
  const hasil = useApi((s) => s.hasilKirim)
  const setBuka = useApi((s) => s.setBukaMasuk)
  const sesi = useSesiOperator()
  const [tab, setTab] = useState<'todo' | 'all' | 'kirim'>('all')
  const c = countSites(sites)
  const todo = sites.filter((s) => s.status !== 'received')
  const list = [...(tab === 'todo' ? todo : sites)].sort(
    (a, b) => ORDER[a.status] - ORDER[b.status] || a.km - b.km
  )
  const baru = sites.filter((s) => s.zone === 'new').length
  const belumDimuat = lokasi?.data_lokasi_tersedia === false
  const aktifTab = tab === 'kirim' && !sesi ? 'all' : tab

  const legend = [
    { label: 'diterima', n: c.received, status: 'received' as const },
    { label: 'menunggu', n: c.waiting, status: 'waiting' as const },
    { label: 'belum dikirim', n: c.unsent, status: 'unsent' as const },
  ].filter((l) => l.n > 0)

  return (
    <aside
      className={cn(
        'flex flex-col overflow-hidden bg-card text-card-foreground',
        'md:rounded-2xl md:border md:shadow-[0_8px_30px_rgb(0_0_0/0.08)]',
        className
      )}
    >
      <header className='px-5 pt-5'>
        <div className='flex items-center gap-2'>
          <CraterMark className='size-4 shrink-0' />
          <div className='min-w-0 flex-1'>
            <PilihGunung />
          </div>
        </div>
        <div className='mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted-foreground'>
          {g && (
            <LevelTeks
              teks={lvReplay?.level_teks ?? g.status_teks}
              level={angkaLevel(lvReplay?.level_teks ?? g.status_teks, lvReplay ? null : g.level)}
            />
          )}
          {lvReplay ? (
            <span>
              per laporan <span className='tnum'>{lvReplay.waktu_terbit.slice(0, 10)}</span> (replay)
            </span>
          ) : g?.level_berlaku && (
            <span>
              berlaku sejak <span className='tnum'>{g.level_berlaku}</span>
            </span>
          )}
          <Fresh />
        </div>
      </header>

      <ScrollArea className='mt-4 min-h-0 flex-1'>
        <div className='space-y-4 px-5'>
          {galat && (
            <Alert variant='destructive'>
              <AlertTriangle />
              <AlertDescription>{galat}</AlertDescription>
            </Alert>
          )}
          <ReplayControls />
          {memuat && !g ? (
            <p className='text-sm text-muted-foreground'>Memuat data…</p>
          ) : (
            <Zona />
          )}

          {zona && belumDimuat && (
            <Kosong judul='Data lokasi untuk gunung ini belum dimuat.'>
              Daftar desa, sekolah, faskes, dan lokasi lain muncul setelah data
              pra-hitung (COD-AB, WorldPop, OSM) tersedia di server.
            </Kosong>
          )}
          {zona && !belumDimuat && lokasi && !sites.length && (
            <Kosong judul='Tidak ada lokasi dalam data yang berada di dalam zona ini.' />
          )}

          {sites.length > 0 && (
            <section>
              <div className='flex items-baseline gap-2'>
                <span className='text-6xl leading-none font-extrabold tracking-tighter tnum'>
                  {c.received}
                </span>
                <span className='text-xl font-semibold text-muted-foreground tnum'>
                  / {c.total}
                </span>
              </div>
              <p className='mt-1.5 text-sm text-muted-foreground'>
                lokasi di zona sudah menerima lembar
                {baru > 0 && (
                  <>
                    {' '}
                    ·{' '}
                    <span className='font-semibold text-level-3 tnum'>
                      {baru}
                    </span>{' '}
                    baru masuk
                  </>
                )}
              </p>
              <Bar c={c} />
              <ul className='mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs'>
                {legend.map((l) => (
                  <li
                    key={l.label}
                    className='inline-flex items-center gap-1.5'
                  >
                    <StatusDot status={l.status} className='size-2' />
                    <span className='font-semibold tnum'>{l.n}</span>
                    <span className='text-muted-foreground'>{l.label}</span>
                  </li>
                ))}
              </ul>
              {!sesi && (
                <Button
                  variant='link'
                  size='sm'
                  className='mt-1 h-auto px-0 text-xs'
                  onClick={() => setBuka(true)}
                >
                  Masuk sebagai operator untuk melihat status lembar dan
                  mengirim
                </Button>
              )}
            </section>
          )}
        </div>

        {hasil && <HasilKirimBox hasil={hasil} />}

        {zona && (sites.length > 0 || sesi) && (
          <>
            <div
              className='mt-5 flex items-center gap-1 px-5'
              role='tablist'
              aria-label='Daftar lokasi'
            >
              {(
                [
                  ['todo', 'Perlu tindakan', todo.length],
                  ['all', 'Semua', sites.length],
                  ...(sesi ? ([['kirim', 'Kirim lembar', null]] as const) : []),
                ] as const
              ).map(([key, label, n]) => (
                <button
                  key={key}
                  role='tab'
                  aria-selected={aktifTab === key}
                  onClick={() => setTab(key)}
                  className='rounded-full px-3 py-1.5 text-xs font-semibold text-muted-foreground transition-colors hover:text-foreground aria-selected:bg-primary aria-selected:text-primary-foreground'
                >
                  {label}{' '}
                  {n !== null && <span className='tnum opacity-70'>{n}</span>}
                </button>
              ))}
            </div>
            <div className='mt-2 px-2'>
              {aktifTab === 'kirim' ? (
                <DaftarKirim />
              ) : list.length ? (
                <ul className='pb-2'>
                  {list.map((s) => (
                    <SiteRow key={s.id} site={s} />
                  ))}
                </ul>
              ) : (
                <p className='px-3 py-6 text-center text-sm text-muted-foreground'>
                  {sites.length
                    ? 'Semua lokasi sudah menerima.'
                    : 'Belum ada lokasi.'}
                </p>
              )}
            </div>
          </>
        )}
      </ScrollArea>

      <TeksResmi />
    </aside>
  )
}
