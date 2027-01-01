import clsx from 'clsx'
import { Download, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { useCases } from '../lib/api'
import { exportCsv } from '../lib/csv'
import { useScope } from '../lib/data'
import { inr, inrShort, monthLong, monthShort, num, pct } from '../lib/format'
import { BAND_COLOR, BAND_LABEL, BANDS, groupBy, isEarly, snapAll, STAGE_LABEL, STAGES, summarize, sum, type Snap } from '../lib/risk'
import { openDrill } from '../lib/store'
import { Bars, MigrationMatrix, stageSeries, Trend } from '../ui/charts'
import { DataTable, type Column } from '../ui/DataTable'
import { Button, Failed, Loading, PageHead, Panel, StatStrip, Tabs } from '../ui/kit'

type Dim = 'branch' | 'product' | 'job' | 'officer' | 'band'
const DIMS: { id: Dim; label: string }[] = [{ id: 'branch', label: 'Branch' }, { id: 'product', label: 'Product' }, { id: 'job', label: 'Occupation' }, { id: 'officer', label: 'Officer' }]
const TIMING = [{ id: 'a', label: '5+ days early', test: (v: number) => v <= -5 }, { id: 'b', label: '1 to 4 early', test: (v: number) => v < 0 && v > -5 }, { id: 'c', label: 'On due date', test: (v: number) => v === 0 }, { id: 'd', label: '1 to 7 late', test: (v: number) => v > 0 && v <= 7 }, { id: 'e', label: '8+ late', test: (v: number) => v > 7 && v < 30 }, { id: 'f', label: 'Not paid', test: (v: number) => v >= 30 }]
interface Group { name: string; rows: Snap[]; was: Snap[] }

export default function Analytics() {
  const scope = useScope()
  const { me, settings, from, to } = scope
  const { data: cases = [] } = useCases()
  const [dim, setDim] = useState<Dim>('branch')
  const [filters, setFilters] = useState<Partial<Record<Dim, string>>>({})
  const nameOf = useMemo(() => ({
    branch: (s: Snap) => me.branchName(s.loan.branch), product: (s: Snap) => s.loan.product, job: (s: Snap) => s.loan.job, officer: (s: Snap) => me.person(s.loan.officer)?.name ?? 'Unassigned', band: (s: Snap) => s.band as string,
  }), [me])

  // Cross-filtering: a click in one chart narrows every other chart and table on the page.
  const v = useMemo(() => {
    const active = Object.entries(filters) as [Dim, string][]
    const keep = new Set(scope.now.filter((s) => active.every(([d, value]) => nameOf[d](s) === value)).map((s) => s.loan.id))
    const loans = scope.loans.filter((l) => keep.has(l.id))
    const months = scope.months.map((m) => ({ ...m, rows: m.rows.filter((r) => keep.has(r.loan.id)) }))
    return { loans, months, now: snapAll(loans, to, settings), before: snapAll(loans, from, settings) }
  }, [filters, scope.now, scope.loans, scope.months, nameOf, settings, from, to])
  if (scope.isPending) return <Loading />
  if (scope.error) return <Failed error={scope.error} retry={scope.refetch} />

  const toggle = (d: Dim, value: string) => setFilters((f) => { const n = { ...f }; if (n[d] === value) delete n[d]; else n[d] = value; return n })
  const a = summarize(v.now), b = summarize(v.before)
  const fromLabel = monthLong(me.months[from]), toLabel = monthLong(me.months[to])
  const was = groupBy(v.before, nameOf[dim])
  const groups: Group[] = [...groupBy(v.now, nameOf[dim])].map(([name, rows]) => ({ name, rows, was: was.get(name) ?? [] }))
  const flaggedShare = (rows: Snap[]) => { const perf = rows.filter((r) => r.dpd === 0); return perf.length ? perf.filter(isEarly).length / perf.length : 0 }
  const columns: Column<Group>[] = [
    { id: 'name', header: DIMS.find((d) => d.id === dim)?.label ?? 'Group', value: (g) => g.name, cell: (g) => <button type="button" aria-pressed={filters[dim] === g.name} onClick={() => toggle(dim, g.name)} className={clsx('font-medium hover:underline', filters[dim] === g.name && 'text-teal-ink')}>{g.name}</button> },
    { id: 'loans', header: 'Loans', right: true, value: (g) => g.rows.length, cell: (g) => num(g.rows.length) },
    { id: 'owed', header: 'Outstanding', right: true, value: (g) => sum(g.rows, (r) => r.owed), cell: (g) => inrShort(sum(g.rows, (r) => r.owed)) },
    { id: 'early', header: 'Emerging risk', right: true, value: (g) => g.rows.filter(isEarly).length, cell: (g) => num(g.rows.filter(isEarly).length) },
    { id: 'share', header: 'Share flagged', right: true, value: (g) => Math.round(flaggedShare(g.rows) * 1000) / 10, cell: (g) => pct(flaggedShare(g.rows), 1) },
    { id: 'delta', header: `Since ${monthShort(me.months[from])}`, right: true, value: (g) => Math.round((flaggedShare(g.rows) - flaggedShare(g.was)) * 1000) / 10, cell: (g) => { const d = Math.round((flaggedShare(g.rows) - flaggedShare(g.was)) * 1000) / 10; return <span className={clsx(d > 0 && 'text-high-ink', d < 0 && 'text-ok-ink')}>{d > 0 ? '+' : d < 0 ? '−' : ''}{Math.abs(d).toFixed(1)} pts</span> } },
    { id: 'stake', header: 'At stake, performing', right: true, value: (g) => Math.round(sum(g.rows.filter(isEarly), (r) => r.stake)), cell: (g) => <span className="font-semibold">{inrShort(sum(g.rows.filter(isEarly), (r) => r.stake))}</span> },
    { id: 'overdue', header: 'Overdue', right: true, value: (g) => g.rows.filter((r) => r.dpd > 0).length, cell: (g) => num(g.rows.filter((r) => r.dpd > 0).length) },
    { id: 'open', header: 'Loans', cell: (g) => <Button size="sm" variant="ghost" onClick={() => openDrill(`${g.name}: all loans`, g.rows.map((r) => r.loan))}>List</Button> },
  ]
  const early = v.now.filter(isEarly).sort((x, y) => y.stake - x.stake)
  const total = sum(early, (r) => r.stake) || 1
  let run = 0
  const curve = [{ share: '0%', loans: 0, even: 0 }]
  for (let i = 1; i <= 10; i++) { const cut = Math.round((early.length * i) / 10); run = sum(early.slice(0, cut), (r) => r.stake); curve.push({ share: `${i * 10}%`, loans: run / total, even: i / 10 }) }
  const pairs = (() => { const m = new Map(v.before.map((s) => [s.loan.id, s])); return v.now.flatMap((y) => { const x = m.get(y.loan.id); return x ? [{ a: x, b: y }] : [] }) })()
  const overdueStages = STAGES.slice(2)
  const dpd = v.months.map(({ month, rows }) => ({ month: monthShort(month), ...Object.fromEntries(overdueStages.map((s) => [s, rows.filter((r) => r.stage === s).length])) }))
  const bandRows = BANDS.map((x) => ({ band: BAND_LABEL[x], stake: Math.round(sum(v.now.filter((r) => r.band === x && r.p != null), (r) => r.stake)) }))
  const timingNow = TIMING.map((t) => ({ timing: t.label, then: v.loans.filter((l) => l.timing[from] != null && t.test(l.timing[from]!)).length, now: v.loans.filter((l) => l.timing[to] != null && t.test(l.timing[to]!)).length }))
  const ids = new Set(v.loans.map((l) => l.id)), mine = cases.filter((c) => ids.has(c.loan_id))
  const download = () => exportCsv(`Portfolio analytics by ${dim}`, columns.filter((c) => c.value).map((c) => c.header), groups.map((g) => columns.filter((c) => c.value).map((c) => c.value!(g)))).then(() => toast.success('Report downloaded'), (e: Error) => toast.error(e.message))
  return (
    <>
      <PageHead title="Portfolio Analytics" note={`Position at the end of ${toLabel}, compared with ${fromLabel}. Select any bar or group to filter the whole page.`} actions={me.can('export') && <Button onClick={download}><Download className="size-3.5" />Download</Button>} />
      {Object.keys(filters).length > 0 && <div className="mb-3 flex flex-wrap items-center gap-2"><span className="text-soft">Filtered to</span>{(Object.entries(filters) as [Dim, string][]).map(([d, value]) => <button key={d} type="button" onClick={() => toggle(d, value)} className="inline-flex items-center gap-1.5 rounded-full bg-teal-wash px-2.5 py-1 font-medium text-teal-ink">{d === 'band' ? BAND_LABEL[value as 'high'] : value}<X className="size-3" aria-label="Remove filter" /></button>)}<Button size="sm" variant="ghost" onClick={() => setFilters({})}>Clear all</Button></div>}
      <StatStrip className="grid-cols-2 lg:grid-cols-5" items={[
        { label: 'Outstanding', value: inrShort(a.owed), note: `${num(a.loans)} loans` }, { label: 'Emerging risk', value: num(a.early), note: `${num(b.early)} in ${fromLabel}` }, { label: 'At stake, performing', value: inrShort(a.earlyStake), note: `${inrShort(b.earlyStake)} in ${fromLabel}` },
        { label: 'Overdue', value: pct(a.overdueOwed / (a.owed || 1), 1), note: `of rupees, ${pct(b.overdueOwed / (b.owed || 1), 1)} in ${fromLabel}` }, { label: 'Cases', value: num(mine.length), note: `${mine.filter((c) => c.stage !== 'closed').length} open` }]} />
      <Panel flush className="mt-4" title="Compare groups" actions={<Tabs label="Group by" value={dim} onChange={(x) => setDim(x as Dim)} items={DIMS} />}><DataTable id="groups" columns={columns} rows={groups} rowKey={(g) => g.name} sort={{ id: 'stake', desc: true }} pageSize={10} /></Panel>
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Panel title="Risk-weighted exposure by level" note="Amount owed × chance of NPA, all scored loans. Select a bar to filter."><Bars title="Exposure by risk level" rows={bandRows} x="band" series={[{ key: 'stake', label: 'Risk-weighted exposure', color: 'var(--s1)' }]} colors={BANDS.map((x) => BAND_COLOR[x])} format={inrShort} axisFormat={(x) => `₹${(x / 1e5).toFixed(0)}L`} onPick={(r) => toggle('band', BANDS[bandRows.findIndex((x) => x.band === r.band)])} /></Panel>
        <Panel title="How concentrated is the risk?" note={`The top 20% of flagged loans hold ${pct(Number(curve[2].loans))} of the rupees at stake.`}><Trend title="Share of rupees at stake held by the largest loans" rows={curve} x="share" series={[{ key: 'loans', label: 'Flagged loans, largest first', color: 'var(--s1)' }, { key: 'even', label: 'If every loan were equal', color: 'var(--line-strong)', dash: true }]} format={(x) => pct(x)} /></Panel>
        <Panel title="Overdue loans by stage" note={`Days past due at each month end. Cut-offs ${settings.stages.sma0}, ${settings.stages.sma1} and ${settings.stages.sma2}.`}><Bars stacked title="Overdue loans by stage and month" rows={dpd} x="month" series={stageSeries(overdueStages)} onPick={(r, key) => { const m = v.months.find((x) => monthShort(x.month) === r.month)!; openDrill(`${STAGE_LABEL[key as 'sma0']} at the end of ${monthLong(m.month)}`, m.rows.filter((x) => x.stage === key).map((x) => x.loan)) }} /></Panel>
        <Panel title="When borrowers pay" note={`EMIs due in ${fromLabel} and ${toLabel}.`}><Bars title="EMI timing" rows={timingNow} x="timing" series={[{ key: 'then', label: fromLabel, color: 'var(--line-strong)' }, { key: 'now', label: toLabel, color: 'var(--s1)' }]} onPick={(r, key) => { const t = TIMING.find((x) => x.label === r.timing)!, m = key === 'then' ? from : to; openDrill(`${monthLong(me.months[m])}: ${t.label}`, v.loans.filter((l) => l.timing[m] != null && t.test(l.timing[m]!))) }} /></Panel>
        <Panel title="Movement between stages"><MigrationMatrix pairs={pairs} from={monthShort(me.months[from])} to={monthShort(me.months[to])} onPick={(t, rows) => openDrill(t, rows.map((r) => r.loan))} /></Panel>
        <Panel title="Intervention progress" note="Cases on these loans, by step.">
          <ul>{Object.entries(me.stages).map(([id, name]) => { const rows = mine.filter((c) => c.stage === id); return <li key={id}><button type="button" disabled={!rows.length} onClick={() => { const set = new Set(rows.map((c) => c.loan_id)); openDrill(`Cases: ${name}`, v.loans.filter((l) => set.has(l.id))) }} className="grid w-full grid-cols-[150px_1fr_32px] items-center gap-3 rounded py-1.5 text-left enabled:hover:bg-sunken"><span>{name}</span><span className="h-2 rounded-r bg-teal" style={{ width: `${Math.max((rows.length / Math.max(...Object.keys(me.stages).map((s) => mine.filter((c) => c.stage === s).length), 1)) * 100, 0.5)}%` }} /><span className="num text-right font-semibold">{rows.length}</span></button></li> })}</ul>
          {mine.length > 0 && <p className="mt-2 text-xs text-soft">Owed on open cases: {inr(sum(mine.filter((c) => c.stage !== 'closed'), (c) => c.outstanding))}.</p>}
        </Panel>
      </div>
    </>
  )
}
