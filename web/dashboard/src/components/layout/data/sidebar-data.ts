import { History, List, Map, Mountain, QrCode, RadioTower, Rotate3d, Smartphone, Ticket } from 'lucide-react'
import { type SidebarData } from '../types'

export const sidebarData: SidebarData = {
  navGroups: [
    {
      title: 'Pantau',
      items: [
        { title: 'Peta', url: '/dasbor', icon: Map },
        { title: 'Medan 3D', url: '/3d', icon: Rotate3d },
        { title: 'Lokasi', url: '/lokasi', icon: List },
        { title: 'Pendaki', url: '/pendaki', icon: Mountain },
        { title: 'Perangkat LoRa', url: '/perangkat', icon: RadioTower },
        { title: 'Linimasa', url: '/linimasa', icon: History },
      ],
    },
    {
      title: 'Pratinjau',
      items: [
        { title: 'Lembar lokasi', url: '/lembar/sd-sanjaya', icon: Smartphone },
        { title: 'Daftar pendaki', url: '/daftar/selo', icon: QrCode },
        { title: 'Tiket pendaki', url: '/tiket/k7q2m9x4p1za8w3n', icon: Ticket },
      ],
    },
  ],
}
