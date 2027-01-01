import { useQueryClient } from '@tanstack/react-query'
import clsx from 'clsx'
import { ChevronLeft, ChevronRight, Maximize, Minimize, NotebookText, RotateCcw, UploadCloud, X } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import { api, useAction, useCase, useLoan, useModel, usePortfolio, useSession } from '../lib/api'
import { useMe } from '../lib/data'
import { actionWord, dayTime, inr, num, pct } from '../lib/format'
import { BAND_COLOR, bandOf } from '../lib/risk'
import type { ImportResult, Session, Upload } from '../lib/types'
import { StageTrack } from '../pages/Case'
import { plainSummary } from '../pages/Borrower'
import { sampleFile, uploadFile } from '../pages/Import'
import { DECK_IDS } from '../pages/Queue'
import { Logo } from '../shell/Logo'
import { Architecture } from '../ui/Architecture'
import { Button, Failed, IconButton, Loading, Notice, Panel, Tabs } from '../ui/kit'
import { PaymentStory } from '../ui/Lifecycle'
import { Pipeline } from '../ui/Pipeline'
import { RankCompare } from '../ui/RankCompare'
import { Gauge, Waterfall } from '../ui/risk'
import { BusinessModel, RoiCalculator } from '../ui/Roi'
import { DecisionBox, NextStep, ProposeForm } from '../ui/Workflow'

const SCENES = [
  { name: 'The problem', say: 'This is Asha, a tailor. She owes ₹32,400 and has never missed an EMI. Watch the dots. They used to land a week before the due date. By October they land on the last day. Then a second loan, then her income falls. The overdue clock has not even started.' },
  { name: 'The loan file', say: 'The lender exports a CSV from the system they already use. We upload it. The server checks every row, scores each loan, explains it and ranks it. The times shown are real. Three bad rows were skipped, and the rest carried on.' },
  { name: 'Early detection', say: 'Each dot is a borrower with nothing overdue. To normal monitoring they all look the same. Now switch NPAlert on. These are the ones going quiet, and this is Asha.' },
  { name: 'The reasons', say: '71% is about eleven times an average loan. Read the bars from the top. Each one is a reason in plain words, and they add up to the score. Be clear: the model is real, but it learned from simulated loans.' },
  { name: 'Who to call first', say: 'By risk alone, LOAN 2760 comes first at 82%. But less money is riding on it. By rupees at stake, Asha comes first: ₹32,400 times 71% is ₹23,004. This sets the order of calls. It is not an expected loss.' },
  { name: 'A person decides', say: 'NPAlert suggests reviewing a 10-day extension and drafts the message in Hindi, Marathi or English. Edit a word, send it for approval, then approve. Nothing moves without this step.' },
  { name: 'The case', say: 'The same case now carries the reasons, the decision and a follow-up date. Every step is logged with the person, the time and the model version.' },
  { name: 'The business case', say: 'Ten thousand loans cost the lender ₹3.6 lakh a year. If early calls prevent 15% of overdue loss, that saves 2.2 times the fee in a calm year and 8.4 times in a stress year. The 15% is our assumption. A pilot will test it. If asked about the market: ₹371 crore a year across India, and our first goal is 50 lenders.' },
  { name: 'System architecture', say: 'Here is the whole system. The browser shows the screens, one Python server does the work, and one SQLite file keeps the records. Follow Asha\'s loan. The server checks who is asking, checks the row, turns the loan into 13 numbers, scores it, explains it and suggests an action. Then a person approves. On a laptop, no borrower data leaves the machine.' },
  { name: 'Under the hood', say: 'LightGBM for the score, SHAP for the reasons, and it runs on this laptop with no internet. Our AUC goal on real data is 0.75. We have not measured that yet, and we say so. The lender can pause the model at any time.' },
  { name: 'What sets us apart', say: 'Early warning already exists, and we do not pretend otherwise. We sell one thing: the call list, ranked by rupees, from a CSV. To prove it we need one NBFC to share 12 months of anonymised repayment data. Thank you.' },
]
interface DemoState { upload: Upload | null; result: ImportResult | null; imported: boolean; caseId: number | null }

