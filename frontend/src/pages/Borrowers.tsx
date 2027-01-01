import { useState } from 'react'
import { useNavigate } from 'react-router'
import { useScope } from '../lib/data'
import { inr, loanName, num } from '../lib/format'
import { snapAll, STAGE_LABEL, STAGES, type Snap } from '../lib/risk'
import { DataTable, type Column } from '../ui/DataTable'
import { Failed, Loading, PageHead, Panel, Select } from '../ui/kit'
import { PayStrip, RiskCell, StageLabel } from '../ui/risk'

export default function Borrowers() {
  const scope = useScope()
  const { me, settings } = scope
  const navigate = useNavigate()
  const [stage, setStage] = useState(''), [product, setProduct] = useState('')
  if (scope.isPending) return <Loading />
  if (scope.error) return <Failed error={scope.error} retry={scope.refetch} />
  const today = snapAll(scope.loans, 11, settings)
  const rows = today.filter((r) => (!stage || r.stage === stage) && (!product || r.loan.product === product))
  const columns: Column<Snap>[] = [
    { id: 'who', header: 'Borrower', value: (r) => r.loan.name, cell: (r) => <><span className="block whitespace-nowrap font-medium">{r.loan.name}</span><span className="text-xs text-soft">{loanName(r.loan.id)}</span></> },
    { id: 'job', header: 'Occupation', value: (r) => r.loan.job, cell: (r) => r.loan.job },
    { id: 'branch', header: 'Branch', value: (r) => me.branchName(r.loan.branch), cell: (r) => me.branchName(r.loan.branch) },
    { id: 'product', header: 'Product', value: (r) => r.loan.product, cell: (r) => r.loan.product },
    { id: 'strip', header: 'EMIs against due date', cell: (r) => <PayStrip values={r.loan.timing} /> },
    { id: 'stage', header: 'Status', value: (r) => STAGES.indexOf(r.stage), cell: (r) => <StageLabel stage={r.stage} /> },
    { id: 'risk', header: 'Risk', right: true, value: (r) => r.p, cell: (r) => <RiskCell p={r.p} band={r.band} /> },
    { id: 'owed', header: 'Owed', right: true, value: (r) => r.owed, cell: (r) => inr(r.owed) },
    { id: 'stake', header: 'At stake', right: true, value: (r) => r.stake, cell: (r) => <span className="font-semibold">{r.p == null ? '' : inr(r.stake)}</span> },
    { id: 'dpd', header: 'Days overdue', right: true, hidden: true, value: (r) => r.dpd, cell: (r) => r.dpd },
    { id: 'officer', header: 'Officer', hidden: true, value: (r) => me.person(r.loan.officer)?.name ?? 'Unassigned', cell: (r) => me.person(r.loan.officer)?.name ?? 'Unassigned' },
  ]
  return (
    <>
      <PageHead title="Borrower Intelligence" note={`${num(today.length)} borrowers. Open one to see its payment history, every warning signal and the reasons behind its score.`} />
      <Panel flush>
        <DataTable id="borrowers" columns={columns} rows={rows} rowKey={(r) => r.loan.id} sort={{ id: 'risk', desc: true }} searchText={(r) => `loan ${r.loan.id} ${r.loan.name} ${r.loan.job} ${me.branchName(r.loan.branch)}`} searchLabel="Search name or loan number" exportName="Borrowers" onRow={(r) => navigate(`/app/borrowers/${r.loan.id}`)}
          filters={<><Select aria-label="Status" className="w-36" value={stage} onChange={(e) => setStage(e.target.value)}><option value="">Any status</option>{STAGES.map((s) => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}</Select><Select aria-label="Product" className="w-44" value={product} onChange={(e) => setProduct(e.target.value)}><option value="">All products</option>{[...new Set(today.map((r) => r.loan.product))].sort().map((p) => <option key={p}>{p}</option>)}</Select></>} />
      </Panel>
    </>
  )
}
