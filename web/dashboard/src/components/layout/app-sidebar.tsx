import { useEffect } from 'react'
import { Link } from '@tanstack/react-router'
import { FlaskConical, Moon, Sun, Play } from 'lucide-react'
import { useLayout } from '@/context/layout-provider'
import { useTheme } from '@/context/theme-provider'
import { Logo } from '@/assets/logo'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from '@/components/ui/sidebar'
import { ROLES, useJangkau, type Mode, type RoleId } from '@/features/jangkau/store'
import { SCENARIOS, useLapangan, type ScenarioId } from '@/features/jangkau/lapangan/store'
import { MODE_API } from '@/features/jangkau/api/sumber'
import { OperatorMenu } from '@/features/jangkau/api/ui/operator'
import { sidebarData } from './data/sidebar-data'
import { NavGroup } from './nav-group'

function ScenarioMenu() {
  const mode = useJangkau((s) => s.mode)
  const setMode = useJangkau((s) => s.setMode)
  const role = useJangkau((s) => s.role)
  const setRole = useJangkau((s) => s.setRole)
  const run = useLapangan((s) => s.run)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <SidebarMenuButton tooltip={MODE_API ? 'Simulasi pendaki & LoRa' : 'Skenario demo'}>
          <FlaskConical />
          <span>
            {MODE_API
              ? 'Simulasi pendaki & LoRa'
              : `Skenario: ${mode === 'live' ? 'normal' : 'data basi'}`}
          </span>
        </SidebarMenuButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent side='right' align='end' className='w-72'>
        {/* Mode api: umur data dan peran berasal dari backend, jadi pilihan demo ini disembunyikan. */}
        {!MODE_API && (
          <>
            <DropdownMenuLabel className='text-xs text-muted-foreground'>Skenario demo</DropdownMenuLabel>
            <DropdownMenuRadioGroup value={mode} onValueChange={(v) => setMode(v as Mode)}>
              <DropdownMenuRadioItem value='live'>Normal</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value='stale'>Data basi (47 menit)</DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
            <DropdownMenuSeparator />
          </>
        )}
        <DropdownMenuLabel className='text-xs text-muted-foreground'>
          {MODE_API ? 'Simulasi pendaki & LoRa (bukan data MAGMA)' : 'Simulasi'}
        </DropdownMenuLabel>
        {(Object.keys(SCENARIOS) as ScenarioId[]).map((id) => (
          <DropdownMenuItem key={id} onSelect={() => run(id)} className='items-start'>
            <Play className='mt-0.5' />
            <span className='grid'>
              <span>{SCENARIOS[id].label}</span>
              <span className='text-xs text-muted-foreground'>{SCENARIOS[id].hint}</span>
            </span>
          </DropdownMenuItem>
        ))}
        {!MODE_API && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuLabel className='text-xs text-muted-foreground'>Peran demo</DropdownMenuLabel>
            <DropdownMenuRadioGroup value={role} onValueChange={(v) => setRole(v as RoleId)}>
              {(Object.keys(ROLES) as RoleId[]).map((r) => (
                <DropdownMenuRadioItem key={r} value={r}>
                  <span className='grid'>
                    <span>{ROLES[r].name}</span>
                    <span className='text-xs text-muted-foreground'>{ROLES[r].title}</span>
                  </span>
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme()
  const dark = resolvedTheme === 'dark'
  useEffect(() => {
    document
      .querySelector("meta[name='theme-color']")
      ?.setAttribute('content', dark ? '#1c1a17' : '#fbfaf8')
  }, [dark])
  return (
    <SidebarMenuButton tooltip={dark ? 'Tema terang' : 'Tema gelap'} onClick={() => setTheme(dark ? 'light' : 'dark')}>
      {dark ? <Sun /> : <Moon />}
      <span>{dark ? 'Tema terang' : 'Tema gelap'}</span>
    </SidebarMenuButton>
  )
}

export function AppSidebar() {
  const { collapsible, variant } = useLayout()
  return (
    <Sidebar collapsible={collapsible} variant={variant}>
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size='lg' asChild tooltip='Jangkau'>
              <Link to='/dasbor'>
                <Logo className='size-8 shrink-0' />
                <span className='grid leading-tight group-data-[collapsible=icon]:hidden'>
                  <span className='text-sm font-extrabold tracking-tight'>Jangkau</span>
                  <span className='text-xs text-muted-foreground'>BPBD Kabupaten Contoh</span>
                </span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        {sidebarData.navGroups.map((props) => (
          <NavGroup key={props.title} {...props} />
        ))}
      </SidebarContent>
      <SidebarFooter>
        <SidebarMenu>
          {MODE_API && (
            <SidebarMenuItem>
              <OperatorMenu />
            </SidebarMenuItem>
          )}
          <SidebarMenuItem>
            <ScenarioMenu />
          </SidebarMenuItem>
          <SidebarMenuItem>
            <ThemeToggle />
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}