const Head = ({ title, children }: { title: string; children?: ReactNode }) => <div className="mb-6 max-w-6xl"><h1 className="text-[28px] font-semibold leading-[1.1] tracking-[-0.022em] sm:text-[38px]">{title}</h1>{children && <p className="mt-2.5 max-w-4xl text-base text-soft sm:text-lg">{children}</p>}</div>

function SceneProblem() {
  const [month, setMonth] = useState(0), [path, setPath] = useState<'none' | 'call'>('none')
  useEffect(() => { if (month >= 11) return; const t = setTimeout(() => setMonth(month + 1), month >= 8 ? 800 : 260); return () => clearTimeout(t) }, [month])
  return (
    <><Head title="Every EMI was paid. The loan was already in trouble.">Each dot is one of Asha's EMIs, placed by how early it came.</Head>
      <div className="dark rounded-xl bg-navy p-4 text-white sm:p-6"><div className="thin-scroll relative overflow-x-auto"><div className="mx-auto min-w-[640px]" style={{ maxWidth: 'max(640px, min(1180px, (100dvh - 400px) * 3))' }}><PaymentStory month={month} path={path} /></div></div>
        <div className="mt-3 flex min-h-9 flex-wrap items-center gap-3">{month < 11 ? <p className="text-[#b9c5d8]">Nothing overdue. No alert from the lender's system.</p> : <><p className="mr-2 text-[#f6cf7c]">Three warnings, still nothing overdue. What happens next?</p><button type="button" onClick={() => { setPath('none'); setMonth(15) }} className="h-9 rounded-md bg-white/10 px-4 font-medium hover:bg-white/18">Nobody calls</button><button type="button" onClick={() => { setPath('call'); setMonth(15) }} className="h-9 rounded-md bg-[#1fb8b3] px-4 font-medium text-navy hover:bg-[#4fd0cb]">An officer calls early</button></>}</div></div>
      <p className="mt-3 text-xs text-soft">Asha is fictional. Both endings are illustrations.</p></>
  )
}

function SceneImport({ s, set }: { s: DemoState; set: (p: Partial<DemoState>) => void }) {
  const run = useAction(async () => {
    const u = await uploadFile(await sampleFile())
    set({ upload: u })
    const r = await api<ImportResult>(`/imports/${u.id}/process`, { method: 'POST', body: { mapping: u.mapping } })
    set({ result: r })
    return r
  })
  return (
    <><Head title="One CSV in. A ranked call list out.">The December export from the Dharavi branch. The lender's own software stays as it is.</Head>
      <Panel className="text-[15px]">{!s.upload ? <div className="flex flex-col items-center py-12 text-center"><UploadCloud className="mb-3 size-9 text-teal" strokeWidth={1.4} aria-hidden /><p className="text-lg font-semibold">sample_dharavi_december.csv</p><p className="mt-1 text-soft">120 rows, with three mistakes left in on purpose</p><Button size="lg" variant="primary" className="mt-5" busy={run.isPending} onClick={() => run.mutate()}>Upload and process</Button></div>
        : <div className="py-4"><Pipeline big result={s.result} filename={s.upload.filename} rows={s.upload.rows} pace={s.imported ? 1 : 550} onDone={() => set({ imported: true })} /></div>}</Panel>
      <AnimatePresence>{s.imported && s.result && <motion.dl initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="num mt-6 grid grid-cols-2 gap-6 lg:grid-cols-4">{[[num(s.result.report.ok), 'loans scored'], [num(s.result.report.bad), 'bad rows skipped and listed'], [num(s.result.flagged), 'paid up, but at emerging risk'], [`${Math.round(s.result.stages.reduce((a, x) => a + x.ms, 0))} ms`, 'of real processing time']].map(([v, l]) => <div key={l}><dd className="text-4xl font-semibold tracking-[-0.03em]">{v}</dd><dt className="mt-1 text-base text-soft">{l}</dt></div>)}</motion.dl>}</AnimatePresence></>
  )
}

function SceneDetect() {
  const me = useMe()
  const { data: loans = [] } = usePortfolio()
  const [on, setOn] = useState(false)
  const good = useMemo(() => loans.filter((l) => l.dpd === 0 && l.p != null), [loans])
  const flagged = good.filter((l) => bandOf(l.p, me.settings) !== 'healthy').length
  useEffect(() => { const t = setTimeout(() => setOn(true), 2200); return () => clearTimeout(t) }, [])
  const COLS = 56, gap = 18, rows = Math.ceil(good.length / COLS), asha = good.findIndex((l) => l.id === '4217')
  // Put Asha in the middle of the field so her label always has room.
  const slot = (i: number) => { const mid = Math.floor(rows / 2) * COLS + Math.floor(COLS * 0.42); return i === asha ? mid : i === mid ? asha : i }
  const at = (i: number) => { const k = slot(i); return [10 + (k % COLS) * gap, 10 + Math.floor(k / COLS) * gap] as const }
  const [ax, ay] = asha >= 0 ? at(asha) : [0, 0]
  return (
    <><div className="flex flex-wrap items-start justify-between gap-4"><Head title={on ? `${num(flagged)} of them are going quiet.` : `${num(good.length)} borrowers. Nothing overdue.`}>{on ? 'Asha is one. Her next EMI is not due yet, so there is still time to help.' : 'Overdue-based monitoring sees no difference between them.'}</Head><Tabs label="View" value={on ? 'on' : 'off'} onChange={(v) => setOn(v === 'on')} items={[{ id: 'off', label: 'Overdue-based' }, { id: 'on', label: 'NPAlert' }]} /></div>
      <svg viewBox={`0 0 ${COLS * gap + 4} ${rows * gap + 4}`} className="max-h-[max(320px,calc(100dvh-310px))] w-full" role="img" aria-label={on ? `${flagged} of ${good.length} performing loans flagged, including Asha` : `${good.length} performing loans, none flagged`}>
        {good.map((l, i) => { const [x, y] = at(i), b = bandOf(l.p, me.settings), hot = on && b !== 'healthy'; return <circle key={l.id} cx={x} cy={y} r={hot ? 6 : 4} fill={hot ? BAND_COLOR[b] : 'var(--line-strong)'} style={{ transition: `r 500ms ${(i % 40) * 18}ms, fill 500ms ${(i % 40) * 18}ms` }} /> })}
        {on && asha >= 0 && <motion.g initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.1 }}><circle cx={ax} cy={ay} r="13" fill="none" stroke="var(--ink)" strokeWidth="2.5" /><rect x={ax + 20} y={ay - 25} width="292" height="50" rx="7" fill="var(--ink)" /><text x={ax + 34} y={ay - 4} fill="var(--surface)" fontSize="17" fontWeight="650">Asha, LOAN 4217</text><text x={ax + 34} y={ay + 15} fill="var(--surface)" fontSize="13.5">{pct(good[asha].p)} risk, {inr(good[asha].owed)} owed, 0 days overdue</text></motion.g>}
      </svg>
      <p className="mt-3 text-sm text-soft">One dot per borrower. {on ? 'Amber, orange and red mark emerging, high and critical risk.' : ''}</p></>
  )
}

