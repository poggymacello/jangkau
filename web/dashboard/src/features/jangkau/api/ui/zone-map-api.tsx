/**
 * Peta zona (mode api): komponen peta Ari (Map, relief, penanda lokasi, kartu lokasi) dengan
 * geometri zona dari GET /api/zona/{id}. Tidak ada pemodelan sebaran abu.
 */
import { useMemo } from 'react'
import { useTheme } from '@/context/theme-provider'
import {
  Map,
  MapControls,
  MapGeoJSON,
  MapMarker,
  MarkerContent,
} from '@/components/ui/map'
import { Relief } from '../../components/relief'
import { CraterMark } from '../../components/status'
import {
  CollapsedAttribution,
  FlyToFocus,
  SelectedPopup,
  SiteMarkers,
  TiltCamera,
} from '../../components/zone-map'
import { FieldLayers } from '../../lapangan/field-layers'
import { stylesFor } from '../../map-style'
import { useJangkau } from '../../store'
import { batasGeometri, batasSekitar, zonaKePeta } from '../mappers'
import { gunungAktif, useApi } from '../store'

/** Warna garis zona Ari (zone-map.tsx). */
const ORANGE = '#F08A1C'

function Kawah({ lng, lat, nama }: { lng: number; lat: number; nama: string }) {
  return (
    <MapMarker longitude={lng} latitude={lat}>
      <MarkerContent className='cursor-default'>
        <CraterMark />
        <span className='absolute top-full left-1/2 mt-0.5 -translate-x-1/2 text-xs font-bold whitespace-nowrap [text-shadow:0_0_3px_var(--background),0_0_6px_var(--background)]'>
          {nama}
        </span>
      </MarkerContent>
    </MapMarker>
  )
}

export function ApiOpsMap({ className }: { className?: string }) {
  const { resolvedTheme } = useTheme()
  const base = useJangkau((s) => s.base)
  const threeD = useJangkau((s) => s.threeD)
  const g = useApi(gunungAktif)
  const fitur = useApi((s) => s.zona)
  const zona = useMemo(() => (fitur ? zonaKePeta(fitur) : null), [fitur])
  const wide = typeof window !== 'undefined' && window.innerWidth >= 768
  const panel = wide ? 420 : 0

  const bounds = useMemo(() => {
    if (!g) return batasSekitar(117.5, -2.5, 1400) // seluruh Indonesia sebelum data masuk
    const b = zona && !zona.kosong ? batasGeometri(zona.feature.geometry) : null
    if (!b) return batasSekitar(g.lon, g.lat, 8)
    // sertakan kawah, beri sedikit ruang
    const pad = batasSekitar(g.lon, g.lat, 1)
    return [
      [Math.min(b[0][0], pad[0][0]), Math.min(b[0][1], pad[0][1])],
      [Math.max(b[1][0], pad[1][0]), Math.max(b[1][1], pad[1][1])],
    ] as [[number, number], [number, number]]
  }, [g, zona])

  return (
    <div className={className} style={{ position: 'relative' }}>
      <Map
        // Peta dibuat ulang saat gunung/zona berganti supaya batas awal pas.
        key={`${g?.kode ?? '-'}:${zona?.id ?? '-'}`}
        className='h-full'
        theme={resolvedTheme}
        styles={stylesFor(base)}
        bounds={bounds}
        fitBoundsOptions={{
          padding: wide
            ? { left: panel + 32, right: 64, top: 72, bottom: 72 }
            : 16,
        }}
        maxZoom={16}
        minZoom={3}
        maxPitch={80}
      >
        <CollapsedAttribution />
        <Relief base={base} threeD={threeD} />
        <TiltCamera threeD={threeD} />
        {zona && !zona.kosong && (
          <MapGeoJSON
            id='zona-api'
            data={zona.feature}
            fillPaint={{
              'fill-color': ORANGE,
              'fill-opacity': base === 'satelit' ? 0.2 : 0.12,
            }}
            linePaint={{
              'line-color': ORANGE,
              'line-width': 2,
              'line-dasharray': [3, 2],
            }}
          />
        )}
        {g && <Kawah lng={g.lon} lat={g.lat} nama={g.nama} />}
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
      {zona && (
        <div className='pointer-events-none absolute bottom-16 left-3 z-10 md:bottom-20 md:left-[432px]'>
          <span className='inline-flex max-w-[min(28rem,calc(100vw-2rem))] items-center gap-1.5 rounded-full border border-level-3/40 bg-background/90 px-2.5 py-1 text-[11px] font-medium shadow-sm backdrop-blur'>
            <span className='w-3.5 shrink-0 border-t-2 border-dashed border-level-3' />
            <span className='truncate'>{zona.label}</span>
          </span>
          {zona.kosong && (
            <p className='mt-1.5 max-w-xs rounded-lg bg-background/90 px-2.5 py-1.5 text-[11px] shadow-sm'>
              Bentuk zona tidak dapat digambar dari teks ini. Gunakan teks asli
              sebagai acuan.
            </p>
          )}
        </div>
      )}
    </div>
  )
}
