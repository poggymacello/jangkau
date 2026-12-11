/**
 * Lapisan peta "Pendaki & perangkat": garis jalur, posisi rombongan (dikelompokkan,
 * warna menurut umur data), node LoRa dengan status detak, dan perkiraan jangkauan gateway.
 * Dipakai di Peta (/) dan Medan 3D (/3d).
 */
import { useEffect, useMemo, useState } from 'react'
import { RadioTower } from 'lucide-react'
import type { GeoJSONSource, MapLayerMouseEvent } from 'maplibre-gl'
import { cn } from '@/lib/utils'
import {
  MapMarker,
  MapPopup,
  MarkerContent,
  MarkerTooltip,
  useMap,
} from '@/components/ui/map'
import { INITIAL_SITES } from '../data'
import { COVERAGE_KM, TRAILS } from './data'
import { AGE_COLOR, HB_COLOR, HB_LABEL, TRAIL_COLOR } from './meta'
import { ageOf, heartbeatState, lastPosition, useLapangan } from './store'
import { fmtAgo } from './time'

const SRC = { trails: 'jk-trails', hikers: 'jk-hikers', cover: 'jk-cover' }
const LAYERS = [
  'jk-cover-fill',
  'jk-cover-line',
  'jk-trail-case',
  'jk-trail',
  'jk-hk-cluster',
  'jk-hk-count',
  'jk-hk-ring',
  'jk-hk-point',
]

function circle(
  [lng, lat]: [number, number],
  km: number,
  steps = 72
): [number, number][] {
  const dLat = km / 110.574
  const dLng = km / (111.32 * Math.cos((lat * Math.PI) / 180))
  return Array.from({ length: steps + 1 }, (_, i) => {
    const a = (i / steps) * 2 * Math.PI
    return [lng + dLng * Math.sin(a), lat + dLat * Math.cos(a)]
  })
}

type Hover = {
  lng: number
  lat: number
  name: string
  size: number
  ago: string
  src: string
  tracker?: string
}

export function FieldLayers() {
  const on = useLapangan((s) => s.layer)
  return on ? <FieldLayersOn /> : null
}

