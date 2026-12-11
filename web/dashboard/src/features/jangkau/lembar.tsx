import { useEffect, useState } from 'react'
import type { StyleSpecification } from 'maplibre-gl'
import { Check, CloudOff, RadioTower, Volume2, Square } from 'lucide-react'
import { useTheme } from '@/context/theme-provider'
import { cn } from '@/lib/utils'
import { Map, MapMarker, MarkerContent } from '@/components/ui/map'
import { Logo } from '@/assets/logo'
import { Attribution } from './components/attribution'
import { LevelBadge } from './components/status'
import { Relief } from './components/relief'
import { CollapsedAttribution, Crater, ZoneLayers } from './components/zone-map'
import { boundsAround, fmtKm, INITIAL_SITES, RECOMMENDATION, VOLCANO } from './data'
import { clock, scenarioNow } from './store'
import { INITIAL_NODES } from './lapangan/data'
import { fmtAgo, hhmm, minutesAgo, tanggal } from './lapangan/time'
import { useConnectivity } from './offline/connectivity'
import { idb } from './offline/idb'
import { cacheOfflineMap, offlineStyle, registerPmtiles } from './offline/map-offline'
import { enqueue } from './offline/queue'

const STATUS_OPTS = ['Normal', 'Ditutup', 'Evakuasi berjalan'] as const

/** Tanpa sinyal: peta dasar dari PMTiles lokal, tanpa relief (DEM hanya daring). */
function useLocalStyle(online: boolean) {
  const [style, setStyle] = useState<StyleSpecification | null>(null)
  useEffect(() => {
    if (online || style) return
    let live = true
    void Promise.all([registerPmtiles(), offlineStyle()]).then(([, s]) => live && setStyle(s))
    return () => {
      live = false
    }
  }, [online, style])
  return style
}

function MiniMap({ lng, lat, online }: { lng: number; lat: number; online: boolean }) {
  const { resolvedTheme } = useTheme()
  const bounds = boundsAround([[lng, lat], VOLCANO.center], 0.9)
  const local = useLocalStyle(online)
  if (!online && !local) return <div className='h-full bg-muted' />
  return (
    <Map
      key={online ? 'daring' : 'lokal'}
      styles={online ? undefined : { light: local!, dark: local! }}
      theme={resolvedTheme}
      interactive={false}
      bounds={bounds}
      fitBoundsOptions={{ padding: { top: 56, bottom: 60, left: 24, right: 24 } }}
    >
      <CollapsedAttribution />
      {online && <Relief base='peta' />}
      <ZoneLayers />
      <Crater label={false} />
      {/* Legenda tetap di pojok: posisi kawah berbeda untuk tiap lokasi. */}
      <span className='pointer-events-none absolute bottom-2 left-2 z-10 flex items-center gap-1.5 rounded-full border border-level-3/40 bg-background/90 px-2 py-0.5 text-[10px] font-medium shadow-sm'>
        <span className='w-3.5 border-t-2 border-dashed border-level-3' />
        zona turunan dari teks rekomendasi
      </span>
      <MapMarker longitude={lng} latitude={lat}>
        <MarkerContent className='cursor-default'>
          <span className='relative grid size-7 place-items-center'>
            <span className='animate-jk-ping absolute inset-1 rounded-full bg-primary' />
            <span className='relative size-3.5 rounded-full bg-primary shadow-[0_0_0_3px_var(--background)]' />
          </span>
          <span className='absolute top-full left-1/2 -translate-x-1/2 rounded-full bg-primary px-2 py-0.5 text-[10px] font-bold whitespace-nowrap text-primary-foreground'>
            Anda
          </span>
        </MarkerContent>
      </MapMarker>
    </Map>
  )
}

