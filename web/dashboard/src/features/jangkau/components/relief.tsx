import { useEffect, useRef } from 'react'
import mlcontour from 'maplibre-contour'
import { useMap } from '@/components/ui/map'
import { type Basemap, DEM_ATTRIBUTION, DEM_URL, skyFor } from '../map-style'

type MapLib = Parameters<InstanceType<typeof mlcontour.DemSource>['setupMaplibre']>[0]

let dem: InstanceType<typeof mlcontour.DemSource> | null = null
/** Garis kontur dibuat di browser dari tile elevasi yang sama. */
function contourTiles(lib: MapLib) {
  if (!dem) {
    dem = new mlcontour.DemSource({ url: DEM_URL, encoding: 'terrarium', maxzoom: 13, worker: true })
    dem.setupMaplibre(lib)
  }
  return dem.contourProtocolUrl({
    thresholds: { 10: [200, 1000], 11: [100, 500], 12: [50, 250], 13: [25, 100], 14: [25, 100] },
    elevationKey: 'ele',
    levelKey: 'level',
    contourLayer: 'contours',
    overzoom: 1,
  })
}

const LAYERS = ['jk-contour-label', 'jk-contour', 'jk-hillshade']
const SOURCES = ['jk-contours', 'jk-dem']

/** Bayangan relief di semua gaya, garis kontur di gaya Kontur, dan medan 3D bila diminta. */
export function Relief({
  base,
  threeD = false,
  exaggeration = 1.5,
  daySky = false,
}: {
  base: Basemap
  threeD?: boolean
  exaggeration?: number
  /** Langit siang terang, untuk pandangan dari permukaan tanah. */
  daySky?: boolean
}) {
  const { map, mapLib, isLoaded, resolvedTheme } = useMap()
  const dark = resolvedTheme === 'dark'

  useEffect(() => {
    if (!map || !mapLib || !isLoaded) return
    const before = map.getStyle().layers?.find((l) => l.type === 'symbol')?.id
    const sat = base === 'satelit'
    const topo = base === 'topo'

    map.addSource('jk-dem', {
      type: 'raster-dem',
      tiles: [DEM_URL],
      encoding: 'terrarium',
      tileSize: 256,
      maxzoom: 15,
      attribution: DEM_ATTRIBUTION,
    })
    map.addLayer(
      {
        id: 'jk-hillshade',
        type: 'hillshade',
        source: 'jk-dem',
        paint: {
          'hillshade-exaggeration': sat ? 0.25 : topo ? 0.55 : 0.35,
          'hillshade-shadow-color': dark || sat ? '#000000' : '#5b4e42',
          'hillshade-highlight-color': dark ? '#3a3631' : '#ffffff',
          'hillshade-accent-color': dark ? '#000000' : '#6f6257',
          'hillshade-illumination-direction': 315,
        },
      },
      before
    )

    if (topo) {
      map.addSource('jk-contours', {
        type: 'vector',
        tiles: [contourTiles(mapLib as unknown as MapLib)],
        maxzoom: 15,
      })
      const line = dark ? '#c9b8a6' : '#8a5a2b'
      map.addLayer(
        {
          id: 'jk-contour',
          type: 'line',
          source: 'jk-contours',
          'source-layer': 'contours',
          paint: {
            'line-color': line,
            'line-opacity': ['match', ['get', 'level'], 1, 0.55, 0.25],
            'line-width': ['match', ['get', 'level'], 1, 1, 0.5],
          },
        },
        before
      )
      map.addLayer(
        {
          id: 'jk-contour-label',
          type: 'symbol',
          source: 'jk-contours',
          'source-layer': 'contours',
          filter: ['>', ['get', 'level'], 0],
          layout: {
            'symbol-placement': 'line',
            'text-size': 10,
            'text-field': ['concat', ['number-format', ['get', 'ele'], {}], ' m'],
            'text-font': ['Noto Sans Regular'],
          },
          paint: {
            'text-color': line,
            'text-halo-color': dark ? '#1b1a18' : '#fbfaf8',
            'text-halo-width': 1.2,
          },
        },
        before
      )
    }

    return () => {
      if (!map.style) return
      for (const id of LAYERS) if (map.getLayer(id)) map.removeLayer(id)
      for (const id of SOURCES) if (map.getSource(id)) map.removeSource(id)
    }
  }, [map, mapLib, isLoaded, base, dark])

  // Nilai terbaru dibaca lewat ref supaya ganti tinggi medan tidak memuat ulang tile.
  const exRef = useRef(exaggeration)
  useEffect(() => {
    exRef.current = exaggeration
  }, [exaggeration])

  useEffect(() => {
    if (!map || !isLoaded) return
    if (!threeD) {
      map.setTerrain(null)
      return
    }
    map.addSource('jk-terrain', {
      type: 'raster-dem',
      tiles: [DEM_URL],
      encoding: 'terrarium',
      tileSize: 256,
      maxzoom: 15,
    })
    map.setTerrain({ source: 'jk-terrain', exaggeration: exRef.current })
    return () => {
      if (!map.style) return
      map.setTerrain(null)
      if (map.getSource('jk-terrain')) map.removeSource('jk-terrain')
    }
  }, [map, isLoaded, threeD, dark, base])

  useEffect(() => {
    if (!map || !isLoaded || !threeD || !map.getSource('jk-terrain')) return
    map.setTerrain({ source: 'jk-terrain', exaggeration })
  }, [map, isLoaded, threeD, exaggeration])

  useEffect(() => {
    if (!map || !isLoaded || !threeD) return
    map.setSky(skyFor(!daySky && (dark || base === 'satelit')))
  }, [map, isLoaded, threeD, daySky, dark, base])

  return null
}
