import { Header } from '@/components/layout/header'
import { angkaLevel } from './api/mappers'
import { gunungAktif, kejadianLevelReplay, useApi } from './api/store'
import { MODE_API, useTampilSimulasi } from './api/sumber'
import { LevelBadge, LevelTeks } from './components/status'
import { SimulasiChip } from './components/sumber-label'
import { VOLCANO } from './data'

export function PageHeader({ title }: { title: string }) {
  const simulasi = useTampilSimulasi()
  const g = useApi(gunungAktif)
  const lvReplay = useApi(kejadianLevelReplay)
  return (
    <Header>
      <h1 className='text-base font-bold tracking-tight'>{title}</h1>
      <div className='ms-auto flex items-center gap-3 text-xs text-muted-foreground'>
        {simulasi ? (
          <>
            {/* mode simulasi tanpa pita global: chip yang sama dengan di peta */}
            {!MODE_API && <SimulasiChip />}
            <span className='hidden font-medium sm:inline'>{VOLCANO.name}</span>
            <LevelBadge level={VOLCANO.level} />
          </>
        ) : g ? (
          <>
            <span className='hidden font-medium sm:inline'>{g.nama}</span>
            <LevelTeks
              teks={lvReplay?.level_teks ?? g.status_teks}
              level={angkaLevel(
                lvReplay?.level_teks ?? g.status_teks,
                lvReplay ? null : g.level
              )}
            />
          </>
        ) : null}
      </div>
    </Header>
  )
}
