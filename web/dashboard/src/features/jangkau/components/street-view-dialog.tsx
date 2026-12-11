import { useState } from 'react'
import { MapPin, Mountain } from 'lucide-react'
import { cn } from '@/lib/utils'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useJangkau } from '../store'
import { fmtMonth, panoFor, streetEmbed, streetHeadings } from '../views'

type Aim = 'site' | 'summit'

/** Foto jalan Google Street View di dekat lokasi, lewat Maps Embed API (gratis). */
export function StreetViewDialog() {
  const streetFor = useJangkau((s) => s.streetFor)
  const current = useJangkau((s) => s.sites.find((x) => x.id === s.streetFor))
  const openStreet = useJangkau((s) => s.openStreet)
  // Simpan lokasi terakhir agar isi tidak hilang saat animasi tutup.
  const [site, setSite] = useState(current)
  const [aim, setAim] = useState<Aim>('site')
  if (current && current !== site) {
    setSite(current)
    setAim('site')
  }

  const pano = site ? panoFor(site.id) : null
  const heads = site ? streetHeadings(site) : null
  const toSummit = aim === 'summit' || heads?.toSite == null
  const heading = heads ? (toSummit ? heads.toSummit : (heads.toSite ?? heads.toSummit)) : 0
  const google = pano?.by.includes('Google')

  return (
    <Dialog open={!!streetFor} onOpenChange={(o) => !o && openStreet(null)}>
      <DialogContent className='gap-3 p-3 sm:max-w-4xl sm:p-4'>
        <DialogHeader className='px-1 pe-8'>
          <DialogTitle>{site?.name}</DialogTitle>
          <DialogDescription className='text-xs'>
            {google ? 'Google Street View' : `Foto 360° oleh ${pano?.by}`}
            {pano?.date && <> · {fmtMonth(pano.date)}</>}
            {pano && pano.m >= 15 && <> · {pano.m} m dari titik</>}
          </DialogDescription>
        </DialogHeader>

        <div className='relative aspect-[4/3] overflow-hidden rounded-lg bg-muted sm:aspect-[16/9]'>
          {pano && (
            <iframe
              key={`${pano.id}-${toSummit}`}
              title={`Foto jalan ${site?.name ?? ''}`}
              src={streetEmbed(pano.id, heading, toSummit ? 8 : 0)}
              className='absolute inset-0 size-full border-0'
              loading='lazy'
              allowFullScreen
              referrerPolicy='strict-origin-when-cross-origin'
            />
          )}
        </div>

        <div className='flex flex-wrap items-center justify-between gap-2 px-1'>
          <div className='flex items-center rounded-full border p-0.5'>
            {heads?.toSite != null && (
              <AimButton active={!toSummit} onClick={() => setAim('site')}>
                <MapPin /> Hadap lokasi
              </AimButton>
            )}
            <AimButton active={toSummit} onClick={() => setAim('summit')}>
              <Mountain /> Hadap Merapi
            </AimButton>
          </div>
          <p className='text-[11px] text-muted-foreground'>Foto bisa lebih lama dari kondisi sekarang.</p>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function AimButton({
  active,
  onClick,
  children,
}: {
  active: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type='button'
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        'inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground [&_svg]:size-3.5',
        active && 'bg-primary text-primary-foreground hover:text-primary-foreground'
      )}
    >
      {children}
    </button>
  )
}
