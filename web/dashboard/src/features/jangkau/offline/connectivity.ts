import { useEffect, useState } from 'react'
import { listen } from './channel'
import { flush, pendingCounts } from './queue'

/**
 * Status sinyal. `simulate` dipakai tombol demo "tanpa sinyal" supaya alur offline bisa
 * diperagakan tanpa mematikan jaringan. Antrean dikirim saat online, saat halaman dibuka,
 * dan lewat tombol manual.
 */
export function useConnectivity(simulate = false) {
  const [net, setNet] = useState(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine
  )
  const [pending, setPending] = useState({ total: 0, positions: 0, acks: 0 })
  const online = net && !simulate

  useEffect(() => {
    const up = () => setNet(true)
    const down = () => setNet(false)
    window.addEventListener('online', up)
    window.addEventListener('offline', down)
    return () => {
      window.removeEventListener('online', up)
      window.removeEventListener('offline', down)
    }
  }, [])

  const refresh = () => void pendingCounts().then(setPending)
  const send = async () => {
    if (!online) return 0
    const n = await flush()
    refresh()
    return n
  }

  useEffect(() => {
    refresh()
    if (online) void send()
    const off = listen((m) => m.type === 'synced' && refresh())
    return off
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online])

  return { online, pending, refresh, send }
}
