import clsx from 'clsx'
import { motion, useReducedMotion } from 'motion/react'
import { FAMILY, pct, timing } from '../lib/format'
import { BAND_COLOR, BAND_LABEL, STAGE_COLOR, STAGE_LABEL, type Band, type Stage } from '../lib/risk'
import type { Reason, Settings } from '../lib/types'

/** Each level has its own shape as well as colour, so it reads without colour vision. */
export function BandShape({ band, size = 10 }: { band: Band; size?: number }) {
  const c = BAND_COLOR[band]
  return (
    <svg width={size} height={size} viewBox="0 0 10 10" aria-hidden className="shrink-0">
      {band === 'healthy' && <circle cx="5" cy="5" r="3.6" fill="none" stroke={c} strokeWidth="2" />}
      {band === 'emerging' && <path d="M5 .8 9.6 9H.4Z" fill={c} />}
      {band === 'high' && <path d="M5 0 10 5 5 10 0 5Z" fill={c} />}
      {band === 'critical' && <rect width="10" height="10" rx="1.5" fill={c} />}
    </svg>
  )
}
const INK: Record<Band, string> = { healthy: 'text-ok-ink', emerging: 'text-emerging-ink', high: 'text-high-ink', critical: 'text-critical-ink' }
export const BandLabel = ({ band }: { band: Band }) => <span className={clsx('inline-flex items-center gap-1.5 whitespace-nowrap font-medium', INK[band])}><BandShape band={band} />{BAND_LABEL[band]}</span>
export const RiskCell = ({ p, band }: { p: number | null; band: Band }) => p == null ? <span className="text-soft">NPA</span>
  : <span className="inline-flex items-center gap-1.5"><BandShape band={band} /><span className="num font-semibold">{pct(p)}</span><span className="sr-only">{BAND_LABEL[band]}</span></span>
export const StageLabel = ({ stage }: { stage: Stage }) => <span className="inline-flex items-center gap-1.5 whitespace-nowrap"><span className="size-2 rounded-full" style={{ background: STAGE_COLOR[stage] }} aria-hidden />{STAGE_LABEL[stage]}</span>

const TOP = -12, BOTTOM = 14
const clampDay = (v: number) => Math.max(TOP, Math.min(BOTTOM, v))
export const dotColor = (v: number) => (v >= 30 ? 'var(--critical)' : v > 0 ? 'var(--high)' : v === 0 ? 'var(--emerging)' : 'var(--teal)')

/**
 * NPAlert's signature mark. The line is the due date. A dot above it was paid
 * early, on it on the last day, below it late, and a cross was not paid.
 * Watching dots sink to the line is how a loan "goes quiet".
 */
