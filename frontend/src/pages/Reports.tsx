import clsx from 'clsx'
import { Download, Printer } from 'lucide-react'
import { useMemo } from 'react'
import { useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { useCases, useInterventions, useModel, useSignals } from '../lib/api'
import { exportCsv } from '../lib/csv'
import { useScope } from '../lib/data'
import { dayTime, monthLong, num } from '../lib/format'
import { buildReport, REPORTS, type ReportId, type ReportTable } from '../lib/reports'
import { useUi } from '../lib/store'
import { DataTable } from '../ui/DataTable'
import { Button, Failed, Loading, Notice, PageHead, Panel, StatStrip } from '../ui/kit'
import { RoiCalculator } from '../ui/Roi'
import { Logo } from '../shell/Logo'

function Table({ t, name }: { t: ReportTable; name: string }) {
  const columns = t.head.map((h, i) => ({ id: `c${i}`, header: h, right: t.right?.includes(i), value: (r: { cells: (string | number)[] }) => r.cells[i], cell: (r: { cells: (string | number)[] }) => t.money?.includes(i) ? num(Number(r.cells[i])) : r.cells[i], className: h === 'Why' ? 'min-w-72 text-soft' : undefined }))
  return <Panel flush title={t.title}><DataTable id={`${name}-${t.title}`} columns={columns} rows={t.rows.map((cells, key) => ({ key, cells }))} rowKey={(r) => r.key} pageSize={25} /></Panel>
}

export default function Reports() {
  const scope = useScope()
  const { data: signals = [] } = useSignals(), { data: cases = [] } = useCases(), { data: iv } = useInterventions(), { data: model } = useModel()
  const branch = useUi((s) => s.branch)
  const [params, setParams] = useSearchParams()
  const id = (REPORTS.find((r) => r.id === params.get('report'))?.id ?? 'daily') as ReportId
  const meta = REPORTS.find((r) => r.id === id)!
  const { me, now, before, loans, from, to } = scope
  const report = useMemo(() => {
    const ids = new Set(loans.map((l) => l.id))
    return buildReport(id, { now, before, loans, signals: signals.filter((s) => ids.has(s.loan)), cases: cases.filter((c) => ids.has(c.loan_id)), interventions: (iv?.interventions ?? []).filter((i) => ids.has(i.loan_id)), model, me, branchName: me.branchName, from: me.months[from], to: me.months[to] })
  }, [id, now, before, loans, signals, cases, iv, model, me, from, to])
  if (scope.isPending) return <Loading />
  if (scope.error) return <Failed error={scope.error} retry={scope.refetch} />
  const where = branch == null ? 'All branches' : me.branchName(branch)
  const download = () => {
    const width = Math.max(...report.tables.map((t) => t.head.length), 2)
    const rows = report.tables.flatMap((t, i) => [...(i ? [[''], [t.title], t.head] : []), ...t.rows])
    exportCsv(`${meta.name} ${where} ${me.months[to]}`, [...report.tables[0].head, ...Array(Math.max(0, width - report.tables[0].head.length)).fill('')], rows).then(() => toast.success('CSV downloaded'), (e: Error) => toast.error(e.message))
  }
  return (
    <>
      <div className="no-print"><PageHead title="Reports" note="Each report is worked out from the same records as the dashboards. Use the branch and month filters above." actions={<>{me.can('export') && <Button disabled={!report.tables.length} onClick={download}><Download className="size-3.5" />Download CSV</Button>}<Button variant="primary" onClick={() => window.print()}><Printer className="size-3.5" />Print or save as PDF</Button></>} /></div>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[250px_minmax(0,1fr)]">
        <nav aria-label="Reports" className="no-print"><ul className="grid grid-cols-1 gap-1 sm:grid-cols-2 xl:grid-cols-1">{REPORTS.map((r) => <li key={r.id}><button type="button" aria-current={r.id === id ? 'page' : undefined} onClick={() => setParams({ report: r.id })} className={clsx('w-full rounded-md px-3 py-2 text-left transition-colors', r.id === id ? 'bg-teal-wash' : 'hover:bg-sunken')}><span className={clsx('block font-medium', r.id === id && 'text-teal-ink')}>{r.name}</span><span className="text-xs text-soft">{r.about}</span></button></li>)}</ul></nav>
        <article className="min-w-0 space-y-4">
          <Panel><div className="flex flex-wrap items-start justify-between gap-4"><div><h2 className="text-xl font-semibold tracking-[-0.01em]">{meta.name}</h2><p className="text-soft">{me.org.name}, {where}. {id === 'model' || id === 'impact' ? 'Not affected by the month filter.' : `End of ${monthLong(me.months[to])}, compared with ${monthLong(me.months[from])}.`}</p></div><Logo className="text-ink" /></div><p className="mt-4 max-w-3xl text-[15px] leading-relaxed">{report.summary}</p><p className="mt-3 text-xs text-soft">Synthetic data. Prepared by {me.user.name}, {dayTime(new Date().toISOString())}.</p></Panel>
          {report.stats.length > 0 && <StatStrip className={clsx('grid-cols-2', report.stats.length > 4 ? 'lg:grid-cols-6' : report.stats.length === 3 ? 'lg:grid-cols-3' : 'lg:grid-cols-4')} items={report.stats.map(([label, value]) => ({ label, value }))} />}
          {id === 'impact' && <Panel className="no-print" title="Try your own numbers"><RoiCalculator /></Panel>}
          {report.tables.map((t) => <Table key={`${id}-${t.title}`} t={t} name={id} />)}
          {report.note && <Notice>{report.note}</Notice>}
        </article>
      </div>
    </>
  )
}
