import type { Loan, Settings } from './types'

export type Band = 'healthy' | 'emerging' | 'high' | 'critical'
export type Stage = 'healthy' | 'emerging' | 'sma0' | 'sma1' | 'sma2' | 'npa'

export const BANDS: Band[] = ['healthy', 'emerging', 'high', 'critical']
export const BAND_LABEL: Record<Band, string> = { healthy: 'Healthy', emerging: 'Emerging', high: 'High', critical: 'Critical' }
export const BAND_COLOR: Record<Band, string> = { healthy: 'var(--ok)', emerging: 'var(--emerging)', high: 'var(--high)', critical: 'var(--critical)' }
export const STAGES: Stage[] = ['healthy', 'emerging', 'sma0', 'sma1', 'sma2', 'npa']
export const STAGE_LABEL: Record<Stage, string> = { healthy: 'Healthy', emerging: 'Emerging risk', sma0: 'SMA-0', sma1: 'SMA-1', sma2: 'SMA-2', npa: 'NPA' }
export const STAGE_COLOR: Record<Stage, string> = { healthy: 'var(--ok)', emerging: 'var(--emerging)', sma0: 'color-mix(in oklab, var(--high) 72%, var(--surface))', sma1: 'var(--high)', sma2: 'var(--critical)', npa: 'color-mix(in oklab, var(--critical) 70%, black)' }
export const FIRST_SCORED = 5 // June 2026

export function bandOf(p: number | null, s: Settings): Band {
  const v = Math.round((p ?? 1) * 100)
  return v >= s.bands.critical ? 'critical' : v >= s.bands.high ? 'high' : v >= s.bands.emerging ? 'emerging' : 'healthy'
}

/** Overdue days decide the formal stage. Only loans with nothing overdue can be "emerging risk". */
export function stageOf(dpd: number, p: number | null, s: Settings): Stage {
  if (dpd > s.stages.sma2) return 'npa'
  if (dpd > s.stages.sma1) return 'sma2'
  if (dpd > s.stages.sma0) return 'sma1'
  if (dpd > 0) return 'sma0'
  return bandOf(p, s) === 'healthy' ? 'healthy' : 'emerging'
}

export interface Snap { loan: Loan; p: number | null; dpd: number; owed: number; stake: number; band: Band; stage: Stage }

/** One loan as it stood at the end of month `m`. Returns null when the file holds no record for that month. */
export function snap(loan: Loan, m: number, s: Settings): Snap | null {
  const latest = m === 11
  const owed = latest ? loan.owed : loan.owedHist[m]
  const dpd = latest ? loan.dpd : loan.dpdHist[m]
  if (owed == null || dpd == null) return null
  const p = latest ? loan.p : loan.pHist[m - FIRST_SCORED] ?? null
  return { loan, p, dpd, owed, stake: p == null ? 0 : Math.round(owed * p * 100) / 100, band: bandOf(p, s), stage: stageOf(dpd, p, s) }
}

export const snapAll = (loans: Loan[], m: number, s: Settings) => loans.map((l) => snap(l, m, s)).filter((x): x is Snap => x !== null)
export const sum = <T,>(rows: T[], f: (r: T) => number) => rows.reduce((a, r) => a + f(r), 0)
export const isEarly = (x: Snap) => x.stage === 'emerging'

/** Headline numbers. Every page that shows one of these calls this function. */
export function summarize(rows: Snap[]) {
  const early = rows.filter(isEarly)
  const overdue = rows.filter((r) => r.dpd > 0)
  return {
    loans: rows.length, owed: sum(rows, (r) => r.owed), early: early.length, earlyOwed: sum(early, (r) => r.owed), earlyStake: sum(early, (r) => r.stake),
    highRisk: rows.filter((r) => r.stage === 'emerging' && (r.band === 'high' || r.band === 'critical')).length,
    stake: sum(rows, (r) => r.stake), overdue: overdue.length, overdueOwed: sum(overdue, (r) => r.owed), npa: rows.filter((r) => r.stage === 'npa').length,
  }
}

export function groupBy<T, K extends string | number>(rows: T[], key: (r: T) => K): Map<K, T[]> {
  const out = new Map<K, T[]>()
  for (const r of rows) { const k = key(r); const list = out.get(k); if (list) list.push(r); else out.set(k, [r]) }
  return out
}
