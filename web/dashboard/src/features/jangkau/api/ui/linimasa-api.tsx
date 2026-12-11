/**
 * Linimasa (mode api): kejadian VAR/VEN/VONA dari GET /api/gunung/{kode}/kejadian dengan
 * tampilan linimasa Ari. Teks resmi ditampilkan verbatim.
 */
import { useMemo } from 'react'
import {
  AlertTriangle,
  CloudFog,
  ExternalLink,
  Flame,
  FlaskConical,
  Mountain,
  Radar,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Main } from '@/components/layout/main'
import { Attribution } from '../../components/attribution'
import { PageHeader } from '../../page-header'
import { useJangkau } from '../../store'
import { kejadianKeLinimasa, urlResmi, type JenisItem } from '../mappers'
import { useApi } from '../store'
import { ReplayControls } from './replay'

const KIND: Record<JenisItem, { icon: typeof Mountain; cls: string }> = {
  level: { icon: Mountain, cls: 'bg-level-3/20 text-level-3' },
  erupsi: { icon: Flame, cls: 'bg-level-3 text-black' },
  abu: { icon: CloudFog, cls: 'bg-muted text-foreground' },
  status: { icon: Radar, cls: 'bg-muted text-foreground' },
}

export function LinimasaApi() {
  const kejadian = useApi((s) => s.kejadian)
  const zonaKejadian = useApi((s) => s.zona?.properties.kejadian_id ?? null)
  const galat = useApi((s) => s.galat)
  const memuat = useApi((s) => s.memuat)
  const lapangan = useJangkau((s) => s.events)
  const items = useMemo(
    () => kejadianKeLinimasa(kejadian?.data ?? [], zonaKejadian),
    [kejadian, zonaKejadian]
  )
  return (
    <>
      <PageHeader title='Linimasa' />
      <Main className='max-w-2xl'>
        {galat && (
          <Alert variant='destructive' className='mb-4'>
            <AlertTriangle />
            <AlertDescription>{galat}</AlertDescription>
          </Alert>
        )}
        <ReplayControls className='mb-4' />
        {!items.length ? (
          <div className='rounded-xl border border-dashed px-4 py-6 text-sm'>
            <div className='font-semibold'>
              {memuat
                ? 'Memuat kejadian…'
                : 'Belum ada kejadian tersimpan untuk gunung ini.'}
            </div>
            {!memuat && (
              <p className='mt-1 text-xs text-muted-foreground'>
                VAR, VEN, dan VONA muncul di sini begitu diterima backend.
              </p>
            )}
          </div>
        ) : (
          <ol className='relative'>
            <span
              aria-hidden
              className='absolute top-2 bottom-2 left-[4.75rem] w-px bg-border'
            />
            {items.map((e, i) => {
              const k = KIND[e.kind]
              const Icon = k.icon
              const url = urlResmi(e.urlResmi)
              return (
                <li key={e.id} className='relative flex gap-4 py-3'>
                  <time
                    dateTime={e.waktuIso}
                    className={cn(
                      'w-12 shrink-0 pt-1.5 text-end text-sm font-semibold tnum',
                      i > 0 && 'text-muted-foreground'
                    )}
                  >
                    {e.jam}
                    <span className='block text-[10px] font-normal text-muted-foreground'>
                      {e.tanggal}
                    </span>
                  </time>
                  <span
                    className={cn(
                      'relative z-10 grid size-8 shrink-0 place-items-center rounded-full ring-4 ring-background',
                      k.cls
                    )}
                  >
                    <Icon className='size-3.5' />
                  </span>
                  <div className='min-w-0 pt-1'>
                    <div className='flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold'>
                      <span>{e.jenis}</span>
                      {e.levelTeks && (
                        <span className='rounded-full bg-muted px-2 py-0.5 text-xs font-semibold'>
                          {e.levelTeks}
                        </span>
                      )}
                      <span className='text-xs font-normal text-muted-foreground'>
                        WIB · no. {e.nomor}
                      </span>
                    </div>
                    {e.sumberZona && (
                      <div className='mt-1 text-xs font-semibold text-level-3'>
                        Sumber zona yang berlaku
                      </div>
                    )}
                    {e.catatanStatus && (
                      <div className='mt-1 text-xs text-muted-foreground'>
                        {e.catatanStatus}
                      </div>
                    )}
                    {e.teks && (
                      <blockquote
                        lang={e.jenis === 'VONA' ? 'en' : 'id'}
                        className='mt-1.5 text-sm whitespace-pre-line text-muted-foreground'
                      >
                        {e.teks}
                      </blockquote>
                    )}
                    {e.rekomendasi && (
                      <details className='mt-1.5 text-sm'>
                        <summary className='cursor-pointer text-xs font-semibold'>
                          Rekomendasi dalam laporan ini
                        </summary>
                        <p className='mt-1 whitespace-pre-line text-muted-foreground'>
                          {e.rekomendasi}
                        </p>
                      </details>
                    )}
                    {e.jenis === 'VONA' && (
                      <p className='mt-1 text-[11px] text-muted-foreground'>
                        Arah dan sebaran abu tidak dimodelkan Jangkau.
                      </p>
                    )}
                    {url && (
                      <a
                        href={url}
                        target='_blank'
                        rel='noopener noreferrer'
                        className='mt-1 inline-flex items-center gap-1 text-xs font-semibold underline-offset-4 hover:underline'
                      >
                        Laporan resmi di MAGMA{' '}
                        <ExternalLink className='size-3' />
                      </a>
                    )}
                  </div>
                </li>
              )
            })}
          </ol>
        )}

        {lapangan.length > 0 && (
          <section className='mt-8 rounded-xl border border-dashed p-4'>
            <h2 className='inline-flex items-center gap-1.5 text-xs font-extrabold tracking-wider uppercase'>
              <FlaskConical className='size-3.5' /> Catatan modul lapangan
              (simulasi, bukan data MAGMA)
            </h2>
            <ul className='mt-2 space-y-1.5 text-sm'>
              {lapangan.map((e) => (
                <li key={e.id} className='flex gap-3'>
                  <span className='w-12 shrink-0 text-end text-muted-foreground tnum'>
                    {e.time}
                  </span>
                  <span>
                    {e.title}
                    {e.detail && (
                      <span className='block text-xs text-muted-foreground'>
                        {e.detail}
                      </span>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <Attribution className='mt-8 border-t pt-4' />
      </Main>
    </>
  )
}
