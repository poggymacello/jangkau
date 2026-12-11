/**
 * Detail permukaan untuk pandangan dari lokasi: pohon, semak, rumput, dan batu dari
 * model 3D Poly Haven (CC0, lihat public/models/CREDITS.md), digambar dengan three.js
 * sebagai custom layer MapLibre.
 *
 * Penempatannya ILUSTRASI, bukan data tutupan lahan: acak dengan seed per lokasi,
 * menghindari bangunan, jalan, dan alur sungai dari OSM. Batu dikumpulkan di alur
 * lahar karena di sanalah material vulkanik terendapkan.
 *
 * Modul ini dimuat hanya saat pandangan dari lokasi dibuka (three.js cukup besar).
 */
import { type CustomLayerInterface, type Map as MapLibreMap, MercatorCoordinate } from 'maplibre-gl'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { Site } from './data'
import { CHANNELS } from './merapi-geo'

type Kind = 'tree' | 'shrub' | 'ground' | 'grass' | 'rock'
type Part = { geometry: THREE.BufferGeometry; material: THREE.Material }
type Variant = { parts: Part[]; height: number; kind: Kind }

/** group: pola nama node yang menyatukan beberapa node jadi satu varian (batang + daun). */
const MODELS: { file: string; kind: Kind; group?: RegExp }[] = [
  { file: 'island_tree_02', kind: 'tree' },
  { file: 'pachira_aquatica_01', kind: 'tree', group: /_([a-d])$/ },
  { file: 'shrub_02', kind: 'shrub' },
  { file: 'shrub_03', kind: 'shrub' },
  { file: 'fern_02', kind: 'ground' },
  { file: 'weed_plant_02', kind: 'ground' },
  { file: 'grass_bermuda_01', kind: 'grass' },
  { file: 'rock_07', kind: 'rock' },
  { file: 'rock_09', kind: 'rock' },
  { file: 'moon_rock_02', kind: 'rock' },
  { file: 'moon_rock_05', kind: 'rock' },
]

/** Tinggi akhir (m) per jenis: [min, max]. */
const HEIGHT: Record<Kind, [number, number]> = {
  tree: [7, 16],
  shrub: [0.8, 2],
  ground: [0.45, 1],
  grass: [0.3, 0.55],
  rock: [0.4, 2.2],
}
/** Rumput berupa hamparan pendek: diskalakan dari ukuran aslinya, bukan dari tinggi. */
const GRASS_SCALE: [number, number] = [2, 3.5]

const KEEP = new Set(['position', 'normal', 'uv'])

function variantsOf(root: THREE.Object3D, kind: Kind, group?: RegExp): Variant[] {
  root.updateMatrixWorld(true)
  const groups = new Map<string, THREE.Object3D[]>()
  root.children.forEach((c, i) => {
    const key = group ? (c.name.match(group)?.[1] ?? c.name) : String(i)
    groups.set(key, [...(groups.get(key) ?? []), c])
  })
  const out: Variant[] = []
  for (const nodes of groups.values()) {
    const byMat = new Map<THREE.Material, THREE.BufferGeometry[]>()
    const box = new THREE.Box3()
    for (const n of nodes) {
      n.traverse((o) => {
        const mesh = o as THREE.Mesh
        if (!mesh.isMesh) return
        const g = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld)
        for (const name of Object.keys(g.attributes)) if (!KEEP.has(name)) g.deleteAttribute(name)
        if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()])
        g.computeBoundingBox()
        box.union(g.boundingBox!)
        const mat = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.Material
        byMat.set(mat, [...(byMat.get(mat) ?? []), g])
      })
    }
    if (box.isEmpty()) continue
    const center = box.getCenter(new THREE.Vector3())
    const shift = new THREE.Matrix4().makeTranslation(-center.x, -box.min.y, -center.z)
    const parts = [...byMat].map(([material, geoms]) => ({
      geometry: (geoms.length > 1 ? mergeGeometries(geoms) : geoms[0]).applyMatrix4(shift),
      material: prepare(material),
    }))
    out.push({ parts, height: box.max.y - box.min.y, kind })
  }
  return out
}

