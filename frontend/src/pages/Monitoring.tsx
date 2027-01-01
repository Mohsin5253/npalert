import { Pause, Play } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { api, useAction, useModel, useMonitoring } from '../lib/api'
import { useMe, useScope } from '../lib/data'
import { day, dayTime, loanName, monthLong, num, pct } from '../lib/format'
import { Bars } from '../ui/charts'
import { DataTable } from '../ui/DataTable'
import { Button, Empty, Failed, Field, Loading, Notice, Overlay, PageHead, Panel, StatStrip, Tabs, Tag, Textarea } from '../ui/kit'

const driftWord = (v: number | null) => (v == null ? { t: 'Too little data', tone: 'plain' } : v < 0.1 ? { t: 'Stable', tone: 'ok' } : v < 0.25 ? { t: 'Watch', tone: 'warn' } : { t: 'Shifted', tone: 'bad' }) as { t: string; tone: 'plain' | 'ok' | 'warn' | 'bad' }
const LIMITS = [['Our training data is not Indian', 'Retrain on each lender\'s own loans during a free pilot.'], ['Sales and call history are simulated', 'Labelled as simulated everywhere. Real feeds come from the lender.'], ['A model can be wrong or unfair', 'It never rejects anyone. A person approves every step.'], ['Floods or policy changes can break predictions', 'Check drift monthly, and pause scoring when the world changes.'], ['Nothing here is validated for live lending', 'Each institution must test it on its own portfolio first.']]

