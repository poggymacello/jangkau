import { createFileRoute } from '@tanstack/react-router'
import { PetaPage } from '@/features/jangkau/peta'

export const Route = createFileRoute('/_app/dasbor')({
  component: PetaPage,
})
