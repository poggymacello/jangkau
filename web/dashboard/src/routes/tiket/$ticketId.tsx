import z from 'zod'
import { createFileRoute } from '@tanstack/react-router'
import { TicketIdSchema } from '@/features/jangkau/lapangan/schema'
import { TiketPage } from '@/features/jangkau/lapangan/tiket'
import { SimulasiScope } from '@/features/jangkau/components/sumber-label'

/** Tiket pendaki di HP. URL hanya memuat ID acak, tidak ada data pribadi. */
export const Route = createFileRoute('/tiket/$ticketId')({
  validateSearch: z.object({
    offline: z.coerce.number().optional().catch(undefined),
  }),
  component: function Tiket() {
    const { ticketId } = Route.useParams()
    const { offline } = Route.useSearch()
    const valid = TicketIdSchema.safeParse(ticketId)
    return (
      <SimulasiScope>
        <TiketPage
          key={`${ticketId}-${offline}`}
          ticketId={valid.success ? valid.data : ''}
          simulateOffline={offline === 1}
        />
      </SimulasiScope>
    )
  },
})
