import { FolderPlus, MessageSquarePlus, Phone, StickyNote } from 'lucide-react'
import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { api, useAction, useLoan, useModel, type ApiError } from '../lib/api'
import { useMe } from '../lib/data'
import { day, dayTime, FAMILY, inr, loanName, monthLong, monthShort, pct, timing } from '../lib/format'
import { bandOf, STAGE_LABEL, stageOf } from '../lib/risk'
import type { LoanDetail } from '../lib/types'
import { Bars, Trend } from '../ui/charts'
import { Button, Empty, Failed, Loading, Notice, Panel, Select, Tag, Textarea } from '../ui/kit'
import { BandLabel, dotColor, Gauge, StageLabel, Waterfall } from '../ui/risk'
import { AssignSelect, DecisionBox, IV_STATUS, useOpenCase } from '../ui/Workflow'

const FAMILY_COLOR: Record<string, string> = { repayment: 'var(--s1)', borrower: 'var(--s2)', transaction: 'var(--s3)', behaviour: 'var(--s4)' }

/** EMI timing and warning signals on one shared month axis, so cause and effect line up. */
export function StoryChart({ d }: { d: LoanDetail }) {
  const rows = d.repayments
  const W = 760, left = 64, line = 128, step = (W - left - 20) / 11
  const first = 12 - rows.length
  const x = (i: number) => left + (first + i) * step
  const y = (v: number) => line + (v >= 30 ? 46 : Math.max(-9, Math.min(12, v)) * (v < 0 ? 9 : 3.2))
  const sig = d.signals.map((s) => { const m = Number(s.detected_on.slice(5, 7)) - 1, dd = Number(s.detected_on.slice(8, 10)); return { ...s, px: left + (m - 1 + dd / 31) * step } })
  return (
    <div className="thin-scroll relative overflow-x-auto"><svg viewBox={`0 0 ${W} ${226 + sig.length * 21}`} className="w-full min-w-[560px]" role="img" aria-label={`Payment timing for ${rows.length} months with ${sig.length} warning signals`}>
      <text x="0" y="62" fill="var(--soft)" fontSize="11">Early</text><text x="0" y={line + 4} fill="var(--soft)" fontSize="11">Due date</text><text x="0" y={line + 40} fill="var(--soft)" fontSize="11">Late</text>
      <line x1={left - 8} x2={W} y1={line} y2={line} stroke="var(--line-strong)" />
      {rows.map((r, i) => r.timing == null ? null : <g key={r.month}>{i > 0 && rows[i - 1].timing != null && <line x1={x(i - 1)} y1={y(rows[i - 1].timing!)} x2={x(i)} y2={y(r.timing)} stroke="var(--line-strong)" strokeWidth="1.5" />}</g>)}
      {rows.map((r, i) => <g key={r.month}>{r.timing == null ? null : r.timing >= 30 ? <path d={`M${x(i) - 5} ${y(r.timing) - 5}l10 10m0-10l-10 10`} stroke="var(--critical)" strokeWidth="2.5" strokeLinecap="round" /> : <circle cx={x(i)} cy={y(r.timing)} r="6" fill={dotColor(r.timing)} />}<text x={x(i)} y={190} textAnchor="middle" fill="var(--soft)" fontSize="11">{monthShort(r.month)}</text><rect x={x(i) - step / 2} y="20" width={step} height="160" fill="transparent"><title>{`${monthLong(r.month)}: ${timing(r.timing)}`}</title></rect></g>)}
      <text x="0" y="213" fill="var(--soft)" fontSize="11">Risk</text>
      {rows.map((r, i) => { const h = d.history.find((x) => x.month === r.month); return <text key={r.month} x={x(i)} y={213} textAnchor="middle" fill={h?.p != null ? 'var(--ink)' : 'var(--faint)'} fontSize="12" fontWeight={h?.p != null ? 600 : 400} className="num">{h?.p != null ? pct(h.p) : '·'}</text> })}
      {sig.map((s, i) => { const yy = 240 + i * 21, flip = s.px > W - 210; return <g key={s.id}><line x1={s.px} x2={s.px} y1={line + 6} y2={yy - 4} stroke={FAMILY_COLOR[s.family]} strokeDasharray="2 3" opacity=".7" /><circle cx={s.px} cy={yy} r="4.5" fill={FAMILY_COLOR[s.family]} /><text x={flip ? s.px - 10 : s.px + 10} y={yy + 4} textAnchor={flip ? 'end' : 'start'} fill="var(--ink)" fontSize="11.5">{s.rule}, {day(s.detected_on).replace(/ \d{4}$/, '')}</text></g> })}
    </svg></div>
  )
}

