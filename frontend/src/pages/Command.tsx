import { ArrowDownRight, ArrowUpRight } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { useCases, useInterventions } from '../lib/api'
import { useScope } from '../lib/data'
import { inr, inrShort, loanName, monthLong, monthShort, num, pct } from '../lib/format'
import { BAND_COLOR, BANDS, groupBy, isEarly, STAGE_COLOR, STAGE_LABEL, STAGES, summarize, sum, type Band, type Snap } from '../lib/risk'
import { openDrill } from '../lib/store'
import { Bars, Heatmap, MigrationMatrix, ShareBar, Trend } from '../ui/charts'
import { DataTable, type Column } from '../ui/DataTable'
import { Button, Failed, Loading, PageHead, Panel, StatStrip, Tabs } from '../ui/kit'
import { BandLabel, PayStrip, RiskCell, StageLabel } from '../ui/risk'

const drill = (title: string, rows: Snap[]) => openDrill(title, rows.map((r) => r.loan))
/** "+12 since Jun 2026", with a plain word for no change. */
export const since = (d: number, label: string, fmt: (v: number) => string = num) => (d === 0 ? `No change since ${label}` : `${d > 0 ? '+' : '−'}${fmt(Math.abs(d))} since ${label}`)

export default function Command() {
  const scope = useScope()
  const { data: cases = [] } = useCases(), { data: iv } = useInterventions()
  const navigate = useNavigate()
  const [by, setBy] = useState('loans')
  const { loans, now, before, months, me, settings, from, to } = scope
  const label = monthLong(me.months[from]), nowLabel = monthLong(me.months[to])

  const k = useMemo(() => ({ now: summarize(now), before: summarize(before) }), [now, before])
  const early = useMemo(() => now.filter(isEarly).sort((a, b) => b.stake - a.stake), [now])
  const pairs = useMemo(() => { const was = new Map(before.map((s) => [s.loan.id, s])); return now.flatMap((b) => { const a = was.get(b.loan.id); return a ? [{ a, b }] : [] }) }, [now, before])
  if (scope.isPending) return <Loading />
  if (scope.error) return <Failed error={scope.error} retry={scope.refetch} />

  const ids = new Set(loans.map((l) => l.id))
  const mine = (iv?.interventions ?? []).filter((i) => ids.has(i.loan_id))
  const pending = mine.filter((i) => i.status === 'proposed' || i.status === 'escalated'), done = mine.filter((i) => i.status === 'approved')
  const scored = now.filter((r) => r.stage !== 'npa' && r.dpd === 0)
  const bands = BANDS.map((b) => ({ b, rows: scored.filter((r) => r.band === b) }))
  const trend = months.map(({ month, rows }) => { const e = rows.filter(isEarly); return { month: monthShort(month), early: e.length, high: e.filter((r) => r.band !== 'emerging').length, overdue: rows.filter((r) => r.dpd > 0).length } })
  const stages = STAGES.filter((s) => s !== 'healthy').map((s) => ({ s, rows: now.filter((r) => r.stage === s) }))
  const branches = [...groupBy(now, (r) => r.loan.branch)].map(([id, rows]) => ({ name: me.branchName(id), rows, stake: sum(rows.filter(isEarly), (r) => r.stake) })).sort((a, b) => b.stake - a.stake)
  const paid = me.months.map((m, i) => { const v = loans.map((l) => l.timing[i]).filter((x): x is number => x != null); const n = v.length || 1; return { month: monthShort(m), early: v.filter((x) => x < 0).length / n, last: v.filter((x) => x >= 0 && x < 30).length / n, unpaid: v.filter((x) => x >= 30).length / n } })
  const closed = cases.filter((c) => ids.has(c.loan_id) && c.outcome)
  const outcomes = [...groupBy(closed, (c) => c.created_at.slice(0, 7))].sort(([a], [b]) => a.localeCompare(b)).map(([m, rows]) => ({ month: monthLong(m), good: rows.filter((r) => /Paid|agreed/.test(r.outcome!)).length, same: rows.filter((r) => /unchanged|reach|needed/.test(r.outcome!)).length, bad: rows.filter((r) => /overdue/.test(r.outcome!)).length }))

  const columns: Column<Snap>[] = [
    { id: 'rank', header: '#', cell: (_, i) => <span className="text-faint">{i + 1}</span> },
    { id: 'who', header: 'Borrower', value: (r) => r.loan.name, cell: (r) => <><span className="block whitespace-nowrap font-medium">{r.loan.name}</span><span className="whitespace-nowrap text-xs text-soft">{loanName(r.loan.id)}, {r.loan.job.toLowerCase()}</span></> },
    { id: 'strip', header: 'Last 12 EMIs', cell: (r) => <PayStrip values={r.loan.timing} width={80} /> },
    { id: 'why', header: 'Main reason', className: 'min-w-36 max-w-72', value: (r) => r.loan.reasons[0] ?? '', cell: (r) => <span className="block text-xs text-soft">{r.loan.reasons[0]}</span> },
    { id: 'risk', header: 'Risk', right: true, value: (r) => r.p, cell: (r) => <RiskCell p={r.p} band={r.band} /> },
    { id: 'owed', header: 'Owed', right: true, value: (r) => r.owed, cell: (r) => inr(r.owed) },
    { id: 'stake', header: 'At stake', right: true, value: (r) => r.stake, cell: (r) => <span className="font-semibold">{inr(r.stake)}</span> },
  ]
  const d = { early: k.now.early - k.before.early, overdue: k.now.overdue - k.before.overdue }
  return (
    <>
      <PageHead title="Risk Command Centre" note={`${num(k.now.early)} borrowers are still paying but show early signs of trouble. Together they owe ${inrShort(k.now.earlyOwed)}.`} actions={<Link to="/app/queue"><Button variant="primary">Open today's call list</Button></Link>} />
      <StatStrip className="grid-cols-2 lg:grid-cols-4" items={[
        { label: 'Performing, at emerging risk', value: num(k.now.early), note: <span className="inline-flex items-center gap-1">{d.early > 0 ? <ArrowUpRight className="size-3.5 text-high" aria-hidden /> : d.early < 0 ? <ArrowDownRight className="size-3.5 text-ok" aria-hidden /> : null}{since(d.early, label)}</span>, onClick: () => drill('Performing loans at emerging risk', early) },
        { label: 'Risk-weighted exposure, performing', value: inrShort(k.now.earlyStake), note: `of ${inrShort(k.now.stake)} across all scored loans`, onClick: () => drill('Performing loans at emerging risk', early) },
        { label: 'High-risk borrowers, nothing overdue', value: num(k.now.highRisk), note: `${settings.bands.high}% risk or more`, onClick: () => drill('High-risk borrowers, nothing overdue', early.filter((r) => r.band !== 'emerging')) },
        { label: 'Already overdue', value: num(k.now.overdue), note: since(d.overdue, label), onClick: () => drill('Loans already overdue', now.filter((r) => r.dpd > 0)) },
        { label: 'Total active loans', value: num(k.now.loans), note: `${num(k.now.npa)} of them past ${settings.stages.sma2} days`, onClick: () => drill('All active loans', now) },
        { label: 'Total outstanding', value: inrShort(k.now.owed), note: `${inrShort(k.before.owed - k.now.owed)} repaid since ${label}` },
        { label: 'Interventions waiting for approval', value: num(pending.length), note: 'A person decides each one', onClick: () => navigate('/app/interventions?status=waiting') },
        { label: 'Interventions approved', value: num(done.length), note: `${closed.length} cases have an outcome`, onClick: () => navigate('/app/interventions?status=approved') },
      ]} />
      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,2.15fr)_minmax(0,1fr)]">
        <Panel flush title="Pre-delinquency watchlist" note="Every loan here is fully paid up today. Ranked by rupees at stake, not by risk alone." actions={<Button size="sm" onClick={() => drill('Pre-delinquency watchlist', early)}>See all {early.length}</Button>}>
          <DataTable id="watch" columns={columns} rows={early.slice(0, 8)} rowKey={(r) => r.loan.id} onRow={(r) => navigate(`/app/borrowers/${r.loan.id}`)} />
        </Panel>
        <div className="flex flex-col gap-4">
          <Panel title="Performing loans by risk level" actions={<Tabs label="Measure" value={by} onChange={setBy} items={[{ id: 'loans', label: 'Loans' }, { id: 'rupees', label: 'Rupees' }]} />}>
            <ShareBar onPick={(id) => { const b = bands.find((x) => x.b === id)!; drill(`${id[0].toUpperCase()}${id.slice(1)} risk, nothing overdue`, b.rows) }} parts={bands.map(({ b, rows }) => ({ id: b, label: <BandLabel band={b as Band} />, text: b, color: BAND_COLOR[b], value: by === 'loans' ? rows.length : sum(rows, (r) => r.owed), note: by === 'loans' ? `${num(rows.length)} loans` : inrShort(sum(rows, (r) => r.owed)) }))} />
          </Panel>
          <Panel title="Emerging and overdue loans" note="Select a stage to list its loans." className="grow">
            <ul>{stages.map(({ s, rows }) => { const most = Math.max(...stages.map((x) => x.rows.length), 1); return <li key={s}><button type="button" onClick={() => drill(`${STAGE_LABEL[s]} loans`, rows)} className="grid w-full grid-cols-[104px_1fr_auto] items-center gap-3 rounded py-1.5 text-left hover:bg-sunken"><StageLabel stage={s} /><span className="h-2 rounded-r" style={{ width: `${Math.max((rows.length / most) * 100, 1)}%`, background: STAGE_COLOR[s] }} /><span className="num w-28 text-right text-soft"><b className="font-semibold text-ink">{rows.length}</b>, {inrShort(sum(rows, (r) => r.owed))}</span></button></li> })}</ul>
          </Panel>
        </div>
      </div>
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Panel title="Early risk is visible before loans go overdue" note="Number of loans at each month end. Select a month to list its flagged loans.">
          <Trend title="Flagged and overdue loans by month" rows={trend} x="month" series={[{ key: 'early', label: 'Performing, emerging risk', color: 'var(--s1)' }, { key: 'high', label: 'of which high or critical', color: 'var(--s3)' }, { key: 'overdue', label: 'Overdue', color: 'var(--s2)', dash: true }]}
            onPick={(r) => { const m = months.find((x) => monthShort(x.month) === r.month)!; drill(`Flagged at the end of ${monthLong(m.month)}`, m.rows.filter(isEarly)) }} />
        </Panel>
        <Panel title={`How loans moved, ${label} to ${nowLabel}`} note="Rows show where a loan was. Columns show where it is now."><MigrationMatrix pairs={pairs} from={monthShort(me.months[from])} to={monthShort(me.months[to])} onPick={drill} /></Panel>
        <Panel title="Rupees at stake by branch" note="Performing loans at emerging risk. Select a bar to list them.">
          <Bars horizontal title="Rupees at stake by branch" rows={branches.map((b) => ({ branch: b.name, stake: b.stake }))} x="branch" series={[{ key: 'stake', label: 'At stake', color: 'var(--s1)' }]} format={inrShort} axisFormat={(v) => `₹${Math.round(v / 1000)}k`} height={Math.max(150, branches.length * 29)} onPick={(r) => drill(`${r.branch}: emerging risk`, branches.find((b) => b.name === r.branch)!.rows.filter(isEarly))} />
        </Panel>
        <Panel title="Where flagged borrowers concentrate" note="Loan product against branch."><Heatmap rows={now} rowKey={(r) => r.loan.product} colKey={(r) => me.branchName(r.loan.branch)} rowLabel="Product" onPick={drill} /></Panel>
        <Panel title="When EMIs are paid" note="Share of EMIs each month. Fewer early payments is the first sign of strain.">
          <Bars stacked title="Payment timing by month" rows={paid} x="month" series={[{ key: 'early', label: 'Paid early', color: 'var(--teal)' }, { key: 'last', label: 'On the due date or later', color: 'var(--emerging)' }, { key: 'unpaid', label: 'Not paid that month', color: 'var(--critical)' }]} format={(v) => pct(v, 1)} axisFormat={(v) => pct(v)}
            onPick={(r, key) => { const i = me.months.findIndex((m) => monthShort(m) === r.month); const test = { early: (v: number) => v < 0, last: (v: number) => v >= 0 && v < 30, unpaid: (v: number) => v >= 30 }[key]!; openDrill(`${monthLong(me.months[i])}: ${{ early: 'paid early', last: 'on the due date or later', unpaid: 'not paid that month' }[key]}`, loans.filter((l) => l.timing[i] != null && test(l.timing[i]!))) }} />
        </Panel>
        <Panel title="What happened after an intervention" note="Cases with an outcome, by the month they opened. Simulated, and not proof that the action caused the result.">
          <Bars stacked title="Case outcomes by month" rows={outcomes} x="month" series={[{ key: 'good', label: 'Kept paying', color: 'var(--s1)' }, { key: 'same', label: 'Unchanged', color: 'var(--line-strong)' }, { key: 'bad', label: 'Went overdue', color: 'var(--s3)' }]} onPick={(r) => { const inMonth = new Set(closed.filter((c) => monthLong(c.created_at.slice(0, 7)) === r.month).map((c) => c.loan_id)); openDrill(`Cases opened in ${r.month} with an outcome`, loans.filter((l) => inMonth.has(l.id))) }} />
        </Panel>
      </div>
    </>
  )
}