function FieldLayersOn() {
  const { map, isLoaded } = useMap()
  const tickets = useLapangan((s) => s.tickets)
  const positions = useLapangan((s) => s.positions)
  const nodes = useLapangan((s) => s.nodes)
  const tick = useLapangan((s) => s.tick)
  const [hover, setHover] = useState<Hover | null>(null)

  const gateways = useMemo(
    () => nodes.filter((n) => n.kind === 'gateway' && n.at),
    [nodes]
  )
  const fixed = useMemo(
    () => nodes.filter((n) => n.kind !== 'tracker' && n.at),
    [nodes]
  )

  const hikers = useMemo((): GeoJSON.FeatureCollection => {
    void tick
    const features: GeoJSON.Feature[] = []
    for (const t of tickets) {
      if (t.checkedOutAt || !t.locationConsent) continue
      const p = lastPosition(positions, t.id)
      if (!p) continue
      const tracker = t.trackerId
        ? nodes.find((n) => n.id === t.trackerId)
        : undefined
      features.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [p.lon, p.lat] },
        properties: {
          age: ageOf(p.recordedAt),
          ring: tracker ? heartbeatState(tracker) : 'none',
          name: t.leaderName,
          size: t.groupSize,
          ago: fmtAgo(p.recordedAt),
          src: p.source === 'lora' ? 'pelacak LoRa' : 'HP',
          tracker: tracker?.label,
        },
      })
    }
    return { type: 'FeatureCollection', features }
  }, [tickets, positions, nodes, tick])

  const trails = useMemo(
    (): GeoJSON.FeatureCollection => ({
      type: 'FeatureCollection',
      features: TRAILS.map((t) => ({
        type: 'Feature',
        geometry: t.geometry,
        properties: { name: t.name },
      })),
    }),
    []
  )
  const cover = useMemo(
    (): GeoJSON.FeatureCollection => ({
      type: 'FeatureCollection',
      features: gateways.map((g) => ({
        type: 'Feature',
        geometry: {
          type: 'Polygon',
          coordinates: [circle(g.at!, COVERAGE_KM)],
        },
        properties: { id: g.id },
      })),
    }),
    [gateways]
  )

  // Tambah sumber dan layer. Ditambah ulang tiap gaya peta berganti (isLoaded berubah).
  useEffect(() => {
    if (!isLoaded || !map) return
    map.addSource(SRC.cover, { type: 'geojson', data: cover })
    map.addSource(SRC.trails, { type: 'geojson', data: trails })
    map.addSource(SRC.hikers, {
      type: 'geojson',
      data: hikers,
      cluster: true,
      clusterRadius: 36,
      clusterMaxZoom: 15,
      clusterProperties: {
        stale: ['+', ['case', ['==', ['get', 'age'], 'stale'], 1, 0]],
        aging: ['+', ['case', ['==', ['get', 'age'], 'aging'], 1, 0]],
      },
    })
    map.addLayer({
      id: 'jk-cover-fill',
      type: 'fill',
      source: SRC.cover,
      paint: { 'fill-color': '#64748b', 'fill-opacity': 0.04 },
    })
    map.addLayer({
      id: 'jk-cover-line',
      type: 'line',
      source: SRC.cover,
      paint: {
        'line-color': '#64748b',
        'line-width': 1.25,
        'line-dasharray': [3, 3],
        'line-opacity': 0.8,
      },
    })
    map.addLayer({
      id: 'jk-trail-case',
      type: 'line',
      source: SRC.trails,
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': '#ffffff', 'line-width': 5, 'line-opacity': 0.85 },
    })
    map.addLayer({
      id: 'jk-trail',
      type: 'line',
      source: SRC.trails,
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': TRAIL_COLOR, 'line-width': 2.5 },
    })
    const ageColor = [
      'match',
      ['get', 'age'],
      'stale',
      AGE_COLOR.stale,
      'aging',
      AGE_COLOR.aging,
      AGE_COLOR.fresh,
    ] as unknown as string
    map.addLayer({
      id: 'jk-hk-cluster',
      type: 'circle',
      source: SRC.hikers,
      filter: ['has', 'point_count'],
      paint: {
        'circle-radius': 13,
        'circle-color': [
          'case',
          ['>', ['get', 'stale'], 0],
          AGE_COLOR.stale,
          ['>', ['get', 'aging'], 0],
          AGE_COLOR.aging,
          AGE_COLOR.fresh,
        ],
        'circle-stroke-color': '#ffffff',
        'circle-stroke-width': 2,
      },
    })
    map.addLayer({
      id: 'jk-hk-count',
      type: 'symbol',
      source: SRC.hikers,
      filter: ['has', 'point_count'],
      layout: {
        'text-field': ['get', 'point_count_abbreviated'],
        'text-font': ['Noto Sans Bold'],
        'text-size': 12,
        'text-allow-overlap': true,
      },
      paint: { 'text-color': '#ffffff' },
    })
    map.addLayer({
      id: 'jk-hk-ring',
      type: 'circle',
      source: SRC.hikers,
      filter: [
        'all',
        ['!', ['has', 'point_count']],
        ['!=', ['get', 'ring'], 'none'],
      ],
      paint: {
        'circle-radius': 11,
        'circle-opacity': 0,
        'circle-stroke-width': 2,
        'circle-stroke-color': [
          'match',
          ['get', 'ring'],
          'offline',
          HB_COLOR.offline,
          'late',
          HB_COLOR.late,
          HB_COLOR.online,
        ],
      },
    })
    map.addLayer({
      id: 'jk-hk-point',
      type: 'circle',
      source: SRC.hikers,
      filter: ['!', ['has', 'point_count']],
      paint: {
        'circle-radius': 7,
        'circle-color': ageColor,
        'circle-stroke-color': '#ffffff',
        'circle-stroke-width': 2,
      },
    })

    const enter = (e: MapLayerMouseEvent) => {
      map.getCanvas().style.cursor = 'pointer'
      const f = e.features?.[0]
      if (!f || f.geometry.type !== 'Point') return
      const [lng, lat] = f.geometry.coordinates as [number, number]
      const p = f.properties as Omit<Hover, 'lng' | 'lat'>
      setHover({ lng, lat, ...p })
    }
    const leave = () => {
      map.getCanvas().style.cursor = ''
      setHover(null)
    }
    const zoomCluster = async (e: MapLayerMouseEvent) => {
      const f = e.features?.[0]
      if (!f || f.geometry.type !== 'Point') return
      const src = map.getSource(SRC.hikers) as GeoJSONSource
      const z = await src.getClusterExpansionZoom(
        f.properties.cluster_id as number
      )
      map.easeTo({
        center: f.geometry.coordinates as [number, number],
        zoom: z + 0.5,
      })
    }
    const pointer = () => (map.getCanvas().style.cursor = 'pointer')
    map.on('mouseenter', 'jk-hk-point', enter)
    map.on('mouseleave', 'jk-hk-point', leave)
    map.on('click', 'jk-hk-cluster', zoomCluster)
    map.on('mouseenter', 'jk-hk-cluster', pointer)
    map.on('mouseleave', 'jk-hk-cluster', leave)
    return () => {
      map.off('mouseenter', 'jk-hk-point', enter)
      map.off('mouseleave', 'jk-hk-point', leave)
      map.off('click', 'jk-hk-cluster', zoomCluster)
      map.off('mouseenter', 'jk-hk-cluster', pointer)
      map.off('mouseleave', 'jk-hk-cluster', leave)
      try {
        for (const l of [...LAYERS].reverse())
          if (map.getLayer(l)) map.removeLayer(l)
        for (const s of Object.values(SRC))
          if (map.getSource(s)) map.removeSource(s)
      } catch {
        // gaya peta sedang dimuat ulang
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoaded, map])

  useEffect(() => {
    if (!isLoaded || !map) return
    ;(map.getSource(SRC.hikers) as GeoJSONSource | undefined)?.setData(hikers)
  }, [isLoaded, map, hikers])

  return (
    <>
      {gateways.map((g) => (
        <MapMarker
          key={`cov-${g.id}`}
          longitude={g.at![0]}
          latitude={g.at![1] + COVERAGE_KM / 110.574}
          anchor='bottom'
        >
          <MarkerContent className='cursor-default'>
            <span className='mb-0.5 inline-flex rounded-full bg-background/85 px-2 py-0.5 text-[10px] font-medium whitespace-nowrap text-muted-foreground shadow-sm backdrop-blur'>
              perkiraan jangkauan LoRa, bukan pengukuran
            </span>
          </MarkerContent>
        </MapMarker>
      ))}
      {fixed.map((n) => {
        const s = heartbeatState(n)
        const site = n.siteId
          ? INITIAL_SITES.find((x) => x.id === n.siteId)?.name
          : undefined
        return (
          <MapMarker
            key={n.id}
            longitude={n.at![0]}
            latitude={n.at![1]}
            anchor={n.kind === 'gateway' ? 'center' : 'top-left'}
          >
            <MarkerContent className='cursor-default'>
              <span
                aria-label={`${n.label}, ${HB_LABEL[s]}`}
                className={cn(
                  'grid size-5 place-items-center rounded-md border-2 border-white text-white shadow-sm',
                  n.kind === 'site_node' && 'ms-2 mt-2 size-4 rounded-[5px]'
                )}
                style={{ background: HB_COLOR[s] }}
              >
                <RadioTower
                  className={n.kind === 'gateway' ? 'size-3' : 'size-2.5'}
                />
              </span>
            </MarkerContent>
            <MarkerTooltip className='text-xs'>
              <div className='font-semibold'>{n.label}</div>
              <div className='text-muted-foreground'>
                {n.kind === 'gateway'
                  ? 'Gateway'
                  : `Node lokasi${site ? `, ${site}` : ''}`}{' '}
                · {HB_LABEL[s]} · detak {fmtAgo(n.lastHeartbeatAt)}
              </div>
            </MarkerTooltip>
          </MapMarker>
        )
      })}
      {hover && (
        <MapPopup
          longitude={hover.lng}
          latitude={hover.lat}
          offset={14}
          closeOnClick={false}
          className='text-xs'
        >
          <div className='font-semibold'>
            Rombongan {hover.name} · {hover.size} orang
          </div>
          <div className='text-muted-foreground'>
            terakhir {hover.ago} · {hover.src}
          </div>
        </MapPopup>
      )}
    </>
  )
}

/** Keterangan warna, tampil bersama tombol lapisan. */
export function FieldLegend({ className }: { className?: string }) {
  const on = useLapangan((s) => s.layer)
  if (!on) return null
  const dot = (c: string) => (
    <span
      className='size-2 rounded-full ring-1 ring-white'
      style={{ background: c }}
    />
  )
  return (
    <div
      className={cn(
        'flex flex-wrap items-center gap-x-2.5 gap-y-1 rounded-full border bg-background/85 px-2.5 py-1 text-[11px] text-muted-foreground shadow-sm backdrop-blur',
        className
      )}
    >
      <span className='inline-flex items-center gap-1'>
        {dot(AGE_COLOR.fresh)} &lt;15 mnt
      </span>
      <span className='inline-flex items-center gap-1'>
        {dot(AGE_COLOR.aging)} 15–30
      </span>
      <span className='inline-flex items-center gap-1'>
        {dot(AGE_COLOR.stale)} &gt;30 mnt
      </span>
      <span className='inline-flex items-center gap-1'>
        <span
          className='size-2.5 rounded-full border-2'
          style={{ borderColor: HB_COLOR.online }}
        />{' '}
        pelacak
      </span>
      <span className='inline-flex items-center gap-1'>
        <span
          className='h-0.5 w-3 rounded'
          style={{ background: TRAIL_COLOR }}
        />{' '}
        jalur
      </span>
    </div>
  )
}
