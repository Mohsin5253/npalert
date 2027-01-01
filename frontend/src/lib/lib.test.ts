import { describe, expect, it } from 'vitest'
import { csvCell, toCsv } from './csv'
import { inr, inrShort, timing } from './format'
import { bandOf, snap, stageOf, summarize } from './risk'
import { DECK, roi } from './roi'
import type { Loan, Settings } from './types'

const s = { bands: { emerging: 20, high: 40, critical: 70 }, stages: { sma0: 30, sma1: 60, sma2: 90 } } as Settings

describe('ROI matches the pitch deck', () => {
  const calm = roi({ ...DECK, overdue: DECK.calm }), stress = roi({ ...DECK, overdue: DECK.stress })
  it('fee, savings and multiples', () => {
    expect(calm.fee).toBe(360_000)
    expect(calm.saved / 1e5).toBeCloseTo(7.78, 2)
    expect(stress.saved / 1e5).toBeCloseTo(30.13, 2)
    expect(calm.multiple).toBeCloseTo(2.2, 1)
    expect(stress.multiple).toBeCloseTo(8.4, 1)
    expect(calm.breakEven).toBeCloseTo(0.069, 3)
    expect(stress.breakEven).toBeCloseTo(0.018, 3)
  })
  it('does not divide by zero', () => { expect(roi({ ...DECK, overdue: 0, loans: 0 }).breakEven).toBe(Infinity) })
})

describe('risk levels and overdue stages', () => {
  it('uses the configured cut-offs', () => {
    expect([0.19, 0.2, 0.4, 0.58, 0.7].map((p) => bandOf(p, s))).toEqual(['healthy', 'emerging', 'high', 'high', 'critical'])
    expect([0, 1, 30, 31, 60, 61, 90, 91].map((d) => stageOf(d, 0.1, s))).toEqual(['healthy', 'sma0', 'sma0', 'sma1', 'sma1', 'sma2', 'sma2', 'npa'])
    expect(stageOf(0, 0.71, s)).toBe('emerging')
  })
  it('calculates rupees at stake', () => {
    const loan = { owed: 32_400, dpd: 0, p: 0.71, pHist: [], dpdHist: [], owedHist: [] } as unknown as Loan
    expect(snap(loan, 11, s)!.stake).toBe(23_004)
    expect(snap(loan, 8, s)).toBeNull()
    expect(summarize([snap(loan, 11, s)!])).toMatchObject({ loans: 1, early: 1, highRisk: 1, stake: 23_004, overdue: 0 })
  })
})

describe('formats and exports', () => {
  it('groups digits the Indian way', () => { expect(inr(1234567)).toBe('₹12,34,567'); expect(inrShort(32.4e7)).toBe('₹32.40 crore') })
  it('describes payment timing', () => { expect([-3, 0, 1, 30].map(timing)).toEqual(['Paid 3 days early', 'Paid on the due date', 'Paid 1 day late', 'Not paid that month']) })
  it('quotes cells and blocks formulas', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`)
    expect(csvCell(-5)).toBe('-5')
    expect(toCsv(['a', 'b'], [['x,y', null]])).toBe('a,b\r\n"x,y",')
  })
})
