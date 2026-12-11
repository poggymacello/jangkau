/**
 * Bagian bersama halaman HP pendaki (daftar dan tiket): bingkai HP dan peta 2D jalur.
 * Peta memakai gaya daring saat ada sinyal dan ekstrak PMTiles lokal saat tanpa sinyal.
 */
import { useEffect, useMemo, useState } from 'react'
import type { StyleSpecification } from 'maplibre-gl'
import { Logo } from '@/assets/logo'
import { cn } from '@/lib/utils'
import { useTheme } from '@/context/theme-provider'
import { Map, MapGeoJSON, MapMarker, MarkerContent } from '@/components/ui/map'
import { LevelBadge } from '../components/status'
import {
  CollapsedAttribution,
  Crater,
  ZoneLayers,
} from '../components/zone-map'
import { boundsAround, VOLCANO } from '../data'
import { stylesFor } from '../map-style'
import { offlineStyle, registerPmtiles } from '../offline/map-offline'
import { POST_NAME, WAYPOINTS } from './data'
import { TRAIL_COLOR } from './meta'
import type { Trail } from './schema'

export function PhoneFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className='flex min-h-svh justify-center bg-muted/60 sm:items-start sm:py-8 dark:bg-black/40'>
      <main className='flex min-h-svh w-full max-w-[420px] flex-col overflow-hidden bg-background sm:min-h-0 sm:rounded-[2rem] sm:border sm:shadow-2xl'>
        {children}
      </main>
    </div>
  )
}

export function PhoneTop({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        'pointer-events-none absolute inset-x-0 top-0 z-10 flex items-center justify-between p-4',
        className
      )}
    >
      <span className='inline-flex items-center gap-1.5 rounded-full bg-background/90 py-1 ps-1 pe-3 text-xs font-bold shadow-sm backdrop-blur'>
        <Logo className='size-5' /> Jangkau
      </span>
      <LevelBadge level={VOLCANO.level} className='shadow-sm' />
    </div>
  )
}

/** Gaya peta untuk HP: daring bila ada sinyal, PMTiles lokal bila tidak. */
function useHpStyle(online: boolean) {
  const [local, setLocal] = useState<StyleSpecification | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (online || local) return
    let live = true
    Promise.all([registerPmtiles(), offlineStyle()])
      .then(([, s]) => live && setLocal(s))
      .catch(() => live && setFailed(true))
    return () => {
      live = false
    }
  }, [online, local])
  if (online) return { styles: stylesFor('peta'), ready: true, failed: false }
  return {
    styles: local ? { light: local, dark: local } : undefined,
    ready: !!local,
    failed,
  }
}

export function TrailMap({
  trail,
  me,
  online,
  className,
}: {
  trail: Trail
  me?: { lng: number; lat: number; simulated?: boolean } | null
  online: boolean
  className?: string
}) {
  const { resolvedTheme } = useTheme()
  const { styles, ready, failed } = useHpStyle(online)
  const line = trail.geometry.coordinates as [number, number][]
  const bounds = useMemo(
    () => boundsAround([...line, VOLCANO.center], 0.15),
    [line]
  )
  const stops = WAYPOINTS.filter((w) => w.trail === trail.id)
  const data = useMemo(
    (): GeoJSON.Feature => ({
      type: 'Feature',
      geometry: trail.geometry,
      properties: {},
    }),
    [trail]
  )

  if (!ready)
    return (
      <div
        className={cn(
          'grid place-items-center bg-muted text-xs text-muted-foreground',
          className
        )}
      >
        {failed ? 'Peta offline belum tersimpan di HP ini.' : 'Memuat peta…'}
      </div>
    )
  return (
    <Map
      key={online ? 'daring' : 'lokal'}
      className={className}
      theme={resolvedTheme}
      styles={styles}
      bounds={bounds}
      fitBoundsOptions={{
        padding: { top: 64, bottom: 40, left: 24, right: 24 },
      }}
      maxZoom={16}
      minZoom={10}
      dragRotate={false}
      pitchWithRotate={false}
    >
      <CollapsedAttribution />
      <ZoneLayers />
      <MapGeoJSON
        id='jalur-hp'
        data={data}
        fillPaint={false}
        linePaint={{ 'line-color': TRAIL_COLOR, 'line-width': 3 }}
      />
      <Crater label={false} />
      <MapMarker
        longitude={VOLCANO.center[0] + 0.007}
        latitude={VOLCANO.center[1] - 0.001}
        anchor='left'
      >
        <MarkerContent className='cursor-default'>
          <span className='rounded-full border border-level-3/40 bg-background/90 px-2 py-0.5 text-[10px] font-medium whitespace-nowrap shadow-sm'>
            zona turunan dari teks rekomendasi
          </span>
        </MarkerContent>
      </MapMarker>
      {stops.map((w) => (
        <MapMarker
          key={w.id}
          longitude={w.at[0]}
          latitude={w.at[1]}
          anchor='left'
        >
          <MarkerContent className='cursor-default'>
            <span className='flex items-center gap-1'>
              <span
                className={cn(
                  'size-2.5 rounded-sm border-2 border-white shadow',
                  w.kind === 'basecamp' ? 'bg-foreground' : 'bg-[#0f766e]'
                )}
              />
              <span className='rounded bg-background/85 px-1 text-[10px] font-semibold whitespace-nowrap'>
                {w.kind === 'basecamp'
                  ? `${POST_NAME[trail.id]} (pos)`
                  : w.name}
              </span>
            </span>
          </MarkerContent>
        </MapMarker>
      ))}
      {me && (
        <MapMarker longitude={me.lng} latitude={me.lat}>
          <MarkerContent className='cursor-default'>
            <span className='relative grid size-7 place-items-center'>
              <span className='absolute inset-1 animate-jk-ping rounded-full bg-primary' />
              <span className='relative size-3.5 rounded-full bg-primary shadow-[0_0_0_3px_var(--background)]' />
            </span>
            <span className='absolute top-full left-1/2 -translate-x-1/2 rounded-full bg-primary px-2 py-0.5 text-[10px] font-bold whitespace-nowrap text-primary-foreground'>
              {me.simulated ? 'Anda (simulasi)' : 'Anda'}
            </span>
          </MarkerContent>
        </MapMarker>
      )}
    </Map>
  )
}
