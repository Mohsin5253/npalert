export interface RoiInput { loans: number; portfolio: number; price: number; prevented: number; overdue: number }

/**
 * The deck's maths: fee = loans x price x 12; savings = portfolio x overdue share x share prevented.
 * It treats overdue money as lost, so real savings could be lower. The screens say so.
 */
export function roi({ loans, portfolio, price, prevented, overdue }: RoiInput) {
  const fee = loans * price * 12
  const atRisk = portfolio * overdue
  const saved = atRisk * prevented
  return { fee, atRisk, saved, net: saved - fee, multiple: fee > 0 ? saved / fee : 0, returnPct: fee > 0 ? (saved - fee) / fee : 0, breakEven: atRisk > 0 ? fee / atRisk : Infinity }
}
export const DECK = { loans: 10_000, portfolio: 32.4e7, price: 3, prevented: 0.15, calm: 0.016, stress: 0.062 }
