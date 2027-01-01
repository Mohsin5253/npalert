export type ActionKey = 'due_date' | 'field_visit' | 'smaller_emi' | 'check_in' | 'update_info'
export type Lang = 'en' | 'hi' | 'mr'
export type Role = 'admin' | 'cro' | 'analyst' | 'manager' | 'officer' | 'auditor'
export type CaseStage = 'alert_detected' | 'under_review' | 'intervention_proposed' | 'approved' | 'follow_up_scheduled' | 'outcome_recorded' | 'closed'
export type Family = 'repayment' | 'borrower' | 'transaction' | 'behaviour'

export interface Settings {
  bands: { emerging: number; high: number; critical: number }
  stages: { sma0: number; sma1: number; sma2: number }
  scoring_paused: boolean; pause_reason: string; mask_names_for_auditors: boolean; retention_months: number; review_days: number
}
export interface Person { id: number; name: string; role: Role; branch_id: number | null }
export interface Session {
  user: { id: number; name: string; username: string; role: Role; role_label: string; home: string; can: string[]; masked: boolean }
  org: { id: number; name: string; city: string }; orgs: { id: number; name: string; city: string }[]
  settings: Settings; people: Person[]; branches: { id: number; name: string }[]
  months: string[]; as_of: string; actions: Record<ActionKey, string>; outcomes: string[]; stages: Record<CaseStage, string>; demo_mode: boolean; sandbox: boolean
}
/** One loan as the whole app sees it. Every screen derives its numbers from this list. */
export interface Loan {
  id: string; name: string; job: string; branch: number; officer: number | null; product: string; principal: number; owed: number; emi: number
  dpd: number; p: number | null; lo: number | null; hi: number | null; stake: number; action: ActionKey; reasons: string[]; burden: number | null; source: string
  pHist: (number | null)[]; timing: (number | null)[]; dpdHist: (number | null)[]; owedHist: (number | null)[]
}
export interface Reason { feature: string; label: string; family: Family; points: number; value: number | null; text: string }
export interface Signal { id: number; loan: string; family: Family; rule: string; evidence: string; detected_on: string; status: 'new' | 'acknowledged' | 'case'; acted_at: string | null; acted_by: string | null }
export interface Intervention {
  id: number; case_id: number; loan_id: string; name: string; recommended: ActionKey; action: ActionKey; language: Lang; message: string; edited: number
  status: 'proposed' | 'approved' | 'dismissed' | 'escalated'; model_version: string; proposer: string; proposed_at: string; decider: string | null; decided_at: string | null
  decision_note: string | null; case_stage: CaseStage; outcome: string | null; branch_id: number; officer_id: number | null
}
export interface FollowUp { id: number; case_id: number; loan_id: string; due_on: string; note: string; done_at: string | null; result: string | null }
export interface CaseRow {
  id: number; loan_id: string; name: string; stage: CaseStage; priority: 'critical' | 'high' | 'medium' | 'low'; owner_id: number; officer_id: number | null; due_on: string
  risk_at_open: number | null; outstanding_at_open: number; created_at: string; closed_at: string | null; outcome: string | null; reasons: string[]; branch_id: number
  outstanding: number; action: ActionKey; p_now: number | null
}
export interface AuditEvent { id: number; at: string; actor: string; action: string; entity: string; entity_id: string | null; detail: string; model_version: string | null }
export interface CaseDetail extends CaseRow { interventions: Intervention[]; follow_ups: FollowUp[]; activity: AuditEvent[] }
export interface LoanDetail {
  loan: { id: string; name: string; occupation: string; phone_last4: string; product: string; principal: number; outstanding: number; emi: number; tenure: number; months_on_book: number; due_day: number
    dpd: number; branch_id: number; officer_id: number | null; action: ActionKey; source: string; updated_at: string; monthly_income: number | null; income_change_pct: number | null; txn_change_pct: number | null
    other_loans: number | null; other_emi: number | null; calls_attempted: number | null; calls_answered: number | null; prior_loans: number | null; new_loan_days_ago: number | null }
  stake: number; base: number; reasons: Reason[]
  history: { month: string; p: number | null; lo: number | null; hi: number | null; model: string; engine: string; scored_at: string }[]
  repayments: { month: string; timing: number | null; dpd: number | null; outstanding: number | null; income: number | null; txn: number | null; answer: number | null }[]
  signals: { id: number; family: Family; rule: string; evidence: string; detected_on: string; status: string }[]
  notes: { id: number; kind: 'note' | 'call' | 'visit'; body: string; created_at: string; author: string }[]
  cases: CaseDetail[]; drafts: Record<ActionKey, Record<Lang, string>>
}
export interface ImportReport {
  rows: number; ok: number; bad: number; duplicates: number; warnings: number
  issues: { row: number; loan: string; field: string; value: string; problem: string; level: 'error' | 'warning' }[]
  completeness: { field: string; required: boolean; mapped: boolean; filled: number }[]
}
export interface Upload { id: number; filename: string; rows: number; columns: string[]; preview: Record<string, string>[]; mapping: Record<string, string | null>; fields: { field: string; label: string; required: boolean }[] }
export interface ImportResult {
  stages: { name: string; ms: number; detail: string }[]; report: ImportReport; added: number; updated: number; flagged: number; engine: string
  top: { loan: string; name: string; p: number; outstanding: number; stake: number }[]
}
export interface ModelInfo {
  engine: string; excluded: string[]; versions: { version: string; created_at: string; status: string; note: string }[]
  features: Record<string, { label: string; family: Family; direction: number }>
  card: {
    version: string; trained_on: string; horizon_months: number; rows: { train: number; test: number; borrowers_in_both: number }; base_probability: number
    default_rate: { all: number; performing: number }
    metrics: Record<'auc_all' | 'auc_performing' | 'pr_auc_performing' | 'recall_top10_all' | 'recall_top10_performing' | 'brier' | 'median_days_to_npa' | 'median_days_to_first_miss', number>
    calibration: { predicted: number; observed: number; loans: number }[]; importance: { feature: string; label: string; family: Family; value: number }[]
    params: Record<string, number>; libraries: Record<string, string>
  }
}
export interface Monitoring {
  drift: { feature: string; label: string; psi: number | null; missing: number }[]; score_psi: number; last_scored: string
  groups: Record<string, { group: string; loans: number; flagged: number; average: number }[]>; overrides: Intervention[]; decisions: number
}
