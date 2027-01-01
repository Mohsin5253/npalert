import { useNavigate } from 'react-router'
import { useMe } from '../lib/data'
import { inr, inrShort, loanName, pct } from '../lib/format'
import { bandOf, sum } from '../lib/risk'
import { useOverlay } from '../lib/store'
import type { Loan } from '../lib/types'
import { DataTable, type Column } from '../ui/DataTable'
import { Overlay } from '../ui/kit'
import { PayStrip, RiskCell } from '../ui/risk'

/** Every chart opens this: the exact loans behind the bar, cell or point that was clicked. */
export function DrillDrawer() {
  const drill = useOverlay((s) => s.drill)
  const me = useMe()
  const navigate = useNavigate()
  const columns: Column<Loan>[] = [
    { id: 'loan', header: 'Borrower', value: (l) => l.name, cell: (l) => <><span className="block font-medium">{l.name}</span><span className="text-xs text-soft">{loanName(l.id)}, {me.branchName(l.branch)}</span></> },
    { id: 'strip', header: 'Last 12 EMIs', cell: (l) => <PayStrip values={l.timing} width={84} height={24} /> },
    { id: 'risk', header: 'Risk', right: true, value: (l) => l.p, cell: (l) => <RiskCell p={l.p} band={bandOf(l.p, me.settings)} /> },
    { id: 'owed', header: 'Owed', right: true, value: (l) => l.owed, cell: (l) => inr(l.owed) },
    { id: 'stake', header: 'At stake', right: true, value: (l) => l.stake, cell: (l) => <span className="font-semibold">{l.p == null ? 'NPA' : inr(l.stake)}</span> },
    { id: 'dpd', header: 'Days overdue', right: true, value: (l) => l.dpd, cell: (l) => l.dpd, hidden: true },
  ]
  const loans = drill?.loans ?? []
  return (
    <Overlay side wide open={!!drill} onClose={() => useOverlay.setState({ drill: null })} title={drill?.title ?? ''} note={`${loans.length} loans, ${inrShort(sum(loans, (l) => l.owed))} owed. Figures show today's position. Average risk ${pct(sum(loans, (l) => l.p ?? 0) / Math.max(1, loans.filter((l) => l.p != null).length))}.`}>
      <div className="-mx-5 -my-4">
        <DataTable id="drill" columns={columns} rows={loans} rowKey={(l) => l.id} sort={{ id: 'stake', desc: true }} searchText={(l) => `${l.id} ${l.name} ${l.job}`} searchLabel="Search these loans" exportName={drill?.title ?? 'Loans'} onRow={(l) => { useOverlay.setState({ drill: null }); navigate(`/app/borrowers/${l.id}`) }} />
      </div>
    </Overlay>
  )
}
