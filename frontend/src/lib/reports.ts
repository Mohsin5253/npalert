import { day, inr, inrShort, loanName, monthLong, num, pct } from './format'
import { BAND_LABEL, BANDS, groupBy, isEarly, STAGE_LABEL, STAGES, summarize, sum, type Snap } from './risk'
import { DECK, roi } from './roi'
import type { CaseRow, Intervention, Loan, ModelInfo, Session, Signal } from './types'

type Cell = string | number
export interface ReportTable { title: string; head: string[]; rows: Cell[][]; /** Columns shown right-aligned. */ right?: number[]; money?: number[] }
export interface Report { summary: string; stats: [string, string][]; tables: ReportTable[]; note?: string }
export interface ReportInput { now: Snap[]; before: Snap[]; loans: Loan[]; signals: Signal[]; cases: CaseRow[]; interventions: Intervention[]; model?: ModelInfo; me: Session; branchName: (id: number) => string; from: string; to: string }

export const REPORTS = [
  { id: 'daily', name: 'Daily Risk Summary', about: 'Today\'s position and the first ten calls' }, { id: 'health', name: 'Portfolio Health Report', about: 'Stages, risk levels and movement' },
  { id: 'emerging', name: 'Emerging Risk Report', about: 'Loans with nothing overdue but rising risk' }, { id: 'priority', name: 'Priority Borrower Report', about: 'The full call list, in order' },
  { id: 'branch', name: 'Branch Risk Report', about: 'Each branch side by side' }, { id: 'interventions', name: 'Intervention Summary', about: 'What was proposed, decided and achieved' },
  { id: 'model', name: 'Model Performance Report', about: 'Simulated test results and limits' }, { id: 'impact', name: 'Business Impact Report', about: 'Fee against possible savings' },
] as const
export type ReportId = (typeof REPORTS)[number]['id']

const queue = (rows: Snap[], d: ReportInput) => [...rows].sort((a, b) => b.stake - a.stake).map((r, i) => [i + 1, loanName(r.loan.id), r.loan.name, d.branchName(r.loan.branch), pct(r.p), r.owed, r.stake, d.me.actions[r.loan.action]])
const QUEUE_HEAD = ['Order', 'Loan', 'Borrower', 'Branch', 'Risk', 'Owed (₹)', 'At stake (₹)', 'Suggested action']

