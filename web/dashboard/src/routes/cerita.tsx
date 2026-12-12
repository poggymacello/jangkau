import { createFileRoute } from '@tanstack/react-router'
import { CeritaPage } from '@/features/cerita'

/** ?p=0.6 membuka cerita langsung di posisi itu (untuk debug dan rekaman). */
type Search = { p?: number }

export const Route = createFileRoute('/cerita')({
  validateSearch: (s: Record<string, unknown>): Search => {
    const p = Number(s.p)
    return s.p !== undefined && Number.isFinite(p) ? { p: Math.min(1, Math.max(0, p)) } : {}
  },
  component: CeritaPage,
})
