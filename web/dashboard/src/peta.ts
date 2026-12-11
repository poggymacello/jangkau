// Peta zona: MapLibre GL JS + basemap OpenFreeMap (tanpa kunci API, tanpa Mapbox/Google).
// Yang digambar hanya poligon zona dari backend dan titik kawah. Tidak ada sebaran abu.

import {
  type GeoJSONSource,
  type LngLatBoundsLike,
  Map as PetaGL,
  Marker,
  NavigationControl,
  ScaleControl,
  setWorkerUrl,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
// Worker MapLibre dibundel Vite sebagai modul terpisah (pre-bundle Vite memutus URL bawaannya).
import urlWorker from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';

import { h } from './dom';
import { GARIS_LEVEL, GARIS_NETRAL } from './level';
import type { FiturZona, Gunung } from './types';

setWorkerUrl(urlWorker);

const GAYA = 'https://tiles.openfreemap.org/styles/positron';
const KOSONG: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };

export class PetaZona {
  private map: PetaGL;
  private siap: Promise<void>;
  private penanda: Marker | null = null;
  private batasTerakhir: LngLatBoundsLike | null = null;

  constructor(wadah: HTMLElement) {
    this.map = new PetaGL({
      container: wadah,
      style: GAYA,
      center: [118, -2.5],
      zoom: 4,
      attributionControl: { compact: true },
      cooperativeGestures: false,
      dragRotate: false,
      pitchWithRotate: false,
    });
    this.map.addControl(new NavigationControl({ showCompass: false }), 'top-right');
    this.map.addControl(new ScaleControl({ unit: 'metric' }), 'bottom-right');
    this.siap = new Promise((ok) => {
      this.map.on('load', () => {
        this.map.addSource('zona', { type: 'geojson', data: KOSONG });
        this.map.addLayer({
          id: 'zona-isi',
          type: 'fill',
          source: 'zona',
          paint: { 'fill-color': ['get', 'warna'], 'fill-opacity': 0.1 },
        });
        this.map.addLayer({
          id: 'zona-garis',
          type: 'line',
          source: 'zona',
          paint: { 'line-color': ['get', 'warna'], 'line-width': 2 },
        });
        ok();
      });
    });
  }

  async tampilkan(g: Gunung, zona: FiturZona | null, level: number | null): Promise<void> {
    await this.siap;
    const warna = (level && GARIS_LEVEL[level]) || GARIS_NETRAL;
    const src = this.map.getSource('zona') as GeoJSONSource | undefined;
    const adaGeom = zona && !this.geomKosong(zona.geometry);
    src?.setData(
      adaGeom
        ? { type: 'FeatureCollection', features: [{ type: 'Feature', geometry: zona.geometry, properties: { warna } }] }
        : KOSONG,
    );

    this.penanda?.remove();
    const el = h('div', { class: 'penanda-kawah', 'aria-hidden': 'true' }, h('span', { class: 'titik' }), h('span', { class: 'nama' }, g.nama));
    this.penanda = new Marker({ element: el, anchor: 'left', offset: [-6, 0] })
      .setLngLat([g.lon, g.lat])
      .addTo(this.map);

    const batas = adaGeom ? this.batas(zona.geometry) : null;
    this.batasTerakhir = batas;
    if (batas) this.map.fitBounds(batas, { padding: 48, duration: 0, maxZoom: 13 });
    else this.map.jumpTo({ center: [g.lon, g.lat], zoom: 10.5 });
  }

  ukurUlang(): void {
    this.map.resize();
    // ukuran wadah berubah (mis. panel teks memanjang): pas-kan lagi ke zona
    if (this.batasTerakhir) this.map.fitBounds(this.batasTerakhir, { padding: 48, duration: 0, maxZoom: 13 });
  }

  private geomKosong(g: GeoJSON.Geometry): boolean {
    return g.type === 'GeometryCollection' && g.geometries.length === 0;
  }

  private batas(g: GeoJSON.Geometry): LngLatBoundsLike | null {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    const jalan = (c: unknown): void => {
      if (Array.isArray(c) && typeof c[0] === 'number' && typeof c[1] === 'number') {
        minX = Math.min(minX, c[0]);
        maxX = Math.max(maxX, c[0]);
        minY = Math.min(minY, c[1]);
        maxY = Math.max(maxY, c[1]);
      } else if (Array.isArray(c)) c.forEach(jalan);
    };
    const geoms = g.type === 'GeometryCollection' ? g.geometries : [g];
    for (const x of geoms) if ('coordinates' in x) jalan(x.coordinates);
    return Number.isFinite(minX) ? [[minX, minY], [maxX, maxY]] : null;
  }
}
