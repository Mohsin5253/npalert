import { FolderPlus } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { api, useAction, useCases } from '../lib/api'
import { useScope } from '../lib/data'
import { inr, inrShort, loanName, num } from '../lib/format'
import { BAND_LABEL, BANDS, snapAll, sum, type Snap } from '../lib/risk'
import { DataTable, type Column } from '../ui/DataTable'
import { Button, Failed, Loading, PageHead, Panel, Select, Tabs, Tag } from '../ui/kit'
import { RankCompare } from '../ui/RankCompare'
import { PayStrip, RiskCell } from '../ui/risk'
import { AssignSelect, useOpenCase } from '../ui/Workflow'

export const DECK_IDS = ['4217', '1093', '2760', '3318']

export default function Queue() {
  const scope = useScope()
  const { me, settings } = scope
  const { data: cases = [] } = useCases()
  const navigate = useNavigate()
  const openCase = useOpenCase()
  const assign = useAction(({ loan, officer }: { loan: string; officer: number }) => api(`/loans/${loan}/assign`, { method: 'POST', body: { officer_id: officer } }), 'Officer changed')
  const [which, setWhich] = useState('early'), [band, setBand] = useState(''), [status, setStatus] = useState(''), [by, setBy] = useState<'stake' | 'risk'>('stake')
  if (scope.isPending) return <Loading />
  if (scope.error) return <Failed error={scope.error} retry={scope.refetch} />

  const open = new Map(cases.filter((c) => c.stage !== 'closed').map((c) => [c.loan_id, c]))
  const all = snapAll(scope.loans, 11, settings).filter((r) => r.p != null && r.band !== 'healthy' && (which === 'all' || (which === 'early' ? r.dpd === 0 : r.dpd > 0)))
  const rows = all.filter((r) => (!band || r.band === band) && (!status || (status === 'none' ? !open.has(r.loan.id) : open.has(r.loan.id))))
  const order = new Map([...rows].sort((a, b) => (by === 'stake' ? b.stake - a.stake : b.p! - a.p!)).map((r, i) => [r.loan.id, i + 1]))
  const four = scope.all.filter((l) => DECK_IDS.includes(l.id))
  const columns: Column<Snap>[] = [
    { id: 'rank', header: 'Call order', value: (r) => order.get(r.loan.id)!, cell: (r) => <span className="font-semibold">{order.get(r.loan.id)}</span> },
    { id: 'who', header: 'Loan', value: (r) => `${loanName(r.loan.id)} ${r.loan.name}`, cell: (r) => <><span className="block whitespace-nowrap font-medium">{r.loan.name}</span><span className="whitespace-nowrap text-xs text-soft">{loanName(r.loan.id)}, {me.branchName(r.loan.branch)}</span></> },
    { id: 'strip', header: 'EMIs', cell: (r) => <PayStrip values={r.loan.timing} width={78} /> },
    { id: 'risk', header: 'Risk', right: true, value: (r) => r.p, cell: (r) => <RiskCell p={r.p} band={r.band} /> },
    { id: 'owed', header: 'Outstanding', right: true, value: (r) => r.owed, cell: (r) => inr(r.owed) },
    { id: 'stake', header: 'Risk-weighted', right: true, value: (r) => r.stake, cell: (r) => <span className="font-semibold">{inr(r.stake)}</span> },
    { id: 'action', header: 'Suggested action', value: (r) => me.actions[r.loan.action], className: 'min-w-40', cell: (r) => me.actions[r.loan.action] },
    { id: 'officer', header: 'Officer', value: (r) => me.person(r.loan.officer)?.name ?? 'Unassigned', cell: (r) => <AssignSelect value={r.loan.officer} branch={r.loan.branch} onAssign={(officer) => assign.mutate({ loan: r.loan.id, officer })} /> },
    { id: 'case', header: 'Case', value: (r) => { const c = open.get(r.loan.id); return c ? me.stages[c.stage] : 'No case' }, cell: (r) => { const c = open.get(r.loan.id); return c ? <Link to={`/app/cases/${c.id}`}><Tag tone="teal">{me.stages[c.stage]}</Tag></Link> : me.can('case.create') ? <Button size="sm" busy={openCase.isPending && openCase.variables === r.loan.id} onClick={() => openCase.open(r.loan.id)}><FolderPlus className="size-3.5" />Open</Button> : <span className="text-soft">None</span> } },
    { id: 'why', header: 'Reasons', hidden: true, value: (r) => r.loan.reasons.join(' '), className: 'min-w-64', cell: (r) => <span className="text-xs text-soft">{r.loan.reasons.join(' ')}</span> },
    { id: 'dpd', header: 'Days overdue', hidden: true, right: true, value: (r) => r.dpd, cell: (r) => r.dpd },
  ]
  return (
    <>
      <PageHead title="Priority Action Queue" note={`${num(rows.length)} loans, ${inrShort(sum(rows, (r) => r.stake))} at stake. Work from the top: that is where a call protects the most money.`} />
      <Panel flush actions={<><span className="text-soft">Rank by</span><Tabs label="Rank by" value={by} onChange={(v) => setBy(v as 'stake')} items={[{ id: 'stake', label: 'Rupees at stake' }, { id: 'risk', label: 'Risk only' }]} /></>} title="Who to call first" note="Risk-weighted exposure = amount owed × chance of NPA">
        <DataTable key={by} id="queue" columns={columns} rows={rows} rowKey={(r) => r.loan.id} sort={{ id: 'rank', desc: false }} searchText={(r) => `loan ${r.loan.id} ${r.loan.name} ${me.branchName(r.loan.branch)} ${me.person(r.loan.officer)?.name}`} searchLabel="Search the queue" exportName="Priority action queue" onRow={(r) => navigate(`/app/borrowers/${r.loan.id}`)}
          rowClass={(r) => (r.loan.id === '4217' ? 'bg-teal-wash/60' : undefined)}
          filters={<><Select aria-label="Which loans" className="w-44" value={which} onChange={(e) => setWhich(e.target.value)}><option value="early">Nothing overdue yet</option><option value="late">Already overdue</option><option value="all">Both</option></Select><Select aria-label="Severity" className="w-32" value={band} onChange={(e) => setBand(e.target.value)}><option value="">All severities</option>{BANDS.slice(1).map((b) => <option key={b} value={b}>{BAND_LABEL[b]}</option>)}</Select><Select aria-label="Case status" className="w-34" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">Any case status</option><option value="none">No case yet</option><option value="open">Case open</option></Select></>} />
      </Panel>
      {four.length === 4 && <Panel className="mt-4" title="Why rupees, not risk alone" note="The four loans from our pitch. Switch the rule and watch LOAN 4217 move." actions={<Tabs label="Ranking rule" value={by} onChange={(v) => setBy(v as 'stake')} items={[{ id: 'risk', label: 'Risk only' }, { id: 'stake', label: 'Rupees at stake' }]} />}>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]"><RankCompare loans={four} by={by} settings={settings} actions={me.actions} />
          <div className="space-y-3"><p className="text-[15px] leading-relaxed">LOAN 2760 is riskier, at 82%. But it owes ₹24,500, so ₹20,090 is at stake. LOAN 4217 owes ₹32,400 at 71%, so ₹23,004 is at stake. With time for one call, the second protects ₹2,914 more.</p><p className="text-soft">This number decides the order of calls. It is not an expected loss, and not money the lender is sure to lose or recover.</p></div></div>
      </Panel>}
    </>
  )
}
