// Basemap offline area Merapi: tile vektor OpenFreeMap -> public/tiles/merapi.pmtiles (PMTiles v3),
// plus salinan style "positron" beserta font (glyph) dan sprite di public/peta/.
// Jalankan dari folder web/dashboard: node scripts/offline/build-pmtiles.mjs
// Tanpa dependensi baru: hanya Node 22 (fetch, zlib) dan paket pmtiles yang sudah terpasang.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { fileURLToPath } from 'node:url'
import { PMTiles, zxyToTileId } from 'pmtiles'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const PUBLIC = path.join(ROOT, 'public')
const TILES_DIR = path.join(PUBLIC, 'tiles')
const PETA_DIR = path.join(PUBLIC, 'peta')
const ARCHIVE = path.join(TILES_DIR, 'merapi.pmtiles')
const STYLE_OUT = path.join(PETA_DIR, 'positron-offline.json')

const TILEJSON_URL = 'https://tiles.openfreemap.org/planet'
const STYLE_URL = 'https://tiles.openfreemap.org/styles/positron'
const BBOX = { west: 110.35, south: -7.63, east: 110.54, north: -7.46 }
const MIN_ZOOM = 0
const MAX_ZOOM = 14
const CENTER = { lon: 110.446, lat: -7.541, zoom: 12 }
const SUMMIT = { lon: 110.4458, lat: -7.5407 }
// 0-511: Latin. 8192-8447: tanda baca umum (em dash, kutip lengkung) yang dipakai label Latin di
// area ini, misalnya "Pelana Gunung Merapi—Merbabu". Rentang lain digambar lokal oleh MapLibre.
const FONT_RANGES = ['0-255', '256-511', '8192-8447']
const SOURCE_ID = 'openmaptiles'
const UA = 'jangkau-prototype-build'
const CONCURRENCY = 4
const RETRIES = 2
const MAX_TOTAL_BYTES = 30 * 1024 * 1024
const ROOT_DIR_LIMIT = 16384

// ---------- unduhan ----------

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const isGzip = (b) => b.length >= 2 && b[0] === 0x1f && b[1] === 0x8b

// null kalau 204/404 (tile kosong). Coba ulang maksimal RETRIES kali untuk galat lain.
async function download(url) {
  let lastErr
  for (let attempt = 0; attempt <= RETRIES; attempt++) {
    if (attempt > 0) await sleep(800 * attempt)
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA } })
      if (res.status === 204 || res.status === 404) return null
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      // fetch Node sudah membuka Content-Encoding gzip; bytes ini isi asli.
      return Buffer.from(await res.arrayBuffer())
    } catch (err) {
      lastErr = err
    }
  }
  throw new Error(`Gagal mengunduh ${url}: ${lastErr?.message}`)
}

async function downloadJson(url) {
  const buf = await download(url)
  if (!buf) throw new Error(`Kosong: ${url}`)
  return JSON.parse(buf.toString('utf8'))
}

// Jaga-jaga kalau server mengirim isi ber-gzip tanpa header Content-Encoding.
function unwrapGzip(buf) {
  let b = buf
  while (isGzip(b)) b = zlib.gunzipSync(b)
  return b
}

async function pool(items, worker) {
  let next = 0
  const run = async () => {
    while (next < items.length) {
      const i = next++
      await worker(items[i], i)
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, items.length) }, run))
}

// ---------- matematika tile (XYZ, web mercator) ----------

const lonToX = (lon, z) => Math.floor(((lon + 180) / 360) * 2 ** z)
function latToY(lat, z) {
  const r = (lat * Math.PI) / 180
  return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z)
}
const clampTile = (v, z) => Math.min(Math.max(v, 0), 2 ** z - 1)

function tilesForBbox(bbox, minZ, maxZ) {
  const out = []
  for (let z = minZ; z <= maxZ; z++) {
    const x0 = clampTile(lonToX(bbox.west, z), z)
    const x1 = clampTile(lonToX(bbox.east, z), z)
    const y0 = clampTile(latToY(bbox.north, z), z)
    const y1 = clampTile(latToY(bbox.south, z), z)
    for (let x = x0; x <= x1; x++)
      for (let y = y0; y <= y1; y++) out.push({ z, x, y, id: zxyToTileId(z, x, y) })
  }
  return out
}

