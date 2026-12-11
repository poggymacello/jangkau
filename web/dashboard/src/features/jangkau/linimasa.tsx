import {
  Ban,
  Check,
  Clock,
  LogIn,
  LogOut,
  Megaphone,
  Mountain,
  NotebookPen,
  Phone,
  Radar,
  Send,
  Siren,
  SquareCheck,
  Trash2,
  Flame,
  WifiOff,
  Wifi,
  MapPinOff,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { Main } from '@/components/layout/main'
import { useJangkau, type TimelineEvent } from './store'
import { PageHeader } from './page-header'
import { MODE_API } from './api/sumber'
import { LinimasaApi } from './api/ui/linimasa-api'

const KIND: Record<TimelineEvent['kind'], { icon: typeof Send; cls: string }> = {
  level: { icon: Mountain, cls: 'bg-level-3 text-black' },
  zone: { icon: Radar, cls: 'bg-level-3/20 text-level-3' },
  send: { icon: Send, cls: 'bg-muted text-foreground' },
  silent: { icon: Ban, cls: 'bg-silent/15 text-silent' },
  escalate: { icon: Megaphone, cls: 'bg-silent/15 text-silent' },
  phone: { icon: Phone, cls: 'bg-received/15 text-received' },
  ack: { icon: Check, cls: 'bg-received/15 text-received' },
  erupsi: { icon: Flame, cls: 'bg-level-3 text-black' },
  checkin: { icon: LogIn, cls: 'bg-muted text-foreground' },
  checkout: { icon: LogOut, cls: 'bg-received/15 text-received' },
  overdue: { icon: Clock, cls: 'bg-waiting/20 text-waiting' },
  tracker: { icon: MapPinOff, cls: 'bg-waiting/20 text-waiting' },
  node_offline: { icon: WifiOff, cls: 'bg-silent/15 text-silent' },
  node_online: { icon: Wifi, cls: 'bg-received/15 text-received' },
  siren: { icon: Siren, cls: 'bg-silent text-white' },
  lora_ack: { icon: SquareCheck, cls: 'bg-received/15 text-received' },
  kontak: { icon: NotebookPen, cls: 'bg-muted text-foreground' },
  retensi: { icon: Trash2, cls: 'bg-muted text-muted-foreground' },
}


export function LinimasaPage() {
  return MODE_API ? <LinimasaApi /> : <LinimasaSimulasi />
}

function LinimasaSimulasi() {
  const events = useJangkau((s) => s.events)
  return (
    <>
      <PageHeader title='Linimasa' />
      <Main className='max-w-2xl'>
        <ol className='relative'>
          <span aria-hidden className='absolute top-2 bottom-2 left-[4.75rem] w-px bg-border' />
          {events.map((e, i) => {
            const k = KIND[e.kind]
            const Icon = k.icon
            return (
              <li key={e.id} className='relative flex gap-4 py-3'>
                <time className={cn('w-12 shrink-0 pt-1.5 text-end text-sm font-semibold tnum', i > 0 && 'text-muted-foreground')}>
                  {e.time}
                </time>
                <span className={cn('relative z-10 grid size-8 shrink-0 place-items-center rounded-full ring-4 ring-background', k.cls)}>
                  <Icon className='size-3.5' />
                </span>
                <div className='min-w-0 pt-1'>
                  <div className='text-sm font-semibold'>{e.title}</div>
                  {e.detail && <div className='mt-0.5 text-sm text-muted-foreground'>{e.detail}</div>}
                </div>
              </li>
            )
          })}
        </ol>
      </Main>
    </>
  )
}