function SceneWhy() {
  const me = useMe()
  const { data: d, error } = useLoan('4217')
  if (error) return <Failed error={error} />
  if (!d) return <Loading rows={1} />
  const now = d.history.at(-1)!
  return (
    <><Head title="Why was Asha flagged?">{plainSummary(d)}</Head>
      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,2.3fr)]"><Panel><div className="flex justify-center"><Gauge p={now.p!} lo={now.lo!} hi={now.hi!} band={bandOf(now.p, me.settings)} settings={me.settings} /></div><p className="mt-3 text-center text-soft">Likely range {pct(now.lo)} to {pct(now.hi)}. Five models trained on different samples gave these.</p></Panel><Panel className="text-sm"><Waterfall base={d.base} p={now.p!} reasons={d.reasons} dense /><p className="mt-3 text-xs text-soft">Percentage points from SHAP. The model is trained, but on simulated loans.</p></Panel></div></>
  )
}

function SceneRank() {
  const me = useMe()
  const { data: loans = [] } = usePortfolio()
  const [by, setBy] = useState<'risk' | 'stake'>('risk')
  useEffect(() => { const t = setTimeout(() => setBy('stake'), 3200); return () => clearTimeout(t) }, [])
  return (
    <><div className="flex flex-wrap items-start justify-between gap-4"><Head title={by === 'risk' ? 'Ranked by risk, LOAN 2760 gets the first call.' : 'Ranked by rupees, Asha gets the first call.'}>{by === 'risk' ? '82% looks worst. But only ₹24,500 is owed.' : '₹32,400 × 71% = ₹23,004. That is ₹2,914 more at stake than LOAN 2760.'}</Head><Tabs label="Rank by" value={by} onChange={(v) => setBy(v as 'risk')} items={[{ id: 'risk', label: 'Risk' }, { id: 'stake', label: 'Rupees at stake' }]} /></div>
      <RankCompare big loans={loans.filter((l) => DECK_IDS.includes(l.id))} by={by} settings={me.settings} actions={me.actions} /><p className="mt-4 text-soft">Rupees at stake sets the order of calls. It is not an expected loss or a promise of recovery.</p></>
  )
}

