import { createFileRoute } from '@tanstack/react-router'
import { LokasiPage } from '@/features/jangkau/lokasi'

export const Route = createFileRoute('/_app/lokasi')({
  component: LokasiPage,
})
