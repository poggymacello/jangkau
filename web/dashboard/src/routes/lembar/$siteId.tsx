import z from 'zod'
import { createFileRoute } from '@tanstack/react-router'
import { LembarPage } from '@/features/jangkau/lembar'

export const Route = createFileRoute('/lembar/$siteId')({
  validateSearch: z.object({ offline: z.coerce.number().optional().catch(undefined) }),
  component: function Lembar() {
    const { siteId } = Route.useParams()
    const { offline } = Route.useSearch()
    return <LembarPage key={`${siteId}-${offline}`} siteId={siteId} offline={offline === 1} />
  },
})
