import { createFileRoute } from '@tanstack/react-router'
import { PendakiPage } from '@/features/jangkau/lapangan/pendaki'

export const Route = createFileRoute('/_app/pendaki')({
  component: PendakiPage,
})
