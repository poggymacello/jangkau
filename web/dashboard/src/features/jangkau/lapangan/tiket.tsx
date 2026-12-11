import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Check,
  CloudOff,
  LocateFixed,
  LogOut,
  RadioTower,
  RefreshCw,
  Square,
  Volume2,
} from 'lucide-react'
import { renderSVG } from 'uqr'
import { cn } from '@/lib/utils'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Attribution } from '../components/attribution'
import { LevelBadge } from '../components/status'
import { VOLCANO } from '../data'
import {
  addPushed,
  ordered,
  refreshBulletin,
  type SavedBulletin,
} from '../offline/bulletin'
import { listen } from '../offline/channel'
import { useConnectivity } from '../offline/connectivity'
import { cacheOfflineMap } from '../offline/map-offline'
import { POST_NAME, RETENTION_DAYS, trailById } from './data'
import { capturePosition, checkoutLocal, loadTicket, queuePosition } from './hp'
import { PhoneFrame, PhoneTop, TrailMap } from './phone'
import type { Ticket } from './schema'
import { fmtAgo, hhmm, minutesAgo, scenarioNow, tanggal } from './time'

/** Data di HP dianggap basi setelah 30 menit tanpa pembaruan. */
const STALE_MIN = 30
const GPS_EVERY_MS = 5 * 60_000