// ---------- penulis PMTiles v3 ----------

function writeVarint(out, n) {
  while (n >= 0x80) {
    out.push((n % 0x80) | 0x80)
    n = Math.floor(n / 0x80)
  }
  out.push(n)
}

function serializeDirectory(entries) {
  const out = []
  writeVarint(out, entries.length)
  let lastId = 0
  for (const e of entries) {
    writeVarint(out, e.tileId - lastId)
    lastId = e.tileId
  }
  for (const e of entries) writeVarint(out, e.runLength)
  for (const e of entries) writeVarint(out, e.length)
  entries.forEach((e, i) => {
    const prev = entries[i - 1]
    const contiguous = i > 0 && e.offset === prev.offset + prev.length
    writeVarint(out, contiguous ? 0 : e.offset + 1)
  })
  return Buffer.from(out)
}

function buildHeader(h) {
  const b = Buffer.alloc(127)
  b.write('PMTiles', 0, 'ascii')
  b.writeUInt8(3, 7)
  const u64 = [
    h.rootDirectoryOffset, h.rootDirectoryLength, h.jsonMetadataOffset, h.jsonMetadataLength,
    h.leafDirectoryOffset, h.leafDirectoryLength, h.tileDataOffset, h.tileDataLength,
    h.numAddressedTiles, h.numTileEntries, h.numTileContents,
  ]
  u64.forEach((v, i) => b.writeBigUInt64LE(BigInt(v), 8 + i * 8))
  b.writeUInt8(1, 96) // clustered
  b.writeUInt8(2, 97) // internal compression: gzip
  b.writeUInt8(2, 98) // tile compression: gzip
  b.writeUInt8(1, 99) // tile type: mvt
  b.writeUInt8(h.minZoom, 100)
  b.writeUInt8(h.maxZoom, 101)
  const e7 = (v) => Math.round(v * 1e7)
  b.writeInt32LE(e7(h.minLon), 102)
  b.writeInt32LE(e7(h.minLat), 106)
  b.writeInt32LE(e7(h.maxLon), 110)
  b.writeInt32LE(e7(h.maxLat), 114)
  b.writeUInt8(h.centerZoom, 118)
  b.writeInt32LE(e7(h.centerLon), 119)
  b.writeInt32LE(e7(h.centerLat), 123)
  return b
}

// tiles: [{ id, raw }] dengan raw = bytes MVT mentah. Tile identik disimpan sekali.
function buildArchive(tiles, metadata) {
  const sorted = [...tiles].sort((a, b) => a.id - b.id)
  const seen = new Map()
  const chunks = []
  const entries = []
  let offset = 0
  for (const t of sorted) {
    const hash = crypto.createHash('sha256').update(t.raw).digest('hex')
    let loc = seen.get(hash)
    if (!loc) {
      const gz = zlib.gzipSync(t.raw, { level: 9 })
      loc = { offset, length: gz.length }
      seen.set(hash, loc)
      chunks.push(gz)
      offset += gz.length
    }
    const last = entries.at(-1)
    if (last && last.offset === loc.offset && last.tileId + last.runLength === t.id) {
      last.runLength++
      continue
    }
    entries.push({ tileId: t.id, offset: loc.offset, length: loc.length, runLength: 1 })
  }

  const rootDir = zlib.gzipSync(serializeDirectory(entries), { level: 9 })
  const meta = zlib.gzipSync(Buffer.from(JSON.stringify(metadata), 'utf8'), { level: 9 })
  const tileData = Buffer.concat(chunks)
  if (127 + rootDir.length > ROOT_DIR_LIMIT) {
    throw new Error(`Root directory ${rootDir.length} B tidak muat di 16 KiB pertama; perlu leaf directory`)
  }
  const rootDirectoryOffset = 127
  const jsonMetadataOffset = rootDirectoryOffset + rootDir.length
  const tileDataOffset = jsonMetadataOffset + meta.length
  const header = buildHeader({
    rootDirectoryOffset,
    rootDirectoryLength: rootDir.length,
    jsonMetadataOffset,
    jsonMetadataLength: meta.length,
    leafDirectoryOffset: 0,
    leafDirectoryLength: 0,
    tileDataOffset,
    tileDataLength: tileData.length,
    numAddressedTiles: sorted.length,
    numTileEntries: entries.length,
    numTileContents: seen.size,
    minZoom: MIN_ZOOM,
    maxZoom: MAX_ZOOM,
    minLon: BBOX.west,
    minLat: BBOX.south,
    maxLon: BBOX.east,
    maxLat: BBOX.north,
    centerZoom: CENTER.zoom,
    centerLon: CENTER.lon,
    centerLat: CENTER.lat,
  })
  return {
    bytes: Buffer.concat([header, rootDir, meta, tileData]),
    stats: { entries: entries.length, contents: seen.size, rootDirBytes: rootDir.length },
  }
}

