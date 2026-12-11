import { History } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useSesiOperator } from '../client'
import { useApi } from '../store'

/**
 * Kendali replay fixture: hanya tampil bila backend berjalan di mode replay dan operator masuk.
 * Di mode live backend menjawab 404 untuk rute ini.
 */
export function ReplayControls({ className }: { className?: string }) {
  const sesi = useSesiOperator()
  const mode = useApi((s) => s.health?.mode)
  const r = useApi((s) => s.replay)
  const sibuk = useApi((s) => s.sibuk)
  const langkah = useApi((s) => s.langkahReplay)
  if (mode !== 'replay' || !sesi || !r) return null
  const habis = !r.berikut
  return (
    <div
      className={cn(
        'flex flex-wrap items-center gap-1.5 rounded-xl border bg-muted/40 p-2 text-xs',
        className
      )}
      role='group'
      aria-label='Kendali replay'
    >
      <span className='inline-flex items-center gap-1 font-semibold'>
        <History className='size-3.5' /> Replay
      </span>
      <Select
        value={r.skenario}
        onValueChange={(v) => void langkah({ skenario: v, n: 1 })}
        disabled={sibuk}
      >
        <SelectTrigger
          size='sm'
          className='h-7 w-36 text-xs'
          aria-label='Skenario replay'
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {r.skenario_tersedia.map((s) => (
            <SelectItem key={s} value={s} className='text-xs'>
              {s}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <span className='text-muted-foreground tnum'>
        {r.posisi}/{r.total}
      </span>
      <span className='ms-auto flex gap-1'>
        {(
          [
            ['Maju 1', { n: 1 }],
            ['Ke VEN', { jenis: 'VEN' }],
            ['Ke VONA', { jenis: 'VONA' }],
          ] as const
        ).map(([teks, badan]) => (
          <Button
            key={teks}
            size='sm'
            variant='outline'
            className='h-7 px-2 text-xs'
            disabled={sibuk || habis}
            onClick={() => void langkah(badan)}
          >
            {teks}
          </Button>
        ))}
      </span>
    </div>
  )
}