export function TiketPage({
  ticketId,
  simulateOffline,
}: {
  ticketId: string
  simulateOffline: boolean
}) {
  const { online, pending, send, refresh } = useConnectivity(simulateOffline)
  const [state, setState] = useState<
    { ticket: Ticket; demo: boolean } | null | undefined
  >(undefined)
  const [bulletin, setBulletin] = useState<SavedBulletin | null>(null)
  const [me, setMe] = useState<{
    lng: number
    lat: number
    simulated: boolean
    at: number
  } | null>(null)
  const [busy, setBusy] = useState(false)
  const [confirmOut, setConfirmOut] = useState(false)
  const [, setTick] = useState(0)

  useEffect(() => {
    void loadTicket(ticketId).then(setState)
  }, [ticketId])

  // Buletin: dari jaringan bila ada sinyal, selain itu dari HP.
  useEffect(() => {
    let live = true
    void refreshBulletin(scenarioNow(), online).then(
      (b) => live && setBulletin(b)
    )
    if (online) void cacheOfflineMap().catch(() => {})
    const off = listen((m) => {
      if (m.type === 'bulletin' && online)
        void addPushed(m.item, scenarioNow()).then(
          (b) => live && b && setBulletin(b)
        )
    })
    const t = setInterval(() => setTick((n) => n + 1), 30_000)
    return () => {
      live = false
      off()
      clearInterval(t)
    }
  }, [online])

  const ticket = state?.ticket
  const out = !!ticket?.checkedOutAt
  const tracking = !!ticket && ticket.locationConsent && !out

  const sample = useCallback(async () => {
    if (!ticket) return
    const p = await capturePosition(ticket)
    setMe({ lng: p.lon, lat: p.lat, simulated: p.simulated, at: p.recordedAt })
    await queuePosition(p, online)
    if (online) await send()
    else refresh()
  }, [ticket, online, send, refresh])

  // GPS hanya setelah persetujuan, tiap ~5 menit selama halaman terbuka, berhenti saat turun.
  const sampleRef = useRef(sample)
  useEffect(() => {
    sampleRef.current = sample
  }, [sample])
  useEffect(() => {
    if (!tracking) return
    void sampleRef.current()
    const t = setInterval(() => void sampleRef.current(), GPS_EVERY_MS)
    return () => clearInterval(t)
  }, [tracking])

  if (state === undefined) return <PhoneFrame>{null}</PhoneFrame>
  if (!state || !ticket)
    return (
      <PhoneFrame>
        <div className='p-6'>
          <h1 className='text-xl font-bold'>Tiket tidak ada di HP ini</h1>
          <p className='mt-2 text-sm text-muted-foreground'>
            Tiket hanya tersimpan di HP yang dipakai saat daftar, dan dihapus
            otomatis {RETENTION_DAYS} hari setelah turun.
          </p>
        </div>
      </PhoneFrame>
    )

  const trail = trailById(ticket.trailId)!
  const post = POST_NAME[trail.id]
  const age = bulletin ? minutesAgo(bulletin.savedAt) : null
  const stale = age === null || age > STALE_MIN
  const items = bulletin ? ordered(bulletin.items) : []

  const doCheckout = async () => {
    setBusy(true)
    const next = await checkoutLocal(ticket, online)
    setState({ ticket: next, demo: state.demo })
    if (online) await send()
    else refresh()
    setBusy(false)
    setConfirmOut(false)
  }

  return (
    <PhoneFrame>
      <div className='relative h-60 shrink-0'>
        <TrailMap trail={trail} online={online} me={me} className='h-full' />
        <PhoneTop />
        <div className='pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-background to-transparent' />
      </div>

      <div className='flex flex-1 flex-col px-6 pb-6'>
        <Banners
          online={online}
          savedAt={bulletin?.savedAt}
          queued={pending.positions}
          tracker={ticket.trackerId}
          onSend={() => void send()}
        />

        <p className='mt-4 text-sm font-semibold text-muted-foreground'>
          {trail.name} · Rombongan {ticket.leaderName} · {ticket.groupSize}{' '}
          orang
        </p>
        <div className='mt-2 flex flex-wrap items-center gap-2'>
          <h1 className='text-[1.6rem] leading-tight font-extrabold tracking-tight'>
            {VOLCANO.name}
          </h1>
          <LevelBadge level={VOLCANO.level} />
        </div>
        <p
          className={cn(
            'mt-1.5 w-fit text-sm tnum',
            stale && 'rounded stale-stripes px-1.5 font-semibold text-silent'
          )}
        >
          Data di HP ini:{' '}
          {bulletin
            ? `${fmtAgo(bulletin.savedAt)} (${hhmm(bulletin.savedAt)} WIB)`
            : 'belum ada'}
        </p>

        <div className='mt-5 space-y-3'>
          {items.map((b) => (
            <Bulletin key={b.id} item={b} />
          ))}
          {!items.length && (
            <p className='text-sm text-muted-foreground'>
              Informasi resmi belum tersimpan di HP ini.
            </p>
          )}
        </div>
        <p className='mt-4 text-base font-extrabold'>
          Ikuti arahan petugas pos.
        </p>

        <div className='mt-5 grid gap-2'>
          {tracking && (
            <Button
              variant='outline'
              className='h-12 rounded-2xl'
              onClick={() => void sample()}
            >
              <LocateFixed /> Kirim lokasi sekarang
            </Button>
          )}
          {out ? (
            <div
              role='status'
              className='flex h-12 items-center justify-center gap-2 rounded-2xl bg-received/15 text-sm font-bold text-received'
            >
              <Check className='size-4' /> Tercatat turun{' '}
              {hhmm(ticket.checkedOutAt!)} WIB
            </div>
          ) : (
            <Button
              className='h-12 rounded-2xl font-bold'
              onClick={() => setConfirmOut(true)}
            >
              <LogOut /> Saya sudah turun
            </Button>
          )}
          <Speak items={items} />
        </div>
        {tracking && (
          <p className='mt-3 text-xs leading-relaxed text-muted-foreground'>
            Lokasi dari HP hanya terekam saat halaman ini terbuka (sekitar tiap
            5 menit) dan hanya dikirim ke {post}. Untuk pelacakan terus walau HP
            terkunci, pinjam pelacak LoRa di pos.
            {me?.simulated &&
              ' HP ini jauh dari jalur, jadi peta memakai posisi simulasi dan lokasi asli tidak disimpan.'}
          </p>
        )}

        <CheckoutQr ticket={ticket} />

        <Attribution
          className='mt-8'
          age={{
            label: `Data di HP ini: ${bulletin ? fmtAgo(bulletin.savedAt) : 'belum ada'}`,
            stale,
          }}
        />
        <p className='mt-3 text-[11px] text-muted-foreground'>
          Demo:{' '}
          <a
            className={cn(
              'underline-offset-4 hover:underline',
              !simulateOffline && 'font-bold text-foreground'
            )}
            href={`/tiket/${ticket.id}`}
          >
            ada sinyal
          </a>{' '}
          ·{' '}
          <a
            className={cn(
              'underline-offset-4 hover:underline',
              simulateOffline && 'font-bold text-foreground'
            )}
            href={`/tiket/${ticket.id}?offline=1`}
          >
            tanpa sinyal
          </a>{' '}
          · prototipe, data rekaan{state.demo && ' · tiket contoh'}
        </p>
      </div>

      <AlertDialog open={confirmOut} onOpenChange={setConfirmOut}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Catat rombongan sudah turun?</AlertDialogTitle>
            <AlertDialogDescription>
              Lokasi berhenti dikirim. Data rombongan dihapus otomatis{' '}
              {RETENTION_DAYS} hari lagi (
              {tanggal(scenarioNow() + RETENTION_DAYS * 86_400_000)}).
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Batal</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              onClick={(e) => (e.preventDefault(), void doCheckout())}
            >
              Ya, sudah turun
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </PhoneFrame>
  )
}

