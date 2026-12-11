import { useState } from 'react'
import { KeyRound, LogOut, UserRound } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { SidebarMenuButton } from '@/components/ui/sidebar'
import { operator, pesanDari, useSesiOperator } from '../client'
import { useApi } from '../store'

/** Dialog masuk operator BPBD. Sandi hanya dikirim ke backend Jangkau, tidak disimpan. */
export function OperatorDialog() {
  const buka = useApi((s) => s.bukaMasuk)
  const setBuka = useApi((s) => s.setBukaMasuk)
  const [nama, setNama] = useState('')
  const [sandi, setSandi] = useState('')
  const [galat, setGalat] = useState<string | null>(null)
  const [sibuk, setSibuk] = useState(false)

  const tutup = () => {
    setBuka(false)
    setSandi('')
    setGalat(null)
  }

  return (
    <Dialog open={buka} onOpenChange={(o) => !o && tutup()}>
      <DialogContent className='sm:max-w-sm'>
        <DialogHeader>
          <div className='mb-2 grid size-10 place-items-center rounded-full bg-muted'>
            <KeyRound className='size-4' />
          </div>
          <DialogTitle>Masuk operator</DialogTitle>
          <DialogDescription>
            Untuk menyetujui zona, mengirim lembar, dan mengendalikan replay.
          </DialogDescription>
        </DialogHeader>
        <form
          id='form-operator'
          className='grid gap-3'
          onSubmit={async (e) => {
            e.preventDefault()
            setSibuk(true)
            setGalat(null)
            try {
              await operator.masuk(nama.trim(), sandi)
              tutup()
            } catch (err) {
              setGalat(pesanDari(err))
            } finally {
              setSibuk(false)
            }
          }}
        >
          <div className='grid gap-1.5'>
            <Label htmlFor='op-nama'>Nama operator</Label>
            <Input
              id='op-nama'
              name='nama'
              autoComplete='username'
              required
              autoFocus
              value={nama}
              onChange={(e) => setNama(e.target.value)}
            />
          </div>
          <div className='grid gap-1.5'>
            <Label htmlFor='op-sandi'>Sandi</Label>
            <Input
              id='op-sandi'
              name='sandi'
              type='password'
              autoComplete='current-password'
              required
              minLength={8}
              value={sandi}
              onChange={(e) => setSandi(e.target.value)}
              aria-invalid={!!galat}
              aria-describedby='op-galat'
            />
          </div>
          <p
            id='op-galat'
            role='alert'
            className='min-h-4 text-xs text-destructive'
          >
            {galat}
          </p>
        </form>
        <DialogFooter>
          <Button variant='ghost' onClick={tutup}>
            Batal
          </Button>
          <Button type='submit' form='form-operator' disabled={sibuk}>
            Masuk
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Tombol di kaki sidebar: masuk, atau nama operator + keluar. */
export function OperatorMenu() {
  const sesi = useSesiOperator()
  const setBuka = useApi((s) => s.setBukaMasuk)
  if (!sesi)
    return (
      <SidebarMenuButton tooltip='Masuk operator' onClick={() => setBuka(true)}>
        <KeyRound />
        <span>Masuk operator</span>
      </SidebarMenuButton>
    )
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <SidebarMenuButton tooltip={`Operator: ${sesi.nama}`}>
          <UserRound />
          <span className='truncate'>Operator: {sesi.nama}</span>
        </SidebarMenuButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent side='right' align='end' className='w-56'>
        <DropdownMenuLabel className='text-xs text-muted-foreground'>
          Masuk sebagai {sesi.nama}
        </DropdownMenuLabel>
        <DropdownMenuItem onSelect={() => void operator.keluar()}>
          <LogOut /> Keluar
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
