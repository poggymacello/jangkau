import { useMemo, useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import {
  type ColumnDef,
  type ColumnFiltersState,
  type SortingState,
  flexRender,
  getCoreRowModel,
  getFacetedRowModel,
  getFacetedUniqueValues,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
} from '@tanstack/react-table'
import { Download, MapPin, Phone } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  DataTableColumnHeader,
  DataTablePagination,
  DataTableToolbar,
} from '@/components/data-table'
import { Main } from '@/components/layout/main'
import { Attribution } from '../components/attribution'
import { PhoneDialog } from '../components/phone-dialog'
import { StatusDot } from '../components/status'
import { STATUS } from '../components/status-meta'
import { CHANNEL_LABEL, fmtKm, ORDER, SITE_TYPES, type Channel, type Site } from '../data'
import { PageHeader } from '../page-header'
import { countSites, useJangkau } from '../store'
import { useApi } from '../api/store'
import { MODE_API } from '../api/sumber'
import { TombolLaporan } from '../laporan/tombol'

const statusOptions = (Object.keys(STATUS) as Site['status'][]).map((s) => ({
  value: s,
  label: STATUS[s].label,
}))
const typeOptions = (
  MODE_API
    ? (['Desa', 'Sekolah', 'Faskes', 'Pendakian', 'Pelabuhan', 'Tambang', 'Wisata'] as const)
    : SITE_TYPES
).map((t) => ({ value: t, label: t }))
const channelOptions = (Object.keys(CHANNEL_LABEL) as Channel[]).map((c) => ({
  value: c,
  label: CHANNEL_LABEL[c],
}))
const SHORT: Record<Channel, string> = { app: '', phone: ' · telp', lora: ' · LoRa' }

// Akhiran kanal hanya di tampilan sempit, saat kolom Kanal tersembunyi.
function waktu(s: Site, withChannel = true) {
  if (s.status === 'received')
    return `${s.ackAt}${withChannel && s.channel ? SHORT[s.channel] : ''}`
  return s.sentAt ? `kirim ${s.sentAt}` : null
}

