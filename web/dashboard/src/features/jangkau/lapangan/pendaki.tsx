import { useMemo, useState } from 'react'
import {
  Download,
  LogOut,
  MoreHorizontal,
  NotebookPen,
  RadioTower,
  Smartphone,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'
import { Main } from '@/components/layout/main'
import { Attribution } from '../components/attribution'
import { LevelBadge } from '../components/status'
import { STATUS } from '../components/status-meta'
import { CHANNEL_LABEL, VOLCANO } from '../data'
import { PageHeader } from '../page-header'
import { can, ROLES, useJangkau } from '../store'
import { maskPhone, RETENTION_DAYS, trailById, TRAILS } from './data'
import { HB_LABEL, TICKET_STATUS } from './meta'
import type { Ticket } from './schema'
import {
  ageOf,
  heartbeatState,
  lastPosition,
  ticketStatus,
  useLapangan,
} from './store'
import { hhmm, minutesAgo, scenarioNow, tanggal } from './time'
import { Chip, LastPos } from './ui'

type Filter =
  'semua' | 'di_jalur' | 'lewat' | 'basi' | 'tanpa_pelacak' | 'turun'
const FILTERS: { id: Filter; label: string }[] = [
  { id: 'semua', label: 'Semua' },
  { id: 'di_jalur', label: 'Di jalur' },
  { id: 'lewat', label: 'Melewati jam turun' },
  { id: 'basi', label: 'Posisi terakhir > 30 menit' },
  { id: 'tanpa_pelacak', label: 'Tanpa pelacak' },
  { id: 'turun', label: 'Sudah turun' },
]

/** Nomor di teks kontak darurat ikut disamarkan. */
const maskText = (v: string) => v.replace(/\d{8,}/g, (m) => maskPhone(m))

function useRows() {
  const tickets = useLapangan((s) => s.tickets)
  const positions = useLapangan((s) => s.positions)
  const tick = useLapangan((s) => s.tick)
  return useMemo(() => {
    void tick
    const now = scenarioNow()
    return tickets
      .map((t) => {
        const last = lastPosition(positions, t.id)
        const status = ticketStatus(t, now)
        const stale =
          status !== 'turun' && (!last || minutesAgo(last.recordedAt, now) > 30)
        return { t, last, status, stale }
      })
      .sort(
        (a, b) =>
          order(a) - order(b) || a.t.plannedReturnAt - b.t.plannedReturnAt
      )
  }, [tickets, positions, tick])
}
const order = (r: { status: string; stale: boolean }) =>
  r.status === 'lewat'
    ? 0
    : r.stale && r.status !== 'turun'
      ? 1
      : r.status === 'di_jalur'
        ? 2
        : 3

type Row = ReturnType<typeof useRows>[number]

function StatusChips({ r }: { r: Row }) {
  const s = TICKET_STATUS[r.status]
  return (
    <span className='flex flex-wrap gap-1'>
      <Chip
        tone={
          r.status === 'di_jalur'
            ? 'ok'
            : r.status === 'lewat'
              ? 'warn'
              : 'muted'
        }
      >
        {s.label}
      </Chip>
      {r.status !== 'turun' && r.stale && r.last && (
        <Chip tone='stale'>
          Posisi terakhir {minutesAgo(r.last.recordedAt)} mnt lalu
        </Chip>
      )}
      {r.status !== 'turun' && !r.t.trackerId && (
        <Chip tone='muted'>Tanpa pelacak</Chip>
      )}
    </span>
  )
}

function toCsv(rows: Row[]) {
  const head = [
    'Ketua rombongan',
    'Jumlah orang',
    'Jalur',
    'Status',
    'Check-in',
    'Rencana turun',
    'Turun',
    'Posisi terakhir lat',
    'Posisi terakhir lon',
    'Sumber posisi',
    'Jam posisi',
    'Pelacak',
    'Nomor HP',
    'Kontak darurat',
  ]
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`
  const lines = rows.map(({ t, last, status }) =>
    [
      t.leaderName,
      t.groupSize,
      trailById(t.trailId)?.name,
      TICKET_STATUS[status].label,
      hhmm(t.checkedInAt),
      hhmm(t.plannedReturnAt),
      t.checkedOutAt ? hhmm(t.checkedOutAt) : '',
      last?.lat.toFixed(5),
      last?.lon.toFixed(5),
      last ? (last.source === 'lora' ? 'LoRa' : 'HP') : '',
      last ? hhmm(last.recordedAt) : '',
      t.trackerId?.replace('trk-', 'T-') ?? '',
      t.phone,
      t.emergencyContact,
    ]
      .map(esc)
      .join(',')
  )
  return [head.map(esc).join(','), ...lines].join('\n')
}

export function PendakiPage() {
  const rows = useRows()
  const role = useJangkau((s) => s.role)
  const [filter, setFilter] = useState<Filter>('semua')
  const [openId, setOpenId] = useState<string | null>(null)
  const [contactFor, setContactFor] = useState<string | null>(null)
  const checkout = useLapangan((s) => s.checkout)

  const active = rows.filter((r) => r.status !== 'turun')
  const stats = [
    { n: active.length, label: 'rombongan di jalur' },
    { n: active.reduce((a, r) => a + r.t.groupSize, 0), label: 'orang' },
    {
      n: active.filter((r) => r.status === 'lewat').length,
      label: 'melewati jam turun',
      warn: true,
    },
    {
      n: active.filter((r) => r.stale).length,
      label: 'tanpa posisi terbaru',
      warn: true,
    },
  ]
  const shown = rows.filter(
    (r) =>
      filter === 'semua' ||
      (filter === 'basi'
        ? r.stale
        : filter === 'tanpa_pelacak'
          ? !r.t.trackerId && r.status !== 'turun'
          : r.status === filter)
  )

  const exportCsv = () => {
    if (!can(role, 'ekspor')) return
    const blob = new Blob([toCsv(rows.filter((r) => r.status !== 'turun'))], {
      type: 'text/csv;charset=utf-8',
    })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = 'jangkau-pendaki-untuk-sar.csv'
    a.click()
    URL.revokeObjectURL(a.href)
  }

  return (
    <>
      <PageHeader title='Pendaki' />
      <Main className='flex flex-1 flex-col gap-6'>
        <div className='flex flex-wrap items-end justify-between gap-4'>
          <div className='flex flex-wrap gap-x-8 gap-y-3'>
            {stats.map((k) => (
              <div key={k.label}>
                <div
                  className={cn(
                    'text-3xl font-extrabold tracking-tight tnum',
                    k.warn && k.n > 0 && 'text-silent'
                  )}
                >
                  {k.n}
                </div>
                <div className='text-xs text-muted-foreground'>{k.label}</div>
              </div>
            ))}
          </div>
          <Button
            variant='outline'
            onClick={exportCsv}
            disabled={!can(role, 'ekspor')}
            title={
              can(role, 'ekspor')
                ? 'Berisi nomor HP lengkap. Hanya untuk tim SAR.'
                : 'Hanya operator BPBD'
            }
          >
            <Download /> Ekspor CSV untuk SAR
          </Button>
        </div>

        <div
          role='radiogroup'
          aria-label='Saring status'
          className='flex flex-wrap gap-1.5'
        >
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type='button'
              role='radio'
              aria-checked={filter === f.id}
              onClick={() => setFilter(f.id)}
              className='h-8 rounded-full border px-3 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground aria-checked:border-primary aria-checked:bg-primary aria-checked:text-primary-foreground'
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className='overflow-hidden rounded-xl border'>
          <Table>
            <TableHeader>
              <TableRow className='bg-muted/50 hover:bg-muted/50'>
                <TableHead>Rombongan</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className='hidden lg:table-cell'>Jalur</TableHead>
                <TableHead className='hidden xl:table-cell'>Check-in</TableHead>
                <TableHead>Rencana turun</TableHead>
                <TableHead>Posisi terakhir</TableHead>
                <TableHead className='hidden lg:table-cell'>HP</TableHead>
                <TableHead className='w-10'>
                  <span className='sr-only'>Aksi</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.length === 0 && (
                <TableRow>
                  <TableCell
                    colSpan={8}
                    className='h-24 text-center text-muted-foreground'
                  >
                    Belum ada pendaki tercatat di jalur ini.
                  </TableCell>
                </TableRow>
              )}
              {shown.map((r) => (
                <TableRow
                  key={r.t.id}
                  className={cn(
                    'cursor-pointer',
                    r.status === 'turun' && 'text-muted-foreground'
                  )}
                  onClick={() => setOpenId(r.t.id)}
                >
                  <TableCell className='whitespace-normal'>
                    <div className='min-w-28 font-semibold'>
                      {r.t.leaderName}
                    </div>
                    <div className='text-xs text-muted-foreground'>
                      {r.t.groupSize} orang
                      <span className='lg:hidden'>
                        {' '}
                        · {trailById(r.t.trailId)?.name.replace('Jalur ', '')}
                      </span>
                      <span className='block tnum lg:hidden'>
                        {maskPhone(r.t.phone)}
                      </span>
                    </div>
                  </TableCell>
                  <TableCell className='whitespace-normal'>
                    <StatusChips r={r} />
                  </TableCell>
                  <TableCell className='hidden lg:table-cell'>
                    {trailById(r.t.trailId)?.name}
                  </TableCell>
                  <TableCell className='hidden tnum xl:table-cell'>
                    {hhmm(r.t.checkedInAt)}
                  </TableCell>
                  <TableCell
                    className={cn(
                      'tnum',
                      r.status === 'lewat' && 'font-semibold text-silent'
                    )}
                  >
                    {r.status === 'turun'
                      ? `turun ${hhmm(r.t.checkedOutAt!)}`
                      : hhmm(r.t.plannedReturnAt)}
                  </TableCell>
                  <TableCell className='whitespace-normal'>
                    {r.status === 'turun' ? (
                      <span>–</span>
                    ) : r.t.locationConsent ? (
                      <LastPos p={r.last} />
                    ) : (
                      <span className='text-muted-foreground'>
                        Tidak berbagi lokasi
                      </span>
                    )}
                  </TableCell>
                  <TableCell className='hidden tnum lg:table-cell'>
                    {maskPhone(r.t.phone)}
                  </TableCell>
                  <TableCell onClick={(e) => e.stopPropagation()}>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant='ghost'
                          size='icon'
                          className='size-8'
                          aria-label={`Aksi untuk Rombongan ${r.t.leaderName}`}
                        >
                          <MoreHorizontal />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align='end'>
                        <DropdownMenuItem onSelect={() => setOpenId(r.t.id)}>
                          Lihat rincian
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          disabled={!can(role, 'kontak')}
                          onSelect={() => setContactFor(r.t.id)}
                        >
                          <NotebookPen /> Catat kontak
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          disabled={!can(role, 'turun') || r.status === 'turun'}
                          onSelect={() => checkout(r.t.id)}
                        >
                          <LogOut /> Tandai sudah turun
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        <p className='-mt-3 text-xs text-muted-foreground'>
          Pendaftaran sukarela lewat QR di pos. Nomor HP disamarkan di daftar.
          Data pribadi dihapus otomatis {RETENTION_DAYS} hari setelah rombongan
          turun.
        </p>

        <Deliveries />

        <Attribution className='mt-auto' />
      </Main>
      <DetailSheet
        id={openId}
        onClose={() => setOpenId(null)}
        onContact={setContactFor}
      />
      <ContactDialog id={contactFor} onClose={() => setContactFor(null)} />
    </>
  )
}

function DetailSheet({
  id,
  onClose,
  onContact,
}: {
  id: string | null
  onClose: () => void
  onContact: (id: string) => void
}) {
  const t = useLapangan((s) => s.tickets.find((x) => x.id === id))
  const positions = useLapangan((s) => s.positions)
  const nodes = useLapangan((s) => s.nodes)
  const contacts = useLapangan((s) => s.contacts)
  const checkout = useLapangan((s) => s.checkout)
  const role = useJangkau((s) => s.role)
  const [last, setLast] = useState<Ticket | undefined>(t)
  if (t && t !== last) setLast(t)
  const v = t ?? last
  if (!v) return null
  const full = can(role, 'telepon_penuh')
  const tracker = v.trackerId
    ? nodes.find((n) => n.id === v.trackerId)
    : undefined
  const history = positions
    .filter((p) => p.ticketId === v.id)
    .sort((a, b) => b.recordedAt - a.recordedAt)
    .slice(0, 5)
  const notes = contacts.filter((c) => c.ticketId === v.id)
  const status = ticketStatus(v)
  const row = (k: string, val: React.ReactNode) => (
    <div className='grid grid-cols-[8.5rem_1fr] gap-2 py-1.5 text-sm'>
      <dt className='text-muted-foreground'>{k}</dt>
      <dd className='min-w-0'>{val}</dd>
    </div>
  )
  return (
    <Sheet open={!!id} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className='w-full overflow-y-auto sm:max-w-md'>
        <SheetHeader>
          <SheetTitle>Rombongan {v.leaderName}</SheetTitle>
          <SheetDescription>
            {v.groupSize} orang · {trailById(v.trailId)?.name}
          </SheetDescription>
        </SheetHeader>
        <div className='space-y-5 px-4 pb-6'>
          <dl className='divide-y'>
            {row(
              'Status',
              <Chip
                tone={
                  status === 'di_jalur'
                    ? 'ok'
                    : status === 'lewat'
                      ? 'warn'
                      : 'muted'
                }
              >
                {TICKET_STATUS[status].label}
              </Chip>
            )}
            {row(
              'Check-in',
              <span className='tnum'>{hhmm(v.checkedInAt)} WIB</span>
            )}
            {row(
              'Rencana turun',
              <span className='tnum'>{hhmm(v.plannedReturnAt)} WIB</span>
            )}
            {v.checkedOutAt &&
              row(
                'Turun',
                <span className='tnum'>{hhmm(v.checkedOutAt)} WIB</span>
              )}
            {row(
              'Nomor HP',
              full ? (
                <a
                  className='font-semibold tnum underline-offset-4 hover:underline'
                  href={`tel:${v.phone}`}
                >
                  {v.phone}
                </a>
              ) : (
                <span className='tnum'>
                  {maskPhone(v.phone)}{' '}
                  <span className='text-xs text-muted-foreground'>
                    (lengkap hanya untuk operator)
                  </span>
                </span>
              )
            )}
            {row(
              'Kontak darurat',
              <span className='tnum'>
                {full ? v.emergencyContact : maskText(v.emergencyContact)}
              </span>
            )}
            {row(
              'Pelacak',
              tracker ? (
                <span>
                  {tracker.label.replace('Pelacak ', '')} ·{' '}
                  {HB_LABEL[heartbeatState(tracker)]} · baterai{' '}
                  {tracker.batteryPct}%
                </span>
              ) : (
                'Tidak membawa'
              )
            )}
            {row(
              'Berbagi lokasi',
              v.locationConsent ? 'Ya, disetujui saat check-in' : 'Tidak'
            )}
            {row(
              'Hapus otomatis',
              v.deleteAfter
                ? `${tanggal(v.deleteAfter)} (${RETENTION_DAYS} hari setelah turun)`
                : `${RETENTION_DAYS} hari setelah turun`
            )}
          </dl>

          {v.locationConsent && (
            <section>
              <h3 className='text-xs font-bold tracking-wider text-muted-foreground uppercase'>
                Riwayat posisi
              </h3>
              {history.length === 0 ? (
                <p className='mt-2 text-sm text-muted-foreground'>
                  Belum ada posisi.
                </p>
              ) : (
                <ol className='mt-2 space-y-1.5 text-sm'>
                  {history.map((p) => {
                    const Icon = p.source === 'lora' ? RadioTower : Smartphone
                    const late =
                      p.receivedAt && p.receivedAt - p.recordedAt > 5 * 60_000
                    return (
                      <li
                        key={p.recordedAt}
                        className={cn(
                          'flex items-center gap-2 tnum',
                          ageOf(p.recordedAt) === 'stale' &&
                            'text-muted-foreground'
                        )}
                      >
                        <Icon className='size-3.5 shrink-0' />
                        <span className='font-semibold'>
                          {hhmm(p.recordedAt)}
                        </span>
                        <span className='text-muted-foreground'>
                          {p.source === 'lora' ? 'pelacak LoRa' : 'HP'}
                          {late && ` · tertunda, sampai ${hhmm(p.receivedAt!)}`}
                        </span>
                      </li>
                    )
                  })}
                </ol>
              )}
            </section>
          )}

          {notes.length > 0 && (
            <section>
              <h3 className='text-xs font-bold tracking-wider text-muted-foreground uppercase'>
                Catatan kontak
              </h3>
              <ul className='mt-2 space-y-2 text-sm'>
                {notes.map((c) => (
                  <li key={c.at}>
                    <span className='font-semibold tnum'>{hhmm(c.at)}</span>{' '}
                    {c.note}
                    <span className='text-muted-foreground'> · {c.by}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <div className='flex flex-wrap gap-2'>
            <Button
              variant='outline'
              disabled={!can(role, 'kontak')}
              onClick={() => onContact(v.id)}
            >
              <NotebookPen /> Catat kontak
            </Button>
            <Button
              disabled={!can(role, 'turun') || !!v.checkedOutAt}
              onClick={() => checkout(v.id)}
            >
              <LogOut /> Tandai sudah turun
            </Button>
          </div>
          {!can(role, 'turun') && (
            <p className='text-xs text-muted-foreground'>
              Peran {ROLES[role].title.toLowerCase()} tidak bisa mengubah data.
            </p>
          )}
        </div>
      </SheetContent>
    </Sheet>
  )
}

function ContactDialog({
  id,
  onClose,
}: {
  id: string | null
  onClose: () => void
}) {
  const t = useLapangan((s) => s.tickets.find((x) => x.id === id))
  const recordContact = useLapangan((s) => s.recordContact)
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const close = () => {
    onClose()
    setNote('')
    setError(null)
  }
  return (
    <Dialog open={!!id} onOpenChange={(o) => !o && close()}>
      <DialogContent className='sm:max-w-md'>
        <DialogHeader>
          <div className='mb-2 grid size-10 place-items-center rounded-full bg-muted'>
            <NotebookPen className='size-4' />
          </div>
          <DialogTitle>Catat kontak, Rombongan {t?.leaderName}</DialogTitle>
          <DialogDescription>
            Siapa yang dihubungi, lewat apa, dan hasilnya.
          </DialogDescription>
        </DialogHeader>
        <form
          id='kontak-form'
          onSubmit={(e) => {
            e.preventDefault()
            if (!id) return
            const r = recordContact(id, note)
            if (!r.ok) return setError(r.error)
            close()
          }}
        >
          <Textarea
            autoFocus
            value={note}
            onChange={(e) => {
              setNote(e.target.value)
              if (error) setError(null)
            }}
            placeholder='Contoh: Ditelepon, rombongan sedang turun di Pos II, semua sehat.'
            aria-invalid={!!error}
            aria-describedby='kontak-hint'
            className='min-h-24'
          />
          <p
            id='kontak-hint'
            className={
              error
                ? 'mt-1.5 text-xs text-destructive'
                : 'mt-1.5 text-xs text-muted-foreground'
            }
          >
            {error ?? 'Wajib. Tercatat di linimasa.'}
          </p>
        </form>
        <DialogFooter>
          <Button variant='ghost' onClick={close}>
            Batal
          </Button>
          <Button type='submit' form='kontak-form'>
            Simpan catatan
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Kiriman terakhir ke jalur: konfirmasi pos dan status sampai ke tiap rombongan, terpisah. */
function Deliveries() {
  const dispatches = useLapangan((s) => s.dispatches)
  const deliveries = useLapangan((s) => s.deliveries)
  const tickets = useLapangan((s) => s.tickets)
  const sites = useJangkau((s) => s.sites)
  const d = dispatches[dispatches.length - 1]
  if (!d) return null
  return (
    <section className='grid gap-4 lg:grid-cols-[1fr_320px]'>
      <div className='rounded-xl border'>
        <div className='flex flex-wrap items-baseline justify-between gap-2 border-b px-4 py-3'>
          <h2 className='text-sm font-bold'>Kiriman terakhir ke jalur</h2>
          <span className='text-xs text-muted-foreground tnum'>
            {d.title} · dikirim {hhmm(d.at)} WIB
          </span>
        </div>
        <div className='divide-y'>
          {TRAILS.filter((tr) => d.trailIds.includes(tr.id)).map((tr) => {
            const post = sites.find((s) => s.id === tr.postSiteId)
            const list = deliveries.filter(
              (x) =>
                x.dispatchId === d.id &&
                tickets.some((t) => t.id === x.ticketId && t.trailId === tr.id)
            )
            const ids = [...new Set(list.map((x) => x.ticketId))]
            return (
              <div key={tr.id} className='px-4 py-3'>
                <div className='flex flex-wrap items-center gap-2 text-sm'>
                  <span className='font-semibold'>{tr.name}</span>
                  {post && (
                    <span className='text-xs text-muted-foreground'>
                      {post.name}:{' '}
                      <span
                        className={cn(
                          'font-semibold',
                          STATUS[post.status].text
                        )}
                      >
                        {STATUS[post.status].label}
                      </span>
                      {post.channel &&
                        post.status === 'received' &&
                        ` · ${CHANNEL_LABEL[post.channel]} ${post.ackAt}`}
                    </span>
                  )}
                </div>
                {ids.length === 0 ? (
                  <p className='mt-2 text-xs text-muted-foreground'>
                    Belum ada pendaki tercatat di jalur ini.
                  </p>
                ) : (
                  <ul className='mt-2 space-y-1.5'>
                    {ids.map((tid) => {
                      const t = tickets.find((x) => x.id === tid)!
                      return (
                        <li
                          key={tid}
                          className='flex flex-wrap items-center gap-1.5 text-sm'
                        >
                          <span className='me-1 min-w-36'>
                            Rombongan {t.leaderName}{' '}
                            <span className='text-muted-foreground'>
                              · {t.groupSize} orang
                            </span>
                          </span>
                          {list
                            .filter((x) => x.ticketId === tid)
                            .map((x) => (
                              <Chip
                                key={x.channel}
                                tone={x.status === 'terkirim' ? 'ok' : 'warn'}
                              >
                                {x.channel === 'hp' ? (
                                  <Smartphone className='size-3' />
                                ) : (
                                  <RadioTower className='size-3' />
                                )}
                                {x.channel === 'hp' ? 'HP' : 'Pelacak'}{' '}
                                {x.status === 'terkirim'
                                  ? `terkirim ${hhmm(x.at!)}`
                                  : 'menunggu sinyal'}
                              </Chip>
                            ))}
                        </li>
                      )
                    })}
                  </ul>
                )}
              </div>
            )
          })}
        </div>
        <p className='border-t px-4 py-2.5 text-xs text-muted-foreground'>
          Status sampai ke pendaki terpisah dari konfirmasi pos. Pos tetap
          penanggung jawab lokasi.
        </p>
      </div>
      <NotificationMock line={d.line} publishedAt={d.publishedAt} />
    </section>
  )
}

/** Contoh tampilan notifikasi di HP pendaki. Ringkas, tapi semua fakta wajib tetap ada. */
export function NotificationMock({
  line,
  publishedAt,
}: {
  line: string
  publishedAt: number
}) {
  const stale = useJangkau((s) => s.mode === 'stale')
  return (
    <figure>
      <figcaption className='mb-2 text-xs font-semibold text-muted-foreground'>
        Contoh notifikasi di HP pendaki
      </figcaption>
      <div className='rounded-2xl border bg-muted/40 p-3 shadow-sm'>
        <div className='flex items-center gap-2 text-[11px] text-muted-foreground'>
          <span className='grid size-4 place-items-center rounded bg-primary text-[9px] font-black text-primary-foreground'>
            J
          </span>
          Jangkau · sekarang
        </div>
        <div className='mt-1.5 flex items-center gap-2'>
          <span className='text-sm font-bold'>{VOLCANO.name}</span>
          <LevelBadge level={VOLCANO.level} className='h-5 text-[10px]' />
        </div>
        <p className='mt-1 text-sm leading-snug'>{line}</p>
        <p className='mt-1.5 text-[10px] leading-snug text-muted-foreground'>
          Sumber: MAGMA Indonesia, PVMBG · Terbit {tanggal(publishedAt)}{' '}
          {hhmm(publishedAt)} WIB ·{' '}
          <span className={cn(stale && 'font-semibold text-silent')}>
            Dicek {stale ? '47 mnt lalu' : '2 mnt lalu'}
          </span>{' '}
          · Bukan kanal peringatan resmi PVMBG
        </p>
      </div>
    </figure>
  )
}
