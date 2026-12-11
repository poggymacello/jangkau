import { createFileRoute } from '@tanstack/react-router'
import { LembarToken } from '@/features/jangkau/api/ui/lembar-token'

/** Lembar lokasi nyata. Tautan /l/{token} dibuat backend saat operator mengirim paket. */
export const Route = createFileRoute('/l/$token')({
  component: function Lembar() {
    const { token } = Route.useParams()
    return <LembarToken key={token} token={token} />
  },
})
