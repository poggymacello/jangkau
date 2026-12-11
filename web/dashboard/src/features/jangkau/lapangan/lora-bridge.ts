/**
 * Jembatan ke jaringan LoRa.
 *
 * Prototipe hanya memakai `MockLoraBridge`: detak, posisi pelacak, dan tombol konfirmasi
 * disimulasikan dengan timer dan skenario demo. Implementasi nyata ada di backend:
 * gateway Meshtastic di pos meneruskan paket node dan posisi lewat MQTT atau serial,
 * backend menulisnya sebagai Position, detak LoraNode, dan Ack. Lihat docs/LORA_DAN_PENDAKI.md.
 */
import { fractionOn, along } from './data'
import type {
  Ack,
  LoraNode,
  Position,
  SirenEvent,
  Ticket,
  Trail,
} from './schema'
import { scenarioNow } from './time'

export type Heartbeat = {
  nodeId: string
  at: number
  batteryPct: number
  rssi?: number
  snr?: number
}

/** Isi layar e-paper node lokasi. Ringkas, tapi tetap memuat sumber, jam terbit, dan jam cek. */
export type DisplayPayload = {
  volcano: string
  level: string
  line: string
  publishedAt: string
  checkedAt: string
  source: 'Sumber: MAGMA Indonesia, PVMBG'
  disclaimer: 'Bukan kanal peringatan resmi PVMBG'
  hint?: 'Tekan untuk konfirmasi'
}

type Off = () => void

export interface LoraBridge {
  onHeartbeat(cb: (h: Heartbeat) => void): Off
  onPosition(cb: (p: Position) => void): Off
  onAck(cb: (a: Ack) => void): Off
  sendDisplay(nodeId: string, payload: DisplayPayload): Promise<void>
  /** Selalu atas nama operator yang disebut; tidak pernah dipanggil otomatis. */
  triggerSiren(
    nodeId: string,
    operator: string,
    reason: string
  ): Promise<SirenEvent>
}

type World = () => {
  nodes: LoraNode[]
  tickets: Ticket[]
  positions: Position[]
  trails: Trail[]
}

export class MockLoraBridge implements LoraBridge {
  private hb = new Set<(h: Heartbeat) => void>()
  private pos = new Set<(p: Position) => void>()
  private ack = new Set<(a: Ack) => void>()
  private muted = new Set<string>()
  private timer: ReturnType<typeof setInterval> | undefined
  /** Isi layar terakhir per node, untuk kartu e-paper di halaman Perangkat. */
  readonly displays = new Map<string, DisplayPayload>()

  constructor(private world: World) {}

  onHeartbeat(cb: (h: Heartbeat) => void) {
    this.hb.add(cb)
    return () => void this.hb.delete(cb)
  }
  onPosition(cb: (p: Position) => void) {
    this.pos.add(cb)
    return () => void this.pos.delete(cb)
  }
  onAck(cb: (a: Ack) => void) {
    this.ack.add(cb)
    return () => void this.ack.delete(cb)
  }

  async sendDisplay(nodeId: string, payload: DisplayPayload) {
    await wait(600)
    this.displays.set(nodeId, payload)
  }

  async triggerSiren(
    nodeId: string,
    operator: string,
    reason: string
  ): Promise<SirenEvent> {
    const triggeredAt = scenarioNow()
    // Node membalas konfirmasi lewat LoRa setelah sirene benar-benar berbunyi.
    await wait(1200)
    return {
      nodeId,
      triggeredBy: operator,
      triggeredAt,
      reason,
      confirmedAt: scenarioNow(),
    }
  }

  /** Simulasi: petugas menekan tombol fisik di node lokasi. */
  pressAckButton(siteId: string, dispatchId: string, by?: string) {
    const a: Ack = {
      dispatchId,
      siteId,
      channel: 'lora_button',
      at: scenarioNow(),
      by,
    }
    this.ack.forEach((cb) => cb(a))
  }

  /** Simulasi: perangkat berhenti mengirim (baterai habis, terhalang punggungan). */
  mute(nodeId: string) {
    this.muted.add(nodeId)
  }
  unmute(nodeId: string) {
    this.muted.delete(nodeId)
  }
  isMuted(nodeId: string) {
    return this.muted.has(nodeId)
  }

  start(periodMs = 15_000) {
    this.stop()
    this.timer = setInterval(() => this.step(), periodMs)
  }
  stop() {
    if (this.timer) clearInterval(this.timer)
    this.timer = undefined
  }

  /** Satu putaran: detak semua node yang hidup, dan satu titik baru per pelacak aktif. */
  private step() {
    const { nodes, tickets, positions, trails } = this.world()
    const now = scenarioNow()
    for (const n of nodes) {
      if (this.muted.has(n.id)) continue
      // Node Pasar Bubrah sinyalnya lemah: detaknya sering terlambat.
      if (n.id === 'node-pasar-bubrah' && Math.random() < 0.7) continue
      const h: Heartbeat = {
        nodeId: n.id,
        at: now,
        batteryPct: Math.max(0, n.batteryPct - (Math.random() < 0.1 ? 1 : 0)),
        rssi:
          n.rssi === undefined
            ? undefined
            : Math.round(n.rssi + (Math.random() * 4 - 2)),
        snr:
          n.snr === undefined
            ? undefined
            : Math.round((n.snr + (Math.random() * 2 - 1)) * 10) / 10,
      }
      this.hb.forEach((cb) => cb(h))
      if (n.kind !== 'tracker' || !n.ticketId) continue
      const t = tickets.find((x) => x.id === n.ticketId)
      const trail = t && trails.find((x) => x.id === t.trailId)
      if (!t || !trail || t.checkedOutAt) continue
      const line = trail.geometry.coordinates as [number, number][]
      const mine = positions.filter((p) => p.ticketId === t.id)
      const last = mine.length
        ? mine.reduce((a, b) => (b.recordedAt > a.recordedAt ? b : a))
        : undefined
      const f0 = last ? fractionOn(line, [last.lon, last.lat]) : 0.05
      // Naik sampai dekat ujung, lalu turun. Yang lewat jam turun bergerak turun.
      const down = t.plannedReturnAt < now || f0 > 0.95
      const f = Math.min(0.97, Math.max(0.02, f0 + (down ? -0.006 : 0.004)))
      const [lon, lat] = along(line, f)
      const p: Position = {
        ticketId: t.id,
        source: 'lora',
        lon,
        lat,
        accuracyM: 8,
        recordedAt: now,
        receivedAt: now,
        viaNodeId: trail.gatewayNodeId,
      }
      this.pos.forEach((cb) => cb(p))
    }
  }
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
