import { createFileRoute } from '@tanstack/react-router'
import { LinimasaPage } from '@/features/jangkau/linimasa'

export const Route = createFileRoute('/_app/linimasa')({
  component: LinimasaPage,
})
