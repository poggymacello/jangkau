import { createFileRoute } from '@tanstack/react-router'
import { Medan3DPage } from '@/features/jangkau/medan-3d'

/** ?lokasi=<id> membuka pandangan dari lokasi itu. */
type Search = { lokasi?: string }

export const Route = createFileRoute('/_app/3d')({
  validateSearch: (s: Record<string, unknown>): Search =>
    typeof s.lokasi === 'string' ? { lokasi: s.lokasi } : {},
  component: Medan3DPage,
})