/** Daun: alpha-test, bukan transparansi, supaya ribuan instance tidak perlu diurutkan. */
function prepare(mat: THREE.Material) {
  const m = mat as THREE.MeshStandardMaterial
  if (m.transparent || m.alphaTest > 0) {
    m.transparent = false
    m.alphaTest = 0.45
    m.depthWrite = true
  }
  m.side = THREE.DoubleSide
  return m
}

let library: Promise<Variant[]> | null = null
function loadLibrary() {
  library ??= (async () => {
    const loader = new GLTFLoader()
    const base = `${import.meta.env.BASE_URL}models/`
    const all = await Promise.all(
      MODELS.map(async (m) => variantsOf((await loader.loadAsync(`${base}${m.file}.glb`)).scene, m.kind, m.group))
    )
    return all.flat()
  })()
  library.catch(() => (library = null))
  return library
}

/** Mulai unduh model lebih awal, misalnya saat kamera masih terbang ke lokasi. */
export function preloadDetails() {
  loadLibrary().catch(() => {})
}

function mulberry32(seed: number) {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const hash = (s: string) => [...s].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261)

const M_PER_DEG = 111320

type XY = [number, number]
type Seg = [XY, XY]

function segDist([px, py]: XY, [[ax, ay], [bx, by]]: Seg) {
  const dx = bx - ax
  const dy = by - ay
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)))
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy))
}