function useColumns(): ColumnDef<Site>[] {
  const navigate = useNavigate()
  const focusSite = useJangkau((s) => s.focusSite)
  const openPhone = useJangkau((s) => s.openPhone)
  const live = useJangkau((s) => s.mode === 'live')
  return useMemo(
    () => [
      {
        accessorKey: 'status',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title='Status' />
        ),
        filterFn: (row, id, value: string[]) =>
          value.includes(row.getValue(id)),
        // Yang perlu tindakan selalu di atas
        sortingFn: (a, b) =>
          ORDER[a.original.status] - ORDER[b.original.status] ||
          a.original.km - b.original.km,
        cell: ({ row }) => (
          <div>
            <span className='flex items-center gap-2 whitespace-nowrap max-sm:whitespace-normal'>
              <StatusDot
                status={row.original.status}
                ping={row.original.status === 'unsent'}
              />
              <span
                className={cn(
                  'text-sm font-medium',
                  STATUS[row.original.status].text
                )}
              >
                {STATUS[row.original.status].label}
              </span>
            </span>
            {/* Kolom Waktu disembunyikan di layar sempit; waktunya pindah ke sini. */}
            {waktu(row.original) && (
              <div className='ms-4 text-xs whitespace-nowrap text-muted-foreground tnum lg:hidden'>
                {waktu(row.original)}
              </div>
            )}
          </div>
        ),
      },
      {
        accessorKey: 'name',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title='Lokasi' />
        ),
        meta: { className: 'w-full whitespace-normal' },
        cell: ({ row }) => (
          <div className='min-w-32 sm:min-w-48'>
            <div className='font-medium'>{row.original.name}</div>
            <div className='text-xs text-muted-foreground'>
              {/* Kolom Jarak disembunyikan di HP; jaraknya pindah ke sini. */}
              <span className='tnum sm:hidden'>
                {fmtKm(row.original.km)} km
                {row.original.zone === 'new' && (
                  <span className='ms-1 font-semibold text-level-3'>baru</span>
                )}
                {' · '}
              </span>
              <span className='lg:hidden'>{row.original.type} · </span>
              {[row.original.desa, row.original.kab].filter(Boolean).join(', ')}
            </div>
          </div>
        ),
      },
      {
        accessorKey: 'type',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title='Jenis' />
        ),
        meta: { className: 'hidden lg:table-cell' },
        filterFn: (row, id, value: string[]) =>
          value.includes(row.getValue(id)),
        cell: ({ row }) => <span className='text-sm'>{row.original.type}</span>,
      },
      {
        accessorKey: 'km',
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title='Jarak' />
        ),
        meta: { className: 'hidden sm:table-cell' },
        cell: ({ row }) => (
          <span className='text-sm whitespace-nowrap tnum'>
            {fmtKm(row.original.km)} km
            {row.original.zone === 'new' && (
              <span className='ms-2 rounded-full bg-level-3/15 px-2 py-0.5 text-[11px] font-semibold text-level-3'>
                baru
              </span>
            )}
          </span>
        ),
      },
      {
        id: 'kanal',
        accessorFn: (s) => (s.status === 'received' ? s.channel ?? '' : ''),
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title='Kanal' />
        ),
        meta: { className: 'hidden lg:table-cell' },
        filterFn: (row, id, value: string[]) =>
          value.includes(row.getValue(id)),
        cell: ({ row }) => {
          const c = row.original.status === 'received' ? row.original.channel : undefined
          return (
            <span
              className={cn(
                'text-sm whitespace-nowrap',
                c === 'lora' ? 'font-semibold text-received' : 'text-muted-foreground'
              )}
            >
              {c ? CHANNEL_LABEL[c] : '–'}
            </span>
          )
        },
      },
      {
        id: 'waktu',
        header: 'Waktu',
        meta: { className: 'hidden lg:table-cell' },
        cell: ({ row }) => (
          <span className='text-sm whitespace-nowrap text-muted-foreground tnum'>
            {waktu(row.original, false) ?? '–'}
          </span>
        ),
      },
      {
        id: 'aksi',
        // Tetap terlihat di kanan saat tabel digeser di layar sempit.
        meta: {
          thClassName:
            'sticky right-0 max-sm:shadow-[inset_1px_0_0_var(--border)] bg-[color-mix(in_oklab,var(--muted)_50%,var(--background))]',
          tdClassName:
            'sticky right-0 max-sm:shadow-[inset_1px_0_0_var(--border)] bg-background [tr:hover_&]:bg-[color-mix(in_oklab,var(--muted)_50%,var(--background))]',
        },
        cell: ({ row }) => {
          const s = row.original
          // Mode api: catat telepon belum punya endpoint backend, jadi disembunyikan.
          const canPhone =
            !MODE_API &&
            live &&
            ['silent', 'escalated', 'waiting'].includes(s.status)
          return (
            <div className='flex justify-end gap-1'>
              {canPhone && (
                <Button
                  size='sm'
                  variant='outline'
                  className='h-8 max-sm:w-8 max-sm:px-0'
                  aria-label='Catat telepon'
                  onClick={() => openPhone(s.id)}
                >
                  <Phone className='sm:hidden' />
                  <span className='max-sm:hidden'>Catat telepon</span>
                </Button>
              )}
              <Button
                size='icon'
                variant='ghost'
                className='size-8'
                aria-label={`Lihat ${s.name} di peta`}
                onClick={() => {
                  focusSite(s.id)
                  navigate({ to: '/dasbor' })
                }}
              >
                <MapPin />
              </Button>
            </div>
          )
        },
      },
    ],
    [navigate, focusSite, openPhone, live]
  )
}

