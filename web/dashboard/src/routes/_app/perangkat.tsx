import { createFileRoute } from '@tanstack/react-router'
import { PerangkatPage } from '@/features/jangkau/lapangan/perangkat'

export const Route = createFileRoute('/_app/perangkat')({
  component: PerangkatPage,
})