export default function Monitoring() {
  const me = useMe()
  const scope = useScope()
  const navigate = useNavigate()
  const { data, isPending, error, refetch } = useMonitoring()
  const { data: model } = useModel()
  const [group, setGroup] = useState('Occupation'), [asking, setAsking] = useState(false), [reason, setReason] = useState('')
  const paused = me.settings.scoring_paused
  const pause = useAction((p: boolean) => api('/model/pause', { method: 'POST', body: { paused: p, reason: p ? reason : '' } }), (_, p) => (p ? 'Scoring paused' : 'Scoring resumed'))
  if (isPending || scope.isPending) return <Loading />
  if (error) return <Failed error={error} retry={refetch} />
  const scored = scope.all.filter((l) => l.dpd === 0 && l.p != null)
  const buckets = Array.from({ length: 10 }, (_, i) => ({ range: `${i * 10} to ${i * 10 + 9}%`, loans: scored.filter((l) => Math.min(Math.floor(Math.round(l.p! * 100) / 10), 9) === i).length }))
  const groups = data.groups[group], flagged = groups.map((g) => g.flagged), ratio = Math.min(...flagged) / (Math.max(...flagged) || 1)
  return (
    <>
      <PageHead title="Model Monitoring" note="Is the model still looking at the same kind of loans it learned from, and is it treating groups alike?" actions={me.can('model.pause') && (paused ? <Button variant="primary" busy={pause.isPending} onClick={() => pause.mutate(false)}><Play className="size-3.5" />Resume scoring</Button> : <Button variant="danger" onClick={() => setAsking(true)}><Pause className="size-3.5" />Pause scoring</Button>)} />
      <StatStrip className="grid-cols-2 lg:grid-cols-4" items={[
        { label: 'Scoring', value: paused ? 'Paused' : 'Running', tone: paused ? 'text-critical-ink' : 'text-ok-ink', note: paused ? me.settings.pause_reason : model?.card.version }, { label: 'Data position', value: monthLong(me.as_of), note: `Last scored ${day(data.last_scored)}` },
        { label: 'Drift in scores (PSI)', value: data.score_psi.toFixed(2), note: `${driftWord(data.score_psi).t}. Below 0.10 is stable.` }, { label: 'Evaluation', value: 'Simulated only', note: 'Real-data evaluation has not been done' }]} />
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Panel flush title="Has the input data shifted?" note="PSI compares today's portfolio with the training data. 0.10 to watch, 0.25 to act."><DataTable id="drift" rows={data.drift} rowKey={(d) => d.feature} sort={{ id: 'psi', desc: true }} pageSize={15} columns={[{ id: 'label', header: 'Input', value: (d) => d.label, cell: (d) => d.label }, { id: 'psi', header: 'PSI', right: true, value: (d) => d.psi, cell: (d) => d.psi?.toFixed(3) ?? 'None' }, { id: 'missing', header: 'Missing', right: true, value: (d) => d.missing, cell: (d) => pct(d.missing, 1) }, { id: 'state', header: 'State', cell: (d) => { const w = driftWord(d.psi); return <Tag tone={w.tone}>{w.t}</Tag> } }]} /></Panel>
        <div className="flex flex-col gap-4">
          <Panel title="Spread of scores" note={`${num(scored.length)} loans with nothing overdue.`}><Bars title="Number of loans by risk score" rows={buckets.map((b) => ({ ...b, range: b.range.replace(/ to .*/, '') }))} x="range" series={[{ key: 'loans', label: 'Loans', color: 'var(--s1)' }]} height={180} /><p className="text-xs text-soft">Chance of NPA, in steps of 10 percentage points.</p></Panel>
          <Panel title="What we cannot promise" className="grow"><ul className="space-y-2.5">{LIMITS.map(([a, b]) => <li key={a}><p className="font-medium">{a}</p><p className="text-soft">{b}</p></li>)}</ul></Panel>
        </div>
        <Panel title="Do groups get flagged at similar rates?" note="A monitoring concept, not proof of fairness. None of these is a model input." actions={<Tabs label="Group" value={group} onChange={setGroup} items={Object.keys(data.groups).map((g) => ({ id: g, label: g }))} />}>
          <Bars horizontal title="Share flagged by group" rows={groups.map((g) => ({ group: g.group, flagged: g.flagged }))} x="group" labelWidth={130} height={Math.max(150, groups.length * 24)} series={[{ key: 'flagged', label: 'Share flagged', color: 'var(--s2)' }]} format={(v) => pct(v, 1)} axisFormat={(v) => pct(v)} />
          <p className="mt-2 text-soft">Lowest rate is {pct(ratio)} of the highest. Groups here hold {Math.min(...groups.map((g) => g.loans))} to {Math.max(...groups.map((g) => g.loans))} loans, so gaps can be chance. A large, lasting gap means a person should look into it.</p>
        </Panel>
        <Panel flush title="When people disagreed with the model" note={`${data.overrides.length} of ${data.decisions + data.overrides.filter((o) => o.status === 'proposed' || o.status === 'escalated').length} interventions were changed, edited or dismissed.`}>
          <DataTable id="overrides" rows={data.overrides} rowKey={(o) => o.id} pageSize={10} onRow={(o) => navigate(`/app/cases/${o.case_id}`)} empty={<Empty title="No overrides yet" />} columns={[{ id: 'loan', header: 'Loan', value: (o) => o.loan_id, cell: (o) => loanName(o.loan_id) }, { id: 'model', header: 'Suggested', value: (o) => me.actions[o.recommended], cell: (o) => me.actions[o.recommended] }, { id: 'human', header: 'Person chose', value: (o) => (o.status === 'dismissed' ? 'Dismissed' : me.actions[o.action]), cell: (o) => <span className="font-medium">{o.status === 'dismissed' ? 'Dismissed' : o.action === o.recommended ? 'Same action, edited message' : me.actions[o.action]}</span> }, { id: 'who', header: 'By', value: (o) => o.decider ?? o.proposer, cell: (o) => <>{o.decider ?? o.proposer}<span className="block text-xs text-soft">{dayTime(o.decided_at ?? o.proposed_at)}</span></> }]} />
        </Panel>
      </div>
      <Overlay open={asking} onClose={() => setAsking(false)} title="Pause scoring?" footer={<><Button variant="ghost" onClick={() => setAsking(false)}>Keep it running</Button><Button variant="danger" disabled={!reason.trim()} busy={pause.isPending} onClick={() => pause.mutate(true, { onSuccess: () => { setAsking(false); setReason('') } })}>Pause scoring</Button></>}>
        <div className="space-y-3"><Notice tone="warn">New files cannot be scored until someone resumes. Existing scores stay visible with a warning on every page.</Notice><Field label="Why are you pausing it?" hint="For example: floods in Nashik, or a change in lending rules.">{(id) => <Textarea id={id} rows={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />}</Field></div>
      </Overlay>
    </>
  )
}
