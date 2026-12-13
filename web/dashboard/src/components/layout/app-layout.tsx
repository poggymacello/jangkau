import { useEffect } from 'react'
import { Outlet, useRouterState } from '@tanstack/react-router'
import { getCookie } from '@/lib/cookies'
import { cn } from '@/lib/utils'
import { LayoutProvider } from '@/context/layout-provider'
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar'
import { AppSidebar } from '@/components/layout/app-sidebar'
import { SkipToMain } from '@/components/skip-to-main'
import { mulaiApi } from '@/features/jangkau/api/store'
import { MODE_API } from '@/features/jangkau/api/sumber'
import { OperatorDialog } from '@/features/jangkau/api/ui/operator'
import { SimulasiScope } from '@/features/jangkau/components/sumber-label'
import { startLapangan } from '@/features/jangkau/lapangan/store'

/** Halaman yang tetap memakai skenario Merapi walau dasbor di mode api (tidak ada backend-nya). */
const HALAMAN_SIMULASI: Record<string, string> = {
  '/pendaki': 'Modul pendaki: SIMULASI — bukan data MAGMA',
  '/perangkat': 'Perangkat LoRa: SIMULASI — bukan data MAGMA',
  '/3d': 'Medan 3D Merapi: SIMULASI — bukan data MAGMA',
}

function Isi() {
  const path = useRouterState({ select: (s) => s.location.pathname })
  // Mode simulasi: seluruh dasbor memakai skenario Merapi. Tanpa pita global; labelnya sudah
  // ada di tiap tampilan (chip Simulasi di peta dan 3D, "Data skenario rekaan", atribusi).
  if (!MODE_API)
    return (
      <div className='flex min-h-0 flex-1 flex-col'>
        <Outlet />
      </div>
    )
  const teks = HALAMAN_SIMULASI[path.replace(/\/$/, '')]
  if (teks)
    return (
      <SimulasiScope teks={teks}>
        <div className='flex min-h-0 flex-1 flex-col'>
          <Outlet />
        </div>
      </SimulasiScope>
    )
  return <Outlet />
}

export function AppLayout() {
  // Default tertutup (rel ikon) supaya peta dapat ruang paling besar.
  const defaultOpen = getCookie('sidebar_state') === 'true'
  // Jembatan LoRa tiruan dan pemeriksa umur data berjalan selama dasbor terbuka.
  useEffect(() => startLapangan(), [])
  // Mode api: polling backend Jangkau (/api) selama dasbor terbuka.
  useEffect(() => mulaiApi(), [])
  return (
    <LayoutProvider>
      <SidebarProvider defaultOpen={defaultOpen}>
        <SkipToMain />
        <AppSidebar />
        <SidebarInset
          id='content'
          className={cn(
            '@container/content',
            'has-data-[layout=fixed]:h-svh',
            'peer-data-[variant=inset]:has-data-[layout=fixed]:h-[calc(100svh-(var(--spacing)*4))]'
          )}
        >
          <Isi />
        </SidebarInset>
        {MODE_API && <OperatorDialog />}
      </SidebarProvider>
    </LayoutProvider>
  )
}
