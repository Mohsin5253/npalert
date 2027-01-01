import clsx from 'clsx'
import { motion } from 'motion/react'
import { RotateCcw } from 'lucide-react'
import { useState } from 'react'
import { inr, inrShort, num, pct } from '../lib/format'
import { DECK, roi } from '../lib/roi'
import { Button, Slider } from './kit'

/** Slide 7 of the pitch: how NPAlert earns, and how large the market is. */
export function BusinessModel({ dark }: { dark?: boolean }) {
  const soft = dark ? 'text-[#a9b7cd]' : 'text-soft', line = dark ? 'border-white/20' : 'border-line-strong'
  const earn = [['Subscription', '₹3 a loan, monthly'], ['API licence', 'For loan software firms'], ['Set-up fee', 'After a free pilot']]
  const market = [['₹371 crore a year', '10.3 crore microloans in India × ₹36'], ['₹157 crore a year', '4.36 crore loans at NBFC-MFIs × ₹36'], ['₹1.8 crore a year', 'Our first goal: 50 lenders of 10,000 loans']]
  const Row = ({ items }: { items: string[][] }) => <dl className="num grid gap-x-8 gap-y-4 sm:grid-cols-3">{items.map(([a, b]) => <div key={a} className={clsx('border-t pt-3', line)}><dt className="text-base font-semibold">{a}</dt><dd className={soft}>{b}</dd></div>)}</dl>
  return (
    <div className="grid grid-cols-1 gap-x-12 gap-y-7 lg:grid-cols-2">
      <div><h3 className="mb-3 text-lg font-semibold">Three ways to earn</h3><Row items={earn} /></div>
      <div><h3 className="mb-3 text-lg font-semibold">How big it could be</h3><Row items={market} /><p className={clsx('mt-3 text-xs', soft)}>Loan counts: CRIF High Mark, Aug 2026, and Equifax India, Mar 2026.</p></div>
    </div>
  )
}

/** Shared by the landing page, the jury demo and the Business Impact report, so the maths exists once. */
export function RoiCalculator({ dark, big }: { dark?: boolean; big?: boolean }) {
  const [f, setF] = useState({ loans: DECK.loans, average: DECK.portfolio / DECK.loans, price: DECK.price, prevented: DECK.prevented, calm: DECK.calm, stress: DECK.stress })
  const portfolio = f.loans * f.average
  const calm = roi({ loans: f.loans, portfolio, price: f.price, prevented: f.prevented, overdue: f.calm }), stress = roi({ loans: f.loans, portfolio, price: f.price, prevented: f.prevented, overdue: f.stress })
  const soft = dark ? 'text-[#a9b7cd]' : 'text-soft', line = dark ? 'border-white/15' : 'border-line'
  const most = Math.max(calm.fee, calm.saved, stress.saved, 1)
  const control = (key: keyof typeof f, label: string, show: string, min: number, max: number, step: number) => <div><div className="num mb-1 flex justify-between gap-3"><span className={soft}>{label}</span><span className="font-semibold">{show}</span></div><Slider dark={dark} label={label} value={f[key]} min={min} max={max} step={step} onChange={(v) => setF({ ...f, [key]: v })} /></div>
  const bars = [{ k: 'Yearly fee', v: calm.fee, c: dark ? '#5b6b86' : 'var(--line-strong)' }, { k: 'Saved, calm year', v: calm.saved, c: 'var(--teal)' }, { k: 'Saved, stress year', v: stress.saved, c: 'var(--teal)' }]
  const rows: [string, string, string][] = [['Overdue money', inrShort(calm.atRisk), inrShort(stress.atRisk)], ['Saved if early calls work', inrShort(calm.saved), inrShort(stress.saved)], ['Net benefit after the fee', inrShort(calm.net), inrShort(stress.net)], ['Return on the fee', pct(calm.returnPct), pct(stress.returnPct)], ['Pays for itself by preventing', Number.isFinite(calm.breakEven) ? `${pct(calm.breakEven, 1)} of loss` : 'Never', Number.isFinite(stress.breakEven) ? `${pct(stress.breakEven, 1)} of loss` : 'Never']]
  return (
    <div className={clsx('grid grid-cols-1 gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]', big && 'text-[15px]')}>
      <div className="space-y-5">
        {control('loans', 'Loans', num(f.loans), 1000, 100000, 1000)}{control('average', 'Average owed per loan', inr(f.average), 10000, 100000, 100)}{control('price', 'NPAlert price per loan, per month', inr(f.price), 1, 10, 1)}
        {control('prevented', 'Overdue loss prevented by early calls', pct(f.prevented), 0.01, 0.4, 0.01)}{control('calm', 'Overdue share in a calm year', pct(f.calm, 1), 0.005, 0.06, 0.001)}{control('stress', 'Overdue share in a stress year', pct(f.stress, 1), 0.02, 0.15, 0.001)}
        <Button size="sm" variant="ghost" className={clsx(dark && 'text-[#a9b7cd]! hover:bg-white/10! hover:text-white!')} onClick={() => setF({ loans: DECK.loans, average: DECK.portfolio / DECK.loans, price: DECK.price, prevented: DECK.prevented, calm: DECK.calm, stress: DECK.stress })}><RotateCcw className="size-3.5" />Back to our pitch figures</Button>
      </div>
      <div className="min-w-0">
        <div className="space-y-3">{bars.map((b) => <div key={b.k}><div className="num mb-1 flex justify-between"><span className={soft}>{b.k}</span><span className="font-semibold">{inrShort(b.v)}{b.v !== calm.fee && calm.fee > 0 && <span className={clsx('ml-2 font-normal', soft)}>{(b.v / calm.fee).toFixed(1)}× the fee</span>}</span></div><div className={clsx('h-5 rounded', dark ? 'bg-white/8' : 'bg-sunken')}><motion.div className="h-full rounded" style={{ background: b.c }} animate={{ width: `${(b.v / most) * 100}%` }} transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }} /></div></div>)}</div>
        <div className="thin-scroll mt-6 overflow-x-auto"><table className="num w-full"><thead><tr className={clsx('border-b', line, soft)}><th scope="col" className="py-2 text-left font-normal">Portfolio of {inrShort(portfolio)}</th><th scope="col" className="py-2 text-right font-normal">Calm year</th><th scope="col" className="py-2 text-right font-normal">Stress year</th></tr></thead><tbody>{rows.map(([k, a, b]) => <tr key={k} className={clsx('border-b', line)}><th scope="row" className="py-2 pr-3 text-left font-normal">{k}</th><td className={clsx('whitespace-nowrap py-2 pl-3 text-right font-semibold', a.startsWith('₹-') && 'text-critical-ink')}>{a.replace('₹-', '−₹')}</td><td className={clsx('whitespace-nowrap py-2 pl-3 text-right font-semibold', b.startsWith('₹-') && 'text-critical-ink')}>{b.replace('₹-', '−₹')}</td></tr>)}</tbody></table></div>
        <p className={clsx('mt-3', big ? 'text-[13px]' : 'text-xs', soft)}>An illustration, not a proven saving. The 15% is our assumption, and a pilot exists to test it. This treats all overdue money as lost, so real savings could be lower. Overdue shares: CRIF High Mark, MicroLend, Aug 2026.</p>
      </div>
    </div>
  )
}
