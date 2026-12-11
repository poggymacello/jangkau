import { cn } from '@/lib/utils'
import { useJangkau } from '../store'

/** Umur data. Live: hijau berdenyut. Basi: merah. */
export function Fresh({ className }: { className?: string }) {
  const stale = useJangkau((s) => s.mode === 'stale')
  return (
    <span className={cn('inline-flex items-center gap-1.5', stale && 'font-semibold text-silent', className)}>
      <span className='relative inline-flex size-1.5'>
        {!stale && <span className='animate-jk-ping absolute inset-0 rounded-full bg-received' />}
        <span className={cn('relative size-full rounded-full', stale ? 'bg-silent' : 'bg-received')} />
      </span>
      Dicek Jangkau: {stale ? '47 menit lalu' : '2 menit lalu'}
    </span>
  )
}
