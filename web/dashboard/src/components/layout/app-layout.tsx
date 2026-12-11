import { useEffect } from 'react'
import { Outlet } from '@tanstack/react-router'
import { startLapangan } from '@/features/jangkau/lapangan/store'
import { getCookie } from '@/lib/cookies'
import { cn } from '@/lib/utils'
import { LayoutProvider } from '@/context/layout-provider'
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar'
import { AppSidebar } from '@/components/layout/app-sidebar'
import { SkipToMain } from '@/components/skip-to-main'

export function AppLayout() {
  // Default tertutup (rel ikon) supaya peta dapat ruang paling besar.
  const defaultOpen = getCookie('sidebar_state') === 'true'
  // Jembatan LoRa tiruan dan pemeriksa umur data berjalan selama dasbor terbuka.
  useEffect(() => startLapangan(), [])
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
          <Outlet />
        </SidebarInset>
      </SidebarProvider>
    </LayoutProvider>
  )
}
