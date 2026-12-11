import { type AckStatus } from '../data'

export const STATUS: Record<AckStatus, { label: string; dot: string; text: string }> = {
  received: { label: 'Diterima', dot: 'bg-received', text: 'text-received' },
  waiting: { label: 'Menunggu', dot: 'bg-waiting', text: 'text-waiting' },
  silent: { label: 'Tidak merespons', dot: 'bg-silent', text: 'text-silent' },
  escalated: { label: 'Dieskalasi', dot: 'bg-silent', text: 'text-silent' },
  unsent: { label: 'Belum dikirim', dot: 'bg-unsent', text: 'text-muted-foreground' },
}