function inRing([x, y]: XY, ring: XY[]) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]
    const [xj, yj] = ring[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

/** Jari-jari (m) area sebaran; fitur OSM di luar area ini diabaikan. */
const AREA = 800
const CELL = 40

/** Grid kasar 40 m supaya cek jarak ke ribuan segmen tetap cepat. Hanya mencakup AREA. */
class Grid<T> {
  cells = new Map<string, T[]>()
  key(x: number, y: number) {
    return `${Math.floor(x / CELL)},${Math.floor(y / CELL)}`
  }
  add(minX: number, minY: number, maxX: number, maxY: number, item: T) {
    if (maxX < -AREA || minX > AREA || maxY < -AREA || minY > AREA) return
    const x0 = Math.floor(Math.max(minX, -AREA) / CELL)
    const x1 = Math.floor(Math.min(maxX, AREA) / CELL)
    const y0 = Math.floor(Math.max(minY, -AREA) / CELL)
    const y1 = Math.floor(Math.min(maxY, AREA) / CELL)
    for (let x = x0; x <= x1; x++)
      for (let y = y0; y <= y1; y++) {
        const k = `${x},${y}`
        const list = this.cells.get(k)
        if (list) list.push(item)
        else this.cells.set(k, [item])
      }
  }
  near(x: number, y: number) {
    return this.cells.get(this.key(x, y)) ?? []
  }
}

export type DetailStats = Record<Kind, number>

export async function createDetailsLayer(
  map: MapLibreMap,
  site: Site,
  aimDeg: number
): Promise<{ layer: CustomLayerInterface; stats: DetailStats }> {
  const variants = await loadLibrary()
  const lng0 = site.lng
  const lat0 = site.lat
  const kx = M_PER_DEG * Math.cos((lat0 * Math.PI) / 180)
  const toLocal = ([lng, lat]: number[]): XY => [(lng - lng0) * kx, (lat - lat0) * M_PER_DEG]
  const toLngLat = ([x, y]: XY): [number, number] => [lng0 + x / kx, lat0 + y / M_PER_DEG]

  // Bangunan dan jalan dari tile yang sudah termuat.
  const source = 'openmaptiles'
  const buildings = new Grid<XY[]>()
  const roads = new Grid<{ seg: Seg; w: number }>()
  if (map.getSource(source)) {
    for (const f of map.querySourceFeatures(source, { sourceLayer: 'building' })) {
      const polys =
        f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates : []
      for (const poly of polys) {
        const ring = poly[0].map(toLocal)
        const xs = ring.map((p) => p[0])
        const ys = ring.map((p) => p[1])
        buildings.add(Math.min(...xs) - 2, Math.min(...ys) - 2, Math.max(...xs) + 2, Math.max(...ys) + 2, ring)
      }
    }
    for (const f of map.querySourceFeatures(source, { sourceLayer: 'transportation' })) {
      const cls = String(f.properties?.class ?? '')
      const w = /motorway|trunk|primary|secondary|tertiary/.test(cls) ? 7 : 3.5
      const lines =
        f.geometry.type === 'LineString'
          ? [f.geometry.coordinates]
          : f.geometry.type === 'MultiLineString'
            ? f.geometry.coordinates
            : []
      for (const line of lines) {
        const pts = line.map(toLocal)
        for (let i = 1; i < pts.length; i++) {
          const seg: Seg = [pts[i - 1], pts[i]]
          roads.add(
            Math.min(seg[0][0], seg[1][0]) - w,
            Math.min(seg[0][1], seg[1][1]) - w,
            Math.max(seg[0][0], seg[1][0]) + w,
            Math.max(seg[0][1], seg[1][1]) + w,
            { seg, w }
          )
        }
      }
    }
  }
  const channels: Seg[] = []
  for (const f of CHANNELS.features) {
    const pts = f.geometry.coordinates.map(toLocal)
    for (let i = 1; i < pts.length; i++) channels.push([pts[i - 1], pts[i]])
  }
  const nearChannel = (p: XY) => Math.min(...channels.map((s) => segDist(p, s)))

  const blocked = (p: XY) =>
    buildings.near(p[0], p[1]).some((ring) => inRing(p, ring)) ||
    roads.near(p[0], p[1]).some((r) => segDist(p, r.seg) < r.w)

  const rand = mulberry32(hash(site.id))
  const fwd = ((90 - aimDeg) * Math.PI) / 180 // arah pandang dalam sudut matematis (x timur, y utara)
  /** Titik acak merata per luas pada cincin r0..r1: sebagian besar di depan kamera (±75°). */
  const sample = (r0: number, r1: number): XY => {
    const d = Math.sqrt(r0 * r0 + (r1 * r1 - r0 * r0) * rand())
    const a = rand() < 0.8 ? fwd + (rand() - 0.5) * ((150 * Math.PI) / 180) : rand() * Math.PI * 2
    return [d * Math.cos(a), d * Math.sin(a)]
  }

  type Placed = { p: XY; kind: Kind }
  const placed: Placed[] = []
  const scatter = (kind: Kind, n: number, r0: number, r1: number, ok: (p: XY) => boolean) => {
    for (let i = 0, tries = 0; i < n && tries < n * 6; tries++) {
      const p = sample(r0, r1)
      if (!ok(p)) continue
      placed.push({ p, kind })
      i++
    }
  }
  const dry = (p: XY) => !blocked(p) && nearChannel(p) > 14
  // Kamera di ±8 m hanya melihat tanah mulai ±15 m di depan; sebaran dimulai dari sana.
  scatter('tree', 260, 20, 220, dry)
  scatter('tree', 200, 220, 700, dry)
  scatter('shrub', 380, 12, 320, dry)
  scatter('ground', 520, 10, 160, dry)
  scatter('grass', 1600, 8, 110, (p) => !blocked(p))
  scatter('rock', 70, 10, 300, (p) => !blocked(p))
  // Batu besar di alur lahar dalam radius 700 m.
  const near = channels.filter((s) => segDist([0, 0], s) < 700)
  for (let i = 0, tries = 0; near.length && i < 220 && tries < 2000; tries++) {
    const [[ax, ay], [bx, by]] = near[Math.floor(rand() * near.length)]
    const t = rand()
    const p: XY = [ax + (bx - ax) * t + (rand() - 0.5) * 30, ay + (by - ay) * t + (rand() - 0.5) * 30]
    if (Math.hypot(p[0], p[1]) > 700 || blocked(p)) continue
    placed.push({ p, kind: 'rock' })
    i++
  }

  // Ketinggian dari medan yang sedang dirender (eksagerasi 1 saat pandangan dari lokasi).
  const e0 = map.queryTerrainElevation([lng0, lat0]) ?? 0
  const byVariant = new Map<Variant, THREE.Matrix4[]>()
  const stats: DetailStats = { tree: 0, shrub: 0, ground: 0, grass: 0, rock: 0 }
  const pools = new Map<Kind, Variant[]>()
  for (const v of variants) pools.set(v.kind, [...(pools.get(v.kind) ?? []), v])
  const q = new THREE.Quaternion()
  const euler = new THREE.Euler()
  for (const { p, kind } of placed) {
    const e = map.queryTerrainElevation(toLngLat(p))
    const pool = pools.get(kind)
    if (e == null || !pool?.length) continue
    const v = pool[Math.floor(rand() * pool.length)]
    const [hMin, hMax] = HEIGHT[kind]
    const s =
      kind === 'grass'
        ? GRASS_SCALE[0] + (GRASS_SCALE[1] - GRASS_SCALE[0]) * rand()
        : (hMin + (hMax - hMin) * rand() ** 1.6) / v.height
    const tilt = kind === 'rock' ? 0.35 : kind === 'tree' ? 0.06 : 0.12
    euler.set((rand() - 0.5) * tilt, rand() * Math.PI * 2, (rand() - 0.5) * tilt)
    q.setFromEuler(euler)
    const sink = kind === 'rock' ? 0.25 * v.height * s : 0.05
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(p[0], e - e0 - sink, -p[1]),
      q,
      new THREE.Vector3(s, s, s)
    )
    byVariant.set(v, [...(byVariant.get(v) ?? []), m])
    stats[kind]++
  }

  const scene = new THREE.Scene()
  scene.add(new THREE.HemisphereLight('#e6eef6', '#5a4d3a', 1.6))
  const sun = new THREE.DirectionalLight('#fff1dc', 2.4)
  sun.position.set(-0.4, 1, 0.5)
  scene.add(sun)
  for (const [v, mats] of byVariant) {
    for (const part of v.parts) {
      const inst = new THREE.InstancedMesh(part.geometry, part.material, mats.length)
      mats.forEach((m, i) => inst.setMatrixAt(i, m))
      inst.instanceMatrix.needsUpdate = true
      // Kamera three.js di sini hanya membawa matriks MapLibre, jadi culling bawaan dimatikan.
      inst.frustumCulled = false
      scene.add(inst)
    }
  }

  const mc = MercatorCoordinate.fromLngLat([lng0, lat0], e0)
  const sc = mc.meterInMercatorCoordinateUnits()
  const local = new THREE.Matrix4()
    .makeTranslation(mc.x, mc.y, mc.z)
    .scale(new THREE.Vector3(sc, -sc, sc))
    .multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2))
  const camera = new THREE.Camera()
  let renderer: THREE.WebGLRenderer | null = null

  const layer: CustomLayerInterface = {
    id: 'jk-details',
    type: 'custom',
    renderingMode: '3d',
    onAdd(m, gl) {
      renderer = new THREE.WebGLRenderer({ canvas: m.getCanvas(), context: gl as WebGL2RenderingContext, antialias: true })
      renderer.autoClear = false
    },
    render(_gl, args) {
      if (!renderer) return
      camera.projectionMatrix = new THREE.Matrix4()
        .fromArray(args.defaultProjectionData.mainMatrix as unknown as number[])
        .multiply(local)
      renderer.resetState()
      renderer.render(scene, camera)
    },
    onRemove() {
      scene.traverse((o) => {
        if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose()
      })
      renderer = null
    },
  }
  return { layer, stats }
}
