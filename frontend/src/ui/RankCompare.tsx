import clsx from 'clsx'
import { motion } from 'motion/react'
import { inr, loanName, pct } from '../lib/format'
import type { Loan, Settings } from '../lib/types'
import { bandOf } from '../lib/risk'
import { RiskCell } from './risk'

/** The same loans, reordered in place when the ranking rule changes. */
export function RankCompare({ loans, by, settings, big, actions }: { loans: Loan[]; by: 'risk' | 'stake'; settings: Settings; big?: boolean; actions: Record<string, string> }) {
  const sorted = [...loans].sort((a, b) => (by === 'risk' ? (b.p ?? 0) - (a.p ?? 0) : b.stake - a.stake))
  const top = Math.max(...loans.map((l) => (by === 'risk' ? l.p ?? 0 : l.stake)))
  return (
    <ol className="num space-y-1.5">
      {sorted.map((l, i) => {
        const v = by === 'risk' ? l.p ?? 0 : l.stake, hero = l.id === '4217'
        return (
          <motion.li layout key={l.id} transition={{ type: 'spring', stiffness: 260, damping: 30 }} className={clsx('relative grid items-center gap-x-4 gap-y-1 overflow-hidden rounded-lg border px-4', big ? 'py-3.5 text-[15px]' : 'py-2.5', hero ? 'border-teal bg-teal-wash' : 'border-line bg-surface', 'grid-cols-[24px_minmax(0,1fr)_auto_auto] md:grid-cols-[24px_minmax(0,1.3fr)_64px_84px_minmax(90px,1fr)_92px]')}>
            <span className={clsx('font-semibold', hero ? 'text-teal-ink' : 'text-soft')}>{i + 1}</span>
            <span className="min-w-0"><span className="block truncate font-semibold">{loanName(l.id)}</span><span className={clsx('block text-soft', big ? 'text-[13px]' : 'text-xs')}>{l.name}. {actions[l.action]}</span></span>
            <RiskCell p={l.p} band={bandOf(l.p, settings)} /><span className="text-right max-md:hidden">{inr(l.owed)}</span>
            <span className="h-2 rounded-full bg-sunken max-md:hidden"><motion.span className="block h-full rounded-full" animate={{ width: `${(v / top) * 100}%` }} transition={{ duration: 0.5 }} style={{ background: hero ? 'var(--teal)' : 'var(--line-strong)' }} /></span>
            <span className="text-right font-semibold">{by === 'risk' ? pct(l.p) : inr(l.stake)}</span>
          </motion.li>
        )
      })}
    </ol>
  )
}