/** Every report is calculated from the same snapshots the dashboards use. */
export function buildReport(id: ReportId, d: ReportInput): Report {
  const a = summarize(d.now), b = summarize(d.before), early = d.now.filter(isEarly)
  const from = monthLong(d.from), to = monthLong(d.to)
  const open = d.cases.filter((c) => c.stage !== 'closed')
  switch (id) {
    case 'daily': return {
      summary: `${num(a.early)} borrowers have nothing overdue but show early risk. They owe ${inrShort(a.earlyOwed)}, with ${inrShort(a.earlyStake)} at stake. ${num(a.overdue)} loans are already overdue.`,
      stats: [['Loans', num(a.loans)], ['Outstanding', inrShort(a.owed)], ['Emerging risk', num(a.early)], ['Overdue', num(a.overdue)], ['Open cases', num(open.length)], ['New alerts', num(d.signals.filter((s) => s.status === 'new').length)]],
      tables: [{ title: 'First ten calls', head: QUEUE_HEAD, rows: queue(early, d).slice(0, 10), right: [4, 5, 6], money: [5, 6] }],
    }
    case 'health': {
      const was = groupBy(d.before, (r) => r.stage), is = groupBy(d.now, (r) => r.stage), bands = groupBy(d.now.filter((r) => r.p != null), (r) => r.band)
      return {
        summary: `From ${from} to ${to}, loans at emerging risk went from ${num(b.early)} to ${num(a.early)}, and overdue loans from ${num(b.overdue)} to ${num(a.overdue)}.`,
        stats: [['Outstanding', inrShort(a.owed)], ['Risk-weighted exposure', inrShort(a.stake)], ['Overdue share of rupees', pct(a.overdueOwed / (a.owed || 1), 1)], ['NPA loans', num(a.npa)]],
        tables: [
          { title: 'Loans by stage', head: ['Stage', `Loans, ${from}`, `Loans, ${to}`, 'Change', 'Owed now (₹)'], rows: STAGES.map((s) => { const x = was.get(s)?.length ?? 0, y = is.get(s) ?? []; return [STAGE_LABEL[s], x, y.length, y.length - x, Math.round(sum(y, (r) => r.owed))] }), right: [1, 2, 3, 4], money: [4] },
          { title: 'Loans by risk level', head: ['Level', 'Loans', 'Owed (₹)', 'At stake (₹)'], rows: BANDS.map((x) => { const r = bands.get(x) ?? []; return [BAND_LABEL[x], r.length, Math.round(sum(r, (y) => y.owed)), Math.round(sum(r, (y) => y.stake))] }), right: [1, 2, 3], money: [2, 3] }],
      }
    }
    case 'emerging': {
      const ids = new Set(early.map((r) => r.loan.id)), mine = d.signals.filter((s) => ids.has(s.loan))
      return {
        summary: `${num(early.length)} loans are fully paid up but risky. The most common warning is "${[...groupBy(mine, (s) => s.rule)].sort((x, y) => y[1].length - x[1].length)[0]?.[0] ?? 'none'}".`,
        stats: [['Loans', num(early.length)], ['Owed', inrShort(a.earlyOwed)], ['At stake', inrShort(a.earlyStake)], ['High or critical', num(a.highRisk)]],
        tables: [
          { title: 'Warning signals on these loans', head: ['Signal', 'Loans'], rows: [...groupBy(mine, (s) => s.rule)].map(([k, v]) => [k, v.length] as Cell[]).sort((x, y) => Number(y[1]) - Number(x[1])), right: [1] },
          { title: 'Loans and reasons', head: ['Loan', 'Borrower', 'Risk', 'Owed (₹)', 'Why'], rows: [...early].sort((x, y) => (y.p ?? 0) - (x.p ?? 0)).map((r) => [loanName(r.loan.id), r.loan.name, pct(r.p), r.owed, r.loan.reasons.join(' ')]), right: [2, 3], money: [3] }],
      }
    }
    case 'priority': return {
      summary: `${num(early.length)} calls in order of rupees at stake, which is the amount owed multiplied by the chance of NPA. It sets the order of work and is not an expected loss.`,
      stats: [['Calls', num(early.length)], ['Total at stake', inrShort(a.earlyStake)], ['In the first ten', inrShort(sum([...early].sort((x, y) => y.stake - x.stake).slice(0, 10), (r) => r.stake))]],
      tables: [{ title: 'Call list', head: QUEUE_HEAD, rows: queue(early, d), right: [4, 5, 6], money: [5, 6] }],
    }
    case 'branch': {
      const was = groupBy(d.before, (r) => r.loan.branch)
      const rows = [...groupBy(d.now, (r) => r.loan.branch)].map(([k, v]): Cell[] => { const s = summarize(v), w = summarize(was.get(k) ?? []); return [d.branchName(k), s.loans, Math.round(s.owed), s.early, s.early - w.early, Math.round(s.earlyStake), s.overdue] }).sort((x, y) => Number(y[5]) - Number(x[5]))
      return { summary: rows.length ? `${rows[0][0]} has the most at stake, ${inrShort(Number(rows[0][5]))} across ${rows[0][3]} loans.` : 'No loans in this view.', stats: [['Branches', num(rows.length)], ['Emerging risk', num(a.early)], ['At stake', inrShort(a.earlyStake)]], tables: [{ title: 'Branches', head: ['Branch', 'Loans', 'Owed (₹)', 'Emerging risk', `Since ${from}`, 'At stake (₹)', 'Overdue'], rows, right: [1, 2, 3, 4, 5, 6], money: [2, 5] }] }
    }
    case 'interventions': {
      const list = d.interventions, by = (s: string) => list.filter((i) => i.status === s).length, done = d.cases.filter((c) => c.outcome)
      return {
        summary: `${num(list.length)} interventions were proposed. People approved ${num(by('approved'))}, dismissed ${num(by('dismissed'))} and have ${num(by('proposed') + by('escalated'))} left to decide.`,
        stats: [['Proposed', num(list.length)], ['Approved', num(by('approved'))], ['Changed by a person', num(list.filter((i) => i.action !== i.recommended).length)], ['Cases with an outcome', num(done.length)]],
        tables: [
          { title: 'Outcomes', head: ['Outcome', 'Cases'], rows: [...groupBy(done, (c) => c.outcome!)].map(([k, v]) => [k, v.length]), right: [1] },
          { title: 'Interventions', head: ['Loan', 'Action', 'Status', 'Proposed by', 'Proposed', 'Decided by', 'Outcome'], rows: list.map((i) => [loanName(i.loan_id), d.me.actions[i.action], i.status[0].toUpperCase() + i.status.slice(1), i.proposer, day(i.proposed_at), i.decider ?? '', i.outcome ?? '']) }],
        note: 'Outcomes are simulated. They do not show that an action caused a result.',
      }
    }
    case 'model': {
      if (!d.model) return { summary: 'The model record is still loading.', stats: [], tables: [] }
      const { card } = d.model, m = card.metrics
      return {
        summary: 'These results come from simulated loans. They show that the pipeline works, and say nothing about accuracy on real borrowers.',
        stats: [['AUC goal, real data', '0.75 or better'], ['AUC, simulated', m.auc_performing.toFixed(3)], ['Caught in riskiest 10%', pct(m.recall_top10_performing)], ['Median warning', `${m.median_days_to_npa} days`]],
        tables: [
          { title: 'Simulated test results', head: ['Measure', 'All loans', 'Nothing overdue'], rows: [['AUC', m.auc_all, m.auc_performing], ['Recall in the riskiest 10%', pct(m.recall_top10_all, 1), pct(m.recall_top10_performing, 1)], ['Share that became NPA', pct(card.default_rate.all, 1), pct(card.default_rate.performing, 1)]], right: [1, 2] },
          { title: 'Calibration', head: ['Model said', 'Actually became NPA', 'Loans'], rows: card.calibration.map((c) => [pct(c.predicted), pct(c.observed), c.loans]), right: [0, 1, 2] },
          { title: 'Inputs by influence', head: ['Input', 'Mean absolute SHAP'], rows: card.importance.map((i) => [i.label, i.value]), right: [1] }],
        note: `Version ${card.version}. Trained on ${num(card.rows.train)} loans, tested on ${num(card.rows.test)}, with no borrower in both.`,
      }
    }
    case 'impact': {
      const calm = roi({ ...DECK, overdue: DECK.calm }), stress = roi({ ...DECK, overdue: DECK.stress })
      return {
        summary: `For ${num(DECK.loans)} loans worth ${inrShort(DECK.portfolio)}, the fee is ${inrShort(calm.fee)} a year. If early calls prevent 15% of overdue loss, the lender saves ${inrShort(calm.saved)} in a calm year and ${inrShort(stress.saved)} in a stress year.`,
        stats: [['Yearly fee', inrShort(calm.fee)], ['Calm year', `${calm.multiple.toFixed(1)}× the fee`], ['Stress year', `${stress.multiple.toFixed(1)}× the fee`], ['Break-even, calm year', pct(calm.breakEven, 1)]],
        tables: [{ title: 'Scenario', head: ['Measure', 'Calm year', 'Stress year'], rows: [['Overdue share', pct(DECK.calm, 1), pct(DECK.stress, 1)], ['Overdue money (₹)', Math.round(calm.atRisk), Math.round(stress.atRisk)], ['Saved (₹)', Math.round(calm.saved), Math.round(stress.saved)], ['Net of fee (₹)', Math.round(calm.net), Math.round(stress.net)]].map((r) => r.map((c) => (typeof c === 'number' ? inr(c) : c))), right: [1, 2] }],
        note: 'An illustration, not a proven saving. It treats all overdue money as lost, so real savings could be lower. Assumptions: ₹3 per loan per month, 15% prevented.',
      }
    }
  }
}
