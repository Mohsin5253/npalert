import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { useInterventions } from '../lib/api'
import { useMe } from '../lib/data'
import { day, LANGS, loanName, num } from '../lib/format'
import { groupBy } from '../lib/risk'
import { useUi } from '../lib/store'
import type { Intervention } from '../lib/types'
import { Bars } from '../ui/charts'
import { DataTable, type Column } from '../ui/DataTable'
import { Empty, Failed, Loading, Overlay, PageHead, Panel, StatStrip, Tabs, Tag } from '../ui/kit'
import { DecisionBox, IV_STATUS } from '../ui/Workflow'

export default function Interventions() {
  const me = useMe()
  const { data, isPending, error, refetch } = useInterventions()
  const branch = useUi((s) => s.branch)
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const status = params.get('status') ?? 'all'
  const [open, setOpen] = useState<number | null>(null)
  if (isPending) return <Loading />
  if (error) return <Failed error={error} retry={refetch} />
  const all = data.interventions.filter((i) => branch == null || i.branch_id === branch)
  const waiting = all.filter((i) => i.status === 'proposed' || i.status === 'escalated'), approved = all.filter((i) => i.status === 'approved'), dismissed = all.filter((i) => i.status === 'dismissed')
  const rows = { all, waiting, approved, dismissed }[status] ?? all
  const due = data.follow_ups.filter((f) => !f.done_at && (branch == null || all.some((i) => i.case_id === f.case_id)))
  const changed = all.filter((i) => i.action !== i.recommended)
  const byAction = [...groupBy(approved, (i) => i.action)].map(([a, list]) => ({ action: me.actions[a], good: list.filter((i) => /Paid|agreed/.test(i.outcome ?? '')).length, same: list.filter((i) => /unchanged|reach/.test(i.outcome ?? '')).length, bad: list.filter((i) => /overdue/.test(i.outcome ?? '')).length, open: list.filter((i) => !i.outcome).length }))
  const current = all.find((i) => i.id === open)
  const columns: Column<Intervention>[] = [
    { id: 'who', header: 'Borrower', value: (i) => i.name, cell: (i) => <><span className="block font-medium">{i.name}</span><span className="text-xs text-soft">{loanName(i.loan_id)}, case {i.case_id}</span></> },
    { id: 'action', header: 'Action', value: (i) => me.actions[i.action], cell: (i) => <>{me.actions[i.action]}{i.action !== i.recommended && <span className="block text-xs text-soft">Changed from: {me.actions[i.recommended]}</span>}</> },
    { id: 'status', header: 'Status', value: (i) => i.status, cell: (i) => <Tag tone={IV_STATUS[i.status].tone}>{IV_STATUS[i.status].label}</Tag> },
    { id: 'lang', header: 'Language', value: (i) => LANGS[i.language], cell: (i) => LANGS[i.language] },
    { id: 'by', header: 'Proposed', value: (i) => i.proposed_at, cell: (i) => <><span className="block whitespace-nowrap">{day(i.proposed_at)}</span><span className="text-xs text-soft">{i.proposer}</span></> },
    { id: 'decided', header: 'Decided', value: (i) => i.decided_at, cell: (i) => i.decided_at ? <><span className="block whitespace-nowrap">{day(i.decided_at)}</span><span className="text-xs text-soft">{i.decider}</span></> : <span className="text-soft">Not yet</span> },
    { id: 'outcome', header: 'Outcome', value: (i) => i.outcome ?? '', cell: (i) => i.outcome ?? <span className="text-soft">{me.stages[i.case_stage]}</span> },
  ]
  return (
    <>
      <PageHead title="Intervention Tracker" note="Every proposed action, who decided it and what happened next. Messages are never sent from this prototype." />
      <StatStrip className="grid-cols-2 lg:grid-cols-4" items={[{ label: 'Waiting for approval', value: num(waiting.length), onClick: () => setParams({ status: 'waiting' }) }, { label: 'Approved', value: num(approved.length), onClick: () => setParams({ status: 'approved' }) }, { label: 'Follow-ups planned', value: num(due.length), note: due[0] ? `Next on ${day(due[0].due_on)}` : 'None planned' }, { label: 'Changed by a person', value: num(changed.length), note: 'Action differs from the suggestion' }]} />
      <Panel flush className="mt-4" title="Interventions" actions={<Tabs label="Status" value={status} onChange={(v) => setParams(v === 'all' ? {} : { status: v })} items={[{ id: 'all', label: 'All' }, { id: 'waiting', label: 'Waiting' }, { id: 'approved', label: 'Approved' }, { id: 'dismissed', label: 'Dismissed' }]} />}>
        <DataTable id="interventions" columns={columns} rows={rows} rowKey={(i) => i.id} sort={{ id: 'by', desc: true }} searchText={(i) => `loan ${i.loan_id} ${i.name} ${me.actions[i.action]}`} searchLabel="Search interventions" exportName="Interventions" onRow={(i) => setOpen(i.id)} empty={<Empty title="Nothing here" hint="Proposals appear once an officer sends one for approval." />} />
      </Panel>
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Panel title="Outcomes by action" note="Simulated cases. Too few to say which action works best."><Bars horizontal stacked title="Outcomes by action" rows={byAction} x="action" labelWidth={196} height={220} series={[{ key: 'good', label: 'Kept paying', color: 'var(--s1)' }, { key: 'same', label: 'Unchanged', color: 'var(--line-strong)' }, { key: 'bad', label: 'Went overdue', color: 'var(--s3)' }, { key: 'open', label: 'No outcome yet', color: 'var(--s2)' }]} /></Panel>
        <Panel title="Coming up">{due.length ? <ul className="divide-y divide-line">{due.slice(0, 8).map((f) => <li key={f.id}><button type="button" onClick={() => navigate(`/app/cases/${f.case_id}`)} className="flex w-full justify-between gap-4 rounded py-2 text-left hover:bg-sunken"><span><span className="block font-medium">{loanName(f.loan_id)}</span><span className="text-soft">{f.note}</span></span><span className="num shrink-0 text-soft">{day(f.due_on)}</span></button></li>)}</ul> : <p className="text-soft">No follow-ups are planned.</p>}</Panel>
      </div>
      <Overlay side open={!!current} onClose={() => setOpen(null)} title={current ? `${current.name}, ${loanName(current.loan_id)}` : ''} note={current ? `Case ${current.case_id}` : ''} footer={current && <button type="button" className="font-medium text-teal-ink underline" onClick={() => navigate(`/app/cases/${current.case_id}`)}>Open case {current.case_id}</button>}>{current && <DecisionBox iv={current} />}</Overlay>
    </>
  )
}
