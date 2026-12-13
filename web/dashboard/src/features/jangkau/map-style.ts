import type { SkySpecification, StyleSpecification } from 'maplibre-gl'
import { MODE_API } from './api/sumber'

export type Basemap = 'peta' | 'topo' | 'satelit'

export const BASEMAPS: { id: Basemap; label: string }[] = [
  { id: 'peta', label: 'Peta' },
  { id: 'topo', label: 'Kontur' },
  { id: 'satelit', label: 'Satelit' },
]

/**
 * Tile elevasi dan citra. Di mode api keduanya lewat proksi backend (/api/ubin, cache di server):
 * dari Indonesia, AWS (Amerika) dan EOX (Eropa) butuh 1-5 detik per tile, padahal peta 3D butuh
 * ratusan tile. Demo simulasi (tanpa backend) tetap mengambil langsung dari sumbernya.
 * URL dibuat absolut karena maplibre-contour mengambil tile dari web worker.
 */
const PROKSI = MODE_API && typeof location !== 'undefined' ? `${location.origin}/api/ubin` : null

/** Elevasi global, format terrarium, tanpa API key (AWS Open Data). */
export const DEM_URL = PROKSI
  ? `${PROKSI}/dem/{z}/{x}/{y}.png`
  : 'https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{z}/{x}/{y}.png'

/** Citra Sentinel-2 cloudless edisi 2016 (EOX), berlisensi terbuka CC BY 4.0. */
export const CITRA_URL = PROKSI
  ? `${PROKSI}/citra/{z}/{y}/{x}.jpg`
  : 'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/GoogleMapsCompatible/{z}/{y}/{x}.jpg'
export const DEM_ATTRIBUTION =
  '<a href="https://registry.opendata.aws/terrain-tiles/" target="_blank" rel="noreferrer">Elevasi: Terrain Tiles</a>'

const OFM = 'https://tiles.openfreemap.org'

const SATELLITE: StyleSpecification = {
  version: 8,
  glyphs: `${OFM}/fonts/{fontstack}/{range}.pbf`,
  sources: {
    sat: {
      type: 'raster',
      tiles: [
        // Edisi 2016 berlisensi terbuka CC BY 4.0 (edisi 2018 ke atas CC BY-NC-SA, tidak dipakai).
        CITRA_URL,
      ],
      tileSize: 256,
      maxzoom: 14,
      attribution:
        '<a href="https://s2maps.eu" target="_blank" rel="noreferrer">Sentinel-2 cloudless 2016</a> oleh EOX IT Services GmbH, CC BY 4.0 (berisi data Copernicus Sentinel 2016 yang diolah)',
    },
    openmaptiles: {
      type: 'vector',
      url: `${OFM}/planet`,
      attribution:
        '<a href="https://openfreemap.org" target="_blank" rel="noreferrer">OpenFreeMap</a> © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>',
    },
  },
  layers: [
    { id: 'background', type: 'background', paint: { 'background-color': '#22231f' } },
    {
      id: 'satellite',
      type: 'raster',
      source: 'sat',
      paint: { 'raster-saturation': -0.2, 'raster-contrast': 0.08 },
    },
    {
      id: 'roads',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary', 'secondary', 'tertiary']]],
      paint: {
        'line-color': '#ffffff',
        'line-opacity': 0.3,
        'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.4, 15, 1.6],
      },
    },
    {
      id: 'place-label',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'place',
      filter: ['in', ['get', 'class'], ['literal', ['city', 'town', 'village', 'suburb']]],
      layout: {
        'text-field': ['coalesce', ['get', 'name:id'], ['get', 'name']],
        'text-font': ['Noto Sans Regular'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 10, 11, 14, 13],
      },
      paint: { 'text-color': '#ffffff', 'text-halo-color': 'rgba(0,0,0,0.65)', 'text-halo-width': 1.4 },
    },
  ],
}

const VECTOR = { light: `${OFM}/styles/positron`, dark: `${OFM}/styles/dark` }
const SAT = { light: SATELLITE, dark: SATELLITE }

/** Peta dan Kontur memakai gaya dasar yang sama; kontur ditambah sebagai layer. */
export function stylesFor(base: Basemap) {
  return base === 'satelit' ? SAT : VECTOR
}

export function skyFor(dark: boolean): SkySpecification {
  return dark
    ? {
        'sky-color': '#0f1418',
        'horizon-color': '#2b2a28',
        'fog-color': '#1d1c1a',
        'sky-horizon-blend': 0.6,
        'horizon-fog-blend': 0.7,
        'fog-ground-blend': 0.65,
        'atmosphere-blend': 0.4,
      }
    : {
        'sky-color': '#bcd7ec',
        'horizon-color': '#f3ece2',
        'fog-color': '#f3ece2',
        'sky-horizon-blend': 0.6,
        'horizon-fog-blend': 0.7,
        'fog-ground-blend': 0.65,
        'atmosphere-blend': 0.5,
      }
}
