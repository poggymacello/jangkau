import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearch } from '@tanstack/react-router'
import { ArrowLeft, Camera, Mountain, Pause, Play } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useTheme } from '@/context/theme-provider'
import { Button } from '@/components/ui/button'
import { Map, MapControls, MapGeoJSON, useMap } from '@/components/ui/map'
import { SidebarTrigger } from '@/components/ui/sidebar'
import { applyPose, DEFAULT_FOV, flyCamera, type Pose, poseOf } from './camera'
import { Attribution } from './components/attribution'
import { BasemapSwitcher, FieldToggle } from './components/basemap-switcher'
import { FieldLayers, FieldLegend } from './lapangan/field-layers'
import { PhoneDialog } from './components/phone-dialog'
import { Relief } from './components/relief'
import { CraterMark, LevelBadge, StatusDot } from './components/status'
import { StreetViewDialog } from './components/street-view-dialog'
import {
  CollapsedAttribution,
  Crater,
  SelectedPopup,
  SiteMarkers,
  ZoneLabels,
  ZoneLayers,
} from './components/zone-map'
import { fmtKm, fmtNum, type Site, VOLCANO } from './data'
import { type Basemap, stylesFor } from './map-style'
import { CHANNELS } from './merapi-geo'
import { ProtoChip } from './peta'
import { countSites, useJangkau } from './store'
import { panoFor, towardSummit } from './views'

