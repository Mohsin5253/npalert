import clsx from 'clsx'
import { Check, FolderPlus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { api, useAction, useSignals } from '../lib/api'
import { byId, useScope } from '../lib/data'
import { day, FAMILY, inr, loanName, monthShort, num, pct } from '../lib/format'
import { BAND_LABEL, bandOf, groupBy, STAGE_LABEL, stageOf } from '../lib/risk'
import type { Family, Loan, Signal } from '../lib/types'
import { Trend } from '../ui/charts'
import { DataTable, type Column } from '../ui/DataTable'
import { Button, Failed, IconButton, Loading, PageHead, Panel, Select, Tag } from '../ui/kit'
import { LifecycleExplorer } from '../ui/Lifecycle'
import { BandLabel } from '../ui/risk'

const FAMILIES: { id: Family; what: string; color: string }[] = [
  { id: 'repayment', what: 'Later, irregular or missed EMIs', color: 'var(--s1)' }, { id: 'borrower', what: 'New loans and a heavier EMI load', color: 'var(--s2)' },
  { id: 'transaction', what: 'Lower sales and fewer transactions', color: 'var(--s3)' }, { id: 'behaviour', what: 'Calls that go unanswered', color: 'var(--s4)' },
]
type Row = Signal & { l: Loan }

export default function EarlyWarning() {
  const scope = useScope()
  const signals = useSignals()
  const navigate = useNavigate()
  const { me, settings, months, from, to } = scope
  const [family, setFamily] = useState<Family | ''>('')
  const [band, setBand] = useState(''), [status, setStatus] = useState('')
  const [chosen, setChosen] = useState<number[]>([])
  const ack = useAction((ids: number[]) => api<{ acknowledged: number }>('/signals/acknowledge', { method: 'POST', body: { ids } }), (r) => `${r.acknowledged} ${r.acknowledged === 1 ? 'alert' : 'alerts'} acknowledged`)
  const open = useAction((loan_id: string) => api<{ id: number; created: boolean }>('/cases', { method: 'POST', body: { loan_id } }), (r) => (r.created ? `Case ${r.id} opened` : `Case ${r.id} was already open`))

  const inPeriod = useMemo(() => {
    const loans = byId(scope.loans)
    const first = `${me.months[from]}-01`, last = `${me.months[to]}-31`
    return (signals.data ?? []).flatMap((s): Row[] => { const l = loans.get(s.loan); return l && s.detected_on >= first && s.detected_on <= last ? [{ ...s, l }] : [] })
  }, [scope.loans, signals.data, me.months, from, to])
  if (scope.isPending || signals.isPending) return <Loading />
  const error = scope.error ?? signals.error
  if (error) return <Failed error={error} retry={() => { void scope.refetch(); void signals.refetch() }} />

  const rows = inPeriod.filter((r) => (!family || r.family === family) && (!band || bandOf(r.l.p, settings) === band) && (!status || r.status === status))
  const trend = months.map(({ month }) => ({ month: monthShort(month), ...Object.fromEntries(FAMILIES.map((f) => [f.id, inPeriod.filter((r) => r.family === f.id && r.detected_on.startsWith(month)).length])) }))
  const canAct = me.can('alert.act')
  const pickable = rows.filter((r) => r.status === 'new').map((r) => r.id)
  const selected = chosen.filter((id) => pickable.includes(id))
  const change = (l: Loan) => (l.p == null || l.pHist.at(-2) == null ? null : Math.round((l.p - l.pHist.at(-2)!) * 100))

  const columns: Column<Row>[] = [
    ...(canAct ? [{ id: 'pick', header: 'Select', cell: (r: Row) => r.status === 'new' ? <input type="checkbox" aria-label={`Select alert on ${loanName(r.loan)}`} className="size-4 accent-[var(--teal)]" checked={chosen.includes(r.id)} onChange={(e) => setChosen(e.target.checked ? [...chosen, r.id] : chosen.filter((x) => x !== r.id))} /> : null }] : []),
    { id: 'who', header: 'Borrower', value: (r) => r.l.name, cell: (r) => <><span className="block whitespace-nowrap font-medium">{r.l.name}</span><span className="whitespace-nowrap text-xs text-soft">{loanName(r.loan)}</span></> },
    { id: 'signal', header: 'Signal and evidence', value: (r) => `${FAMILY[r.family]}: ${r.rule}. ${r.evidence}`, className: 'min-w-64', cell: (r) => <><span className="flex items-center gap-1.5 font-medium"><span className="size-2 rounded-full" style={{ background: FAMILIES.find((f) => f.id === r.family)!.color }} aria-hidden />{r.rule}<span className="text-xs font-normal text-soft">{FAMILY[r.family]}</span></span><span className="text-soft">{r.evidence}</span></> },
    { id: 'found', header: 'Detected', value: (r) => r.detected_on, cell: (r) => <span className="whitespace-nowrap">{day(r.detected_on)}</span> },
    { id: 'risk', header: 'Severity', value: (r) => r.l.p, cell: (r) => <><BandLabel band={bandOf(r.l.p, settings)} /><span className="block text-xs text-soft">{pct(r.l.p)} risk</span></> },
    { id: 'change', header: '1 month', right: true, value: (r) => change(r.l), cell: (r) => { const c = change(r.l); return c == null ? <span className="text-faint">New</span> : <span className={clsx(c > 0 && 'text-high-ink', c < 0 && 'text-ok-ink')}>{c > 0 ? '+' : c < 0 ? '−' : ''}{Math.abs(c)} pts</span> } },
    { id: 'owed', header: 'Owed', right: true, value: (r) => r.l.owed, cell: (r) => inr(r.l.owed) },
    { id: 'repay', header: 'Repayment status', value: (r) => r.l.dpd, hidden: true, cell: (r) => `${STAGE_LABEL[stageOf(r.l.dpd, r.l.p, settings)]}, ${r.l.dpd} days` },
    { id: 'officer', header: 'Officer', hidden: true, value: (r) => me.person(r.l.officer)?.name ?? 'Unassigned', cell: (r) => me.person(r.l.officer)?.name ?? 'Unassigned' },
    { id: 'action', header: 'Suggested action', value: (r) => me.actions[r.l.action], cell: (r) => <span className="text-soft">{me.actions[r.l.action]}</span> },
    { id: 'do', header: 'Status', value: (r) => r.status, cell: (r) => r.status === 'case' ? <Tag tone="teal">In a case</Tag> : (
      <span className="flex items-center gap-1">{r.status === 'acknowledged' ? <Tag>Acknowledged</Tag> : canAct ? <Button size="sm" onClick={() => ack.mutate([r.id])}><Check className="size-3.5" />Acknowledge</Button> : <Tag tone="warn">New</Tag>}{me.can('case.create') && <IconButton label={`Open a case for ${loanName(r.loan)}`} onClick={() => open.mutate(r.loan, { onSuccess: (c) => navigate(`/app/cases/${c.id}`) })}><FolderPlus className="size-4" /></IconButton>}</span>) },
  ]
  return (
    <>
      <PageHead title="Early Warning Centre" note={`${num(inPeriod.length)} signals on ${num(groupBy(inPeriod, (r) => r.loan).size)} loans in this period. Each one is a fixed rule with its evidence, checked after every import.`} />
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line">
          {FAMILIES.map((f) => { const all = inPeriod.filter((r) => r.family === f.id); const on = family === f.id; return <button key={f.id} type="button" aria-pressed={on} onClick={() => setFamily(on ? '' : f.id)} className={clsx('flex flex-col items-start justify-center p-4 text-left transition-colors', on ? 'bg-teal-wash' : 'bg-surface hover:bg-sunken')}><span className="flex items-center gap-2 font-semibold"><span className="size-2 rounded-full" style={{ background: f.color }} />{FAMILY[f.id]}</span><span className="num mt-1 block text-2xl font-semibold tracking-tight">{all.length}</span><span className="text-xs text-soft">{f.what}. {all.filter((r) => r.status === 'new').length} new.</span></button> })}
        </div>
        <Panel title="New signals by month" note="Counted in the month each rule first fired."><Trend title="New signals by month and category" rows={trend} x="month" series={FAMILIES.map((f) => ({ key: f.id, label: FAMILY[f.id], color: f.color }))} height={180} /></Panel>
      </div>
      <Panel flush className="mt-4" title="Alerts" actions={canAct && <>{selected.length > 0 && <span className="text-soft">{selected.length} selected</span>}<Button size="sm" disabled={!pickable.length} onClick={() => setChosen(selected.length === pickable.length ? [] : pickable)}>{selected.length && selected.length === pickable.length ? 'Clear selection' : 'Select all new'}</Button><Button size="sm" variant="primary" disabled={!selected.length} busy={ack.isPending} onClick={() => ack.mutate(selected.slice(0, 500), { onSuccess: () => setChosen([]) })}>Acknowledge</Button></>}>
        <DataTable id="alerts" columns={columns} rows={rows} rowKey={(r) => r.id} sort={{ id: 'found', desc: true }} searchText={(r) => `${r.loan} ${r.l.name} ${r.rule} ${r.evidence}`} searchLabel="Search alerts" exportName="Early warning alerts" onRow={(r) => navigate(`/app/borrowers/${r.loan}`)}
          filters={<><Select aria-label="Category" className="w-36" value={family} onChange={(e) => setFamily(e.target.value as Family | '')}><option value="">All categories</option>{FAMILIES.map((f) => <option key={f.id} value={f.id}>{FAMILY[f.id]}</option>)}</Select><Select aria-label="Severity" className="w-32" value={band} onChange={(e) => setBand(e.target.value)}><option value="">All severities</option>{(['emerging', 'high', 'critical'] as const).map((b) => <option key={b} value={b}>{BAND_LABEL[b]}</option>)}</Select><Select aria-label="Status" className="w-34" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">Any status</option><option value="new">New</option><option value="acknowledged">Acknowledged</option><option value="case">In a case</option></Select></>} />
      </Panel>
      <Panel className="mt-4" title="Where early warning fits in the life of a loan" note="Select a stage to compare overdue-based monitoring with NPAlert."><LifecycleExplorer /></Panel>
    </>
  )
}
