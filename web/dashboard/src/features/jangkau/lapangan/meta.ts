import type { Age, HeartbeatState, TicketStatus } from './store'

/** Warna umur posisi, setara token received/waiting/unsent di tema (untuk layer MapLibre). */
export const AGE_COLOR: Record<Age, string> = {
  fresh: '#2f9e5b',
  aging: '#e0a030',
  stale: '#8f877e',
}
export const HB_COLOR: Record<HeartbeatState, string> = {
  online: '#2f9e5b',
  late: '#e0a030',
  offline: '#d4442e',
}
export const HB_LABEL: Record<HeartbeatState, string> = {
  online: 'Online',
  late: 'Terlambat',
  offline: 'Offline',
}
export const TRAIL_COLOR = '#0f766e'

export const TICKET_STATUS: Record<
  TicketStatus,
  { label: string; cls: string }
> = {
  di_jalur: {
    label: 'Di jalur',
    cls: 'bg-received/12 text-received ring-received/30',
  },
  lewat: {
    label: 'Melewati jam turun',
    cls: 'bg-waiting/15 text-[color-mix(in_oklab,var(--waiting)_70%,var(--foreground))] ring-waiting/40',
  },
  turun: {
    label: 'Sudah turun',
    cls: 'bg-muted text-muted-foreground ring-border',
  },
}

export const KIND_LABEL = {
  gateway: 'Gateway',
  site_node: 'Node lokasi',
  tracker: 'Pelacak',
} as const
export const CAP_LABEL = {
  siren: 'Sirene',
  display: 'Layar',
  ack_button: 'Tombol',
  gps: 'GPS',
} as const