// ---------- style, font, sprite ----------

const EXPR_OPS = new Set([
  'get', 'literal', 'step', 'match', 'case', 'coalesce', 'interpolate', 'concat', 'to-string',
  'string', 'array', 'format', 'var', 'let', 'zoom',
])

// Ambil semua fontstack dari nilai text-font: array biasa, ekspresi (["literal", [...]] di
// dalam step/match/case) atau fungsi lama ({ stops: [[z, [...]]] }).
function fontstacksOf(textFont) {
  const stacks = []
  const visit = (v, top) => {
    if (Array.isArray(v)) {
      if (top && v.length && v.every((s) => typeof s === 'string') && !EXPR_OPS.has(v[0])) {
        stacks.push(v)
      } else if (v[0] === 'literal' && Array.isArray(v[1])) {
        stacks.push(v[1])
      } else {
        v.forEach((c) => visit(c, false))
      }
    } else if (v && typeof v === 'object' && Array.isArray(v.stops)) {
      v.stops.forEach((s) => visit(s[1], true))
    }
  }
  visit(textFont, true)
  return stacks
}

const urlSafeName = (s) => s.replace(/[^A-Za-z0-9._-]/g, '_')

// Ubah sprite style (string atau array {id,url}) ke salinan lokal.
function planSprites(sprite) {
  if (!sprite) return { styleValue: undefined, items: [] }
  const list = typeof sprite === 'string' ? [{ id: 'default', url: sprite }] : sprite
  const used = new Set()
  const items = list.map(({ id, url }) => {
    const base = url.split(/[?#]/)[0]
    let name = urlSafeName(base.slice(base.lastIndexOf('/') + 1))
    if (used.has(name)) name = `${urlSafeName(id)}-${name}`
    used.add(name)
    return { id, remote: base, name, local: `{origin}/peta/sprites/${name}` }
  })
  const styleValue =
    typeof sprite === 'string' ? items[0].local : items.map((s) => ({ id: s.id, url: s.local }))
  return { styleValue, items }
}

// ---------- pemeriksaan karakter label (hanya laporan) ----------

function pbfVarint(buf, p) {
  let r = 0
  let s = 1
  let b
  do {
    b = buf[p.pos++]
    r += (b & 0x7f) * s
    s *= 128
  } while (b & 0x80)
  return r
}

function eachField(buf, start, end, fn) {
  const p = { pos: start }
  while (p.pos < end) {
    const tag = pbfVarint(buf, p)
    const field = Math.floor(tag / 8)
    const wt = tag & 7
    if (wt === 0) fn(field, wt, pbfVarint(buf, p))
    else if (wt === 2) {
      const len = pbfVarint(buf, p)
      fn(field, wt, p.pos, p.pos + len)
      p.pos += len
    } else if (wt === 1) p.pos += 8
    else if (wt === 5) p.pos += 4
    else throw new Error(`wire type ${wt} tidak dikenal`)
  }
}

// Nilai string dari kunci yang dipakai text-field positron (name, name_en, name:latin, ...).
const LABEL_KEYS = new Set(['name', 'name_en', 'name:latin', 'name:nonlatin', 'ref'])
function labelStrings(mvt) {
  const out = []
  eachField(mvt, 0, mvt.length, (f, wt, ls, le) => {
    if (f !== 3 || wt !== 2) return
    const keys = []
    const values = []
    const features = []
    eachField(mvt, ls, le, (lf, lwt, s, e) => {
      if (lwt !== 2) return
      if (lf === 3) keys.push(mvt.toString('utf8', s, e))
      else if (lf === 2) features.push([s, e])
      else if (lf === 4) {
        let str = null
        eachField(mvt, s, e, (vf, vwt, vs, ve) => {
          if (vf === 1 && vwt === 2) str = mvt.toString('utf8', vs, ve)
        })
        values.push(str)
      }
    })
    for (const [s, e] of features) {
      eachField(mvt, s, e, (ff, fwt, ts, te) => {
        if (ff !== 2 || fwt !== 2) return
        const p = { pos: ts }
        while (p.pos < te) {
          const k = pbfVarint(mvt, p)
          const v = pbfVarint(mvt, p)
          if (LABEL_KEYS.has(keys[k]) && typeof values[v] === 'string') out.push(values[v])
        }
      })
    }
  })
  return out
}

// ---------- verifikasi ----------

class FileRangeSource {
  constructor(file) {
    this.file = file
    this.fd = fs.openSync(file, 'r')
    this.size = fs.fstatSync(this.fd).size
  }
  getKey() {
    return this.file
  }
  async getBytes(offset, length) {
    const len = Math.max(0, Math.min(length, this.size - offset))
    const buf = Buffer.alloc(len)
    fs.readSync(this.fd, buf, 0, len, offset)
    return { data: buf.buffer.slice(buf.byteOffset, buf.byteOffset + len) }
  }
  close() {
    fs.closeSync(this.fd)
  }
}

// Dekompresi sendiri pakai zlib supaya terbukti tile tersimpan sebagai gzip.
async function zlibDecompress(buf, compression) {
  if (compression === 1) return buf
  if (compression !== 2) throw new Error(`Kompresi ${compression} tidak diharapkan`)
  const u8 = new Uint8Array(buf)
  if (!isGzip(u8)) throw new Error('Data bukan gzip')
  const out = zlib.gunzipSync(u8)
  return out.buffer.slice(out.byteOffset, out.byteOffset + out.length)
}

function assert(cond, msg) {
  if (!cond) throw new Error(`VERIFIKASI GAGAL: ${msg}`)
}

function dirSize(dir) {
  if (!fs.existsSync(dir)) return 0
  let total = 0
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name)
    total += ent.isDirectory() ? dirSize(p) : fs.statSync(p).size
  }
  return total
}

