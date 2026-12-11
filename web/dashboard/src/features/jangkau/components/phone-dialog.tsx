import { useState } from 'react'
import { Phone } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { useJangkau } from '../store'

export function PhoneDialog() {
  const phoneFor = useJangkau((s) => s.phoneFor)
  const current = useJangkau((s) => s.sites.find((x) => x.id === s.phoneFor))
  // Simpan lokasi terakhir agar judul tidak kosong saat animasi tutup.
  const [site, setSite] = useState(current)
  if (current && current !== site) setSite(current)
  const openPhone = useJangkau((s) => s.openPhone)
  const recordPhone = useJangkau((s) => s.recordPhone)
  const [note, setNote] = useState('')
  const [error, setError] = useState(false)

  const close = () => {
    openPhone(null)
    setNote('')
    setError(false)
  }

  return (
    <Dialog open={!!phoneFor} onOpenChange={(o) => !o && close()}>
      <DialogContent className='sm:max-w-md'>
        <DialogHeader>
          <div className='mb-2 grid size-10 place-items-center rounded-full bg-muted'>
            <Phone className='size-4' />
          </div>
          <DialogTitle>{site?.name}</DialogTitle>
          <DialogDescription>
            Catat bahwa {site?.lead.toLowerCase()} sudah dihubungi dan menerima informasi.
          </DialogDescription>
        </DialogHeader>
        <form
          id='phone-form'
          onSubmit={(e) => {
            e.preventDefault()
            if (note.trim().length < 3 || !site) return setError(true)
            recordPhone(site.id, note.trim())
            setNote('')
            setError(false)
          }}
        >
          <Textarea
            autoFocus
            value={note}
            onChange={(e) => {
              setNote(e.target.value)
              if (error) setError(false)
            }}
            placeholder='Contoh: Kepala sekolah sudah dihubungi, siswa dipulangkan.'
            aria-invalid={error}
            aria-describedby='phone-note-hint'
            className='min-h-24'
          />
          <p id='phone-note-hint' className={error ? 'mt-1.5 text-xs text-destructive' : 'mt-1.5 text-xs text-muted-foreground'}>
            {error ? 'Catatan wajib diisi.' : 'Wajib. Tercatat di linimasa.'}
          </p>
        </form>
        <DialogFooter>
          <Button variant='ghost' onClick={close}>
            Batal
          </Button>
          <Button type='submit' form='phone-form'>
            Simpan sebagai diterima
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
