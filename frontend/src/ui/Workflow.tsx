import { Check, CornerUpRight, Send, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import { api, useAction, useLoan } from '../lib/api'
import { useMe } from '../lib/data'
import { dayTime, LANGS } from '../lib/format'
import type { ActionKey, CaseDetail, Intervention, Lang } from '../lib/types'
import { Button, Field, Input, Loading, Notice, Select, Tabs, Tag, Textarea } from './kit'

export const IV_STATUS = { proposed: { label: 'Waiting for approval', tone: 'warn' }, escalated: { label: 'Escalated', tone: 'bad' }, approved: { label: 'Approved', tone: 'ok' }, dismissed: { label: 'Dismissed', tone: 'plain' } } as const
export const PRIORITY = { critical: 'bad', high: 'warn', medium: 'plain', low: 'plain' } as const

/** Open (or find) a case for a loan, then go to it. */
export function useOpenCase() {
  const navigate = useNavigate()
  const m = useAction((loan_id: string) => api<{ id: number; created: boolean }>('/cases', { method: 'POST', body: { loan_id } }), (r) => (r.created ? `Case ${r.id} opened` : `Case ${r.id} was already open`))
  return { ...m, open: (loan: string) => m.mutate(loan, { onSuccess: (r) => navigate(`/app/cases/${r.id}`) }) }
}

/** Pick an action and language, edit the message, send it for approval. Nothing reaches a borrower from here. */
export function ProposeForm({ loanId, caseId, onDone }: { loanId: string; caseId: number; onDone?: () => void }) {
  const me = useMe()
  const { data } = useLoan(loanId)
  const [action, setAction] = useState<ActionKey | null>(null)
  const [lang, setLang] = useState<Lang>('hi')
  const [text, setText] = useState('')
  const chosen = action ?? data?.loan.action ?? 'check_in'
  const template = data?.drafts[chosen][lang] ?? ''
  useEffect(() => { setText(template) }, [template])
  const send = useAction(() => api(`/cases/${caseId}/interventions`, { method: 'POST', body: { action: chosen, language: lang, message: text } }), 'Sent for approval')
  if (!data) return <Loading rows={1} />
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); send.mutate(undefined, { onSuccess: onDone }) }}>
      <Field label="Action to propose" hint={chosen === data.loan.action ? 'This is the action NPAlert suggests.' : `NPAlert suggested: ${me.actions[data.loan.action]}. Your change will be recorded as an override.`}>
        {(id) => <Select id={id} className="w-full" value={chosen} onChange={(e) => setAction(e.target.value as ActionKey)}>{Object.entries(me.actions).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>}
      </Field>
      <div>
        <div className="mb-1 flex flex-wrap items-center justify-between gap-2"><label htmlFor="draft" className="font-medium">Message to the borrower</label><Tabs label="Language" value={lang} onChange={(v) => setLang(v as Lang)} items={Object.entries(LANGS).map(([id, label]) => ({ id, label }))} /></div>
        <Textarea id="draft" lang={lang} rows={5} required minLength={10} maxLength={1200} value={text} onChange={(e) => setText(e.target.value)} />
        <p className="mt-1 text-xs text-soft">Filled from a fixed template. Edit it freely. {text !== template && <button type="button" className="font-medium text-teal-ink underline" onClick={() => setText(template)}>Restore the template</button>}</p>
      </div>
      <Button type="submit" variant="primary" busy={send.isPending}><Send className="size-3.5" />Send for approval</Button>
    </form>
  )
}

/** The human gate. Approve, dismiss or escalate, with an edit before approval. */
export function DecisionBox({ iv, onDone, autoFocusLabel }: { iv: Intervention; onDone?: () => void; autoFocusLabel?: string }) {
  const me = useMe()
  const [text, setText] = useState(iv.message)
  const [ask, setAsk] = useState<'dismiss' | 'escalate' | null>(null)
  const [note, setNote] = useState('')
  useEffect(() => setText(iv.message), [iv.message])
  const act = useAction((decision: 'approve' | 'dismiss' | 'escalate') => api(`/interventions/${iv.id}/decision`, { method: 'POST', body: { decision, note, ...(decision === 'approve' && text !== iv.message ? { message: text } : {}) } }), (_r, d) => ({ approve: 'Approved. Message delivery is simulated, so nobody was contacted.', dismiss: 'Dismissed', escalate: 'Escalated to the Chief Risk Officer' })[d])
  const open = iv.status === 'proposed' || iv.status === 'escalated'
  const allowed = me.can('approve') && (iv.status !== 'escalated' || me.user.role === 'cro')
  return (
    <div className="rounded-lg border border-line">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5"><p className="font-semibold">{me.actions[iv.action]}</p><Tag tone={IV_STATUS[iv.status].tone}>{IV_STATUS[iv.status].label}</Tag></div>
      <div className="space-y-3 p-4">
        {iv.action !== iv.recommended && <p className="text-xs text-soft">Changed by a person. NPAlert suggested: {me.actions[iv.recommended]}.</p>}
        {open && allowed ? <Field label={`Message, ${LANGS[iv.language]}`} hint="You can edit this before approving.">{(id) => <Textarea id={id} lang={iv.language} rows={4} value={text} onChange={(e) => setText(e.target.value)} />}</Field> : <p lang={iv.language} className="whitespace-pre-wrap rounded-md bg-sunken px-3 py-2">{iv.message}</p>}
        <p className="text-xs text-soft">Proposed by {iv.proposer} on {dayTime(iv.proposed_at)}, from {iv.model_version}.{iv.decided_at && ` ${IV_STATUS[iv.status].label} by ${iv.decider} on ${dayTime(iv.decided_at)}.`}{iv.edited ? ' Message edited by a person.' : ''}{iv.decision_note ? ` Reason: ${iv.decision_note}` : ''}</p>
        {open && (allowed ? (ask ? (
          <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); act.mutate(ask, { onSuccess: () => { setAsk(null); onDone?.() } }) }}>
            <div className="min-w-56 grow"><Field label={ask === 'dismiss' ? 'Why dismiss it?' : 'Why escalate it?'}>{(id) => <Input id={id} autoFocus required maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />}</Field></div>
            <Button type="submit" variant={ask === 'dismiss' ? 'danger' : 'primary'} busy={act.isPending}>{ask === 'dismiss' ? 'Dismiss' : 'Escalate'}</Button><Button variant="ghost" onClick={() => setAsk(null)}>Back</Button>
          </form>
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" busy={act.isPending} onClick={() => { if (text.trim().length < 10) { toast.error('Write a message first.'); return } act.mutate('approve', { onSuccess: onDone }) }}><Check className="size-3.5" />{autoFocusLabel ?? (text !== iv.message ? 'Save edit and approve' : 'Approve')}</Button>
            <Button onClick={() => setAsk('dismiss')}><X className="size-3.5" />Dismiss</Button>
            {iv.status === 'proposed' && <Button onClick={() => setAsk('escalate')}><CornerUpRight className="size-3.5" />Escalate</Button>}
          </div>
        )) : <Notice>{iv.status === 'escalated' ? 'Only the Chief Risk Officer can decide an escalated intervention.' : `Your role (${me.user.role_label}) can propose but not approve.`}</Notice>)}
      </div>
    </div>
  )
}

