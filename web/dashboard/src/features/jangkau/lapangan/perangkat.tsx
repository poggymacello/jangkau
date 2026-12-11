import { useMemo, useState } from 'react'
import { BatteryLow, BatteryMedium, Siren } from 'lucide-react'
import { cn } from '@/lib/utils'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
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
import { INITIAL_SITES } from '../data'
import { PageHeader } from '../page-header'
import { can, ROLES, useJangkau } from '../store'
import type { DisplayPayload } from './lora-bridge'
import { CAP_LABEL, HB_LABEL, KIND_LABEL } from './meta'
import type { LoraNode } from './schema'
import {
  displayPayload,
  heartbeatState,
  useLapangan,
  type HeartbeatState,
} from './store'
import { fmtAgo, hhmm } from './time'
import { Chip } from './ui'

const HB_TONE: Record<HeartbeatState, 'ok' | 'warn' | 'bad'> = {
  online: 'ok',
  late: 'warn',
  offline: 'bad',
}
const siteName = (id?: string) => INITIAL_SITES.find((s) => s.id === id)?.name

export function PerangkatPage() {
  const nodes = useLapangan((s) => s.nodes)
  const tickets = useLapangan((s) => s.tickets)
  const sirens = useLapangan((s) => s.sirens)
  const tick = useLapangan((s) => s.tick)
  const role = useJangkau((s) => s.role)
  const [sirenFor, setSirenFor] = useState<string | null>(null)
  const [paper, setPaper] = useState('node-pos-bayangan')
  const displays = useLapangan((s) => s.displays)

  const rows = useMemo(() => {
    void tick
    const rank = { offline: 0, late: 1, online: 2 }
    return nodes
      .map((n) => ({ n, s: heartbeatState(n) }))
      .sort((a, b) => rank[a.s] - rank[b.s] || a.n.kind.localeCompare(b.n.kind))
  }, [nodes, tick])
  const count = (s: HeartbeatState) => rows.filter((r) => r.s === s).length
  const where = (n: LoraNode) => {
    if (n.siteId) return siteName(n.siteId)
    if (n.ticketId)
      return `Rombongan ${tickets.find((t) => t.id === n.ticketId)?.leaderName ?? '–'}`
    if (n.kind === 'tracker') return 'Di pos, belum dipinjam'
    return n.label.replace('Gateway ', '')
  }
  const siteNodes = nodes.filter((n) => n.kind === 'site_node')

  return (
    <>
      <PageHeader title='Perangkat LoRa' />
      <Main className='flex flex-1 flex-col gap-6'>
        <div className='flex flex-wrap items-end justify-between gap-4'>
          <div className='flex gap-8'>
            {[
              { n: count('online'), label: 'online' },
              { n: count('late'), label: 'detak terlambat' },
              { n: count('offline'), label: 'offline', bad: true },
            ].map((k) => (
              <div key={k.label}>
                <div
                  className={cn(
                    'text-3xl font-extrabold tracking-tight tnum',
                    k.bad && k.n > 0 && 'text-silent'
                  )}
                >
                  {k.n}
                </div>
                <div className='text-xs text-muted-foreground'>{k.label}</div>
              </div>
            ))}
          </div>
          <Chip tone='muted'>Simulasi, data rekaan</Chip>
        </div>

        <div className='overflow-hidden rounded-xl border'>
          <Table>
            <TableHeader>
              <TableRow className='bg-muted/50 hover:bg-muted/50'>
                <TableHead>Perangkat</TableHead>
                <TableHead className='hidden md:table-cell'>
                  Lokasi atau rombongan
                </TableHead>
                <TableHead>Detak</TableHead>
                <TableHead className='hidden sm:table-cell'>Baterai</TableHead>
                <TableHead className='hidden lg:table-cell'>
                  RSSI / SNR
                </TableHead>
                <TableHead className='hidden lg:table-cell'>
                  Kemampuan
                </TableHead>
                <TableHead className='text-end'>
                  <span className='sr-only'>Aksi</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map(({ n, s }) => (
                <TableRow
                  key={n.id}
                  className={cn(
                    s === 'offline' && 'bg-silent/6 hover:bg-silent/10'
                  )}
                >
                  <TableCell className='whitespace-normal'>
                    <div
                      className={cn(
                        'font-semibold',
                        s === 'offline' && 'text-silent'
                      )}
                    >
                      {n.label}
                    </div>
                    <div className='text-xs text-muted-foreground'>
                      {KIND_LABEL[n.kind]}
                      <span className='md:hidden'> · {where(n)}</span>
                    </div>
                  </TableCell>
                  <TableCell className='hidden md:table-cell'>
                    {where(n)}
                  </TableCell>
                  <TableCell>
                    <div className='flex flex-col items-start gap-0.5'>
                      <Chip tone={HB_TONE[s]}>
                        {s === 'offline' ? 'Perangkat offline' : HB_LABEL[s]}
                      </Chip>
                      <span className='text-xs text-muted-foreground tnum'>
                        {fmtAgo(n.lastHeartbeatAt)}
                      </span>
                    </div>
                  </TableCell>
                  <TableCell className='hidden sm:table-cell'>
                    <span
                      className={cn(
                        'inline-flex items-center gap-1 tnum',
                        n.batteryPct < 35 && 'font-semibold text-silent'
                      )}
                    >
                      {n.batteryPct < 35 ? (
                        <BatteryLow className='size-4' />
                      ) : (
                        <BatteryMedium className='size-4' />
                      )}
                      {n.batteryPct}%
                    </span>
                  </TableCell>
                  <TableCell className='hidden text-muted-foreground tnum lg:table-cell'>
                    {n.rssi !== undefined ? `${n.rssi} dBm / ${n.snr} dB` : '–'}
                  </TableCell>
                  <TableCell className='hidden lg:table-cell'>
                    <span className='flex flex-wrap gap-1'>
                      {n.capabilities.length
                        ? n.capabilities.map((c) => (
                            <Chip key={c} tone='muted'>
                              {CAP_LABEL[c]}
                            </Chip>
                          ))
                        : '–'}
                    </span>
                  </TableCell>
                  <TableCell className='text-end'>
                    {n.capabilities.includes('siren') && (
                      <Button
                        size='sm'
                        variant='outline'
                        disabled={!can(role, 'sirene') || s === 'offline'}
                        title={
                          !can(role, 'sirene')
                            ? 'Peran Anda tidak boleh membunyikan sirene'
                            : undefined
                        }
                        onClick={() => setSirenFor(n.id)}
                      >
                        <Siren />{' '}
                        <span className='max-sm:sr-only'>Bunyikan sirene</span>
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        <p className='-mt-3 text-xs text-muted-foreground'>
          Detak terlambat setelah 10 menit (pelacak) atau 15 menit (node),
          offline setelah 30 menit. Sirene tidak pernah berbunyi otomatis.
        </p>

        <section className='grid gap-6 lg:grid-cols-2'>
          <div>
            <div className='mb-2 flex flex-wrap items-center justify-between gap-2'>
              <h2 className='text-sm font-bold'>Layar e-paper di pos</h2>
              <div
                role='radiogroup'
                aria-label='Pilih node'
                className='flex gap-1'
              >
                {siteNodes.map((n) => (
                  <button
                    key={n.id}
                    type='button'
                    role='radio'
                    aria-checked={paper === n.id}
                    onClick={() => setPaper(n.id)}
                    className='h-7 rounded-full border px-2.5 text-xs font-medium text-muted-foreground aria-checked:border-primary aria-checked:bg-primary aria-checked:text-primary-foreground'
                  >
                    {siteName(n.siteId)}
                  </button>
                ))}
              </div>
            </div>
            <EPaper payload={displays[paper] ?? displayPayload()} />
          </div>
          <div>
            <h2 className='mb-2 text-sm font-bold'>Riwayat sirene</h2>
            {sirens.length === 0 ? (
              <p className='rounded-xl border border-dashed p-4 text-sm text-muted-foreground'>
                Belum ada sirene dibunyikan.
              </p>
            ) : (
              <ul className='divide-y rounded-xl border'>
                {sirens.map((e) => (
                  <li key={e.triggeredAt} className='px-4 py-3 text-sm'>
                    <div className='font-semibold'>
                      {nodes
                        .find((n) => n.id === e.nodeId)
                        ?.label.replace('Node ', '')}{' '}
                      · {hhmm(e.triggeredAt)} WIB
                    </div>
                    <div className='text-muted-foreground'>
                      Oleh {e.triggeredBy}. Alasan: {e.reason}. Dikonfirmasi
                      perangkat {hhmm(e.confirmedAt)}.
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <Attribution className='mt-auto' />
      </Main>
      <SirenDialog
        nodeId={sirenFor}
        onClose={() => setSirenFor(null)}
        roleName={ROLES[role].name}
        roleTitle={ROLES[role].title}
      />
    </>
  )
}

/** Tiruan layar e-paper 2,9 inci di node lokasi: hitam putih, ringkas, semua fakta wajib ada. */
export function EPaper({
  payload,
  className,
}: {
  payload: DisplayPayload
  className?: string
}) {
  return (
    <div
      className={cn(
        'mx-auto aspect-[296/160] w-full max-w-[420px] rounded-xl border-[10px] border-neutral-700 bg-[#e9e7e1] p-3 font-mono text-[#111] shadow-inner dark:border-neutral-600',
        className
      )}
      aria-label='Pratinjau layar e-paper'
    >
      <div className='flex h-full flex-col text-[11px] leading-tight sm:text-xs'>
        <div className='flex items-center justify-between border-b border-[#111] pb-1 font-bold'>
          <span>{payload.volcano.toUpperCase()}</span>
          <span className='bg-[#111] px-1.5 text-[#e9e7e1]'>
            {payload.level}
          </span>
        </div>
        <p className='mt-1.5 line-clamp-3 flex-1'>{payload.line}</p>
        <div className='space-y-0.5 border-t border-[#111] pt-1 text-[9px] sm:text-[10px]'>
          <div>
            Terbit MAGMA {payload.publishedAt} · Dicek {payload.checkedAt}
          </div>
          <div>{payload.source}</div>
          <div className='flex justify-between gap-2'>
            <span>{payload.disclaimer}</span>
            {payload.hint && (
              <span className='font-bold'>[{payload.hint}]</span>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

function SirenDialog({
  nodeId,
  onClose,
  roleName,
  roleTitle,
}: {
  nodeId: string | null
  onClose: () => void
  roleName: string
  roleTitle: string
}) {
  const node = useLapangan((s) => s.nodes.find((n) => n.id === nodeId))
  const siren = useLapangan((s) => s.siren)
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [last, setLast] = useState(node)
  if (node && node !== last) setLast(node)
  const n = node ?? last
  const name = siteName(n?.siteId) ?? n?.label
  const close = () => {
    if (busy) return
    onClose()
    setReason('')
    setError(null)
  }
  return (
    <AlertDialog open={!!nodeId} onOpenChange={(o) => !o && close()}>
      <AlertDialogContent className='sm:max-w-lg'>
        <AlertDialogHeader>
          <div className='mb-1 grid size-10 place-items-center rounded-full bg-silent/15 text-silent'>
            <Siren className='size-5' />
          </div>
          <AlertDialogTitle>Bunyikan sirene di {name}?</AlertDialogTitle>
          <AlertDialogDescription>
            Sirene dibunyikan atas nama {roleName} ({roleTitle}). Tercatat di
            linimasa.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <div className='space-y-3'>
          <div>
            <div className='mb-1.5 text-xs font-semibold text-muted-foreground'>
              Teks resmi yang tampil di layar perangkat
            </div>
            <EPaper
              payload={displayPayload()}
              className='max-w-none border-[6px]'
            />
          </div>
          <form
            id='siren-form'
            onSubmit={async (e) => {
              e.preventDefault()
              if (!nodeId) return
              setBusy(true)
              const r = await siren(nodeId, reason)
              setBusy(false)
              if (!r.ok) return setError(r.error)
              onClose()
              setReason('')
            }}
          >
            <label
              htmlFor='siren-reason'
              className='text-xs font-semibold text-muted-foreground'
            >
              Alasan
            </label>
            <Textarea
              id='siren-reason'
              value={reason}
              onChange={(e) => {
                setReason(e.target.value)
                if (error) setError(null)
              }}
              placeholder='Contoh: Laporan erupsi, minta pendaki di Pasar Bubrah segera turun sesuai arahan petugas.'
              aria-invalid={!!error}
              aria-describedby='siren-hint'
              className='mt-1 min-h-20'
            />
            <p
              id='siren-hint'
              className={
                error
                  ? 'mt-1.5 text-xs text-destructive'
                  : 'mt-1.5 text-xs text-muted-foreground'
              }
            >
              {error ?? 'Wajib diisi.'}
            </p>
          </form>
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Batal</AlertDialogCancel>
          <Button
            type='submit'
            form='siren-form'
            variant='destructive'
            disabled={busy}
          >
            <Siren /> {busy ? 'Menunggu perangkat…' : 'Bunyikan sirene'}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
