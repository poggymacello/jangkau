import { createFileRoute } from '@tanstack/react-router'
import { DaftarPage } from '@/features/jangkau/lapangan/daftar'
import { SimulasiScope } from '@/features/jangkau/components/sumber-label'

/** Target kode QR di pos pendakian. */
export const Route = createFileRoute('/daftar/$trailId')({
  component: function Daftar() {
    const { trailId } = Route.useParams()
    return (
      <SimulasiScope>
        <DaftarPage key={trailId} trailId={trailId} />
      </SimulasiScope>
    )
  },
})