export function LembarPage({ siteId, offline }: { siteId: string; offline: boolean }) {
  const site = INITIAL_SITES.find((s) => s.id === siteId) ?? INITIAL_SITES[0]
  const [ackAt, setAckAt] = useState<string | null>(null)
  const { online, pending, send } = useConnectivity(offline)
  const hasNode = INITIAL_NODES.some((n) => n.siteId === site.id && n.capabilities.includes('ack_button'))
  // Umur data di HP: dicatat tiap kali lembar dibuka dengan sinyal.
  const [savedAt, setSavedAt] = useState<number | null>(null)
  useEffect(() => {
    const key = `hp:lembar:${site.id}`
    if (online) {
      const now = scenarioNow()
      void idb.set(key, now).then(() => setSavedAt(now))
      void cacheOfflineMap().catch(() => {})
    } else void idb.get<number>(key).then((v) => setSavedAt(typeof v === 'number' ? v : null))
    // Konfirmasi yang sudah ditekan tetap terlihat setelah halaman dibuka ulang.
    void idb.get<string>(`hp:lembar-ack:${site.id}`).then((v) => typeof v === 'string' && setAckAt(v))
  }, [online, site.id])
  const queued = !!ackAt && pending.acks > 0
  const ageStale = !online && (savedAt === null || minutesAgo(savedAt) > 30)

  const confirm = async () => {
    const at = clock()
    setAckAt(at)
    await idb.set(`hp:lembar-ack:${site.id}`, at)
    await enqueue({ kind: 'ack', siteId: site.id, dispatchId: 'd-1201', recordedAt: scenarioNow() }, { backgroundSync: online })
    if (online) await send()
  }
  const [status, setStatus] = useState<(typeof STATUS_OPTS)[number] | null>(null)
  const [speaking, setSpeaking] = useState(false)
  const [allText, setAllText] = useState(false)

  const speak = () => {
    const synth = window.speechSynthesis
    if (!synth) return
    if (speaking) {
      synth.cancel()
      setSpeaking(false)
      return
    }
    const u = new SpeechSynthesisUtterance(
      `${VOLCANO.name}, level tiga, siaga. ${site.name} berada di dalam daerah bahaya, ${fmtKm(site.km)} kilometer dari puncak. ${RECOMMENDATION[0]} ${RECOMMENDATION[1]}`
    )
    u.lang = 'id-ID'
    u.rate = 0.95
    u.onend = () => setSpeaking(false)
    synth.cancel()
    synth.speak(u)
    setSpeaking(true)
  }

  return (
    <div className='flex min-h-svh justify-center bg-muted/60 dark:bg-black/40 sm:items-start sm:py-8'>
      <main className='flex min-h-svh w-full max-w-[420px] flex-col overflow-hidden bg-background sm:min-h-0 sm:rounded-[2rem] sm:border sm:shadow-2xl'>
        <div className='relative h-64 shrink-0'>
          <MiniMap lng={site.lng} lat={site.lat} online={online} />
          <div className='pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between p-4'>
            <span className='inline-flex items-center gap-1.5 rounded-full bg-background/90 py-1 ps-1 pe-3 text-xs font-bold shadow-sm backdrop-blur'>
              <Logo className='size-5' /> Jangkau
            </span>
            <LevelBadge level={VOLCANO.level} className='shadow-sm' />
          </div>
          <div className='pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-background to-transparent' />
        </div>

        <div className='flex flex-1 flex-col px-6 pb-6'>
          {!online && (
            <div role='status' className='mb-4 flex gap-3 rounded-2xl bg-waiting/15 p-3.5 ring-1 ring-waiting/40'>
              <CloudOff className='mt-0.5 size-5 shrink-0 text-waiting' />
              <p className='text-sm leading-snug font-semibold'>
                Tanpa sinyal. Data dari {savedAt ? `${tanggal(savedAt)} ${hhmm(savedAt)} WIB` : 'HP ini'}. Konfirmasi Anda disimpan dan
                dikirim saat ada sinyal.
              </p>
            </div>
          )}
          <p className='text-sm font-semibold text-muted-foreground'>{site.name}</p>
          <h1 className='mt-1 text-[1.75rem] leading-[1.15] font-extrabold tracking-tight text-balance'>
            Lokasi Anda di dalam daerah bahaya {VOLCANO.name}
          </h1>
          <p className='mt-2 text-sm text-muted-foreground tnum'>
            {fmtKm(site.km)} km dari puncak · {site.river} · berlaku sejak {VOLCANO.publishedAt} WIB
          </p>

          <figure className='mt-5 rounded-2xl bg-muted/70 p-4'>
            <figcaption className='text-[11px] font-bold tracking-wider text-muted-foreground uppercase'>
              Teks rekomendasi resmi
            </figcaption>
            <blockquote className='mt-1.5 space-y-2 text-[15px] leading-relaxed'>
              <p>{RECOMMENDATION[0]}</p>
              {allText && RECOMMENDATION.slice(1).map((r) => <p key={r}>{r}</p>)}
            </blockquote>
            {!allText && (
              <button onClick={() => setAllText(true)} className='mt-2 text-xs font-semibold underline underline-offset-4'>
                Poin lain ({RECOMMENDATION.length - 1})
              </button>
            )}
          </figure>

          <div className='mt-6'>
            {!ackAt ? (
              <button
                type='button'
                onClick={() => void confirm()}
                className='h-16 w-full rounded-2xl bg-primary text-base font-extrabold tracking-wide text-primary-foreground shadow-lg transition-transform active:scale-[0.98]'
              >
                SAYA SUDAH MENERIMA
              </button>
            ) : queued || !online ? (
              <div role='status' className='flex items-center gap-3 rounded-2xl bg-waiting/15 p-4 ring-1 ring-waiting/40'>
                <CloudOff className='size-6 shrink-0 text-waiting' />
                <span className='text-sm font-semibold'>Konfirmasi tersimpan, akan terkirim saat ada sinyal</span>
              </div>
            ) : (
              <div role='status' className='flex h-16 items-center justify-center gap-2.5 rounded-2xl bg-received text-base font-extrabold text-white'>
                <span className='grid size-7 place-items-center rounded-full bg-white/25'>
                  <Check className='size-4' strokeWidth={3} />
                </span>
                Diterima {ackAt} WIB
              </div>
            )}
            {!ackAt && hasNode && (
              <p className='mt-2.5 flex items-center justify-center gap-1.5 text-xs text-muted-foreground'>
                <RadioTower className='size-3.5' /> Konfirmasi juga bisa lewat tombol di perangkat pos
              </p>
            )}
          </div>

          {ackAt && (
            <fieldset className='mt-5'>
              <legend className='text-xs font-semibold text-muted-foreground'>Status lokasi (opsional)</legend>
              <div className='mt-2 grid grid-cols-3 gap-1 rounded-xl bg-muted p-1'>
                {STATUS_OPTS.map((o) => (
                  <button
                    key={o}
                    type='button'
                    aria-pressed={status === o}
                    onClick={() => setStatus(o)}
                    className='min-h-11 rounded-lg px-1 text-xs leading-tight font-semibold text-muted-foreground transition-colors aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:shadow-sm'
                  >
                    {o}
                  </button>
                ))}
              </div>
            </fieldset>
          )}

          <button
            type='button'
            onClick={speak}
            className={cn(
              'mt-4 inline-flex h-12 items-center justify-center gap-2 rounded-2xl border text-sm font-semibold transition-colors hover:bg-accent',
              speaking && 'bg-accent'
            )}
          >
            {speaking ? <Square className='size-4' /> : <Volume2 className='size-4' />}
            {speaking ? 'Hentikan audio' : 'Putar audio pengumuman'}
          </button>

          <Attribution
            className='mt-auto pt-8'
            age={online ? undefined : { label: `Data di HP ini: ${savedAt ? fmtAgo(savedAt) : 'tidak diketahui'}`, stale: ageStale }}
          />
          <p className='mt-3 text-[11px] text-muted-foreground'>
            Demo:{' '}
            <a className={cn('underline-offset-4 hover:underline', !offline && 'font-bold text-foreground')} href={`/lembar/${site.id}`}>
              ada sinyal
            </a>{' '}
            ·{' '}
            <a className={cn('underline-offset-4 hover:underline', offline && 'font-bold text-foreground')} href={`/lembar/${site.id}?offline=1`}>
              tanpa sinyal
            </a>{' '}
            · prototipe, data rekaan
          </p>
        </div>
      </main>
    </div>
  )
}