export function PayStrip({ values, width = 92, height = 26 }: { values: (number | null)[]; width?: number; height?: number }) {
  const y = (v: number) => 3 + ((clampDay(v) - TOP) / (BOTTOM - TOP)) * (height - 6)
  const step = (width - 8) / Math.max(values.length - 1, 1)
  const known = values.filter((v): v is number => v != null)
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Last ${known.length} EMIs. Latest: ${timing(known.at(-1))}.`} className="block">
      <line x1="0" x2={width} y1={y(0)} y2={y(0)} stroke="var(--line-strong)" />
      {values.map((v, i) => v == null ? null : v >= 30
        ? <path key={i} d={`M${4 + i * step - 2.4} ${y(v) - 2.4}l4.8 4.8m0-4.8l-4.8 4.8`} stroke="var(--critical)" strokeWidth="1.6" strokeLinecap="round" />
        : <circle key={i} cx={4 + i * step} cy={y(v)} r="2.4" fill={dotColor(v)} />)}
    </svg>
  )
}

export function Gauge({ p, lo, hi, band, settings }: { p: number; lo: number; hi: number; band: Band; settings: Settings }) {
  const still = useReducedMotion()
  const R = 84, cx = 110, cy = 104
  const at = (v: number, r = R) => { const a = Math.PI * (1 - v); return [cx + r * Math.cos(a), cy - r * Math.sin(a)] as const }
  const arc = (a: number, b: number, r = R) => { const [x1, y1] = at(a, r), [x2, y2] = at(b, r); return `M${x1} ${y1}A${r} ${r} 0 0 1 ${x2} ${y2}` }
  const cuts = [0, settings.bands.emerging / 100, settings.bands.high / 100, settings.bands.critical / 100, 1]
  const bands: Band[] = ['healthy', 'emerging', 'high', 'critical']
  return (
    <svg viewBox="0 0 220 142" role="img" aria-label={`Predicted NPA risk ${pct(p)}, ${BAND_LABEL[band]}. Likely range ${pct(lo)} to ${pct(hi)}.`} className="w-full max-w-64">
      {bands.map((b, i) => <path key={b} d={arc(cuts[i] + 0.006, cuts[i + 1] - 0.006)} fill="none" stroke={BAND_COLOR[b]} strokeWidth="5" opacity={b === band ? 1 : 0.3} />)}
      <path d={arc(0, 1, R - 13)} fill="none" stroke="var(--line)" strokeWidth="12" />
      <motion.path d={arc(0, 1, R - 13)} fill="none" stroke={BAND_COLOR[band]} strokeWidth="12" initial={{ pathLength: still ? p : 0 }} animate={{ pathLength: p }} transition={{ duration: 1.1, ease: [0.22, 1, 0.36, 1] }} />
      <path d={arc(lo, Math.max(hi, lo + 0.005), R + 9)} fill="none" stroke="var(--ink)" strokeWidth="2.5" />
      <text x={cx} y={cy - 4} textAnchor="middle" fill="var(--ink)" fontSize="38" fontWeight="650" letterSpacing="-1" className="num">{pct(p)}</text>
      <text x={cx} y="136" textAnchor="middle" fill="var(--soft)" fontSize="11.5">chance of NPA in 9 months</text>
      <text x="39" y="118" fill="var(--soft)" fontSize="10" textAnchor="middle">0%</text><text x="181" y="118" fill="var(--soft)" fontSize="10" textAnchor="middle">100%</text>
    </svg>
  )
}

/** From the average loan to this loan, one reason at a time. The bars add up to the score. */
export function Waterfall({ base, p, reasons, dense }: { base: number; p: number; reasons: Reason[]; dense?: boolean }) {
  const still = useReducedMotion()
  const shown = reasons.filter((r) => Math.abs(r.points) >= 0.8).slice(0, 8)
  const rest = Math.round((p - base) * 1000 - shown.reduce((a, r) => a + r.points * 10, 0)) / 10
  const steps = [...shown.map((r) => ({ label: r.label, text: r.text, points: r.points, family: FAMILY[r.family] })), ...(Math.abs(rest) >= 0.05 ? [{ label: 'All other inputs', text: 'Small effects added together.', points: rest, family: '' }] : [])]
  let at = base * 100
  const rows = steps.map((s) => { const from = at; at += s.points; return { ...s, from, to: at } })
  const max = Math.min(100, Math.max(p * 100, ...rows.map((r) => Math.max(r.from, r.to))) + 9)
  const x = (v: number) => `${(Math.max(v, 0) / max) * 100}%`
  const line = clsx('grid items-center gap-x-3', dense ? 'grid-cols-[minmax(120px,38%)_1fr]' : 'grid-cols-[minmax(130px,34%)_1fr]')
  return (
    <div className="num">
      <div className={clsx(line, 'py-1')}><span className="text-soft">Average loan</span><div className="relative h-5"><div className="absolute inset-y-0 left-0 rounded-r bg-line-strong" style={{ width: x(base * 100) }} /><span className="absolute top-1/2 -translate-y-1/2 pl-1.5 text-xs" style={{ left: x(base * 100) }}>{pct(base)}</span></div></div>
      {rows.map((r, i) => {
        const up = r.points > 0
        return (
          <div key={r.label} className={clsx(line, 'border-t border-line py-1')}>
            <span className="min-w-0"><span className="block truncate font-medium" title={r.text}>{r.label}</span>{!dense && <span className="block text-xs text-soft">{r.text}</span>}</span>
            <div className="relative h-5">
              <motion.div className="absolute inset-y-0.5 rounded-[3px]" style={{ left: x(Math.min(r.from, r.to)), background: up ? 'var(--high)' : 'var(--teal)' }} initial={{ width: still ? undefined : 0 }} animate={{ width: `${(Math.abs(r.points) / max) * 100}%` }} transition={{ duration: 0.45, delay: still ? 0 : 0.12 + i * 0.07, ease: [0.22, 1, 0.36, 1] }} />
              <span className="absolute top-1/2 -translate-y-1/2 pl-1.5 text-xs font-medium" style={{ left: x(Math.max(r.from, r.to)) }}>{up ? '+' : '−'}{Math.abs(r.points).toFixed(1)}</span>
            </div>
          </div>
        )
      })}
      <div className={clsx(line, 'border-t-2 border-ink py-1.5')}><span className="font-semibold">This loan</span><div className="relative h-5"><div className="absolute inset-y-0 left-0 rounded-r bg-ink" style={{ width: x(p * 100) }} /><span className="absolute top-1/2 -translate-y-1/2 pl-1.5 font-semibold" style={{ left: x(p * 100) }}>{pct(p)}</span></div></div>
    </div>
  )
}