const kb = (n) => `${(n / 1024).toFixed(1)} KB`
const mb = (n) => `${(n / 1024 / 1024).toFixed(2)} MB`

function writeFileAtomic(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.tmp`
  fs.writeFileSync(tmp, data)
  fs.renameSync(tmp, file)
}

// ---------- utama ----------

async function main() {
  const now = new Date()
  const dateId = now.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })
  const dateIso = now.toISOString().slice(0, 10)

  // 1. TileJSON + daftar tile
  const tilejson = await downloadJson(TILEJSON_URL)
  const template = tilejson.tiles?.[0]
  assert(template, 'TileJSON tanpa tiles')
  assert(tilejson.maxzoom >= MAX_ZOOM, `maxzoom TileJSON ${tilejson.maxzoom} < ${MAX_ZOOM}`)
  const planetVersion = template.match(/\/planet\/([^/]+)\//)?.[1] ?? 'tidak diketahui'
  console.log(`TileJSON: ${template} (maxzoom ${tilejson.maxzoom}, ${tilejson.vector_layers.length} layer)`)

  const wanted = tilesForBbox(BBOX, MIN_ZOOM, MAX_ZOOM)
  console.log(`Mengunduh ${wanted.length} tile z${MIN_ZOOM}-${MAX_ZOOM} (konkurensi ${CONCURRENCY})...`)
  const fetched = new Map()
  const empty = []
  let done = 0
  await pool(wanted, async (t) => {
    const url = template.replace('{z}', t.z).replace('{x}', t.x).replace('{y}', t.y)
    const body = await download(url)
    if (body && body.length) fetched.set(t.id, { ...t, raw: unwrapGzip(body) })
    else empty.push(t)
    done++
    if (done % 25 === 0 || done === wanted.length) console.log(`  ${done}/${wanted.length}`)
  })
  const tiles = [...fetched.values()]
  const perZoom = {}
  for (const t of tiles) perZoom[t.z] = (perZoom[t.z] ?? 0) + 1
  console.log('Tile per zoom:', JSON.stringify(perZoom), `kosong/404: ${empty.length}`)

  // 2. Arsip PMTiles
  const attribution = tilejson.attribution
  const metadata = {
    name: 'Merapi basemap (OpenFreeMap, skema OpenMapTiles)',
    description: `Potongan bbox ${BBOX.west},${BBOX.south},${BBOX.east},${BBOX.north} z${MIN_ZOOM}-${MAX_ZOOM} dari OpenFreeMap planet ${planetVersion}`,
    attribution,
    version: tilejson.version,
    type: 'baselayer',
    format: 'pbf',
    minzoom: MIN_ZOOM,
    maxzoom: MAX_ZOOM,
    bounds: [BBOX.west, BBOX.south, BBOX.east, BBOX.north],
    center: [CENTER.lon, CENTER.lat, CENTER.zoom],
    vector_layers: tilejson.vector_layers,
    source: template,
    downloaded: dateIso,
    generator: 'scripts/offline/build-pmtiles.mjs',
  }
  const archive = buildArchive(tiles, metadata)
  writeFileAtomic(ARCHIVE, archive.bytes)
  console.log(
    `Tulis ${path.relative(ROOT, ARCHIVE)}: ${mb(archive.bytes.length)}, ${archive.stats.entries} entri, ` +
      `${archive.stats.contents} isi unik, root dir ${archive.stats.rootDirBytes} B`,
  )

  // 3. Style offline + font + sprite
  const style = await downloadJson(STYLE_URL)
  const src = style.sources?.[SOURCE_ID]
  assert(src && src.type === 'vector', `style tanpa source vektor "${SOURCE_ID}"`)
  const removedSources = Object.keys(style.sources).filter((k) => k !== SOURCE_ID)
  const keptLayers = style.layers.filter((l) => !l.source || l.source === SOURCE_ID)
  const removedLayers = style.layers.filter((l) => l.source && l.source !== SOURCE_ID).map((l) => l.id)

  const stacks = new Map()
  for (const l of keptLayers) {
    const layout = l.layout ?? {}
    if (layout['text-font'] !== undefined) {
      for (const s of fontstacksOf(layout['text-font'])) stacks.set(s.join(','), s)
    } else if (l.type === 'symbol' && layout['text-field'] !== undefined) {
      const def = ['Open Sans Regular', 'Arial Unicode MS Regular'] // default MapLibre
      console.warn(`  Peringatan: layer ${l.id} tanpa text-font, pakai default ${def.join(',')}`)
      stacks.set(def.join(','), def)
    }
  }
  const sprites = planSprites(style.sprite)

  const offline = {
    ...style,
    sources: { [SOURCE_ID]: { type: 'vector', url: 'pmtiles://{origin}/tiles/merapi.pmtiles', attribution } },
    glyphs: '{origin}/peta/fonts/{fontstack}/{range}.pbf',
    layers: keptLayers,
  }
  if (sprites.styleValue === undefined) delete offline.sprite
  else offline.sprite = sprites.styleValue
  writeFileAtomic(STYLE_OUT, `${JSON.stringify(offline, null, 2)}\n`)
  console.log(
    `Tulis ${path.relative(ROOT, STYLE_OUT)}: ${keptLayers.length} layer, source dihapus: ` +
      `${removedSources.join(', ') || '-'}; layer dihapus: ${removedLayers.join(', ') || '-'}`,
  )

  const fontJobs = []
  for (const [joined, stack] of stacks) {
    for (const range of FONT_RANGES) {
      const remote = style.glyphs
        .replace('{fontstack}', stack.map(encodeURIComponent).join(','))
        .replace('{range}', range)
      fontJobs.push({ joined, range, remote, file: path.join(PETA_DIR, 'fonts', joined, `${range}.pbf`) })
    }
  }
  const spriteJobs = sprites.items.flatMap((s) =>
    ['.json', '.png', '@2x.json', '@2x.png'].map((ext) => ({
      remote: `${s.remote}${ext}`,
      file: path.join(PETA_DIR, 'sprites', `${s.name}${ext}`),
      ext,
    })),
  )
  const failures = []
  await pool([...fontJobs, ...spriteJobs], async (job) => {
    const body = await download(job.remote)
    if (!body || !body.length) {
      failures.push(job.remote)
      return
    }
    const data = job.range ? unwrapGzip(body) : body
    writeFileAtomic(job.file, data)
  })
  assert(failures.length === 0, `aset gagal diunduh: ${failures.join(', ')}`)
  console.log(`Font: ${[...stacks.keys()].join(' | ')} x ${FONT_RANGES.join(', ')}; sprite: ${sprites.items.map((s) => s.name).join(', ')}`)

  // 4. Kredit
  writeFileAtomic(
    path.join(TILES_DIR, 'CREDITS.md'),
    credits({ dateId, dateIso, template, planetVersion, perZoom, tiles, stacks, sprites, removedSources, attribution }),
  )

  // 5. Verifikasi
  console.log('\nVerifikasi:')
  const source = new FileRangeSource(ARCHIVE)
  const pm = new PMTiles(source, undefined, zlibDecompress)
  const h = await pm.getHeader()
  console.log(
    `  header: spec v${h.specVersion}, root dir ${h.rootDirectoryOffset}+${h.rootDirectoryLength}, ` +
      `metadata ${h.jsonMetadataOffset}+${h.jsonMetadataLength}, leaf ${h.leafDirectoryOffset}+${h.leafDirectoryLength}, ` +
      `data ${h.tileDataOffset}+${h.tileDataLength}, tiles ${h.numAddressedTiles}/${h.numTileEntries}/${h.numTileContents}, ` +
      `clustered ${h.clustered}, kompresi ${h.internalCompression}/${h.tileCompression}, tipe ${h.tileType}, ` +
      `z${h.minZoom}-${h.maxZoom}, bounds ${h.minLon},${h.minLat},${h.maxLon},${h.maxLat}, ` +
      `center ${h.centerLon},${h.centerLat} z${h.centerZoom}`,
  )
  assert(h.specVersion === 3, 'spec version')
  assert(h.rootDirectoryOffset + h.rootDirectoryLength <= ROOT_DIR_LIMIT, 'root dir melewati 16384 B')
  assert(h.clustered && h.internalCompression === 2 && h.tileCompression === 2 && h.tileType === 1, 'flag header')
  assert(h.minZoom === MIN_ZOOM && h.maxZoom === MAX_ZOOM && h.centerZoom === CENTER.zoom, 'zoom header')
  assert(h.numAddressedTiles === tiles.length, 'jumlah tile')
  assert(h.tileDataOffset + h.tileDataLength === source.size, 'panjang file')
  const meta = await pm.getMetadata()
  assert(meta.attribution === attribution && meta.vector_layers?.length === tilejson.vector_layers.length, 'metadata')
  console.log(`  metadata: "${meta.name}", ${meta.vector_layers.length} vector_layers, atribusi ok`)

  const pick = (z, lon, lat) => {
    const x = lonToX(lon, z)
    const y = latToY(lat, z)
    return { z, x, y, id: zxyToTileId(z, x, y) }
  }
  const samples = [pick(14, SUMMIT.lon, SUMMIT.lat), pick(10, SUMMIT.lon, SUMMIT.lat), pick(5, SUMMIT.lon, SUMMIT.lat), pick(0, 0, 0)]
  for (const s of samples) {
    const res = await pm.getZxy(s.z, s.x, s.y)
    const ref = fetched.get(s.id)
    assert(ref, `tile ${s.z}/${s.x}/${s.y} tidak diunduh`)
    assert(res && Buffer.from(res.data).equals(ref.raw), `tile ${s.z}/${s.x}/${s.y} beda`)
    console.log(`  tile ${s.z}/${s.x}/${s.y}: ${res.data.byteLength} B setelah gunzip, sama dengan hasil unduhan`)
  }
  let same = 0
  for (const t of tiles) {
    const res = await pm.getZxy(t.z, t.x, t.y)
    assert(res && Buffer.from(res.data).equals(t.raw), `tile ${t.z}/${t.x}/${t.y} beda`)
    same++
  }
  console.log(`  semua ${same}/${tiles.length} tile dibaca ulang dan identik`)
  const outside = await pm.getZxy(14, lonToX(110.7, 14), latToY(-7.3, 14))
  assert(outside === undefined, 'tile di luar bbox seharusnya tidak ada')
  console.log('  tile di luar bbox: tidak ada (benar)')
  source.close()

  // Jalur dekompresi bawaan pmtiles (DecompressionStream, sama seperti di browser).
  const src2 = new FileRangeSource(ARCHIVE)
  const viaDefault = await new PMTiles(src2).getZxy(samples[0].z, samples[0].x, samples[0].y)
  assert(Buffer.from(viaDefault.data).equals(fetched.get(samples[0].id).raw), 'dekompresi bawaan')
  src2.close()
  console.log('  dekompresi bawaan pmtiles (DecompressionStream): ok')

  for (const job of fontJobs) {
    const b = fs.readFileSync(job.file)
    assert(b.length > 0 && b[0] === 0x0a && !isGzip(b), `glyph ${job.file}`)
  }
  for (const job of spriteJobs) {
    const b = fs.readFileSync(job.file)
    if (job.ext.endsWith('.json')) JSON.parse(b.toString('utf8'))
    else assert(b.subarray(1, 4).toString('ascii') === 'PNG', `sprite ${job.file}`)
  }
  console.log(`  ${fontJobs.length} glyph pbf dan ${spriteJobs.length} berkas sprite valid`)

  // Karakter label di luar rentang yang diunduh akan digambar lokal oleh MapLibre (fallback).
  const haveRanges = new Set(FONT_RANGES.map((r) => Number(r.split('-')[0]) / 256))
  const extra = new Map()
  for (const t of tiles) {
    for (const str of labelStrings(t.raw)) {
      for (const ch of str) {
        const range = ch.codePointAt(0) >> 8
        if (haveRanges.has(range)) continue
        const e = extra.get(range) ?? { minZoom: 99, maxZoom: -1, chars: new Set(), sample: str }
        e.minZoom = Math.min(e.minZoom, t.z)
        e.maxZoom = Math.max(e.maxZoom, t.z)
        if (t.z >= 10 && !e.detailSample) e.detailSample = str
        e.chars.add(ch)
        extra.set(range, e)
      }
    }
  }
  if (!extra.size) console.log(`  label: semua karakter ada di rentang ${FONT_RANGES.join(', ')}`)
  else {
    const detail = [...extra].filter(([, e]) => e.maxZoom >= 10).sort((a, b) => a[0] - b[0])
    console.log(
      `  label: ${extra.size} rentang glyph di luar ${FONT_RANGES.join(', ')} tidak diunduh (MapLibre menggambarnya lokal); ` +
        `${extra.size - detail.length} hanya di z<10 (label dunia), ${detail.length} juga di z>=10:`,
    )
    for (const [range, e] of detail) {
      console.log(`    ${range * 256}-${range * 256 + 255}: ${[...e.chars].join('')} di z${e.minZoom}-${e.maxZoom}, contoh z>=10 "${e.detailSample}"`)
    }
  }

  // 6. Ukuran
  const tilesBytes = dirSize(TILES_DIR)
  const petaBytes = dirSize(PETA_DIR)
  console.log(`\nUkuran: public/tiles ${mb(tilesBytes)}, public/peta ${mb(petaBytes)}, total ${mb(tilesBytes + petaBytes)}`)
  for (const f of [ARCHIVE, STYLE_OUT, path.join(TILES_DIR, 'CREDITS.md'), ...fontJobs.map((j) => j.file), ...spriteJobs.map((j) => j.file)]) {
    console.log(`  ${path.relative(ROOT, f).replaceAll('\\', '/')}  ${kb(fs.statSync(f).size)}`)
  }
  assert(tilesBytes + petaBytes < MAX_TOTAL_BYTES, 'total melebihi 30 MB')
  console.log('\nSELESAI: semua verifikasi lulus.')
}

function credits({ dateId, dateIso, template, planetVersion, perZoom, tiles, stacks, sprites, removedSources, attribution }) {
  const zooms = Object.entries(perZoom).map(([z, n]) => `z${z}: ${n}`).join(', ')
  return `# Kredit basemap offline Merapi

Berkas \`public/tiles/merapi.pmtiles\` dan isi \`public/peta/\` (style \`positron-offline.json\`, font, sprite)
dibuat oleh \`scripts/offline/build-pmtiles.mjs\`. Jalankan ulang skrip itu untuk memperbarui.

## Sumber

- Tile vektor: [OpenFreeMap](https://openfreemap.org), skema [OpenMapTiles](https://openmaptiles.org),
  planet \`${planetVersion}\` (\`${template}\`).
- Tanggal unduh: ${dateId} (${dateIso}).
- BBox (WGS84): barat 110.35, selatan -7.63, timur 110.54, utara -7.46.
- Zoom: 0 sampai 14, ${tiles.length} tile (${zooms}). Tile disimpan ulang sebagai gzip di PMTiles v3.
- Style: OpenFreeMap "positron" (https://tiles.openfreemap.org/styles/positron). Source selain
  \`openmaptiles\` dihapus (${removedSources.join(', ') || 'tidak ada'}) beserta layernya.
- Font (glyph pbf, rentang ${FONT_RANGES.join(', ')}): ${[...stacks.keys()].join(', ')}, dari tiles.openfreemap.org/fonts.
  Karakter di luar rentang itu (aksara non-Latin pada label dunia z rendah) digambar lokal oleh MapLibre.
- Sprite: ${sprites.items.map((s) => `\`${s.name}\` (${s.remote})`).join(', ')}.