/** One paragraph a non-technical reader can repeat. Built from the top reasons, not written by a language model. */
export function plainSummary(d: LoanDetail): string {
  const up = d.reasons.filter((r) => r.points > 0.5).slice(0, 4).map((r) => r.text.replace(/\.$/, ''))
  const p = d.history.at(-1)!.p
  if (p == null) return 'This loan is already more than 90 days past due, so NPAlert does not predict it.'
  const times = (p / d.base).toFixed(0)
  return `${d.loan.name.split(' ')[0]} ${d.loan.dpd === 0 ? 'has nothing overdue today' : `is ${d.loan.dpd} days overdue`}, but the risk is about ${times} times that of an average loan. ${up.join('. ')}.`
}

export default function Borrower() {
  const { id } = useParams()
  const me = useMe()
  const { data: d, error, isPending, refetch } = useLoan(id)
  const { data: model } = useModel()
  const openCase = useOpenCase()
  const [note, setNote] = useState(''), [kind, setKind] = useState('note')
  const save = useAction(() => api(`/loans/${id}/notes`, { method: 'POST', body: { body: note, kind } }), 'Saved')
  const assign = useAction((officer_id: number) => api(`/loans/${id}/assign`, { method: 'POST', body: { officer_id } }), 'Officer changed')
  if (isPending) return <Loading />
  if (error) return (error as ApiError).status === 404 ? <Empty title="No loan with this number in your view" hint="It may belong to another officer or organization." action={<Link to="/app/borrowers"><Button>All borrowers</Button></Link>} /> : <Failed error={error} retry={refetch} />

  const { loan, history, reasons } = d
  const now = history.at(-1)!, band = bandOf(now.p, me.settings), stage = stageOf(loan.dpd, now.p, me.settings)
  const open = d.cases.find((c) => c.stage !== 'closed')
  const pending = open?.interventions.find((i) => i.status === 'proposed' || i.status === 'escalated')
  const calls = d.notes.filter((n) => n.kind !== 'note'), notes = d.notes.filter((n) => n.kind === 'note')
  const sent = d.cases.flatMap((c) => c.interventions).filter((i) => i.status === 'approved')
  const up = reasons.filter((r) => r.points > 0.5), down = reasons.filter((r) => r.points < -0.5)
  const facts: [string, string][] = [
    ['Outstanding', inr(loan.outstanding)], ['EMI', `${inr(loan.emi)}, due on day ${loan.due_day}`], ['Amount lent', inr(loan.principal)], ['Progress', loan.tenure ? `${loan.months_on_book} of ${loan.tenure} months` : 'Not in the file'],
    ['Monthly income', loan.monthly_income == null ? 'Not in the file' : inr(loan.monthly_income)], ['EMIs to other lenders', loan.other_emi == null ? 'Not in the file' : inr(loan.other_emi)], ['Other active loans', loan.other_loans == null ? 'Not in the file' : String(loan.other_loans)], ['Earlier loans repaid', loan.prior_loans == null ? 'Not in the file' : String(loan.prior_loans)],
  ]
  const money = d.repayments.filter((r) => r.income != null || r.txn != null || r.outstanding != null).map((r) => ({ month: monthShort(r.month), income: r.income, owed: r.outstanding, txn: r.txn, answer: r.answer }))
  const can = me.can('alert.act')
  return (
    <>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-4">
        <div><h1 className="text-2xl font-semibold tracking-[-0.015em]">{loan.name}</h1><p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-soft"><span>{loanName(loan.id)}</span><span>{loan.occupation}</span><span>{loan.product}</span><span>{me.branchName(loan.branch_id)}</span><span className="num">Phone ending {loan.phone_last4}</span><span className="text-ink"><StageLabel stage={stage} /></span>{loan.dpd === 0 && stage === 'emerging' && <Tag tone="ok">Nothing overdue</Tag>}</p></div>
        <div className="no-print flex flex-wrap items-center gap-2"><AssignSelect value={loan.officer_id} branch={loan.branch_id} onAssign={(o) => assign.mutate(o)} />{open ? <Link to={`/app/cases/${open.id}`}><Button variant="primary">Go to case {open.id}</Button></Link> : me.can('case.create') && <Button variant="primary" busy={openCase.isPending} onClick={() => openCase.open(loan.id)}><FolderPlus className="size-3.5" />Open a case</Button>}</div>
      </div>

      {now.p == null ? <Notice tone="bad" className="mb-4">This loan is already past {me.settings.stages.sma2} days overdue. NPAlert predicts NPAs, so it does not score loans that already are one.</Notice> : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,2.1fr)]">
          <Panel><div className="flex flex-col items-center"><Gauge p={now.p} lo={now.lo!} hi={now.hi!} band={band} settings={me.settings} /></div>
            <dl className="num mt-3 divide-y divide-line">
              <div className="flex justify-between py-2"><dt className="text-soft">Risk level</dt><dd><BandLabel band={band} /></dd></div>
              <div className="flex justify-between py-2"><dt className="text-soft">Likely range</dt><dd>{pct(now.lo)} to {pct(now.hi)}</dd></div>
              <div className="flex justify-between py-2"><dt className="text-soft">Risk-weighted exposure</dt><dd className="font-semibold">{inr(d.stake)}</dd></div>
              <div className="flex justify-between py-2"><dt className="text-soft">Worked out as</dt><dd>{inr(loan.outstanding)} × {pct(now.p)}</dd></div>
              <div className="flex justify-between gap-4 py-2"><dt className="text-soft">Suggested action</dt><dd className="text-right font-medium">{me.actions[loan.action]}</dd></div>
            </dl></Panel>
          <Panel title="How the warning signs added up" note={`${d.signals.length} signals in order. Each dot is an EMI, placed by how early or late it was paid. Scoring starts after six months of EMIs.`}><StoryChart d={d} /></Panel>
        </div>
      )}

      {now.p != null && <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-4"><Panel title="Why was this borrower flagged?" note="Starts at the average loan. Each bar adds or removes risk, in percentage points, until it reaches this loan's score.">
          <p className="mb-4 max-w-2xl text-[15px] leading-relaxed">{plainSummary(d)}</p>
          <Waterfall base={d.base} p={now.p} reasons={reasons} />
        </Panel>
          <Panel title="About this score"><dl className="grid grid-cols-1 gap-x-8 gap-y-1 text-xs md:grid-cols-2">
            {[['Model', `${now.model}, trained on simulated loans`], ['Engine', now.engine], ['Scored', dayTime(now.scored_at)], ['Data from', loan.source], ['Looks ahead', `${model?.card.horizon_months ?? 9} months`]].map(([k, v]) => <div key={k} className="flex gap-3"><dt className="w-20 shrink-0 text-soft">{k}</dt><dd className="num">{v}</dd></div>)}
          </dl><p className="mt-3 text-xs text-soft">The reasons are SHAP values from the trained model, turned into percentage points. They show what moved the score, not what caused the borrower's trouble. A prediction can be wrong, so an officer decides.</p></Panel></div>
        <div className="flex flex-col gap-4">
          <Panel title="What raises and lowers the risk">
            <p className="font-medium text-high-ink">Raises it</p><ul className="mb-3 mt-1 space-y-1">{up.map((r) => <li key={r.feature} className="flex justify-between gap-3"><span>{r.text}</span><span className="num shrink-0 text-soft">+{r.points.toFixed(1)}</span></li>)}{!up.length && <li className="text-soft">Nothing notable.</li>}</ul>
            <p className="font-medium text-teal-ink">Lowers it</p><ul className="mt-1 space-y-1">{down.map((r) => <li key={r.feature} className="flex justify-between gap-3"><span>{r.text}</span><span className="num shrink-0 text-soft">−{Math.abs(r.points).toFixed(1)}</span></li>)}{!down.length && <li className="text-soft">Nothing notable.</li>}</ul>
          </Panel>
          <Panel title="Risk score by month" note="Scored again after each month-end file."><Trend title="Risk score by month" rows={history.map((h) => ({ month: monthShort(h.month), p: h.p }))} x="month" series={[{ key: 'p', label: 'Chance of NPA', color: 'var(--s3)' }]} format={(v) => pct(v)} domain={[0, 1]} height={170} /></Panel>
        </div>
      </div>}

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2 xl:grid-cols-3">
        <Panel title="Financial overview"><dl className="num divide-y divide-line">{facts.map(([k, v]) => <div key={k} className="flex justify-between gap-4 py-1.5"><dt className="text-soft">{k}</dt><dd className="text-right font-medium">{v}</dd></div>)}</dl></Panel>
        <Panel title="Monthly income" note="Simulated cash-flow data."><Trend title="Monthly income" rows={money} x="month" series={[{ key: 'income', label: 'Income', color: 'var(--s1)' }]} format={inr} axisFormat={(v) => `₹${Math.round(v / 1000)}k`} domain={[0, 'auto']} height={190} /></Panel>
        <Panel title="Amount owed"><Bars title="Outstanding by month" rows={money.filter((m) => m.owed != null)} x="month" series={[{ key: 'owed', label: 'Owed', color: 'var(--s2)' }]} format={inr} axisFormat={(v) => `₹${Math.round(v / 1000)}k`} height={190} /></Panel>
        <Panel flush title="Repayment history" className="lg:col-span-2 xl:col-span-1"><div className="thin-scroll relative max-h-72 overflow-y-auto" tabIndex={0} role="region" aria-label="Repayment history"><table className="w-full"><thead className="sr-only"><tr><th>Month</th><th>Timing</th><th>Days overdue</th></tr></thead><tbody>{[...d.repayments].reverse().map((r) => <tr key={r.month} className="border-t border-line"><td className="px-4 py-1.5">{monthLong(r.month)}</td><td className="px-2 py-1.5"><span className="inline-flex items-center gap-2"><span className="size-2 rounded-full" style={{ background: r.timing == null ? 'var(--line-strong)' : dotColor(r.timing) }} />{timing(r.timing)}</span></td><td className="px-4 py-1.5 text-right text-soft">{r.dpd ? `${r.dpd} days overdue` : ''}</td></tr>)}</tbody></table></div></Panel>
        <Panel title="Transactions and call response" note="Business credits each month, and the share of calls answered (simulated)."><Trend title="Transactions" rows={money} x="month" series={[{ key: 'txn', label: 'Transactions', color: 'var(--s3)' }]} domain={[0, 'auto']} height={110} /><Trend title="Calls answered" rows={money} x="month" series={[{ key: 'answer', label: 'Calls answered', color: 'var(--s4)' }]} format={(v) => pct(v)} domain={[0, 1]} height={110} /></Panel>
        <Panel title="Evidence on file" note="Signals and the category each belongs to."><ul className="space-y-2.5">{d.signals.map((s) => <li key={s.id}><p className="flex flex-wrap items-center gap-2 font-medium"><span className="size-2 rounded-full" style={{ background: FAMILY_COLOR[s.family] }} aria-hidden />{s.rule}<span className="text-xs font-normal text-soft">{FAMILY[s.family]}, {day(s.detected_on)}</span></p><p className="text-soft">{s.evidence}</p></li>)}{!d.signals.length && <li className="text-soft">No warning signals on this loan.</li>}</ul></Panel>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Panel title="Intervention" note="NPAlert suggests. A person decides.">
          {pending ? <DecisionBox iv={pending} /> : open ? <p>Case {open.id} is at "{me.stages[open.stage]}". <Link to={`/app/cases/${open.id}`} className="font-medium text-teal-ink underline">Continue there</Link></p> : <div className="space-y-3"><p>Suggested: <b className="font-semibold">{me.actions[loan.action]}</b>. Open a case to propose it.</p><p lang="en" className="rounded-md bg-sunken px-3 py-2 text-soft">{d.drafts[loan.action].en}</p></div>}
          {d.cases.length > 0 && <div className="mt-4"><p className="font-medium">Decision history</p><ul className="mt-1 divide-y divide-line">{d.cases.flatMap((c) => c.interventions.map((i) => <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 py-2"><span><Link className="font-medium underline" to={`/app/cases/${c.id}`}>Case {c.id}</Link> {me.actions[i.action]}</span><span className="flex items-center gap-2 text-xs text-soft">{i.decider && `${i.decider}, ${day(i.decided_at!)}`}<Tag tone={IV_STATUS[i.status].tone}>{IV_STATUS[i.status].label}</Tag></span></li>))}</ul></div>}
        </Panel>
        <Panel title="Contact and notes">
          {can && <form className="mb-4 space-y-2" onSubmit={(e) => { e.preventDefault(); save.mutate(undefined, { onSuccess: () => setNote('') }) }}><Textarea rows={2} required maxLength={1000} aria-label="New note" placeholder="Write a note, or log a call or visit" value={note} onChange={(e) => setNote(e.target.value)} /><div className="flex gap-2"><Select aria-label="Type" className="w-32" value={kind} onChange={(e) => setKind(e.target.value)}><option value="note">Note</option><option value="call">Call log</option><option value="visit">Visit log</option></Select><Button type="submit" disabled={!note.trim()} busy={save.isPending}><MessageSquarePlus className="size-3.5" />Save</Button></div></form>}
          <p className="font-medium">Communication history</p>
          <ul className="mt-1 divide-y divide-line">{sent.map((i) => <li key={`m${i.id}`} className="py-2"><p className="text-xs text-soft">Approved message, {dayTime(i.decided_at!)}. Delivery is simulated.</p><p lang={i.language}>{i.message}</p></li>)}{calls.map((n) => <li key={n.id} className="flex gap-2 py-2"><Phone className="mt-0.5 size-3.5 shrink-0 text-faint" aria-hidden /><div><p>{n.body}</p><p className="text-xs text-soft">{n.kind === 'call' ? 'Call' : 'Visit'}, {n.author}, {dayTime(n.created_at)}</p></div></li>)}{loan.calls_attempted != null && <li className="num py-2 text-soft">From the loan file: {loan.calls_answered} of {loan.calls_attempted} calls answered in the last 30 days.</li>}</ul>
          <p className="mt-3 font-medium">Officer notes</p>
          <ul className="mt-1 divide-y divide-line">{notes.map((n) => <li key={n.id} className="flex gap-2 py-2"><StickyNote className="mt-0.5 size-3.5 shrink-0 text-faint" aria-hidden /><div><p>{n.body}</p><p className="text-xs text-soft">{n.author}, {dayTime(n.created_at)}</p></div></li>)}{!notes.length && <li className="py-2 text-soft">No notes yet.</li>}</ul>
        </Panel>
      </div>
      <p className="sr-only">Status: {STAGE_LABEL[stage]}</p>
    </>
  )
}