function useAshaCase(s: DemoState, set: (p: Partial<DemoState>) => void) {
  const { data: loan } = useLoan('4217')
  const open = loan?.cases.find((c) => c.stage !== 'closed') ?? loan?.cases[0]
  const id = s.caseId ?? open?.id ?? null
  const q = useCase(id ?? undefined)
  const create = useAction(() => api<{ id: number }>('/cases', { method: 'POST', body: { loan_id: '4217' } }))
  return { c: q.data, start: () => create.mutate(undefined, { onSuccess: (r) => set({ caseId: r.id }) }), busy: create.isPending, loaded: !!loan && (!id || !!q.data) }
}

function SceneDecide({ s, set, next }: { s: DemoState; set: (p: Partial<DemoState>) => void; next: () => void }) {
  const { c, start, busy, loaded } = useAshaCase(s, set)
  const waiting = c?.interventions.find((i) => i.status === 'proposed' || i.status === 'escalated'), decided = c?.interventions.find((i) => i.status === 'approved')
  if (!loaded) return <Loading rows={1} />
  return (
    <><Head title="NPAlert suggests. A person decides.">{!c ? 'Open a case, and the suggested action and message are ready to edit.' : waiting ? 'This is the gate. Until someone approves, nothing happens.' : decided ? 'Approved, logged and ready for follow-up.' : 'Change the action, the language or any word of the message.'}</Head>
      <div className="max-w-3xl text-[15px]">{!c ? <Panel><div className="flex flex-wrap items-center justify-between gap-4"><p>LOAN 4217. Suggested: <b className="font-semibold">Review a 10-day due-date extension</b></p><Button size="lg" variant="primary" busy={busy} onClick={start}>Open Asha's case</Button></div></Panel>
        : waiting ? <DecisionBox iv={waiting} /> : decided ? <div className="space-y-4"><DecisionBox iv={decided} /><Button size="lg" variant="primary" onClick={next}>See the case</Button></div> : <Panel><ProposeForm loanId="4217" caseId={c.id} /></Panel>}</div>
      <p className="mt-4 text-soft">NPAlert never rejects a loan, changes terms or messages a borrower by itself. Sending is simulated here.</p></>
  )
}

