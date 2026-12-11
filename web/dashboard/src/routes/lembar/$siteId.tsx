import z from 'zod'
import { createFileRoute } from '@tanstack/react-router'
import { LembarPage } from '@/features/jangkau/lembar'
import { SimulasiScope } from '@/features/jangkau/components/sumber-label'

export const Route = createFileRoute('/lembar/$siteId')({
  validateSearch: z.object({ offline: z.coerce.number().optional().catch(undefined) }),
  component: function Lembar() {
    const { siteId } = Route.useParams()
    const { offline } = Route.useSearch()
    return (
      <SimulasiScope teks='Pratinjau lembar: SIMULASI — bukan data MAGMA'>
        <LembarPage key={`${siteId}-${offline}`} siteId={siteId} offline={offline === 1} />
      </SimulasiScope>
    )
  },
})
