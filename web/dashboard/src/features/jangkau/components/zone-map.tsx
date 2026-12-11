import { useEffect, useMemo, useRef } from 'react'
import { Link } from '@tanstack/react-router'
import {
  Binoculars,
  Camera,
  ExternalLink,
  Phone,
  RotateCw,
  Send,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { useTheme } from '@/context/theme-provider'
import { Button } from '@/components/ui/button'
import {
  Map,
  MapControls,
  MapGeoJSON,
  MapMarker,
  MapPopup,
  MarkerContent,
  MarkerTooltip,
  useMap,
} from '@/components/ui/map'
import { fmtKm, VOLCANO, zoneBounds, type Site } from '../data'
import { type Basemap, stylesFor } from '../map-style'
import {
  CHANNELS,
  OSM_OUTSIDE,
  PREV_ZONE,
  RIVER_LABELS,
  ZONE,
} from '../merapi-geo'
import { useTampilSimulasi } from '../api/sumber'
import { useJangkau } from '../store'
import { panoFor } from '../views'
import { Relief } from './relief'
import { CraterMark, StatusDot } from './status'
import { STATUS } from './status-meta'
import { FieldLayers } from '../lapangan/field-layers'

const ORANGE = '#F08A1C'
const STALE = '#8E8780'

/** Atribusi tetap ada, tapi diringkas jadi tombol (i). */
export function CollapsedAttribution() {
  const { map, isLoaded } = useMap()
  useEffect(() => {
    if (!map || !isLoaded) return
    map
      .getContainer()
      .querySelector('.maplibregl-ctrl-attrib')
      ?.classList.remove('maplibregl-compact-show')
  }, [map, isLoaded])
  return null
}

/**
 * `soft`: garis batas zona dan alur lahar dibuat transparan. Dipakai di pandangan dari lokasi,
 * karena di dekat kamera garis selebar 2 px tergambar sebagai pita lebar yang menutupi medan.
 * Batas zona tetap putus-putus supaya tetap terbaca sebagai zona turunan.
 */
export function ZoneLayers({
  stale = false,
  base = 'peta',
  soft = false,
}: {
  stale?: boolean
  base?: Basemap
  soft?: boolean
}) {
  const { resolvedTheme } = useTheme()
  const color = stale ? STALE : ORANGE
  const onDark = resolvedTheme === 'dark' || base === 'satelit'
  return (
    <>
      <MapGeoJSON
        id='zona-lama'
        data={PREV_ZONE}
        fillPaint={false}
        linePaint={{
          'line-color': onDark ? '#d8d2ca' : '#8f877e',
          'line-width': 1.25,
          'line-dasharray': [1, 2],
        }}
      />
      <MapGeoJSON
        id='zona'
        data={ZONE}
        fillPaint={{
          'fill-color': color,
          'fill-opacity': base === 'satelit' ? 0.2 : stale ? 0.07 : 0.12,
        }}
        linePaint={{
          'line-color': color,
          'line-width': 2,
          'line-dasharray': [3, 2],
          'line-opacity': soft ? 0.45 : 1,
        }}
      />
      <MapGeoJSON
        id='alur'
        data={CHANNELS}
        fillPaint={false}
        linePaint={{
          'line-color': color,
          'line-width': 2.5,
          'line-opacity': soft ? 0.3 : 0.9,
        }}
      />
    </>
  )
}

export function Crater({ label = true }: { label?: boolean }) {
  return (
    <MapMarker longitude={VOLCANO.center[0]} latitude={VOLCANO.center[1]}>
      <MarkerContent className='cursor-default'>
        <CraterMark />
        {label && (
          <span className='absolute top-full left-1/2 mt-0.5 -translate-x-1/2 text-xs font-bold whitespace-nowrap [text-shadow:0_0_3px_var(--background),0_0_6px_var(--background)]'>
            {VOLCANO.short}
          </span>
        )}
      </MarkerContent>
    </MapMarker>
  )
}

/** Titik 3 km di utara puncak: tempat label zona, jauh dari alur sungai di selatan. */
const NORTH_3KM: [number, number] = [
  VOLCANO.center[0],
  VOLCANO.center[1] + 3.05 / 110.574,
]

export function ZoneLabels() {
  const changed = (name: string) =>
    VOLCANO.change.rivers.includes(name.replace('Kali ', ''))
  return (
    <>
      <MapMarker
        longitude={NORTH_3KM[0]}
        latitude={NORTH_3KM[1]}
        anchor='bottom'
      >
        <MarkerContent className='cursor-default'>
          <span className='mb-1 inline-flex items-center gap-1.5 rounded-full border border-level-3/40 bg-background/90 px-2.5 py-1 text-[11px] font-medium whitespace-nowrap shadow-sm backdrop-blur'>
            <span className='font-bold tnum'>{VOLCANO.zoneKm} km</span>
            <span className='text-muted-foreground'>
              zona turunan dari teks rekomendasi
            </span>
          </span>
        </MarkerContent>
      </MapMarker>
      {RIVER_LABELS.map((r) => (
        <MapMarker
          key={r.name}
          longitude={r.lng}
          latitude={r.lat}
          anchor='right'
        >
          <MarkerContent className='cursor-default'>
            <span className='me-1.5 inline-flex items-center gap-1 rounded-full bg-background/90 px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap shadow-sm backdrop-blur'>
              {r.name.replace('Kali ', '')}
              <span className='text-muted-foreground tnum'>
                {changed(r.name) ? `${VOLCANO.change.from}→${r.km}` : r.km} km
              </span>
            </span>
          </MarkerContent>
        </MapMarker>
      ))}
    </>
  )
}

function SiteMarker({ site }: { site: Site }) {
  const selectedId = useJangkau((s) => s.selectedId)
  const hoveredId = useJangkau((s) => s.hoveredId)
  const select = useJangkau((s) => s.select)
  const selected = selectedId === site.id
  const active = selected || hoveredId === site.id
  return (
    <MapMarker
      longitude={site.lng}
      latitude={site.lat}
      onClick={(e) => {
        e.stopPropagation()
        select(site.id)
      }}
    >
      <MarkerContent>
        <span
          className={cn(
            'grid size-6 place-items-center rounded-full transition-transform duration-150',
            active && 'scale-150'
          )}
        >
          <StatusDot
            status={site.status}
            ping={site.status === 'unsent'}
            className='size-3 rounded-full shadow-[0_0_0_2px_var(--background),0_1px_3px_rgb(0_0_0/0.35)]'
          />
        </span>
      </MarkerContent>
      {!selected && (
        <MarkerTooltip offset={14}>
          <div className='rounded-md bg-primary px-2 py-1 text-xs font-medium text-primary-foreground shadow'>
            {site.name}
          </div>
        </MarkerTooltip>
      )}
    </MapMarker>
  )
}

export function SiteMarkers() {
  const sites = useJangkau((s) => s.sites)
  // Titik baru di atas supaya tidak tertutup
  const ordered = useMemo(
    () =>
      [...sites].sort(
        (a, b) => Number(a.status === 'unsent') - Number(b.status === 'unsent')
      ),
    [sites]
  )
  return ordered.map((site) => <SiteMarker key={site.id} site={site} />)
}

export function SiteCard({
  site,
  compact = false,
}: {
  site: Site
  compact?: boolean
}) {
  const mode = useJangkau((s) => s.mode)
  const sendNew = useJangkau((s) => s.sendNew)
  const resend = useJangkau((s) => s.resend)
  const openPhone = useJangkau((s) => s.openPhone)
  // Mode api: tombol kirim/telepon/lembar milik skenario disembunyikan; pengiriman nyata
  // lewat panel operasi (POST /api/paket/kirim).
  const simulasi = useTampilSimulasi()
  const st = STATUS[site.status]
  const live = mode === 'live' && simulasi
  const when =
    site.status === 'received'
      ? `${site.ackAt}${site.channel === 'phone' ? ' via telepon' : site.channel === 'lora' ? ' via tombol LoRa' : ''}`
      : site.status === 'escalated'
        ? site.ackAt
        : site.status === 'waiting' || site.status === 'silent'
          ? `dikirim ${site.sentAt}`
          : null

  return (
    <div
      className={cn(
        'w-64 max-w-[calc(100vw-4rem)] min-w-0 space-y-3',
        compact && 'w-full max-w-none'
      )}
    >
      <div>
        <div className='flex items-center gap-2 text-xs'>
          <StatusDot status={site.status} />
          <span className={cn('font-semibold', st.text)}>{st.label}</span>
          {when && <span className='text-muted-foreground tnum'>{when}</span>}
        </div>
        <div className='mt-1.5 text-[15px] leading-snug font-semibold'>
          {site.name}
        </div>
        <div className='mt-0.5 text-xs text-muted-foreground'>
          {site.type} · {[site.desa, site.kab].filter(Boolean).join(', ')}
        </div>
        <div className='mt-0.5 text-xs text-muted-foreground'>
          <span className='tnum'>{fmtKm(site.km)} km</span> dari puncak ·{' '}
          {site.river}
          {site.zone === 'new' && (
            <span className='font-semibold text-level-3'> · baru masuk</span>
          )}
        </div>
      </div>

      {site.status === 'received' && site.ackBy && (
        <p className='rounded-lg bg-muted px-2.5 py-2 text-xs'>
          {site.ackBy}
          {site.note && (
            <span className='mt-0.5 block text-muted-foreground'>
              “{site.note}”
            </span>
          )}
        </p>
      )}
      {site.status === 'escalated' && site.escalatedTo && (
        <p className='rounded-lg bg-silent/10 px-2.5 py-2 text-xs'>
          Diteruskan ke {site.escalatedTo}
        </p>
      )}

      <div className='flex items-center gap-1.5'>
        {live && site.status === 'unsent' && (
          <Button size='sm' className='h-8 flex-1' onClick={sendNew}>
            <Send /> Kirim lembar
          </Button>
        )}
        {live &&
          (site.status === 'silent' ||
            site.status === 'escalated' ||
            site.status === 'waiting') && (
            <>
              <Button
                size='sm'
                className='h-8 flex-1'
                onClick={() => openPhone(site.id)}
              >
                <Phone /> Catat telepon
              </Button>
              <Button
                size='icon'
                variant='outline'
                className='size-8'
                onClick={() => resend(site.id)}
                aria-label='Kirim ulang'
              >
                <RotateCw />
              </Button>
            </>
          )}
        {simulasi && (
          <Button
            asChild
            size='icon'
            variant='ghost'
            className='ms-auto size-8'
            aria-label='Buka lembar lokasi'
          >
            <a href={`/lembar/${site.id}`} target='_blank' rel='noreferrer'>
              <ExternalLink />
            </a>
          </Button>
        )}
      </div>
      {simulasi && <SiteViews site={site} />}
    </div>
  )
}

/** Dua cara melihat lokasi: medan 3D dari titik itu, dan foto jalan bila ada. */
function SiteViews({ site }: { site: Site }) {
  const openStreet = useJangkau((s) => s.openStreet)
  const select = useJangkau((s) => s.select)
  const pano = panoFor(site.id)
  return (
    <div className={cn('grid gap-1.5 border-t pt-2.5', pano && 'grid-cols-2')}>
      <Button
        asChild
        size='sm'
        variant='secondary'
        className='h-8 min-w-0 gap-1.5 px-2 text-xs'
      >
        <Link
          to='/3d'
          search={{ lokasi: site.id }}
          onClick={() => select(null)}
        >
          <Binoculars />
          <span className='truncate'>Lihat dari sini</span>
        </Link>
      </Button>
      {pano && (
        <Button
          size='sm'
          variant='secondary'
          className='h-8 min-w-0 gap-1.5 px-2 text-xs'
          onClick={() => openStreet(site.id)}
        >
          <Camera />
          <span className='truncate'>Foto jalan</span>
        </Button>
      )}
    </div>
  )
}

export function SelectedPopup() {
  const selectedId = useJangkau((s) => s.selectedId)
  const site = useJangkau((s) => s.sites.find((x) => x.id === s.selectedId))
  const select = useJangkau((s) => s.select)
  if (!site) return null
  return (
    <>
      <MapPopup
        key={selectedId}
        longitude={site.lng}
        latitude={site.lat}
        offset={18}
        closeButton
        onClose={() => select(null)}
        className='max-w-none rounded-xl p-3.5 shadow-lg'
      >
        <SiteCard site={site} />
      </MapPopup>
      <KeepPopupInView id={site.id} />
    </>
  )
}

/** Geser peta seperlunya kalau kartu lokasi terpotong tepi peta, misalnya di layar HP. */
function KeepPopupInView({ id }: { id: string }) {
  const { map } = useMap()
  useEffect(() => {
    if (!map) return
    const fit = () => {
      const el = map.getContainer().querySelector('.maplibregl-popup')
      if (!el) return
      const box = map.getContainer().getBoundingClientRect()
      const r = el.getBoundingClientRect()
      const gap = 12
      const left = box.left + (map.getPadding().left ?? 0) + gap
      const right = box.right - gap
      const top = box.top + gap
      const bottom = box.bottom - gap
      const dx =
        r.left < left ? r.left - left : r.right > right ? r.right - right : 0
      // Kalau kartu lebih tinggi dari peta, utamakan bagian atasnya.
      const dy =
        r.top < top || r.height > bottom - top
          ? r.top - top
          : r.bottom > bottom
            ? r.bottom - bottom
            : 0
      if (Math.abs(dx) > 1 || Math.abs(dy) > 1)
        map.panBy([dx, dy], { duration: 300 })
    }
    const run = () => (map.isMoving() ? map.once('moveend', run) : fit())
    let raf = requestAnimationFrame(() => (raf = requestAnimationFrame(run)))
    return () => {
      cancelAnimationFrame(raf)
      map.off('moveend', run)
    }
  }, [map, id])
  return null
}

/** Fokus ke lokasi yang dipilih dari daftar. */
export function FlyToFocus({ panel }: { panel: number }) {
  const { map } = useMap()
  const focus = useJangkau((s) => s.focus)
  useEffect(() => {
    if (!map || !focus) return
    const site = useJangkau.getState().sites.find((s) => s.id === focus.id)
    if (!site) return
    map.easeTo({
      center: [site.lng, site.lat],
      zoom: Math.max(map.getZoom(), 13.4),
      padding: { left: panel, top: 0, right: 0, bottom: 0 },
      duration: 600,
    })
  }, [map, focus, panel])
  return null
}

/** Miringkan kamera saat 3D dinyalakan, kembali tegak saat dimatikan. */
export function TiltCamera({ threeD }: { threeD: boolean }) {
  const { map, isLoaded } = useMap()
  const first = useRef(true)
  useEffect(() => {
    if (!map || !isLoaded) return
    if (first.current) {
      first.current = false
      if (!threeD) return
    }
    map.easeTo(
      threeD
        ? { pitch: 62, bearing: -18, duration: 1200 }
        : { pitch: 0, bearing: 0, duration: 800 }
    )
  }, [map, isLoaded, threeD])
  return null
}

export function OutsideMarkers() {
  return OSM_OUTSIDE.map((o) => (
    <MapMarker key={`${o.name}-${o.lng}`} longitude={o.lng} latitude={o.lat}>
      <MarkerContent className='cursor-default'>
        <span className='block size-2.5 rounded-full border-[1.5px] border-unsent/80 bg-background/70' />
      </MarkerContent>
      <MarkerTooltip offset={12}>
        <div className='rounded-md bg-primary px-2 py-1 text-xs text-primary-foreground shadow'>
          {o.name} · di luar zona
        </div>
      </MarkerTooltip>
    </MapMarker>
  ))
}

export function OpsMap({ className }: { className?: string }) {
  const { resolvedTheme } = useTheme()
  const mode = useJangkau((s) => s.mode)
  const base = useJangkau((s) => s.base)
  const threeD = useJangkau((s) => s.threeD)
  const wide = typeof window !== 'undefined' && window.innerWidth >= 768
  const panel = wide ? 420 : 0
  const bounds = useMemo(() => zoneBounds(0.4), [])

  return (
    <Map
      className={className}
      theme={resolvedTheme}
      styles={stylesFor(base)}
      bounds={bounds}
      fitBoundsOptions={{
        padding: wide
          ? { left: panel + 32, right: 64, top: 72, bottom: 72 }
          : 16,
      }}
      maxZoom={16}
      minZoom={9}
      maxPitch={80}
    >
      <CollapsedAttribution />
      <Relief base={base} threeD={threeD} />
      <TiltCamera threeD={threeD} />
      <ZoneLayers stale={mode === 'stale'} base={base} />
      <ZoneLabels />
      <OutsideMarkers />
      <Crater />
      <FieldLayers />
      <SiteMarkers />
      <SelectedPopup />
      <FlyToFocus panel={panel} />
      <MapControls
        position='bottom-right'
        className='bottom-16'
        showCompass={threeD}
      />
    </Map>
  )
}