function toCsv(rows: Site[]) {
  const head = [
    'Lokasi',
    'Jenis',
    'Desa',
    'Kabupaten',
    'Jarak km',
    'Alur',
    'Zona',
    'Status',
    'Kanal',
    'Waktu diterima',
    'Penerima',
    'OSM',
  ]
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`
  const lines = rows.map((s) =>
    [
      s.name,
      s.type,
      s.desa,
      s.kab,
      fmtKm(s.km),
      s.river,
      s.zone === 'new' ? 'Baru masuk' : 'Di dalam',
      STATUS[s.status].label,
      s.status === 'received' && s.channel ? CHANNEL_LABEL[s.channel] : '',
      s.ackAt ?? '',
      s.ackBy ?? '',
      s.osm,
    ]
      .map(esc)
      .join(',')
  )
  return [head.map(esc).join(','), ...lines].join('\n')
}

export function LokasiPage() {
  const sites = useJangkau((s) => s.sites)
  const columns = useColumns()
  const [sorting, setSorting] = useState<SortingState>([
    { id: 'status', desc: false },
  ])
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([])
  const c = countSites(sites)
  const lokasiApi = useApi((s) => s.lokasi)
  const adaZona = useApi((s) => !!s.zona)
  const memuat = useApi((s) => s.memuat)
  const kosongApi = MODE_API
    ? memuat && !lokasiApi
      ? 'Memuat data lokasi…'
      : !adaZona
        ? 'Belum ada zona rekomendasi untuk gunung ini, jadi belum ada daftar lokasi.'
        : lokasiApi?.data_lokasi_tersedia === false
          ? 'Data lokasi untuk gunung ini belum dimuat.'
          : null
    : null

  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    data: sites,
    columns,
    state: { sorting, columnFilters },
    onSortingChange: setSorting,
    onColumnFiltersChange: setColumnFilters,
    initialState: { pagination: { pageSize: 12 } },
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFacetedRowModel: getFacetedRowModel(),
    getFacetedUniqueValues: getFacetedUniqueValues(),
  })

  const exportCsv = () => {
    const blob = new Blob(
      [toCsv(table.getFilteredRowModel().rows.map((r) => r.original))],
      {
        type: 'text/csv;charset=utf-8',
      }
    )
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = MODE_API
      ? `jangkau-lokasi-${useApi.getState().kode?.toLowerCase() ?? 'gunung'}.csv`
      : 'jangkau-lokasi-merapi.csv'
    a.click()
    URL.revokeObjectURL(a.href)
  }

  return (
    <>
      <PageHeader title='Lokasi' />
      <Main className='flex flex-1 flex-col gap-6'>
        <div className='flex flex-wrap items-end justify-between gap-4'>
          <div className='flex gap-8'>
            {[
              { n: c.total, label: 'di dalam zona' },
              { n: c.received, label: 'menerima' },
              { n: c.silent + c.waiting + c.unsent, label: 'perlu tindakan' },
            ].map((k) => (
              <div key={k.label}>
                <div className='text-3xl font-extrabold tracking-tight tnum'>
                  {k.n}
                </div>
                <div className='text-xs text-muted-foreground'>{k.label}</div>
              </div>
            ))}
          </div>
          <div className='flex flex-wrap gap-2'>
            <TombolLaporan />
            <Button variant='outline' onClick={exportCsv}>
              <Download /> Ekspor CSV
            </Button>
          </div>
        </div>

        <DataTableToolbar
          table={table}
          searchKey='name'
          searchPlaceholder='Cari lokasi…'
          filters={[
            { columnId: 'status', title: 'Status', options: statusOptions },
            { columnId: 'type', title: 'Jenis', options: typeOptions },
            { columnId: 'kanal', title: 'Kanal', options: channelOptions },
          ]}
        />
        <div className='overflow-hidden rounded-xl border'>
          <Table>
            <TableHeader>
              {table.getHeaderGroups().map((hg) => (
                <TableRow key={hg.id} className='bg-muted/50 hover:bg-muted/50'>
                  {hg.headers.map((h) => (
                    <TableHead
                      key={h.id}
                      className={cn(
                        h.column.columnDef.meta?.className,
                        h.column.columnDef.meta?.thClassName
                      )}
                    >
                      {h.isPlaceholder
                        ? null
                        : flexRender(h.column.columnDef.header, h.getContext())}
                    </TableHead>
                  ))}
                </TableRow>
              ))}
            </TableHeader>
            <TableBody>
              {table.getRowModel().rows.length ? (
                table.getRowModel().rows.map((row) => (
                  <TableRow key={row.id}>
                    {row.getVisibleCells().map((cell) => (
                      <TableCell
                        key={cell.id}
                        className={cn(
                          cell.column.columnDef.meta?.className,
                          cell.column.columnDef.meta?.tdClassName
                        )}
                      >
                        {flexRender(
                          cell.column.columnDef.cell,
                          cell.getContext()
                        )}
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell
                    colSpan={columns.length}
                    className='h-24 text-center text-muted-foreground'
                  >
                    {kosongApi ?? 'Tidak ada lokasi yang cocok.'}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
        <DataTablePagination table={table} className='mt-auto' />
        {MODE_API && <Attribution className='border-t pt-4' />}
      </Main>
      <PhoneDialog />
    </>
  )
}
