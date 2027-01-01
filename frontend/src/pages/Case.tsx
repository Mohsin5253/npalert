import clsx from 'clsx'
import { Check } from 'lucide-react'
import { Link, useParams } from 'react-router'
import { api, useAction, useCase, type ApiError } from '../lib/api'
import { useMe } from '../lib/data'
import { actionWord, day, dayTime, inr, loanName, pct } from '../lib/format'
import { bandOf } from '../lib/risk'
import type { CaseStage } from '../lib/types'
import { Button, Empty, Failed, Input, Loading, Panel, Tag } from '../ui/kit'
import { RiskCell } from '../ui/risk'
import { AssignSelect, DecisionBox, NextStep, PRIORITY } from '../ui/Workflow'

/** Seven steps in order. Also used in the jury demo. */
export function StageTrack({ stage, stages }: { stage: CaseStage; stages: Record<CaseStage, string> }) {
  const keys = Object.keys(stages) as CaseStage[], at = keys.indexOf(stage)
  return (
    <ol className="thin-scroll flex gap-1 overflow-x-auto pb-1">
      {keys.map((k, i) => <li key={k} aria-current={i === at ? 'step' : undefined} className="min-w-24 flex-1"><span className={clsx('block h-1.5 rounded-full transition-colors duration-300', i <= at ? 'bg-teal' : 'bg-line-strong')} /><span className={clsx('mt-1.5 flex items-center gap-1 text-xs', i === at ? 'font-semibold' : i < at ? 'text-ink' : 'text-soft')}>{i < at && <Check className="size-3 shrink-0 text-teal-ink" aria-label="Done" />}{stages[k]}</span></li>)}
    </ol>
  )
}

export default function Case() {
  const { id } = useParams()
  const me = useMe()
  const { data: c, error, isPending, refetch } = useCase(id)
  const patch = useAction((body: object) => api(`/cases/${id}`, { method: 'PATCH', body }), 'Case updated')
  const close = useAction(() => api(`/cases/${id}/outcome`, { method: 'POST', body: { outcome: 'No action needed' } }), 'Marked as no action needed')
  if (isPending) return <Loading />
  if (error) return (error as ApiError).status === 404 ? <Empty title="No case with this number in your view" action={<Link to="/app/cases"><Button>All cases</Button></Link>} /> : <Failed error={error} retry={refetch} />
  const past = c.interventions.filter((i) => i.status === 'approved' || i.status === 'dismissed')
  return (
    <>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div><h1 className="text-xl font-semibold tracking-[-0.01em]">Case {c.id}: {c.name}</h1><p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-soft"><Link className="font-medium text-teal-ink underline" to={`/app/borrowers/${c.loan_id}`}>{loanName(c.loan_id)}</Link><span>{me.branchName(c.branch_id)}</span><span>Opened {day(c.created_at)}</span><Tag tone={PRIORITY[c.priority]}>{c.priority[0].toUpperCase() + c.priority.slice(1)} priority</Tag></p></div>
        {(c.stage === 'alert_detected' || c.stage === 'under_review') && me.can('case.update') && <Button variant="ghost" busy={close.isPending} onClick={() => close.mutate()}>No action needed</Button>}
      </div>
      <Panel><StageTrack stage={c.stage} stages={me.stages} /></Panel>
      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-4">
          <Panel title={c.stage === 'closed' ? 'Result' : 'Next step'}><NextStep c={c} /></Panel>
          {past.length > 0 && <Panel title="Decisions"><div className="space-y-3">{past.map((i) => <DecisionBox key={i.id} iv={i} />)}</div></Panel>}
          <Panel title="Activity" note="Written by the server. Nobody can edit it."><ol className="relative space-y-3 border-l border-line pl-4">{c.activity.map((a, i) => <li key={i} className="relative"><span className="absolute -left-[20.5px] top-1.5 size-2 rounded-full bg-line-strong ring-4 ring-surface" /><p><b className="font-medium">{actionWord(a.action)}</b> <span className="text-soft">by {a.actor}</span></p><p>{a.detail}</p><p className="num text-xs text-soft">{dayTime(a.at)}{a.model_version && `, ${a.model_version}`}</p></li>)}</ol></Panel>
        </div>
        <div className="flex flex-col gap-4">
          <Panel title="Details"><dl className="num divide-y divide-line">
            <div className="flex items-center justify-between py-2"><dt className="text-soft">Risk when opened</dt><dd className="font-medium">{pct(c.risk_at_open)}</dd></div>
            <div className="flex items-center justify-between py-2"><dt className="text-soft">Risk now</dt><dd><RiskCell p={c.p_now} band={bandOf(c.p_now, me.settings)} /></dd></div>
            <div className="flex items-center justify-between py-2"><dt className="text-soft">Owed now</dt><dd className="font-medium">{inr(c.outstanding)}</dd></div>
            <div className="flex items-center justify-between gap-3 py-2"><dt className="text-soft">Case owner</dt><dd>{me.person(c.owner_id)?.name ?? 'Former user'}</dd></div>
            <div className="flex items-center justify-between gap-3 py-2"><dt className="text-soft">Assigned officer</dt><dd>{c.stage === 'closed' ? me.person(c.officer_id)?.name ?? 'Unassigned' : <AssignSelect value={c.officer_id} branch={c.branch_id} onAssign={(o) => patch.mutate({ officer_id: o })} />}</dd></div>
            <div className="flex items-center justify-between gap-3 py-2"><dt className="text-soft"><label htmlFor="due">Review by</label></dt><dd>{c.stage !== 'closed' && me.can('case.update') ? <Input id="due" type="date" className="w-40" value={c.due_on} onChange={(e) => { if (e.target.value) patch.mutate({ due_on: e.target.value }) }} /> : day(c.due_on)}</dd></div>
          </dl></Panel>
          <Panel title="Why it was opened"><ul className="list-disc space-y-1 pl-4 marker:text-faint">{c.reasons.map((r) => <li key={r}>{r}</li>)}</ul></Panel>
          <Panel title="Follow-ups">{c.follow_ups.length ? <ul className="divide-y divide-line">{c.follow_ups.map((f) => <li key={f.id} className="py-2"><p className="font-medium">{day(f.due_on)} {f.done_at ? <Tag tone="ok">Done</Tag> : <Tag tone="warn">Planned</Tag>}</p><p className="text-soft">{f.note}{f.result && ` Result: ${f.result}.`}</p></li>)}</ul> : <p className="text-soft">None yet. They start after an approval.</p>}</Panel>
        </div>
      </div>
    </>
  )
}
