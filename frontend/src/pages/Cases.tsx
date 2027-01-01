import clsx from 'clsx'
import { LayoutGrid, Rows3 } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { useCases } from '../lib/api'
import { useMe } from '../lib/data'
import { day, inr, loanName, num, pct } from '../lib/format'
import { useUi } from '../lib/store'
import type { CaseRow, CaseStage } from '../lib/types'
import { DataTable, type Column } from '../ui/DataTable'
import { Empty, Failed, Input, Loading, PageHead, Panel, Select, Tabs, Tag } from '../ui/kit'
import { PRIORITY } from '../ui/Workflow'

const today = () => new Date().toISOString().slice(0, 10)

export default function Cases() {
  const me = useMe()
  const { data = [], isPending, error, refetch } = useCases()
  const branch = useUi((s) => s.branch)
  const navigate = useNavigate()
  const [view, setView] = useState('board'), [q, setQ] = useState(''), [priority, setPriority] = useState(''), [who, setWho] = useState('')
  if (isPending) return <Loading />
  if (error) return <Failed error={error} retry={refetch} />
  const rows = data.filter((c) => (branch == null || c.branch_id === branch) && (!priority || c.priority === priority) && (!who || c.officer_id === Number(who)) && `case ${c.id} loan ${c.loan_id} ${c.name}`.toLowerCase().includes(q.toLowerCase()))
  const open = rows.filter((c) => c.stage !== 'closed')
  // The review deadline only matters until someone has decided.
  const waiting = (c: CaseRow) => ['alert_detected', 'under_review', 'intervention_proposed'].includes(c.stage)
  const late = (c: CaseRow) => waiting(c) && c.due_on < today()
  const columns: Column<CaseRow>[] = [
    { id: 'id', header: 'Case', value: (c) => c.id, cell: (c) => <span className="font-medium">{c.id}</span> },
    { id: 'who', header: 'Borrower', value: (c) => c.name, cell: (c) => <><span className="block font-medium">{c.name}</span><span className="text-xs text-soft">{loanName(c.loan_id)}, {me.branchName(c.branch_id)}</span></> },
    { id: 'priority', header: 'Priority', value: (c) => ['low', 'medium', 'high', 'critical'].indexOf(c.priority), cell: (c) => <Tag tone={PRIORITY[c.priority]}>{c.priority[0].toUpperCase() + c.priority.slice(1)}</Tag> },
    { id: 'stage', header: 'Status', value: (c) => Object.keys(me.stages).indexOf(c.stage), cell: (c) => me.stages[c.stage] },
    { id: 'then', header: 'Risk when opened', right: true, value: (c) => c.risk_at_open, cell: (c) => pct(c.risk_at_open) },
    { id: 'now', header: 'Risk now', right: true, value: (c) => c.p_now, cell: (c) => (c.p_now == null ? 'NPA' : pct(c.p_now)) },
    { id: 'owed', header: 'Owed', right: true, value: (c) => c.outstanding, cell: (c) => inr(c.outstanding) },
    { id: 'officer', header: 'Officer', value: (c) => me.person(c.officer_id)?.name ?? 'Unassigned', cell: (c) => me.person(c.officer_id)?.name ?? 'Unassigned' },
    { id: 'due', header: 'Review by', value: (c) => c.due_on, cell: (c) => <span className={clsx('whitespace-nowrap', late(c) && 'font-medium text-critical-ink')}>{day(c.due_on)}{late(c) && ', late'}</span> },
    { id: 'outcome', header: 'Outcome', value: (c) => c.outcome ?? '', cell: (c) => c.outcome ?? '' },
  ]
  return (
    <>
      <PageHead title="Case Management" note={`${num(open.length)} open and ${num(rows.length - open.length)} closed. ${num(rows.filter(late).length)} are past their review date.`} actions={<Tabs label="View" value={view} onChange={setView} items={[{ id: 'board', label: <span className="flex items-center gap-1.5"><LayoutGrid className="size-3.5" />Board</span> }, { id: 'table', label: <span className="flex items-center gap-1.5"><Rows3 className="size-3.5" />Table</span> }]} />} />
      <div className="mb-3 flex flex-wrap gap-2"><Input type="search" aria-label="Search cases" placeholder="Search case, loan or name" className="w-56" value={q} onChange={(e) => setQ(e.target.value)} /><Select aria-label="Priority" className="w-32" value={priority} onChange={(e) => setPriority(e.target.value)}><option value="">Any priority</option><option value="critical">Critical</option><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option></Select><Select aria-label="Officer" className="w-44" value={who} onChange={(e) => setWho(e.target.value)}><option value="">All officers</option>{me.people.filter((p) => p.role === 'officer').map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></div>
      {view === 'table' ? <Panel flush><DataTable id="cases" columns={columns} rows={rows} rowKey={(c) => c.id} sort={{ id: 'id', desc: true }} exportName="Cases" onRow={(c) => navigate(`/app/cases/${c.id}`)} /></Panel>
        : !rows.length ? <Panel><Empty title="No cases match" hint="Open a case from the action queue or an alert." /></Panel> : (
          <div className="thin-scroll -mx-3 overflow-x-auto px-3 pb-3 sm:-mx-5 sm:px-5" tabIndex={0} role="region" aria-label="Case board"><div className="grid min-w-[1130px] grid-cols-7 items-start gap-2.5">
            {(Object.entries(me.stages) as [CaseStage, string][]).map(([id, label]) => { const list = rows.filter((c) => c.stage === id); return (
              <section key={id} aria-label={label} className="rounded-lg bg-sunken p-2"><h2 className="flex justify-between px-1.5 pb-2 pt-1 font-semibold">{label}<span className="num font-normal text-soft">{list.length}</span></h2>
                <ul className="space-y-1.5">{list.slice(0, 8).map((c) => <li key={c.id}><button type="button" onClick={() => navigate(`/app/cases/${c.id}`)} className="w-full rounded-md border border-line bg-surface p-2.5 text-left transition-colors hover:border-line-strong">
                  <span className="flex items-start justify-between gap-2"><span className="font-medium">{c.name}</span><Tag tone={PRIORITY[c.priority]}>{c.priority[0].toUpperCase() + c.priority.slice(1)}</Tag></span>
                  <span className="num mt-0.5 block text-xs text-soft">Case {c.id}, {loanName(c.loan_id)}</span><span className="num mt-2 flex justify-between text-xs"><span>{c.p_now == null ? 'NPA' : pct(c.p_now)} of {inr(c.outstanding)}</span></span>
                  <span className={clsx('mt-1 block text-xs', late(c) ? 'font-medium text-critical-ink' : 'text-soft')}>{c.outcome ?? (waiting(c) ? `Review by ${day(c.due_on)}${late(c) ? ', late' : ''}` : me.person(c.officer_id)?.name)}</span>
                </button></li>)}{list.length > 8 && <li><button type="button" className="w-full py-1.5 text-xs font-medium text-teal-ink hover:underline" onClick={() => setView('table')}>{list.length - 8} more in the table</button></li>}{!list.length && <li className="px-1.5 py-3 text-xs text-soft">None</li>}</ul>
              </section>) })}
          </div></div>)}
    </>
  )
}
