import { useEffect, useState } from 'react'
import { useSearch } from '@tanstack/react-router'
import { type Cerita, muatCerita } from './data'
import { CeritaScroll } from './cerita-scroll'
import { CeritaStatis } from './cerita-statis'
import './cerita.css'

function useReduceMotion() {
  const [reduce, setReduce] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const on = () => setReduce(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return reduce
}

/** Halaman cerita scroll: erupsi Lewotobi Laki-laki November 2024, data asli. */
export function CeritaPage() {
  const { p } = useSearch({ from: '/cerita' })
  const reduce = useReduceMotion()
  const [c, setC] = useState<Cerita | null>(null)
  const [galat, setGalat] = useState<string | null>(null)

  useEffect(() => {
    const ac = new AbortController()
    muatCerita(ac.signal)
      .then(setC)
      .catch((e: unknown) => {
        if (!ac.signal.aborted) setGalat(e instanceof Error ? e.message : String(e))
      })
    return () => ac.abort()
  }, [])

  if (galat)
    return (
      <div className='dark flex min-h-svh items-center justify-center bg-[#141210] p-6 text-sm text-white/80'>
        {galat}
      </div>
    )
  if (!c) return <div className='min-h-svh bg-[#141210]' />
  return reduce ? <CeritaStatis c={c} /> : <CeritaScroll c={c} awalP={p} />
}
