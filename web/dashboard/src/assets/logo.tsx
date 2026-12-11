import { type SVGProps } from 'react'
import { cn } from '@/lib/utils'

/** Tanda Jangkau: titik dengan dua gelombang yang menjangkau keluar. */
export function Logo({ className, ...props }: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox='0 0 32 32' className={cn('size-6', className)} aria-hidden='true' {...props}>
      <rect width='32' height='32' rx='9' fill='var(--primary)' />
      <circle cx='10' cy='22' r='3' fill='var(--level-3)' />
      <path d='M10 13.5a8.5 8.5 0 0 1 8.5 8.5' fill='none' stroke='var(--primary-foreground)' strokeWidth='2.6' strokeLinecap='round' />
      <path d='M10 6.5A15.5 15.5 0 0 1 25.5 22' fill='none' stroke='var(--primary-foreground)' strokeWidth='2.6' strokeLinecap='round' opacity='.55' />
    </svg>
  )
}