/** Arah pandang: kamera di sisi ini, menghadap puncak. */
const VIEWS = [
  { label: 'Selatan', bearing: 15 },
  { label: 'Barat', bearing: 100 },
  { label: 'Utara', bearing: 190 },
  { label: 'Timur', bearing: 280 },
]
/** Sedikit di selatan puncak supaya alur sungai di depan kamera ikut terlihat. */
const CAMERA = {
  center: [VOLCANO.center[0], VOLCANO.center[1] - 0.014] as [number, number],
  zoom: 12.7,
  pitch: 64,
}
const reduceMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Putar kamera pelan mengelilingi puncak; berhenti saat pengguna menyentuh peta. */
function Orbit({ on, onStop }: { on: boolean; onStop: () => void }) {
  const { map, isLoaded } = useMap()
  useEffect(() => {
    if (!map || !isLoaded || !on) return
    let raf = 0
    let last = performance.now()
    const tick = (t: number) => {
      const dt = t - last
      last = t
      if (!map.isMoving()) map.setBearing(map.getBearing() + dt * 0.004)
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    const stop = () => onStop()
    const canvas = map.getCanvasContainer()
    canvas.addEventListener('pointerdown', stop)
    canvas.addEventListener('wheel', stop, { passive: true })
    return () => {
      cancelAnimationFrame(raf)
      canvas.removeEventListener('pointerdown', stop)
      canvas.removeEventListener('wheel', stop)
    }
  }, [map, isLoaded, on, onStop])
  return null
}

/** Garis putus-putus yang mengalir ke hilir di alur sungai berbahaya. */
function FlowingChannels() {
  const { map, isLoaded } = useMap()
  useEffect(() => {
    if (!map || !isLoaded || reduceMotion()) return
    const steps = [
      [0, 4, 3],
      [0.5, 4, 2.5],
      [1, 4, 2],
      [1.5, 4, 1.5],
      [2, 4, 1],
      [2.5, 4, 0.5],
      [3, 4, 0],
      [0, 0.5, 3, 3.5],
      [0, 1, 3, 3],
      [0, 1.5, 3, 2.5],
      [0, 2, 3, 2],
      [0, 2.5, 3, 1.5],
      [0, 3, 3, 1],
      [0, 3.5, 3, 0.5],
    ]
    let i = 0
    const id = window.setInterval(() => {
      if (!map.getLayer('alur-arus-line')) return
      map.setPaintProperty('alur-arus-line', 'line-dasharray', steps[i])
      i = (i + 1) % steps.length
    }, 90)
    return () => window.clearInterval(id)
  }, [map, isLoaded])
  return (
    <MapGeoJSON
      id='alur-arus'
      data={CHANNELS}
      fillPaint={false}
      linePaint={{
        'line-color': '#fff4e0',
        'line-width': 2,
        'line-opacity': 0.85,
        'line-dasharray': [0, 4, 3],
      }}
    />
  )
}

/** Bangunan OSM sebagai balok 3D; terlihat saat kamera dekat ke tanah. */
function Buildings({ base }: { base: Basemap }) {
  const { map, isLoaded, resolvedTheme } = useMap()
  useEffect(() => {
    if (!map || !isLoaded) return
    const layers = map.getStyle().layers ?? []
    type Src = { source?: string; 'source-layer'?: string }
    const source =
      (
        layers.find((l) => (l as Src)['source-layer'] === 'building') as
          Src | undefined
      )?.source ?? 'openmaptiles'
    if (!map.getSource(source)) return
    const before = layers.find((l) => l.type === 'symbol')?.id
    map.addLayer(
      {
        id: 'jk-buildings',
        type: 'fill-extrusion',
        source,
        'source-layer': 'building',
        minzoom: 13,
        paint: {
          'fill-extrusion-color':
            base === 'satelit'
              ? '#ece5d9'
              : resolvedTheme === 'dark'
                ? '#45413b'
                : '#dcd4c8',
          'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 6],
          'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
          'fill-extrusion-opacity': 0.92,
        },
      },
      before
    )
    return () => {
      if (map.style && map.getLayer('jk-buildings'))
        map.removeLayer('jk-buildings')
    }
  }, [map, isLoaded, base, resolvedTheme])
  return null
}

/** Tinggi kamera di atas tanah saat melihat dari lokasi. */
const EYE = 8
const POV_MAX_PITCH = 110
/** Sudut pandang lebih lebar di permukaan tanah, mirip foto jalan. */
const POV_FOV = 52

/**
 * Kamera di atas lokasi, menghadap puncak; pitch > 90 berarti mendongak.
 * Puncak diletakkan di sepertiga atas layar supaya tanah di dekat lokasi ikut terlihat.
 */
function groundPose(site: Site, ground: number): Pose {
  const t = towardSummit(site)
  const up = (Math.atan2((t.rise ?? 0) - EYE, site.km * 1000) * 180) / Math.PI
  return {
    lng: site.lng,
    lat: site.lat,
    alt: ground + EYE,
    bearing: t.deg,
    pitch: Math.min(100, Math.max(84, 90 + up - POV_FOV * 0.3)),
    fov: POV_FOV,
  }
}

/**
 * Pindahkan kamera ke atas lokasi. Ketinggian awal dari data lokasi; setelah tile medan
 * di sekitar lokasi termuat, disesuaikan dengan medan yang benar-benar dirender.
 */
function GroundView({
  site,
  aim,
  onArrive,
}: {
  site: Site | null
  aim: number
  onArrive: (id: string | null) => void
}) {
  const { map, isLoaded } = useMap()
  const prev = useRef<string | null>(null)
  useEffect(() => {
    if (!map || !isLoaded) return
    if (!site) {
      if (!prev.current) return
      prev.current = null
      onArrive(null)
      const overview = poseOf(map, {
        center: CAMERA.center,
        zoom: CAMERA.zoom,
        pitch: CAMERA.pitch,
        bearing: VIEWS[0].bearing,
        elevation: 1500,
        fov: DEFAULT_FOV,
      })
      return flyCamera(map, overview, {
        duration: 2600,
        arc: 0,
        onDone: () => {
          map.setCenterClampedToGround(true)
          map.setMaxPitch(82)
          map.easeTo({ ...CAMERA, bearing: VIEWS[0].bearing, duration: 700 })
        },
      })
    }
    map.setMaxPitch(POV_MAX_PITCH)
    map.setCenterClampedToGround(false)
    const same = prev.current === site.id
    prev.current = site.id
    const known = towardSummit(site).elev ?? 1000
    let stop = flyCamera(
      map,
      groundPose(
        site,
        map.queryTerrainElevation([site.lng, site.lat]) ?? known
      ),
      {
        duration: same ? 1200 : 4500,
        arc: same ? 0 : 1,
        onDone: (completed) => {
          const real = map.queryTerrainElevation([site.lng, site.lat])
          if (
            completed &&
            real != null &&
            Math.abs(real + EYE - poseOf(map).alt) > 4
          ) {
            stop = flyCamera(map, groundPose(site, real), {
              duration: 700,
              arc: 0,
              onDone: () => onArrive(site.id),
            })
          } else onArrive(site.id)
        },
      }
    )
    return () => stop()
  }, [map, isLoaded, site, aim, onArrive])
  return null
}

/**
 * Citra tajam dipaksa tampil di pandangan dari lokasi. Di gaya Satelit layer ini memudar
 * menurut zoom peta, padahal saat kamera mendongak zoom peta rendah (pusat peta jauh di depan).
 */
function HdImagery({ on, base }: { on: boolean; base: Basemap }) {
  const { map, isLoaded } = useMap()
  useEffect(() => {
    if (!map || !isLoaded || !on) return
    const undo: (() => void)[] = []
    const hd = map.getLayer('satellite-hd')
    if (hd) {
      const opacity = map.getPaintProperty('satellite-hd', 'raster-opacity')
      const [minz, maxz] = [hd.minzoom ?? 0, hd.maxzoom ?? 24]
      map.setLayerZoomRange('satellite-hd', 0, 24)
      map.setPaintProperty('satellite-hd', 'raster-opacity', 1)
      undo.push(() => {
        map.setLayerZoomRange('satellite-hd', minz, maxz)
        map.setPaintProperty('satellite-hd', 'raster-opacity', opacity)
      })
    }
    return () => {
      if (!map.style) return
      for (const u of undo) {
        try {
          u()
        } catch {
          // layer sudah hilang karena gaya peta berganti
        }
      }
    }
  }, [map, isLoaded, on, base])
  return null
}

/**
 * Saat kanvas berubah ukuran, MapLibre menghitung ulang kamera dari pusat dan zoom. Di pandangan
 * dari lokasi pusat peta berada jauh di udara, jadi kamera ikut bergeser (bisa masuk ke gunung).
 * Simpan posisi kamera terakhir dan pasang lagi setelah ukuran berubah.
 */
function KeepPoseOnResize({ on }: { on: boolean }) {
  const { map, isLoaded } = useMap()
  useEffect(() => {
    if (!map || !isLoaded || !on) return
    const canvas = map.getCanvas()
    const size = () => `${canvas.clientWidth}x${canvas.clientHeight}`
    let last: { pose: Pose; size: string } | null = null
    const onMove = () => {
      if (last && last.size !== size()) return
      last = { pose: poseOf(map), size: size() }
    }
    const onResize = () => {
      if (!last) return
      const { pose } = last
      last = null
      applyPose(map, pose)
      last = { pose: poseOf(map), size: size() }
    }
    map.on('move', onMove)
    map.on('resize', onResize)
    return () => {
      map.off('move', onMove)
      map.off('resize', onResize)
    }
  }, [map, isLoaded, on])
  return null
}

type DetailState = 'off' | 'loading' | 'on' | 'error'

/**
 * Pohon, semak, rumput, dan batu dari model 3D di sekitar lokasi. Model mulai diunduh
 * saat kamera berangkat; layer dipasang setelah kamera tiba dan tile di sekitar termuat.
 */
function Details({
  site,
  ready,
  onState,
}: {
  site: Site | null
  ready: boolean
  onState: (s: DetailState) => void
}) {
  const { map, isLoaded } = useMap()
  useEffect(() => {
    if (!site) return
    import('./details-layer').then((m) => m.preloadDetails()).catch(() => {})
  }, [site])
  useEffect(() => {
    if (!map || !isLoaded || !site || !ready) return
    let off = false
    onState('loading')
    const build = async () => {
      const { createDetailsLayer } = await import('./details-layer')
      const { layer } = await createDetailsLayer(
        map,
        site,
        towardSummit(site).deg
      )
      if (off || map.getLayer(layer.id)) return
      const before = map.getStyle().layers?.find((l) => l.type === 'symbol')?.id
      map.addLayer(layer, before)
      onState('on')
    }
    const go = () => {
      build().catch(() => {
        if (!off) onState('error')
      })
    }
    if (map.loaded()) go()
    else map.once('idle', go)
    return () => {
      off = true
      map.off('idle', go)
      if (map.style && map.getLayer('jk-details')) map.removeLayer('jk-details')
      onState('off')
    }
  }, [map, isLoaded, site, ready, onState])
  return null
}

function FlyTo({ bearing }: { bearing: { v: number; n: number } | null }) {
  const { map } = useMap()
  useEffect(() => {
    if (!map || !bearing) return
    map.easeTo({ ...CAMERA, bearing: bearing.v, duration: 1600 })
  }, [map, bearing])
  return null
}

export function Medan3DPage() {
  const { resolvedTheme } = useTheme()
  const mode = useJangkau((s) => s.mode)
  const sites = useJangkau((s) => s.sites)
  const c = countSites(sites)
  const [base, setBase] = useState<Basemap>('satelit')
  const [orbit, setOrbit] = useState(() => !reduceMotion())
  const [view, setView] = useState<{ v: number; n: number } | null>(null)
  const stopOrbit = () => setOrbit(false)
  const { lokasi } = useSearch({ from: '/_app/3d' })
  const navigate = useNavigate()
  const site = useJangkau((s) => s.sites.find((x) => x.id === lokasi)) ?? null
  const openStreet = useJangkau((s) => s.openStreet)
  const [aim, setAim] = useState(0)
  const [arrived, setArrived] = useState<string | null>(null)
  const [detail, setDetail] = useState<DetailState>('off')
  const exit = () => navigate({ to: '/3d', search: {} })

  return (
    <div
      data-layout='fixed'
      className='relative h-svh md:h-full md:overflow-hidden md:rounded-xl'
    >
      <Map
        className='absolute inset-0'
        theme={resolvedTheme}
        styles={stylesFor(base)}
        center={CAMERA.center}
        zoom={CAMERA.zoom}
        pitch={CAMERA.pitch}
        bearing={VIEWS[0].bearing}
        maxPitch={82}
        minZoom={10}
        maxZoom={16}
      >
        <CollapsedAttribution />
        <Relief
          base={base}
          threeD
          exaggeration={site ? 1 : 1.4}
          daySky={!!site}
        />
        <Buildings base={base} />
        <ZoneLayers stale={mode === 'stale'} base={base} soft={!!site} />
        <FlowingChannels />
        <ZoneLabels />
        <Crater />
        <FieldLayers />
        <SiteMarkers />
        <SelectedPopup />
        <Orbit on={orbit && !site} onStop={stopOrbit} />
        <FlyTo bearing={view} />
        <GroundView site={site} aim={aim} onArrive={setArrived} />
        <Details
          site={site}
          ready={!!site && arrived === site.id}
          onState={setDetail}
        />
        <HdImagery on={!!site} base={base} />
        <KeepPoseOnResize on={!!site} />
        <MapControls
          position='bottom-right'
          className='bottom-16'
          showCompass
        />
      </Map>

      <div className='pointer-events-none absolute inset-x-3 top-3 flex flex-wrap items-start justify-between gap-2'>
        <div className='pointer-events-auto flex min-w-0 items-center gap-2'>
          <SidebarTrigger
            variant='outline'
            className='bg-background/85 backdrop-blur md:hidden'
          />
          <div className='rounded-2xl border bg-background/85 px-4 py-3 shadow-sm backdrop-blur'>
            <div className='flex items-center gap-2'>
              <CraterMark className='size-4' />
              <h1 className='text-base font-bold tracking-tight'>
                {VOLCANO.name}
              </h1>
              <LevelBadge level={VOLCANO.level} />
            </div>
            <div className='mt-1.5 flex items-center gap-3 text-xs text-muted-foreground'>
              <span className='inline-flex items-center gap-1.5'>
                <StatusDot status='received' className='size-2' />
                <span className='font-semibold text-foreground tnum'>
                  {c.received}/{c.total}
                </span>
                menerima
              </span>
              {c.silent > 0 && (
                <span className='inline-flex items-center gap-1.5'>
                  <StatusDot status='silent' className='size-2' />
                  <span className='font-semibold text-foreground tnum'>
                    {c.silent}
                  </span>{' '}
                  diam
                </span>
              )}
              {c.unsent > 0 && (
                <span className='inline-flex items-center gap-1.5'>
                  <StatusDot status='unsent' className='size-2' />
                  <span className='font-semibold text-foreground tnum'>
                    {c.unsent}
                  </span>{' '}
                  baru
                </span>
              )}
            </div>
          </div>
        </div>
        <div className='pointer-events-auto ms-auto flex flex-wrap items-center justify-end gap-1.5'>
          <BasemapSwitcher base={base} onBase={setBase} />
          <FieldToggle />
          <ProtoChip />
          <div className='hidden basis-full justify-end md:flex'>
            <FieldLegend />
          </div>
        </div>
      </div>

      <div className='pointer-events-none absolute inset-x-3 bottom-3 flex flex-col items-start gap-2 pe-12 md:flex-row md:items-end md:justify-between md:pe-0'>
        {site ? (
          <GroundPanel
            site={site}
            detail={detail}
            onExit={exit}
            onAim={() => setAim((n) => n + 1)}
            onStreet={() => openStreet(site.id)}
          />
        ) : (
          <div className='pointer-events-auto flex items-center gap-1.5'>
            <button
              type='button'
              onClick={() => setOrbit((o) => !o)}
              aria-pressed={orbit}
              aria-label={
                orbit ? 'Hentikan putaran' : 'Putar mengelilingi puncak'
              }
              className='grid size-8 place-items-center rounded-full border bg-background/85 shadow-sm backdrop-blur transition-colors hover:bg-accent'
            >
              {orbit ? (
                <Pause className='size-3.5' />
              ) : (
                <Play className='size-3.5' />
              )}
            </button>
            <div className='flex items-center rounded-full border bg-background/85 p-0.5 shadow-sm backdrop-blur'>
              {VIEWS.map((v) => (
                <button
                  key={v.label}
                  type='button'
                  onClick={() => {
                    setOrbit(false)
                    setView((p) => ({ v: v.bearing, n: (p?.n ?? 0) + 1 }))
                  }}
                  className={cn(
                    'h-7 rounded-full px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground'
                  )}
                >
                  {v.label}
                </button>
              ))}
            </div>
          </div>
        )}
        <Attribution className='pointer-events-auto max-w-xl rounded-xl border bg-background/85 px-3 py-2 shadow-sm backdrop-blur md:me-14' />
      </div>
      <PhoneDialog />
      <StreetViewDialog />
    </div>
  )
}

const DETAIL_NOTE: Record<DetailState, string> = {
  off: '',
  loading: ' Memuat pohon dan batu…',
  on: ' Pohon dan batu hanya ilustrasi.',
  error: ' Model pohon dan batu gagal dimuat.',
}

function GroundPanel({
  site,
  detail,
  onExit,
  onAim,
  onStreet,
}: {
  site: Site
  detail: DetailState
  onExit: () => void
  onAim: () => void
  onStreet: () => void
}) {
  const t = towardSummit(site)
  const pano = panoFor(site.id)
  return (
    <div className='pointer-events-auto w-full max-w-sm rounded-2xl border bg-background/90 p-3 shadow-sm backdrop-blur'>
      <div className='flex items-start gap-2.5'>
        <button
          type='button'
          onClick={onExit}
          aria-label='Kembali ke tampilan gunung'
          className='grid size-8 shrink-0 place-items-center rounded-full border transition-colors hover:bg-accent'
        >
          <ArrowLeft className='size-4' />
        </button>
        <div className='min-w-0'>
          <div className='flex items-center gap-2'>
            <StatusDot status={site.status} className='size-2' />
            <span className='truncate text-sm font-semibold'>{site.name}</span>
          </div>
          <p className='mt-0.5 text-xs text-muted-foreground'>
            Puncak{' '}
            <span className='font-semibold text-foreground tnum'>
              {fmtKm(site.km)} km
            </span>{' '}
            ke {t.arah}
            {t.rise != null && t.rise > 0 && (
              <>
                ,{' '}
                <span className='font-semibold text-foreground tnum'>
                  {fmtNum(t.rise)} m
                </span>{' '}
                lebih tinggi
              </>
            )}
          </p>
        </div>
      </div>
      <div className='mt-2.5 flex gap-1.5'>
        <Button
          size='sm'
          variant='secondary'
          className='h-8 flex-1'
          onClick={onAim}
        >
          <Mountain /> Hadap puncak
        </Button>
        {pano && (
          <Button
            size='sm'
            variant='secondary'
            className='h-8 flex-1'
            onClick={onStreet}
          >
            <Camera /> Foto jalan
          </Button>
        )}
      </div>
      <p className='mt-2 text-[11px] text-muted-foreground' aria-live='polite'>
        Medan dari data elevasi, dilihat ±{EYE} m di atas lokasi.
        {DETAIL_NOTE[detail]}
      </p>
    </div>
  )
}