const addDays = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }

/** Whatever the case needs next, and nothing else. */
export function NextStep({ c }: { c: CaseDetail }) {
  const me = useMe()
  const [due, setDue] = useState(addDays(7)), [note, setNote] = useState('Check the next EMI and speak to the borrower.'), [outcome, setOutcome] = useState('')
  const follow = useAction(() => api(`/cases/${c.id}/follow-up`, { method: 'POST', body: { due_on: due, note } }), 'Follow-up scheduled')
  const record = useAction((o: string) => api(`/cases/${c.id}/outcome`, { method: 'POST', body: { outcome: o } }), 'Outcome recorded')
  const close = useAction(() => api(`/cases/${c.id}/close`, { method: 'POST' }), 'Case closed')
  const review = useAction(() => api(`/cases/${c.id}`, { method: 'PATCH', body: { start_review: true } }), 'Review started')
  const pending = c.interventions.find((i) => i.status === 'proposed' || i.status === 'escalated')
  const update = me.can('case.update')
  if (c.stage === 'alert_detected') return <div className="space-y-3"><p className="text-soft">Nobody has looked at this alert yet.</p>{update ? <Button variant="primary" busy={review.isPending} onClick={() => review.mutate()}>Start review</Button> : <Notice>Waiting for an officer or manager to start the review.</Notice>}</div>
  if (c.stage === 'under_review') return me.can('propose') ? <ProposeForm loanId={c.loan_id} caseId={c.id} /> : <Notice>Waiting for an officer or analyst to propose an action.</Notice>
  if (pending) return <DecisionBox iv={pending} />
  if (!update && c.stage !== 'closed') return <Notice>Your role can read this case but not change it.</Notice>
  if (c.stage === 'approved') return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); follow.mutate() }}>
      <p className="text-soft">The action is approved. Set a date to check what happened.</p>
      <Field label="Follow up on">{(id) => <Input id={id} type="date" required min={addDays(0)} value={due} onChange={(e) => setDue(e.target.value)} className="w-44" />}</Field>
      <Field label="What to check">{(id) => <Input id={id} required minLength={3} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
      <Button type="submit" variant="primary" busy={follow.isPending}>Schedule follow-up</Button>
    </form>
  )
  if (c.stage === 'follow_up_scheduled') return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); record.mutate(outcome) }}>
      <Field label="What happened?" hint="Outcomes are what a retrained model would learn from.">{(id) => <Select id={id} required className="w-full" value={outcome} onChange={(e) => setOutcome(e.target.value)}><option value="" disabled>Choose an outcome</option>{me.outcomes.filter((o) => o !== 'No action needed').map((o) => <option key={o}>{o}</option>)}</Select>}</Field>
      <Button type="submit" variant="primary" disabled={!outcome} busy={record.isPending}>Record outcome</Button>
    </form>
  )
  if (c.stage === 'outcome_recorded') return <div className="space-y-3"><p className="text-soft">Outcome: {c.outcome}.</p><Button variant="primary" busy={close.isPending} onClick={() => close.mutate()}>Close case</Button></div>
  return <p className="text-soft">Closed{c.closed_at ? ` on ${dayTime(c.closed_at)}` : ''}. Outcome: {c.outcome ?? 'none recorded'}.</p>
}

export function AssignSelect({ value, onAssign, branch }: { value: number | null; onAssign: (id: number) => void; branch: number }) {
  const me = useMe()
  const officers = me.people.filter((p) => p.role === 'officer')
  const local = officers.filter((p) => p.branch_id === branch), others = officers.filter((p) => p.branch_id !== branch)
  if (!me.can('case.assign')) return <span>{me.person(value)?.name ?? 'Unassigned'}</span>
  return (
    <Select aria-label="Assigned officer" className="w-40" value={value ?? ''} onChange={(e) => onAssign(Number(e.target.value))}>
      {value == null && <option value="">Unassigned</option>}
      <optgroup label={me.branchName(branch)}>{local.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</optgroup><optgroup label="Other branches">{others.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</optgroup>
    </Select>
  )
}
