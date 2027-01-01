const whole = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 })

export const num = (v: number) => whole.format(v)
export const inr = (v: number) => `₹${whole.format(v)}`
/** Short Indian units: ₹23,004 stays exact, larger sums become lakh or crore. */
export function inrShort(v: number): string {
  const a = Math.abs(v)
  if (a >= 1e7) return `₹${(v / 1e7).toFixed(2)} crore`
  if (a >= 1e5) return `₹${(v / 1e5).toFixed(2)} lakh`
  return inr(v)
}
export const pct = (v: number | null | undefined, digits = 0) => (v == null ? 'Not scored' : `${(v * 100).toFixed(digits)}%`)
export const loanName = (id: string) => `LOAN ${id}`

const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export const monthShort = (m: string) => MONTH[Number(m.slice(5, 7)) - 1]
export const monthLong = (m: string) => `${monthShort(m)} ${m.slice(0, 4)}`
export const day = (iso: string) => { const d = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso); return `${d.getDate()} ${MONTH[d.getMonth()]} ${d.getFullYear()}` }
export const dayTime = (iso: string) => { const d = new Date(iso); return `${day(iso)}, ${d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}` }

export function timing(v: number | null | undefined): string {
  if (v == null) return 'No data'
  if (v >= 30) return 'Not paid that month'
  if (v === 0) return 'Paid on the due date'
  const n = Math.abs(Math.round(v))
  return `Paid ${n} ${n === 1 ? 'day' : 'days'} ${v < 0 ? 'early' : 'late'}`
}

const ACTION_WORDS: Record<string, string> = {
  'alert.acknowledged': 'Alert acknowledged', 'case.assigned': 'Case assigned', 'case.closed': 'Case closed', 'case.deadline': 'Deadline changed', 'case.follow_up': 'Follow-up scheduled',
  'case.opened': 'Case opened', 'case.outcome': 'Outcome recorded', 'case.stage': 'Status changed', 'data.exported': 'Data exported', 'data.imported': 'Data imported', 'demo.reset': 'Demo reset',
  'intervention.approved': 'Intervention approved', 'intervention.dismissed': 'Intervention dismissed', 'intervention.edited': 'Intervention edited', 'intervention.escalated': 'Intervention escalated',
  'intervention.proposed': 'Intervention proposed', 'loan.assigned': 'Loan assigned', 'model.paused': 'Scoring paused', 'model.resumed': 'Scoring resumed', 'note.added': 'Note added',
  'scores.generated': 'Scores generated', 'settings.changed': 'Settings changed', 'user.changed': 'User changed', 'user.created': 'User added', 'user.signed_in': 'Signed in', 'branch.created': 'Branch added',
}
export const actionWord = (a: string) => ACTION_WORDS[a] ?? a
export const FAMILY: Record<string, string> = { repayment: 'Repayment', borrower: 'Borrower', transaction: 'Transaction', behaviour: 'Behaviour' }
export const LANGS = { en: 'English', hi: 'Hindi', mr: 'Marathi' } as const
