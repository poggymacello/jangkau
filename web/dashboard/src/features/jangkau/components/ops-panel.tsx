import { useState } from 'react'
import { Send } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import { fmtKm, ORDER, RECOMMENDATION, VOLCANO, type Site } from '../data'
import { countSites, useJangkau } from '../store'
import { Fresh } from './fresh'
import { CraterMark, LevelBadge, StatusDot } from './status'


function rightLabel(s: Site) {
  switch (s.status) {
    case 'received':
      return <span className='text-muted-foreground tnum'>{s.channel === 'phone' ? `telp ${s.ackAt}` : s.channel === 'lora' ? `LoRa ${s.ackAt}` : s.ackAt}</span>
    case 'silent':
      return <span className='font-semibold text-silent'>diam</span>
    case 'escalated':
      return <span className='font-semibold text-silent'>eskalasi</span>
    case 'waiting':
      return <span className='font-semibold text-waiting'>menunggu</span>
    case 'unsent':
      return <span className='rounded-full bg-level-3/15 px-2 py-0.5 font-semibold text-level-3'>baru</span>
  }
}

export function SiteRow({ site }: { site: Site }) {
  const selected = useJangkau((s) => s.selectedId === site.id)
  const hover = useJangkau((s) => s.hover)
  const focusSite = useJangkau((s) => s.focusSite)
  return (
    <li>
      <button
        type='button'
        data-selected={selected || undefined}
        onMouseEnter={() => hover(site.id)}
        onMouseLeave={() => hover(null)}
        onFocus={() => hover(site.id)}
        onBlur={() => hover(null)}
        onClick={() => focusSite(site.id)}
        className='flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-start transition-colors hover:bg-accent focus-visible:bg-accent focus-visible:outline-none data-[selected]:bg-accent'
      >
        <StatusDot status={site.status} ping={site.status === 'unsent'} />
        <span className='min-w-0 flex-1'>
          <span className='block truncate text-sm font-medium'>{site.name}</span>
          <span className='block truncate text-xs text-muted-foreground'>
            {site.type} · <span className='tnum'>{fmtKm(site.km)} km</span>
          </span>
        </span>
        <span className='shrink-0 text-xs'>{rightLabel(site)}</span>
      </button>
    </li>
  )
}

export function Bar({ c }: { c: ReturnType<typeof countSites> }) {
  const seg = [
    { n: c.received, cls: 'bg-received' },
    { n: c.waiting, cls: 'bg-waiting' },
    { n: c.silent, cls: 'bg-silent' },
    { n: c.unsent, cls: 'bg-unsent/35' },
  ]
  return (
    <div className='mt-4 flex h-2 gap-0.5 overflow-hidden rounded-full'>
      {seg.map(
        (s, i) =>
          s.n > 0 && (
            <div
              key={i}
              className={cn('h-full transition-[flex-grow] duration-500', s.cls)}
              style={{ flexGrow: s.n }}
            />
          )
      )}
    </div>
  )
}

