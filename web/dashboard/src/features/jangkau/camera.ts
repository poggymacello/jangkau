import type { Map as MapLibreMap } from 'maplibre-gl'

/**
 * Posisi kamera di ruang: titik di atas bumi (m dpl) dan arah pandang.
 * Dipakai untuk pandangan dari lokasi, saat kamera mendongak (pitch > 90) dan
 * pusat peta berada di udara. easeTo/flyTo MapLibre membuang elevasi pusat itu,
 * jadi animasinya dihitung sendiri per frame lalu dipasang dengan jumpTo.
 */
export type Pose = { lng: number; lat: number; alt: number; bearing: number; pitch: number; fov?: number }

/** Sudut pandang vertikal bawaan MapLibre (derajat). */
export const DEFAULT_FOV = 36.87

const M_PER_DEG = 111320
const rad = (d: number) => (d * Math.PI) / 180

function offset(lng: number, lat: number, bearingDeg: number, meters: number) {
  return {
    lng: lng + (meters * Math.sin(rad(bearingDeg))) / (M_PER_DEG * Math.cos(rad(lat))),
    lat: lat + (meters * Math.cos(rad(bearingDeg))) / M_PER_DEG,
  }
}

/** Perkiraan posisi kamera dari pusat, zoom, pitch, dan elevasi pusat peta. */
export function poseOf(
  map: MapLibreMap,
  view?: { center: [number, number]; zoom: number; pitch: number; bearing: number; elevation: number; fov?: number }
): Pose {
  const c = view ? { lng: view.center[0], lat: view.center[1] } : map.getCenter()
  const zoom = view?.zoom ?? map.getZoom()
  const pitch = view?.pitch ?? map.getPitch()
  const bearing = view?.bearing ?? map.getBearing()
  const elev = view?.elevation ?? map.getCenterElevation()
  const fov = view?.fov ?? map.getVerticalFieldOfView()
  const h = map.getCanvas().clientHeight || 800
  const distPx = (0.5 * h) / Math.tan(rad(fov / 2))
  const mPerPx = (2 * Math.PI * 6378137 * Math.cos(rad(c.lat))) / (512 * 2 ** zoom)
  const dist = distPx * mPerPx
  const at = offset(c.lng, c.lat, bearing + 180, dist * Math.sin(rad(pitch)))
  return { ...at, alt: elev + dist * Math.cos(rad(pitch)), bearing, pitch, fov }
}

export function applyPose(map: MapLibreMap, p: Pose) {
  if (p.fov != null && Math.abs(p.fov - map.getVerticalFieldOfView()) > 0.01) map.setVerticalFieldOfView(p.fov)
  map.jumpTo(map.calculateCameraOptionsFromCameraLngLatAltRotation([p.lng, p.lat], p.alt, p.bearing, p.pitch))
}

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)

/**
 * Terbangkan kamera ke `to`. `arc` menaikkan kamera di tengah jalan (0 = lurus).
 * Berhenti bila pengguna menyentuh peta. Mengembalikan fungsi pembatal.
 */
export function flyCamera(
  map: MapLibreMap,
  to: Pose,
  { duration = 4000, arc = 1, onDone }: { duration?: number; arc?: number; onDone?: (completed: boolean) => void } = {}
) {
  const from = poseOf(map)
  const dBearing = ((to.bearing - from.bearing + 540) % 360) - 180
  const ground = Math.hypot(
    (to.lng - from.lng) * M_PER_DEG * Math.cos(rad(to.lat)),
    (to.lat - from.lat) * M_PER_DEG
  )
  const lift = arc * Math.min(2500, ground * 0.25)
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const start = performance.now()
  let raf = 0
  let done = false
  const finish = (completed = false) => {
    if (done) return
    done = true
    cancelAnimationFrame(raf)
    container.removeEventListener('pointerdown', cancel)
    container.removeEventListener('wheel', cancel)
    onDone?.(completed)
  }
  const cancel = () => finish(false)
  const step = (now: number) => {
    const t = reduce ? 1 : Math.min(1, (now - start) / duration)
    const k = ease(t)
    applyPose(map, {
      lng: from.lng + (to.lng - from.lng) * k,
      lat: from.lat + (to.lat - from.lat) * k,
      alt: from.alt + (to.alt - from.alt) * k + lift * Math.sin(Math.PI * k),
      bearing: from.bearing + dBearing * k,
      pitch: from.pitch + (to.pitch - from.pitch) * k,
      fov: to.fov == null || from.fov == null ? undefined : from.fov + (to.fov - from.fov) * k,
    })
    if (t < 1) raf = requestAnimationFrame(step)
    else finish(true)
  }
  const container = map.getCanvasContainer()
  container.addEventListener('pointerdown', cancel)
  container.addEventListener('wheel', cancel, { passive: true })
  raf = requestAnimationFrame(step)
  return cancel
}