## Lisensi

- Data peta: (c) OpenStreetMap contributors, lisensi Open Database License (ODbL) 1.0.
  https://www.openstreetmap.org/copyright
- Skema dan tile OpenMapTiles: (c) OpenMapTiles. Kode BSD 3-Clause, desain CC BY 4.0. Produk yang memakai
  peta turunan skema OpenMapTiles wajib menampilkan kredit "(c) OpenMapTiles" yang terlihat, dengan tautan
  ke https://openmaptiles.org.
- OpenFreeMap: proyek berlisensi MIT. Halaman Quick Start-nya memakai atribusi "OpenFreeMap (c) OpenMapTiles
  Data from OpenStreetMap"; atribusi yang sama dipasang di source style dan metadata PMTiles.
- Style positron: fork OpenFreeMap dari openmaptiles/positron-gl-style. Menurut LICENSE.md repo
  hyperknot/openfreemap-styles: kode BSD 3-Clause, desain CC BY 4.0 (atribusi desain cukup dapat diakses,
  misalnya lewat halaman tertaut).
- Font Noto Sans: SIL Open Font License 1.1.
- Sprite OpenFreeMap: ikon Maki (CC0 1.0) dan ikon panah kanan (domain publik), dirakit dengan spritezero-cli (ISC).

## Atribusi yang tampil di peta

\`\`\`html
${attribution}
\`\`\`
`
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