export function OpsPanel({ className }: { className?: string }) {
  const sites = useJangkau((s) => s.sites)
  const mode = useJangkau((s) => s.mode)
  const sendNew = useJangkau((s) => s.sendNew)
  const [tab, setTab] = useState<'todo' | 'all'>('todo')
  const [more, setMore] = useState(false)
  const c = countSites(sites)
  const stale = mode === 'stale'
  const todo = sites.filter((s) => s.status !== 'received')
  const list = [...(tab === 'todo' ? todo : sites)].sort(
    (a, b) => ORDER[a.status] - ORDER[b.status] || a.km - b.km
  )

  const legend = [
    { label: 'diterima', n: c.received, status: 'received' as const },
    { label: 'menunggu', n: c.waiting, status: 'waiting' as const },
    { label: 'diam', n: c.silent, status: 'silent' as const },
    { label: 'belum dikirim', n: c.unsent, status: 'unsent' as const },
  ].filter((l) => l.n > 0)

  return (
    <aside
      className={cn(
        'flex flex-col overflow-hidden bg-card text-card-foreground',
        'md:rounded-2xl md:border md:shadow-[0_8px_30px_rgb(0_0_0/0.08)]',
        className
      )}
    >
      {stale && (
        <div className='stale-stripes border-b px-5 py-2.5 text-xs font-extrabold tracking-wider text-foreground'>
          DATA MUNGKIN BASI
          <span className='ms-2 font-medium tracking-normal text-muted-foreground'>
            Tombol kirim disembunyikan
          </span>
        </div>
      )}

      <header className='px-5 pt-5'>
        <div className='flex items-center justify-between gap-3'>
          <div className='flex min-w-0 items-center gap-2'>
            <CraterMark className='size-4 shrink-0' />
            <h1 className='truncate text-lg font-bold tracking-tight'>{VOLCANO.name}</h1>
          </div>
          <LevelBadge level={VOLCANO.level} />
        </div>
        <div className='mt-1.5 flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground'>
          <span>
            Zona <span className='font-semibold text-foreground tnum'>{VOLCANO.zoneKm} km</span>
          </span>
          <Fresh />
        </div>
      </header>

      <section className={cn('px-5 pt-6', stale && 'opacity-60')}>
        <div className='flex items-baseline gap-2'>
          <span className='text-6xl leading-none font-extrabold tracking-tighter tnum'>{c.received}</span>
          <span className='text-xl font-semibold text-muted-foreground tnum'>/ {c.total}</span>
        </div>
        <p className='mt-1.5 text-sm text-muted-foreground'>lokasi di zona sudah menerima lembar</p>
        <Bar c={c} />
        <ul className='mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs'>
          {legend.map((l) => (
            <li key={l.label} className='inline-flex items-center gap-1.5'>
              <StatusDot status={l.status} className='size-2' />
              <span className='font-semibold tnum'>{l.n}</span>
              <span className='text-muted-foreground'>{l.label}</span>
            </li>
          ))}
        </ul>
      </section>

      {c.unsent > 0 && !stale && (
        <div className='mx-5 mt-5 flex items-center gap-3 rounded-xl bg-level-3/12 p-3 ps-4 ring-1 ring-level-3/30'>
          <div className='min-w-0 flex-1'>
            <div className='text-sm font-semibold'>
              {VOLCANO.change.rivers} {VOLCANO.change.from} → {VOLCANO.change.to} km
            </div>
            <div className='text-xs text-muted-foreground'>
              <span className='tnum'>{c.unsent}</span> lokasi baru belum dikirimi
            </div>
          </div>
          <Button size='sm' onClick={sendNew} className='rounded-lg'>
            <Send /> Kirim
          </Button>
        </div>
      )}

      <div className='mt-5 flex items-center gap-1 px-5' role='tablist' aria-label='Daftar lokasi'>
        {(
          [
            ['todo', 'Perlu tindakan', todo.length],
            ['all', 'Semua', sites.length],
          ] as const
        ).map(([key, label, n]) => (
          <button
            key={key}
            role='tab'
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className='rounded-full px-3 py-1.5 text-xs font-semibold text-muted-foreground transition-colors hover:text-foreground aria-selected:bg-primary aria-selected:text-primary-foreground'
          >
            {label} <span className='tnum opacity-70'>{n}</span>
          </button>
        ))}
      </div>

      <ScrollArea className='mt-2 min-h-0 flex-1 px-2'>
        {list.length ? (
          <ul className='pb-2'>
            {list.map((s) => (
              <SiteRow key={s.id} site={s} />
            ))}
          </ul>
        ) : (
          <p className='px-3 py-10 text-center text-sm text-muted-foreground'>
            Semua lokasi sudah menerima.
          </p>
        )}
      </ScrollArea>

      <footer className='border-t px-5 py-4'>
        <div className='flex items-center justify-between text-xs'>
          <span className='font-semibold'>Teks rekomendasi resmi</span>
          <span className='text-muted-foreground tnum'>{VOLCANO.publishedAt} WIB</span>
        </div>
        <blockquote className={cn('mt-1.5 text-[13px] leading-relaxed text-muted-foreground', !more && 'line-clamp-2')}>
          {RECOMMENDATION.map((r, i) => (
            <p key={i} className={i ? 'mt-1.5' : undefined}>
              {i + 1}. {r}
            </p>
          ))}
        </blockquote>
        <button
          type='button'
          onClick={() => setMore((m) => !m)}
          className='mt-1 text-xs font-semibold underline-offset-4 hover:underline'
        >
          {more ? 'Ringkas' : 'Baca lengkap'}
        </button>
        <p className='mt-2 text-[11px] text-muted-foreground'>
          Lebar koridor sungai tidak disebut teks. Peta memakai 1,2 km di kiri dan kanan alur,
          angka bawaan Jangkau, bukan dari PVMBG.
        </p>
      </footer>
    </aside>
  )
}
