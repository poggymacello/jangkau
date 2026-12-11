import { useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { ShieldCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Attribution } from '../components/attribution'
import { VOLCANO } from '../data'
import { refreshBulletin } from '../offline/bulletin'
import { useConnectivity } from '../offline/connectivity'
import { cacheOfflineMap } from '../offline/map-offline'
import { POST_NAME, RETENTION_DAYS, trailById } from './data'
import { newTicketId, saveTicket } from './hp'
import { PhoneFrame, PhoneTop, TrailMap } from './phone'
import { CheckinFormSchema, type CheckinForm } from './schema'
import { at, hhmm, scenarioNow } from './time'

const FIELDS: {
  name: keyof CheckinForm
  label: string
  type?: string
  hint?: string
  inputMode?: 'tel' | 'numeric' | 'text'
}[] = [
  { name: 'leaderName', label: 'Nama ketua rombongan' },
  {
    name: 'groupSize',
    label: 'Jumlah orang',
    type: 'number',
    inputMode: 'numeric',
  },
  { name: 'phone', label: 'Nomor HP ketua', type: 'tel', inputMode: 'tel' },
  {
    name: 'emergencyContact',
    label: 'Kontak darurat (nama dan nomor)',
    hint: 'Keluarga atau teman yang tidak ikut mendaki.',
  },
  { name: 'plannedReturn', label: 'Rencana jam turun', type: 'time' },
  {
    name: 'trackerId',
    label: 'Nomor pelacak LoRa (bila meminjam)',
    hint: 'Lihat stiker di pelacak, contoh T-07. Kosongkan bila tidak meminjam.',
  },
]

export function DaftarPage({ trailId }: { trailId: string }) {
  const trail = trailById(trailId)
  const navigate = useNavigate()
  const { online } = useConnectivity()
  const [form, setForm] = useState<CheckinForm>({
    leaderName: '',
    groupSize: '',
    phone: '',
    emergencyContact: '',
    plannedReturn: '',
    trackerId: '',
    locationConsent: false,
  })
  const [errors, setErrors] = useState<
    Partial<Record<keyof CheckinForm, string>>
  >({})
  const [busy, setBusy] = useState(false)

  if (!trail)
    return (
      <PhoneFrame>
        <div className='p-6'>
          <h1 className='text-xl font-bold'>Jalur tidak dikenal</h1>
          <p className='mt-2 text-sm text-muted-foreground'>
            Pindai ulang kode QR di pos pendakian.
          </p>
        </div>
      </PhoneFrame>
    )
  const post = POST_NAME[trail.id]

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const r = CheckinFormSchema.safeParse(form)
    if (!r.success) {
      const next: typeof errors = {}
      for (const i of r.error.issues)
        next[i.path[0] as keyof CheckinForm] ??= i.message
      setErrors(next)
      return
    }
    setBusy(true)
    const now = scenarioNow()
    let planned = at(r.data.plannedReturn)
    if (planned < now) planned += 86_400_000
    const id = newTicketId()
    await saveTicket(
      {
        id,
        trailId: trail.id,
        leaderName: r.data.leaderName,
        groupSize: r.data.groupSize,
        phone: r.data.phone,
        emergencyContact: r.data.emergencyContact,
        plannedReturnAt: planned,
        checkedInAt: now,
        trackerId: r.data.trackerId,
        locationConsent: r.data.locationConsent,
        deleteAfter: null,
      },
      online
    )
    // Simpan buletin dan peta offline selagi masih ada sinyal di pos.
    await Promise.allSettled([
      refreshBulletin(now, online),
      online ? cacheOfflineMap() : Promise.resolve(false),
    ])
    navigate({
      to: '/tiket/$ticketId',
      params: { ticketId: id },
      replace: true,
    })
  }

  const set = (k: keyof CheckinForm, v: string | boolean) => {
    setForm((f) => ({ ...f, [k]: v }))
    if (errors[k]) setErrors((e) => ({ ...e, [k]: undefined }))
  }

  return (
    <PhoneFrame>
      <div className='relative h-44 shrink-0'>
        <TrailMap trail={trail} online={online} className='h-full' />
        <PhoneTop />
        <div className='pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-background to-transparent' />
      </div>
      <div className='flex flex-1 flex-col px-6 pb-6'>
        <p className='text-sm font-semibold text-muted-foreground'>{post}</p>
        <h1 className='mt-1 text-[1.6rem] leading-[1.15] font-extrabold tracking-tight'>
          Daftar pendakian {trail.name}
        </h1>
        <p className='mt-2 text-sm text-muted-foreground'>
          Sukarela. Petugas pos jadi tahu siapa yang sedang di jalur dan bisa
          meneruskan informasi resmi {VOLCANO.name} ke HP Anda.
        </p>

        <form className='mt-5 space-y-4' onSubmit={submit} noValidate>
          {FIELDS.map((f) => (
            <div key={f.name} className='space-y-1.5'>
              <Label htmlFor={f.name}>{f.label}</Label>
              <Input
                id={f.name}
                type={f.type ?? 'text'}
                inputMode={f.inputMode}
                min={f.type === 'number' ? 1 : undefined}
                autoComplete={
                  f.name === 'phone'
                    ? 'tel'
                    : f.name === 'leaderName'
                      ? 'name'
                      : 'off'
                }
                value={String(form[f.name] ?? '')}
                onChange={(e) => set(f.name, e.target.value)}
                aria-invalid={!!errors[f.name]}
                aria-describedby={`${f.name}-hint`}
                className='h-11'
              />
              {(errors[f.name] || f.hint) && (
                <p
                  id={`${f.name}-hint`}
                  className={
                    errors[f.name]
                      ? 'text-xs text-destructive'
                      : 'text-xs text-muted-foreground'
                  }
                >
                  {errors[f.name] ?? f.hint}
                </p>
              )}
            </div>
          ))}

          <div className='rounded-2xl border p-4'>
            <div className='flex items-start gap-3'>
              <Checkbox
                id='consent'
                checked={form.locationConsent}
                onCheckedChange={(v) => set('locationConsent', v === true)}
                className='mt-0.5 size-5'
              />
              <Label
                htmlFor='consent'
                className='block text-sm leading-snug font-normal'
              >
                <span className='font-semibold'>
                  Bagikan lokasi HP saya ke {post}.
                </span>{' '}
                Lokasi Anda hanya dikirim ke {post} selama Anda tercatat di
                jalur ini, lalu dihapus otomatis {RETENTION_DAYS} hari setelah
                Anda turun.
              </Label>
            </div>
            <p className='mt-2 ps-8 text-xs text-muted-foreground'>
              Boleh tidak dicentang. Pendaftaran tetap berlaku.
            </p>
          </div>

          <div className='flex gap-2 rounded-2xl bg-muted/70 p-4 text-xs leading-relaxed text-muted-foreground'>
            <ShieldCheck className='mt-0.5 size-4 shrink-0' />
            <p>
              Yang dicatat hanya isian di atas. Nomor HP hanya terlihat lengkap
              oleh petugas BPBD. Semua data rombongan dihapus otomatis{' '}
              {RETENTION_DAYS} hari setelah Anda turun.
            </p>
          </div>

          <Button
            type='submit'
            disabled={busy}
            className='h-14 w-full rounded-2xl text-base font-extrabold'
          >
            {busy ? 'Menyimpan…' : 'Daftar dan simpan tiket'}
          </Button>
          {!online && (
            <p className='text-center text-xs text-muted-foreground'>
              Tanpa sinyal: tiket disimpan di HP dan dikirim saat ada sinyal.
            </p>
          )}
        </form>

        <Attribution className='mt-8' />
        <p className='mt-3 text-[11px] text-muted-foreground'>
          Prototipe, data rekaan. Jam sekarang {hhmm(scenarioNow())} WIB.
        </p>
      </div>
    </PhoneFrame>
  )
}
