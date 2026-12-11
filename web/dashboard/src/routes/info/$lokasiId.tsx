import { createFileRoute } from '@tanstack/react-router'
import { InfoLokasi } from '@/features/jangkau/api/ui/info-lokasi'

/** Halaman info resmi publik per lokasi. Tujuan kode QR yang ditempel di lokasi. */
export const Route = createFileRoute('/info/$lokasiId')({
  component: function Info() {
    const { lokasiId } = Route.useParams()
    return <InfoLokasi key={lokasiId} lokasiId={lokasiId} />
  },
})
