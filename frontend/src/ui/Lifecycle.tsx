import clsx from 'clsx'
import { motion } from 'motion/react'
import { useState } from 'react'
import { timing } from '../lib/format'
import { dotColor } from './risk'

/** Asha's EMIs, then the two ways the story can go. Positive = days late, 30 = unpaid. */
const PAST = [-7, -6, -7, -6, -5, -6, -5, -4, -3, 0, 0, 0]
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar', 'Apr']

export const LIFE = [
  { id: 'healthy', name: 'Healthy', days: 'Nothing overdue', color: 'var(--ok)', text: 'EMIs arrive early and income is steady.', old: 'No alert. Nothing to see.', ours: 'Scored every month. Low risk, so nobody is bothered.' },
  { id: 'emerging', name: 'Emerging risk', days: 'Nothing overdue', color: 'var(--emerging)', text: 'Every EMI is still paid. But it comes on the last day, a new loan appears, sales fall and calls go unanswered.', old: 'No alert. On paper the loan is perfect.', ours: 'Flagged now, with reasons. The officer calls while the borrower can still pay.' },
  { id: 'sma0', name: 'SMA-0', days: 'Up to 30 days overdue', color: 'color-mix(in oklab, var(--high) 75%, white)', text: 'The first EMI is missed.', old: 'First alert. This is where the overdue clock starts.', ours: 'Case already open, with history and a contact plan.' },
  { id: 'sma1', name: 'SMA-1', days: '31 to 60 days overdue', color: 'var(--high)', text: 'Two EMIs are owed at once. Catching up is now much harder.', old: 'Reminder calls and visits begin.', ours: 'Escalated to the collection manager.' },
  { id: 'sma2', name: 'SMA-2', days: '61 to 90 days overdue', color: 'var(--critical)', text: 'Three EMIs are owed. Few small businesses recover from here alone.', old: 'Recovery team takes over.', ours: 'Options reviewed by a person before day 90.' },
  { id: 'npa', name: 'NPA', days: 'More than 90 days overdue', color: 'color-mix(in oklab, var(--critical) 72%, black)', text: 'The loan is non-performing. The lender must set money aside and the borrower loses access to credit.', old: 'Loss is booked.', ours: 'The outcome goes back into training, so the next one is caught earlier.' },
] as const

/** Six clickable stages, with what each way of working does at that point. */
export function LifecycleExplorer({ dark }: { dark?: boolean }) {
  const [at, setAt] = useState(1)
  const s = LIFE[at]
  return (
    <div>
      <div className="grid grid-cols-3 gap-1 sm:grid-cols-6" role="tablist" aria-label="Loan lifecycle">
        {LIFE.map((x, i) => (
          <button key={x.id} type="button" role="tab" id={`life-${x.id}`} aria-controls="life-panel" aria-selected={i === at} tabIndex={i === at ? 0 : -1} onClick={() => setAt(i)}
            onKeyDown={(e) => { const n = e.key === 'ArrowRight' ? Math.min(i + 1, 5) : e.key === 'ArrowLeft' ? Math.max(i - 1, 0) : i; if (n !== i) { setAt(n); document.getElementById(`life-${LIFE[n].id}`)?.focus() } }}
            className={clsx('group relative rounded-md px-3 pb-2.5 pt-4 text-left transition-colors', i === at ? (dark ? 'bg-white/10' : 'bg-sunken') : dark ? 'hover:bg-white/6' : 'hover:bg-sunken')}>
            <span className="absolute inset-x-3 top-1.5 h-1 rounded-full" style={{ background: x.color, opacity: i === at ? 1 : 0.55 }} /><span className="block text-sm font-semibold">{x.name}</span><span className={clsx('block text-xs', dark ? 'text-[#a9b7cd]' : 'text-soft')}>{x.days}</span>
          </button>
        ))}
      </div>
      <motion.div key={s.id} id="life-panel" role="tabpanel" aria-labelledby={`life-${s.id}`} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.22 }} className={clsx('mt-3 grid grid-cols-1 gap-x-8 gap-y-4 border-t pt-4 md:grid-cols-3', dark ? 'border-white/15' : 'border-line')}>
        <div><p className="font-semibold">What is happening</p><p className={dark ? 'text-[#b9c5d8]' : 'text-soft'}>{s.text}</p></div>
        <div><p className="font-semibold">Overdue-based monitoring</p><p className={dark ? 'text-[#b9c5d8]' : 'text-soft'}>{s.old}</p></div>
        <div><p className={clsx('font-semibold', dark ? 'text-[#4fd0cb]' : 'text-teal-ink')}>NPAlert</p><p className={dark ? 'text-[#b9c5d8]' : 'text-soft'}>{s.ours}</p></div>
      </motion.div>
      <p className={clsx('mt-4 text-xs', dark ? 'text-[#8495b2]' : 'text-faint')}>"Emerging risk" is NPAlert's own label, not a regulatory class. The overdue stages are a simplified version of RBI's framework. Each lender can change the cut-offs in Settings.</p>
    </div>
  )
}

