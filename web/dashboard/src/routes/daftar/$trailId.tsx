import { createFileRoute } from '@tanstack/react-router'
import { DaftarPage } from '@/features/jangkau/lapangan/daftar'

/** Target kode QR di pos pendakian. */
export const Route = createFileRoute('/daftar/$trailId')({
  component: function Daftar() {
    const { trailId } = Route.useParams()
    return <DaftarPage key={trailId} trailId={trailId} />
  },
})
