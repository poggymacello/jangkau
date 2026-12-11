/**
 * Kartu kutipan resmi bertanggal (PRD F10). Teks tampil apa adanya, dengan sumber dan waktu terbit.
 * FormKutipan dipakai operator untuk menyalin kalimat resmi dari rilis/laporan; Jangkau tidak
 * menulis ulang isinya.
 */
import { useEffect, useState } from 'react'
import { ExternalLink, Quote } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ambil, enc, minta, pesanDari } from '../client'
import type { KutipanResmi, RespKutipan } from '../types'
import { lengkap } from '../waktu'

function urlHttps(u: string): string | null {
  try {
    const x = new URL(u)
    return x.protocol === 'https:' ? x.toString() : null
  } catch {
    return null
  }
}

export function KartuKutipan({
  data,
  className,
}: {
  data: KutipanResmi[]
  className?: string
}) {
  if (!data.length) return null
  return (
    <section className={className} aria-label='Kutipan resmi'>
      {data.map((k) => {
        const url = urlHttps(k.sumber_url)
        return (
          <figure
            key={k.id}
            className='mt-3 rounded-2xl border-l-4 border-primary bg-muted/50 p-4 first:mt-0'
          >
            <figcaption className='flex items-center gap-1.5 text-[11px] font-bold tracking-wider text-muted-foreground uppercase'>
              <Quote className='size-3.5' /> Kutipan resmi
            </figcaption>
            <blockquote
              lang='id'
              className='mt-1.5 text-[15px] leading-relaxed font-semibold whitespace-pre-line'
            >
              {k.teks}
            </blockquote>
            <p className='mt-2 text-xs text-muted-foreground tnum'>
              {k.sumber_nama} · {lengkap(k.terbit_pada)}
              {url && (
                <>
                  {' · '}
                  <a
                    href={url}
                    target='_blank'
                    rel='noopener noreferrer'
                    className='inline-flex items-center gap-0.5 font-semibold underline-offset-4 hover:underline print:hidden'
                  >
                    Sumber <ExternalLink className='size-3' />
                  </a>
                </>
              )}
            </p>
          </figure>
        )
      })}
    </section>
  )
}

/** Form operator: salin kutipan resmi verbatim. */
export function FormKutipan({
  kode,
  onTersimpan,
}: {
  kode: string
  onTersimpan?: () => void
}) {
  const [buka, setBuka] = useState(false)
  const [teks, setTeks] = useState('')
  const [sumber, setSumber] = useState('')
  const [url, setUrl] = useState('')
  const [terbit, setTerbit] = useState('')
  const [sibuk, setSibuk] = useState(false)
  const [pesan, setPesan] = useState<string | null>(null)

  if (!buka)
    return (
      <Button
        size='sm'
        variant='outline'
        className='mt-3 h-7 px-2 text-xs'
        onClick={() => setBuka(true)}
      >
        <Quote /> Tambah kutipan resmi
      </Button>
    )

  const simpan = async () => {
    setSibuk(true)
    setPesan(null)
    try {
      await minta('POST', '/api/kutipan', {
        kode_gunung: kode,
        teks,
        sumber_nama: sumber,
        sumber_url: url,
        terbit_pada: new Date(terbit).toISOString(),
      })
      setTeks('')
      setSumber('')
      setUrl('')
      setTerbit('')
      setBuka(false)
      onTersimpan?.()
    } catch (e) {
      setPesan(pesanDari(e))
    } finally {
      setSibuk(false)
    }
  }

  const kelas =
    'mt-1 w-full rounded-md border bg-background px-2 py-1.5 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring'
  const lengkapIsian =
    teks.trim().length >= 10 &&
    sumber.trim().length >= 3 &&
    url.startsWith('https://') &&
    terbit !== ''
  return (
    <form
      className='mt-3 rounded-xl border p-3 text-xs'
      onSubmit={(e) => {
        e.preventDefault()
        if (lengkapIsian) void simpan()
      }}
    >
      <p className='font-semibold'>Kutipan resmi (salin persis, jangan diubah)</p>
      <label className='mt-2 block'>
        Teks kutipan
        <textarea
          className={kelas}
          rows={3}
          maxLength={1500}
          value={teks}
          onChange={(e) => setTeks(e.target.value)}
        />
      </label>
      <label className='mt-2 block'>
        Sumber, mis. Badan Geologi, siaran pers
        <input
          className={kelas}
          maxLength={160}
          value={sumber}
          onChange={(e) => setSumber(e.target.value)}
        />
      </label>
      <label className='mt-2 block'>
        Tautan sumber (https)
        <input
          className={kelas}
          type='url'
          maxLength={500}
          value={url}
          onChange={(e) => setUrl(e.target.value)}
        />
      </label>
      <label className='mt-2 block'>
        Waktu terbit resmi
        <input
          className={kelas}
          type='datetime-local'
          value={terbit}
          onChange={(e) => setTerbit(e.target.value)}
        />
      </label>
      {pesan && (
        <p role='alert' className='mt-2 text-destructive'>
          {pesan}
        </p>
      )}
      <div className='mt-3 flex gap-2'>
        <Button
          type='submit'
          size='sm'
          className='h-7 px-2 text-xs'
          disabled={!lengkapIsian || sibuk}
        >
          Simpan kutipan
        </Button>
        <Button
          type='button'
          size='sm'
          variant='ghost'
          className='h-7 px-2 text-xs'
          onClick={() => setBuka(false)}
        >
          Batal
        </Button>
      </div>
    </form>
  )
}

/** Kutipan resmi gunung aktif di panel operasi: semua orang melihat, operator menambah/menarik. */
export function KutipanGunung({
  kode,
  operator,
}: {
  kode: string
  operator: boolean
}) {
  const [data, setData] = useState<KutipanResmi[]>([])
  const [versi, setVersi] = useState(0)
  const [galat, setGalat] = useState<string | null>(null)

  useEffect(() => {
    let hidup = true
    ambil<RespKutipan>(`/api/gunung/${enc(kode)}/kutipan`)
      .then((r) => hidup && setData(r.data))
      .catch(() => hidup && setData([]))
    return () => {
      hidup = false
    }
  }, [kode, versi])

  const tarik = async (id: string) => {
    setGalat(null)
    try {
      await minta('POST', `/api/kutipan/${enc(id)}/tarik`)
      setVersi((v) => v + 1)
    } catch (e) {
      setGalat(pesanDari(e))
    }
  }

  if (!data.length && !operator) return null
  return (
    <div className='mt-4 border-t pt-3'>
      <div className='text-xs font-semibold'>Kutipan resmi bertanggal</div>
      {data.length === 0 && (
        <p className='mt-1 text-xs text-muted-foreground'>
          Belum ada. Kutipan tampil di lembar lokasi dan halaman info QR.
        </p>
      )}
      <KartuKutipan data={data} className='mt-2' />
      {operator &&
        data.map((k) => (
          <Button
            key={k.id}
            size='sm'
            variant='ghost'
            className='mt-1 h-6 px-2 text-[11px]'
            onClick={() => void tarik(k.id)}
          >
            Tarik kutipan {lengkap(k.terbit_pada)}
          </Button>
        ))}
      {galat && (
        <p role='alert' className='mt-1 text-xs text-destructive'>
          {galat}
        </p>
      )}
      {operator && (
        <FormKutipan kode={kode} onTersimpan={() => setVersi((v) => v + 1)} />
      )}
    </div>
  )
}