const SIGNALS = [{ m: 9, text: 'Paid on the last day', dy: -98 }, { m: 10, text: 'Took a second loan', dy: -134 }, { m: 11, text: 'Income down 20%', dy: -170 }]

/**
 * The signature picture. Twelve real months of timing, then a fork: no call
 * (EMIs stop) or an early call (EMIs recover). `month` controls how much is drawn.
 */
export function PaymentStory({ month, path }: { month: number; path: 'none' | 'call' }) {
  const W = 1000, H = 330, X0 = 44, step = 60, line = 226
  const x = (i: number) => X0 + i * step
  const y = (v: number) => line + (v >= 30 ? 58 : v * 15)
  const future = path === 'none' ? [30, 30, 30, 30] : [-1, -3, -4, -5]
  const all = [...PAST, ...future]
  const flagged = month >= 11
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={`Asha's EMIs to ${MONTHS[month]}. ${timing(all[month])}.`}>
      <text x={X0 - 8} y="98" fill="#8495b2" fontSize="14">Paid early</text><text x={X0 - 8} y={line + 24} fill="#8495b2" fontSize="14">Due date</text>
      <line x1="0" x2={W} y1={line} y2={line} stroke="#5b6b86" strokeWidth="1.5" />
      {flagged && <motion.rect x={x(8) + 30} y="34" width={x(11) - x(8)} height={line - 34} rx="8" fill="#f0a92b" initial={{ opacity: 0 }} animate={{ opacity: 0.1 }} />}
      {all.slice(0, month + 1).map((v, i) => i > 0 && <motion.line key={`l${path}${i}`} x1={x(i - 1)} y1={y(all[i - 1])} x2={x(i)} y2={y(v)} stroke={i > 11 ? (path === 'none' ? '#f0594d' : '#1fb8b3') : '#3c4f70'} strokeWidth="2" strokeDasharray={i > 11 ? '5 5' : undefined} initial={{ opacity: 0 }} animate={{ opacity: 1 }} />)}
      {all.slice(0, month + 1).map((v, i) => (
        <motion.g key={`d${path}${i}`} initial={{ opacity: 0, y: -14 }} animate={{ opacity: 1, y: 0 }} transition={{ type: 'spring', stiffness: 320, damping: 24 }}>
          {v >= 30 ? <path d={`M${x(i) - 7} ${y(v) - 7}l14 14m0-14l-14 14`} stroke="#f0594d" strokeWidth="3.5" strokeLinecap="round" /> : <circle cx={x(i)} cy={y(v)} r="7.5" fill={dotColor(v)} />}
        </motion.g>
      ))}
      {SIGNALS.filter((s) => month >= s.m).map((s) => <motion.g key={s.m} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.15 }}><line x1={x(s.m)} x2={x(s.m)} y1={line - 12} y2={line + s.dy + 6} stroke="#f0a92b" strokeWidth="1.2" /><text x={x(s.m)} y={line + s.dy} textAnchor="end" dx="4" fill="#f6cf7c" fontSize="15" fontWeight="500">{s.text}</text></motion.g>)}
      {MONTHS.slice(0, month + 1).map((m, i) => <text key={i} x={x(i)} y={H - 6} textAnchor="middle" fill={i === month ? '#fff' : '#8495b2'} fontSize="13.5">{m}</text>)}
      {month >= 12 && <motion.g initial={{ opacity: 0 }} animate={{ opacity: 1 }}><line x1={x(11) + 30} x2={x(11) + 30} y1="34" y2={H - 26} stroke="#5b6b86" strokeDasharray="3 5" />
        {path === 'none' ? <text x={x(12) - 12} y={line - 60} fill="#ff8f86" fontSize="16" fontWeight="600">{['', '', '', '', '', '', '', '', '', '', '', '', 'SMA-0', 'SMA-1', 'SMA-2', 'NPA'][month]}</text> : <text x={x(12) - 12} y={line - 104} fill="#4fd0cb" fontSize="16" fontWeight="600">Early call, loan stays on track</text>}</motion.g>}
    </svg>
  )
}
