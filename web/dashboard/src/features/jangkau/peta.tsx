import { FlaskConical } from 'lucide-react'
import { SidebarTrigger } from '@/components/ui/sidebar'
import { Attribution } from './components/attribution'
import { BasemapSwitcher, FieldToggle } from './components/basemap-switcher'
import { FieldLegend } from './lapangan/field-layers'
import { OpsPanel } from './components/ops-panel'
import { PhoneDialog } from './components/phone-dialog'
import { StreetViewDialog } from './components/street-view-dialog'
import { OpsMap } from './components/zone-map'
import { useJangkau } from './store'
import { MODE_API } from './api/sumber'
import { ApiOpsPanel } from './api/ui/ops-panel-api'
import { ApiOpsMap } from './api/ui/zone-map-api'
import { useLapangan } from './lapangan/store'
import { SimulasiChip } from './components/sumber-label'

export function ProtoChip() {
  return (
    <span className='inline-flex items-center gap-1.5 rounded-full border bg-background/85 px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap text-muted-foreground shadow-sm backdrop-blur'>
      <FlaskConical className='size-3' /> Simulasi
    </span>
  )
}

/** Mode api: lapisan pendaki & LoRa tidak punya backend, jadi diberi label simulasi saat tampil. */
function FieldChip() {
  const on = useLapangan((s) => s.layer)
  return on ? <SimulasiChip teks='Pendaki & LoRa: simulasi Merapi' /> : null
}

export function PetaPage() {
  const base = useJangkau((s) => s.base)
  const setBase = useJangkau((s) => s.setBase)
  const threeD = useJangkau((s) => s.threeD)
  const setThreeD = useJangkau((s) => s.setThreeD)
  return (
    <div
      data-layout='fixed'
      className='relative flex flex-col md:h-full md:overflow-hidden md:rounded-xl'
    >
      <div className='relative h-[58svh] md:absolute md:inset-0 md:h-auto'>
        {MODE_API ? <ApiOpsMap className='h-full' /> : <OpsMap className='h-full' />}
        <div className='pointer-events-none absolute inset-x-3 top-3 flex items-start justify-between md:left-auto'>
          <SidebarTrigger
            variant='outline'
            className='pointer-events-auto bg-background/85 backdrop-blur md:hidden'
          />
          <div className='pointer-events-auto flex flex-wrap items-center justify-end gap-1.5'>
            <BasemapSwitcher
              base={base}
              onBase={setBase}
              threeD={threeD}
              onThreeD={setThreeD}
            />
            <FieldToggle />
            {MODE_API ? <FieldChip /> : <ProtoChip />}
            <div className='hidden basis-full justify-end md:flex'>
              <FieldLegend />
            </div>
          </div>
        </div>
        <div className='pointer-events-none absolute right-12 bottom-3 left-[420px] hidden md:block'>
          <Attribution className='pointer-events-auto w-fit rounded-xl border bg-background/85 px-3 py-2 text-[10px] shadow-sm backdrop-blur min-[1360px]:text-[11px]' />
        </div>
      </div>
      {MODE_API ? (
        <ApiOpsPanel className='md:absolute md:top-3 md:bottom-3 md:left-3 md:w-[396px]' />
      ) : (
        <OpsPanel className='md:absolute md:top-3 md:bottom-3 md:left-3 md:w-[396px]' />
      )}
      <Attribution className='border-t px-5 py-4 md:hidden' />
      <PhoneDialog />
      <StreetViewDialog />
    </div>
  )
}