function SceneCase({ s, set, back }: { s: DemoState; set: (p: Partial<DemoState>) => void; back: () => void }) {
  const me = useMe()
  const { c, loaded } = useAshaCase(s, set)
  if (!loaded) return <Loading rows={1} />
  if (!c || ['alert_detected', 'under_review', 'intervention_proposed'].includes(c.stage)) return <><Head title="One case, from alert to outcome.">Asha's action has not been approved yet.</Head><Button size="lg" variant="primary" onClick={back}>Go back and approve it</Button></>
  return (
    <><Head title="One case, from alert to outcome.">Case {c.id} now holds the reasons, the decision and what happens next.</Head>
      <Panel><StageTrack stage={c.stage} stages={me.stages} /></Panel>
      <div className="mt-4 grid grid-cols-1 gap-4 text-sm lg:grid-cols-2"><Panel title="Next step"><NextStep c={c} /></Panel><Panel title="Logged by the server"><ol className="space-y-2.5">{c.activity.slice(0, 7).map((a, i) => <li key={i} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4"><span><b className="font-medium">{actionWord(a.action)}</b> <span className="text-soft">by {a.actor}</span><span className="block text-soft">{a.detail}</span></span><span className="num text-xs text-soft">{dayTime(a.at)}</span></li>)}</ol></Panel></div></>
  )
}

const SceneMoney = () => <><Head title="₹3 per loan, per month.">For 10,000 loans the fee is ₹3.6 lakh a year. It pays for itself by preventing 6.9% of overdue loss in a calm year.</Head><Panel><RoiCalculator big /></Panel><div className="mt-7 text-sm"><BusinessModel /></div></>

const SceneArchitecture = () => <><Head title="One server, one database, no paid service.">Follow Asha's loan through eight steps. Select any box to hear more about it.</Head><Architecture /></>

function SceneTech() {
  const { data } = useModel()
  const m = data?.card.metrics
  const Row = ({ a, b }: { a: string; b: string }) => <div className="flex justify-between gap-6 border-b border-line py-2.5 last:border-0"><dt className="text-soft">{a}</dt><dd className="num text-right font-semibold">{b}</dd></div>
  return (
    <><Head title="A real model, and honest about what it has not proved.">Everything runs on this laptop, with no internet and no paid service.</Head>
      <ol className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">{[['Loan file', 'CSV'], ['Checks', 'pandas'], ['Risk model', 'LightGBM'], ['Reasons', 'SHAP'], ['Call ranker', '₹ × risk'], ['Dashboard', 'React']].map(([a, b]) => <li key={a} className="rounded-lg bg-navy px-4 py-4 text-white dark:bg-navy-2"><p className="text-base font-semibold">{a}</p><p className="text-[#a9b7cd]">{b}</p></li>)}</ol>
      <div className="mt-5 grid grid-cols-1 gap-5 text-[15px] lg:grid-cols-3">
        <Panel title="Goal on real data"><dl><Row a="AUC" b="0.75 or better" /><Row a="A top public entry" b="0.803" /><Row a="Status" b="Not measured yet" /></dl><p className="mt-3 text-soft">Next: train on 307,511 loan applications and 13.6 million instalment records from Home Credit.</p></Panel>
        <Panel title="Measured on simulated loans"><dl><Row a="AUC, nothing overdue" b={m ? m.auc_performing.toFixed(2) : ''} /><Row a="Caught in riskiest 10%" b={m ? pct(m.recall_top10_performing) : ''} /><Row a="Median warning" b={m ? `${m.median_days_to_npa} days` : ''} /></dl><p className="mt-3 text-soft">Shows the pipeline works. Not evidence about real borrowers.</p></Panel>
        <Panel title="Kept in check"><ul className="space-y-2.5"><li>No name, gender, age, religion or address in the inputs</li><li>Drift checked against the training data</li><li>Flag rates compared across groups</li><li>Every override recorded</li><li>Scoring can be paused, with a reason</li></ul></Panel>
      </div></>
  )
}

const SceneEnd = ({ exit }: { exit: () => void }) => (
  <div className="dark -m-5 rounded-xl bg-navy p-6 text-white sm:-m-8 sm:p-10">
    <h1 className="max-w-4xl text-[30px] font-semibold leading-[1.08] tracking-[-0.025em] sm:text-[46px]">The goal: LOAN 4217 never reaches day 90.</h1>
    <div className="mt-8 grid grid-cols-1 gap-x-10 gap-y-8 text-[15px] lg:grid-cols-3">
      <div><h2 className="text-lg font-semibold text-[#4fd0cb]">What sets us apart</h2><ul className="mt-3 space-y-3"><li><b className="font-semibold">Ranks by rupees, not by risk.</b> 71% of ₹32,400 comes before 82% of ₹24,500.</li><li><b className="font-semibold">Gives a reason for every alert,</b> in words an officer can use.</li><li><b className="font-semibold">Sits beside existing software.</b> It starts from a CSV export.</li></ul><p className="mt-4 text-[#a9b7cd]">Early warning already exists. Roopya builds it into a full loan system, Fintellix aims at banks, and Crediwatch tracks over 200 signals. NPAlert is just the call list.</p></div>
      <div><h2 className="text-lg font-semibold text-[#f6cf7c]">What we cannot promise yet</h2><ul className="mt-3 space-y-3"><li>Our training data is simulated, and the public data is not Indian.</li><li>Sales and call history are simulated.</li><li>A model can be wrong or unfair, so a person approves every step.</li><li>Floods or policy changes can break predictions, so scoring can be paused.</li></ul></div>
      <div><h2 className="text-lg font-semibold">What comes next</h2><dl className="mt-3 space-y-3">{[['Months 1 to 3', 'Silent pilot. We compare scores with what happened.'], ['Months 4 to 6', 'Live pilot. Officers act on alerts.'], ['Month 7 onwards', 'Paid product. First goal: 50 lenders.']].map(([a, b]) => <div key={a}><dt className="text-[#a9b7cd]">{a}</dt><dd>{b}</dd></div>)}</dl><p className="mt-4 font-semibold">We need one NBFC to share 12 months of anonymised repayment data.</p></div>
    </div>
    <div className="mt-9 flex flex-wrap items-center justify-between gap-4 border-t border-white/15 pt-6"><p className="text-lg">Predict Earlier. Act Smarter. Prevent NPAs.</p><button type="button" onClick={exit} className="h-11 rounded-md bg-[#1fb8b3] px-5 text-[15px] font-medium text-navy hover:bg-[#4fd0cb]">Explore the workspace</button></div>
  </div>
)

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
const START: DemoState = { upload: null, result: null, imported: false, caseId: null }

function Stage() {
  const navigate = useNavigate()
  const client = useQueryClient()
  const [at, setAt] = useState(0), [notes, setNotes] = useState(false), [full, setFull] = useState(false), [seconds, setSeconds] = useState(0), [state, setState] = useState(START), [run, setRun] = useState(0), [scale, setScale] = useState(1)
  const set = useCallback((p: Partial<DemoState>) => setState((s) => ({ ...s, ...p })), [])
  const go = useCallback((n: number) => { setAt(Math.max(0, Math.min(SCENES.length - 1, n))); document.getElementById('stage')?.scrollTo(0, 0) }, [])
  const exit = useCallback(() => { if (document.fullscreenElement) void document.exitFullscreen(); navigate('/app/command') }, [navigate])
  const toggleFull = useCallback(() => { const p = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.(); p?.catch(() => toast.error('This browser blocked full screen. Use its own full-screen shortcut.')) }, [])
  const restart = useAction(async () => { await api('/demo/reset', { method: 'POST' }); setState(START); setSeconds(0); setRun((r) => r + 1); go(0) }, 'Demo data restored')

  // Scenes are laid out for 1366 x 768 and enlarged on bigger screens, so they read from the back of a room.
  useEffect(() => { const fit = () => setScale(Math.max(1, Math.min(1.7, window.innerWidth / 1366, window.innerHeight / 768))); fit(); window.addEventListener('resize', fit); return () => window.removeEventListener('resize', fit) }, [])
  useEffect(() => { const t = setInterval(() => setSeconds((s) => s + 1), 1000); return () => clearInterval(t) }, [])
  useEffect(() => { const f = () => setFull(!!document.fullscreenElement); document.addEventListener('fullscreenchange', f); return () => document.removeEventListener('fullscreenchange', f) }, [])
  useEffect(() => { document.title = `${SCENES[at].name} | NPAlert demo` }, [at])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      // Typing in a form, or moving a slider or tab, must not change the scene.
      if (e.metaKey || e.ctrlKey || e.altKey || el.closest('input,textarea,select,[role="slider"],[role="radio"]')) return
      if (e.key === 'ArrowRight' || e.key === 'PageDown') go(at + 1)
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') go(at - 1)
      else if (e.key.toLowerCase() === 'n') setNotes((v) => !v)
      else if (e.key.toLowerCase() === 'f') toggleFull()
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [at, go, toggleFull])
  useEffect(() => { void client.prefetchQuery({ queryKey: ['loan', '4217'], queryFn: () => api('/loans/4217') }) }, [client])

  const scene = [<SceneProblem />, <SceneImport s={state} set={set} />, <SceneDetect />, <SceneWhy />, <SceneRank />, <SceneDecide s={state} set={set} next={() => go(6)} />, <SceneCase s={state} set={set} back={() => go(5)} />, <SceneMoney />, <SceneArchitecture />, <SceneTech />, <SceneEnd exit={exit} />][at]
  return (
    <div className="flex h-dvh flex-col bg-bg">
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-line bg-surface px-3 sm:gap-5 sm:px-6">
        <Logo className="max-sm:hidden" />
        <ol className="flex min-w-0 grow gap-1" aria-label="Scenes">{SCENES.map((s, i) => <li key={s.name} className="min-w-0 flex-1"><button type="button" onClick={() => go(i)} aria-label={`Scene ${i + 1}: ${s.name}`} aria-current={i === at ? 'step' : undefined} title={s.name} className="group block w-full py-2"><span className={clsx('block h-1.5 rounded-full transition-colors', i <= at ? 'bg-teal' : 'bg-line-strong group-hover:bg-faint')} /><span className={clsx('mt-1 block truncate text-left text-xs max-xl:hidden', i === at ? 'font-semibold' : 'text-soft')}>{s.name}</span></button></li>)}</ol>
        <span className={clsx('num shrink-0 text-sm', seconds > 180 ? 'text-high-ink' : 'text-soft')} title="Time since the demo started. Aim for 3:00.">{clock(seconds)}</span>
        <div className="flex shrink-0 items-center"><IconButton label="Presenter notes (N)" aria-pressed={notes} className={clsx(notes && 'bg-sunken text-ink')} onClick={() => setNotes(!notes)}><NotebookText className="size-4" /></IconButton><IconButton label="Restart and restore the demo data" disabled={restart.isPending} onClick={() => restart.mutate()}><RotateCcw className="size-4" /></IconButton><IconButton label={full ? 'Leave full screen (F)' : 'Full screen (F)'} onClick={toggleFull}>{full ? <Minimize className="size-4" /> : <Maximize className="size-4" />}</IconButton><IconButton label="Exit to the workspace" onClick={exit}><X className="size-4" /></IconButton></div>
      </header>
      <main id="stage" tabIndex={-1} className="thin-scroll min-h-0 grow overflow-y-auto outline-none"><motion.div key={`${run}-${at}`} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }} style={{ zoom: scale }} className="mx-auto max-w-[1320px] p-5 sm:p-8">{scene}</motion.div></main>
      {notes && <aside aria-label="Presenter notes" className="shrink-0 border-t border-line bg-emerging-wash px-5 py-3 text-[15px] leading-relaxed sm:px-8"><b className="font-semibold">Say:</b> {SCENES[at].say}</aside>}
      <footer className="flex h-14 shrink-0 items-center justify-between border-t border-line bg-surface px-3 sm:px-6"><Button disabled={at === 0} onClick={() => go(at - 1)}><ChevronLeft className="size-4" />Back</Button><p className="num text-soft max-sm:text-xs">{at + 1} of {SCENES.length}. <span className="max-md:hidden">Use the arrow keys. N for notes, F for full screen. Synthetic data.</span></p><Button variant="primary" disabled={at === SCENES.length - 1} onClick={() => go(at + 1)}>Next<ChevronRight className="size-4" /></Button></footer>
    </div>
  )
}

/** The demo imports, approves and resets, so it runs as the Chief Risk Officer. */
export default function Demo() {
  const session = useSession()
  const client = useQueryClient()
  const [error, setError] = useState<Error | null>(null)
  const ready = session.data?.user.role === 'cro' && session.data.org.id === 1
  useEffect(() => {
    if (session.isPending || ready || error) return
    void (async () => {
      try {
        await api('/auth/demo', { method: 'POST', body: { role: 'cro' } })
        const s = await api<Session>('/session')
        client.clear()
        client.setQueryData(['session'], s)
        await session.refetch()
      } catch (e) { setError(e as Error) }
    })()
  }, [session, ready, error, client])
  if (error) return <div className="p-6"><Failed error={error} retry={() => setError(null)} /></div>
  if (!ready) return <div className="grid h-dvh place-items-center text-soft" role="status">Preparing the demo</div>
  return session.data!.settings.scoring_paused ? <div className="mx-auto max-w-lg p-10"><Notice tone="warn">Scoring is paused, so the demo cannot process a file. Resume it on the Model Monitoring page, then come back.</Notice></div> : <Stage />
}
