import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { api, useMonitoring } from '../lib/api'
import { useScope } from '../lib/data'
import { day, num, pct } from '../lib/format'
import { groupBy } from '../lib/risk'
import { openDrill } from '../lib/store'
import type { Loan } from '../lib/types'
import { DataTable } from '../ui/DataTable'
import { Button, Failed, Loading, PageHead, Panel, StatStrip, Tag } from '../ui/kit'

/** Each check lists the loans that fail it, worked out from the live portfolio. */
const CHECKS: { name: string; why: string; fails: (l: Loan) => boolean }[] = [
  { name: 'Income is present', why: 'Without it the EMI burden cannot be worked out.', fails: (l) => l.burden == null },
  { name: 'Twelve months of EMIs on file', why: 'Shorter histories give less to go on.', fails: (l) => l.timing.filter((t) => t != null).length < 12 },
  { name: 'Six most recent EMIs on file', why: 'The model reads exactly these six.', fails: (l) => l.timing.slice(6).some((t) => t == null) },
  { name: 'Officer assigned', why: 'An alert with no owner gets no call.', fails: (l) => l.officer == null },
  { name: 'Owed is not more than was lent', why: 'Usually a typing mistake, or unpaid EMIs added on.', fails: (l) => l.owed > l.principal * 1.02 },
  { name: 'EMI burden below 100%', why: 'EMIs larger than income often mean a wrong income.', fails: (l) => (l.burden ?? 0) >= 1 },
]

export default function Quality() {
  const scope = useScope()
  const mon = useMonitoring()
  const { data: imports = [] } = useQuery({ queryKey: ['imports'], queryFn: async () => (await api<{ imports: { id: number; filename: string; rows_total: number; rows_bad: number; created_at: string }[] }>('/imports')).imports })
  if (scope.isPending || mon.isPending) return <Loading />
  const error = scope.error ?? mon.error
  if (error) return <Failed error={error} retry={() => { void scope.refetch(); void mon.refetch() }} />
  const loans = scope.loans
  const rows = CHECKS.map((c) => { const bad = loans.filter(c.fails); return { ...c, bad, share: loans.length ? 1 - bad.length / loans.length : 1 } })
  const score = rows.reduce((a, r) => a + r.share, 0) / rows.length
  const clean = loans.filter((l) => !CHECKS.some((c) => c.fails(l))).length
  const branches = [...groupBy(loans, (l) => l.branch)].map(([id, list]) => ({ id, name: scope.me.branchName(id), loans: list.length, clean: list.filter((l) => !CHECKS.some((c) => c.fails(l))).length / list.length, income: list.filter((l) => l.burden != null).length / list.length }))
  return (
    <>
      <PageHead title="Data Quality" note="A score is only as good as the record behind it. These checks run on the portfolio you see now." actions={<Link to="/app/import"><Button>Import a file</Button></Link>} />
      <StatStrip className="grid-cols-2 lg:grid-cols-4" items={[{ label: 'Average pass rate', value: pct(score, 1) }, { label: 'Loans passing every check', value: num(clean), note: `of ${num(loans.length)}` }, { label: 'Data position', value: day(scope.me.as_of), note: 'Month-end file' }, { label: 'Files imported here', value: num(imports.length), note: imports[0] ? `Last one skipped ${imports[0].rows_bad} of ${imports[0].rows_total} rows` : 'None yet' }]} />
      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Panel title="Checks" note="Select one to list the loans that need fixing."><ul className="divide-y divide-line">{rows.map((r) => <li key={r.name}><button type="button" disabled={!r.bad.length} onClick={() => openDrill(`Needs fixing: ${r.name.toLowerCase()}`, r.bad)} className="grid w-full grid-cols-[minmax(0,1fr)_90px_92px] items-center gap-4 rounded py-2.5 text-left enabled:hover:bg-sunken"><span><span className="block font-medium">{r.name}</span><span className="text-soft">{r.why}</span></span><span className="h-1.5 rounded-full bg-sunken"><span className="block h-full rounded-full" style={{ width: `${r.share * 100}%`, background: r.share >= 0.95 ? 'var(--ok)' : 'var(--emerging)' }} /></span><span className="text-right">{r.bad.length ? <Tag tone="warn">{num(r.bad.length)} to fix</Tag> : <Tag tone="ok">All pass</Tag>}</span></button></li>)}</ul></Panel>
        <Panel flush title="Missing model inputs" note="Performing loans across the organization. The model uses a learned default when a value is missing."><DataTable id="missing" rows={mon.data?.drift ?? []} rowKey={(d) => d.feature} pageSize={15} sort={{ id: 'missing', desc: true }} columns={[{ id: 'label', header: 'Input', value: (d) => d.label, cell: (d) => d.label }, { id: 'missing', header: 'Missing', right: true, value: (d) => d.missing, cell: (d) => pct(d.missing, 1) }]} /></Panel>
      </div>
      <Panel flush className="mt-4" title="By branch"><DataTable id="qbranch" rows={branches} rowKey={(b) => b.id} sort={{ id: 'clean', desc: false }} columns={[{ id: 'name', header: 'Branch', value: (b) => b.name, cell: (b) => <span className="font-medium">{b.name}</span> }, { id: 'loans', header: 'Loans', right: true, value: (b) => b.loans, cell: (b) => num(b.loans) }, { id: 'income', header: 'Income present', right: true, value: (b) => b.income, cell: (b) => pct(b.income, 1) }, { id: 'clean', header: 'Passing every check', right: true, value: (b) => b.clean, cell: (b) => pct(b.clean, 1) }]} /></Panel>
    </>
  )
}