function Banners({
  online,
  savedAt,
  queued,
  tracker,
  onSend,
}: {
  online: boolean
  savedAt?: number
  queued: number
  tracker?: string
  onSend: () => void
}) {
  const when = savedAt
    ? `${tanggal(savedAt)} ${hhmm(savedAt)} WIB`
    : 'belum ada'
  return (
    <div className='space-y-2'>
      {!online && (
        <div
          role='status'
          className='flex gap-3 rounded-2xl bg-waiting/15 p-3.5 ring-1 ring-waiting/40'
        >
          <CloudOff className='mt-0.5 size-5 shrink-0 text-waiting' />
          <p className='text-sm leading-snug font-semibold'>
            Tanpa sinyal. Data dari {when}. Lokasi Anda disimpan dan akan
            dikirim saat ada sinyal.
          </p>
        </div>
      )}
      {queued > 0 && (
        <div
          role='status'
          className='flex items-center gap-3 rounded-2xl bg-muted p-3.5'
        >
          <LocateFixed className='size-5 shrink-0 text-muted-foreground' />
          <p className='flex-1 text-sm leading-snug'>
            Lokasi tersimpan, akan terkirim saat ada sinyal ({queued} titik)
          </p>
          {online && (
            <Button size='sm' variant='outline' onClick={onSend}>
              <RefreshCw /> Kirim
            </Button>
          )}
        </div>
      )}
      {tracker && (
        <div className='flex items-center gap-3 rounded-2xl bg-received/12 p-3.5 text-sm font-semibold text-received'>
          <RadioTower className='size-5 shrink-0' /> Lokasi dikirim lewat
          pelacak LoRa ({tracker.replace('trk-', 'T-')})
        </div>
      )}
    </div>
  )
}

function Bulletin({ item }: { item: ReturnType<typeof ordered>[number] }) {
  const [all, setAll] = useState(
    !item.superseded && item.kind === 'laporan_erupsi'
  )
  const label =
    item.kind === 'laporan_erupsi' ? 'Laporan erupsi' : 'Rekomendasi'
  return (
    <figure
      className={cn(
        'rounded-2xl p-4',
        item.superseded
          ? 'border border-dashed text-muted-foreground'
          : 'bg-muted/70'
      )}
    >
      <figcaption className='flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-bold tracking-wider uppercase'>
        <span className={item.superseded ? '' : 'text-muted-foreground'}>
          {label}
        </span>
        {item.superseded && (
          <span className='rounded-full bg-muted px-2 py-0.5 tracking-normal normal-case'>
            Sudah diganti kabar yang lebih baru
          </span>
        )}
        {item.simulated && (
          <span className='rounded-full border px-2 py-0.5 font-semibold tracking-normal text-muted-foreground normal-case'>
            Simulasi, data rekaan
          </span>
        )}
      </figcaption>
      <p className='mt-1 text-xs tnum'>
        Terbit di MAGMA: {tanggal(item.publishedAt)} 2026{' '}
        {hhmm(item.publishedAt)} WIB
      </p>
      {!item.superseded || all ? (
        <blockquote className='mt-2 space-y-2 text-[15px] leading-relaxed'>
          {(all ? item.text : item.text.slice(0, 1)).map((t) => (
            <p key={t}>{t}</p>
          ))}
        </blockquote>
      ) : null}
      {!all && (item.text.length > 1 || item.superseded) && (
        <button
          onClick={() => setAll(true)}
          className='mt-2 text-xs font-semibold underline underline-offset-4'
        >
          {item.superseded
            ? 'Lihat teks lama'
            : `Poin lain (${item.text.length - 1})`}
        </button>
      )}
    </figure>
  )
}

function Speak({ items }: { items: ReturnType<typeof ordered> }) {
  const [speaking, setSpeaking] = useState(false)
  const current = items.filter((i) => !i.superseded)
  const say = () => {
    const synth = window.speechSynthesis
    if (!synth) return
    if (speaking) {
      synth.cancel()
      return setSpeaking(false)
    }
    const text = [
      `${VOLCANO.name}, level tiga, siaga.`,
      ...current.flatMap((i) => i.text),
      'Ikuti arahan petugas pos.',
    ].join(' ')
    const u = new SpeechSynthesisUtterance(text)
    u.lang = 'id-ID'
    u.rate = 0.95
    u.onend = () => setSpeaking(false)
    synth.cancel()
    synth.speak(u)
    setSpeaking(true)
  }
  return (
    <Button
      variant='outline'
      className={cn('h-12 rounded-2xl', speaking && 'bg-accent')}
      onClick={say}
      disabled={!current.length}
    >
      {speaking ? <Square /> : <Volume2 />}{' '}
      {speaking ? 'Hentikan audio' : 'Putar audio pengumuman'}
    </Button>
  )
}

/** QR untuk dipindai petugas saat turun. Isinya hanya ID tiket acak, tanpa data pribadi. */
function CheckoutQr({ ticket }: { ticket: Ticket }) {
  const svg = useMemo(
    () => renderSVG(`jangkau:turun:${ticket.id}`, { border: 1 }),
    [ticket.id]
  )
  if (ticket.checkedOutAt) return null
  return (
    <div className='mt-6 flex items-center gap-4 rounded-2xl border p-4'>
      <div
        className='size-28 shrink-0 rounded-lg bg-white p-1 [&_svg]:size-full'
        role='img'
        aria-label='Kode QR tiket untuk dipindai petugas saat turun'
        dangerouslySetInnerHTML={{ __html: svg }}
      />
      <div className='text-sm'>
        <div className='font-bold'>Tiket turun</div>
        <p className='mt-1 text-muted-foreground'>
          Tunjukkan ke petugas {POST_NAME[ticket.trailId]} saat turun. Rencana
          turun {hhmm(ticket.plannedReturnAt)} WIB.
        </p>
      </div>
    </div>
  )
}
