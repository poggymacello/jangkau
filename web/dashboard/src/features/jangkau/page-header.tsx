import { Header } from '@/components/layout/header'
import { LevelBadge } from './components/status'
import { VOLCANO } from './data'

export function PageHeader({ title }: { title: string }) {
  return (
    <Header>
      <h1 className='text-base font-bold tracking-tight'>{title}</h1>
      <div className='ms-auto flex items-center gap-3 text-xs text-muted-foreground'>
        <span className='hidden font-medium sm:inline'>{VOLCANO.name}</span>
        <LevelBadge level={VOLCANO.level} />
      </div>
    </Header>
  )
}
