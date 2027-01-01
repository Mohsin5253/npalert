import { useQuery } from '@tanstack/react-query'
import clsx from 'clsx'
import { Check, Pause, Play, RotateCcw } from 'lucide-react'
import { useReducedMotion } from 'motion/react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { api } from '../lib/api'
import { inr, LANGS, pct } from '../lib/format'
import type { ActionKey, Lang, Loan, Reason, Settings } from '../lib/types'
import { Logo } from '../shell/Logo'
import { LifecycleExplorer, PaymentStory } from '../ui/Lifecycle'
import { Slider, Tabs } from '../ui/kit'
import { RankCompare } from '../ui/RankCompare'
import { PayStrip, Waterfall } from '../ui/risk'
import { BusinessModel, RoiCalculator } from '../ui/Roi'

interface Showcase { loans: { id: string; name: string; job: string; p: number; owed: number; stake: number; action: ActionKey; reasons: Reason[]; drafts: Record<Lang, string> }[]; base: number; actions: Record<ActionKey, string> }
const SETTINGS = { bands: { emerging: 20, high: 40, critical: 70 } } as Settings
const LINK = 'inline-flex h-11 items-center justify-center whitespace-nowrap rounded-md px-5 text-[15px] font-medium transition-colors'
/** Loan value 31 to 180 days overdue, microfinance, India. CRIF High Mark, MicroLend, Aug 2026 (pitch deck, slide 2). */
const OVERDUE = [['Mar 23', 2.2], ['Jun 23', 2], ['Sep 23', 2.1], ['Dec 23', 2], ['Mar 24', 2.1], ['Jun 24', 2.7], ['Sep 24', 4.3], ['Dec 24', 6.4], ['Mar 25', 6.2], ['Jun 25', 5.5], ['Sep 25', 4.6], ['Dec 25', 3.4], ['Mar 26', 2], ['Jun 26', 1.6]].map(([q, v]) => ({ q, v }))

const Section = ({ id, title, lead, children, tone, wide }: { id?: string; title: string; lead?: ReactNode; children: ReactNode; tone?: 'white' | 'navy'; wide?: boolean }) => (
  <section id={id} className={clsx('scroll-mt-14 py-16 sm:py-24', tone === 'white' ? 'bg-surface' : tone === 'navy' ? 'bg-navy text-white' : '')}>
    <div className="mx-auto max-w-[1240px] px-5 sm:px-8"><div className={clsx('mb-9', wide ? 'max-w-4xl' : 'max-w-2xl')}><h2 className="text-[28px] font-semibold leading-[1.12] tracking-[-0.022em] sm:text-[40px]">{title}</h2>{lead && <p className={clsx('mt-3 text-base sm:text-lg', tone === 'navy' ? 'text-[#a9b7cd]' : 'text-soft')}>{lead}</p>}</div>{children}</div>
  </section>
)

function Hero() {
  const still = useReducedMotion()
  const [month, setMonth] = useState(still ? 11 : 0), [path, setPath] = useState<'none' | 'call'>('call'), [playing, setPlaying] = useState(!still)
  useEffect(() => {
    if (!playing) return
    const t = setInterval(() => setMonth((m) => { if (m >= 15) { setPlaying(false); return m } return m + 1 }), month >= 8 ? 620 : 300)
    return () => clearInterval(t)
  }, [playing, month])
  const choose = (p: 'none' | 'call') => { setPath(p); setMonth(still ? 15 : 11); setPlaying(!still) }
  return (
    <section className="bg-navy text-white">
      <div className="mx-auto max-w-[1240px] px-5 pb-10 pt-12 sm:px-8 sm:pt-16">
        <div className="grid grid-cols-1 items-end gap-x-12 gap-y-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
          <h1 className="text-[40px] font-semibold leading-[1.02] tracking-[-0.035em] sm:text-[64px]">See the Risk Before It Becomes an NPA.</h1>
          <div><p className="text-base leading-relaxed text-[#b9c5d8] sm:text-[17px]">AI-powered credit-risk intelligence that helps NBFCs identify emerging financial distress, understand borrower risk and take timely, informed action.</p>
            <div className="mt-5 flex flex-wrap gap-3"><Link to="/demo" className={clsx(LINK, 'bg-[#1fb8b3] text-navy hover:bg-[#4fd0cb]')}>Launch Interactive Demo</Link><Link to="/login" className={clsx(LINK, 'border border-white/30 hover:bg-white/10')}>Explore Platform</Link></div></div>
        </div>
        <div className="dark mt-8 text-white">
          <p className="max-w-3xl text-[15px] text-[#b9c5d8]"><b className="font-semibold text-white">Asha's loan, one dot per EMI.</b> She never misses a payment in 2026. But the dots sink towards the due date, and that is the warning.</p>
          <div className="thin-scroll mt-2 overflow-x-auto"><div className="min-w-[640px]"><PaymentStory month={month} path={path} /></div></div>
          <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-3">
            <button type="button" onClick={() => { if (month >= 15) setMonth(0); setPlaying(!playing) }} className="inline-flex h-9 w-24 items-center gap-2 rounded-md bg-white/10 px-3 font-medium hover:bg-white/16">{playing ? <><Pause className="size-3.5 fill-current" />Pause</> : month >= 15 ? <><RotateCcw className="size-3.5" />Replay</> : <><Play className="size-3.5 fill-current" />Play</>}</button>
            <div className="w-56 grow sm:max-w-sm"><Slider dark label="Month" value={month} min={0} max={15} step={1} onChange={(v) => { setPlaying(false); setMonth(v) }} /></div>
            <div className="flex items-center gap-2"><span className="text-[#a9b7cd]">In January</span><div className="flex rounded-md bg-white/8 p-0.5">{([['call', 'An officer calls early'], ['none', 'Nobody calls']] as const).map(([id, label]) => <button key={id} type="button" aria-pressed={path === id} onClick={() => choose(id)} className={clsx('h-8 rounded px-3 text-xs font-medium transition-colors', path === id ? 'bg-white text-navy' : 'text-[#b9c5d8] hover:text-white')}>{label}</button>)}</div></div>
          </div>
          <p className="mt-4 text-xs text-[#8495b2]">Asha is a fictional borrower. Both endings are illustrations, not predictions.</p>
        </div>
      </div>
    </section>
  )
}

function Problem() {
  return (
    <div className="grid grid-cols-1 gap-x-14 gap-y-8 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <figure><p className="mb-3 font-medium">Share of microloan value 31 to 180 days overdue, India</p>
        <ResponsiveContainer width="100%" height={300}><AreaChart data={OVERDUE} margin={{ left: 0, right: 12, top: 8, bottom: 0 }}><CartesianGrid vertical={false} stroke="var(--grid)" /><XAxis dataKey="q" tick={{ fill: 'var(--soft)' }} tickLine={false} axisLine={false} tickMargin={8} interval="preserveStartEnd" /><YAxis tick={{ fill: 'var(--soft)' }} tickLine={false} axisLine={false} width={36} tickFormatter={(v) => `${v}%`} /><Tooltip formatter={(v) => [`${v}%`, 'Overdue']} contentStyle={{ borderRadius: 6, border: '1px solid var(--line)', background: 'var(--surface)', fontSize: 12 }} /><Area type="monotone" dataKey="v" stroke="var(--high)" strokeWidth={2.5} fill="var(--high)" fillOpacity={0.14} /></AreaChart></ResponsiveContainer>
        <figcaption className="mt-2 text-xs text-soft">Source: CRIF High Mark, MicroLend, August 2026. Covers all microfinance lenders.</figcaption></figure>
      <div className="space-y-5 self-center text-base leading-relaxed"><p>Between March and December 2024, overdue loans went from <b className="num font-semibold">2.1%</b> to <b className="num font-semibold">6.4%</b>. They have since fallen to 1.6%, so this is the calm time to fit an alarm.</p><p>The overdue clock starts only after a missed payment. By then the borrower has less to pay with, and the officer has fewer options.</p><p className="text-soft">In RBI's survey, 27% of NBFCs used AI. And 92.8% of NBFCs are small, so most cannot build this themselves.</p><p className="text-xs text-soft">RBI FREE-AI Committee Report, 2025. RBI Trend and Progress of Banking, 2024-25.</p></div>
    </div>
  )
}

const VERSUS = [['First alert', 'After an EMI is missed', 'While every EMI is still paid'], ['What it looks at', 'Days overdue', 'Payment timing, other loans, sales and call response'], ['What the officer gets', 'A list of late loans', 'A call list with reasons and a suggested action'], ['Who comes first', 'The latest, or the riskiest', 'The most rupees at stake'], ['Who decides', 'Recovery team, after the fact', 'An officer proposes and a manager approves']]
const FAMILIES: { name: string; text: string; strip?: (number | null)[]; bars?: number[]; color: string }[] = [
  { name: 'Repayment', text: 'EMIs that used to come a week early now come on the last day.', strip: [-7, -6, -7, -5, -4, -3, 0, 0, 0], color: 'var(--s1)' }, { name: 'Borrower', text: 'A second loan appears, and EMIs eat more of the income.', bars: [27, 27, 27, 27, 28, 28, 42, 54, 54], color: 'var(--s2)' },
  { name: 'Transaction', text: 'Business income drops by a fifth in three months.', bars: [55, 54, 56, 55, 55, 54, 45, 44, 43], color: 'var(--s3)' }, { name: 'Behaviour', text: 'Calls that were always answered start to ring out.', bars: [54, 52, 55, 51, 48, 45, 39, 30, 26], color: 'var(--s4)' },
]
const FLOW = [['Loan file', 'CSV from your loan system'], ['Checks', 'Duplicates, gaps, impossible values'], ['Inputs', '13 numbers per loan'], ['Risk', 'Chance of passing 90 days overdue'], ['Reasons', 'What raised or lowered it'], ['Ranking', 'Owed × chance of NPA'], ['Call list', 'Who, why and what to offer']]
const ROADMAP = [['21 January 2027', 'Finale build', 'Working CSV to call list. This is it.'], ['Months 1 to 3', 'Silent pilot', 'Scores only. We compare them with what really happened.'], ['Months 4 to 6', 'Live pilot', 'Officers act on alerts, and outcomes are recorded.'], ['Month 7 onwards', 'Paid product', '₹3 per loan, per month. First goal: 50 lenders.']]

export default function Landing() {
  const { data } = useQuery({ queryKey: ['showcase'], queryFn: () => api<Showcase>('/showcase') })
  const [by, setBy] = useState<'risk' | 'stake'>('risk'), [lang, setLang] = useState<Lang>('en'), [approved, setApproved] = useState(false)
  const rank = useRef<HTMLDivElement>(null)
  const asha = data?.loans[0]
  // Show the re-ranking once, when it scrolls into view. After that the visitor controls it.
  useEffect(() => {
    if (!rank.current) return
    const seen = new IntersectionObserver(([e]) => { if (e.isIntersecting) { seen.disconnect(); setTimeout(() => setBy('stake'), 900) } }, { threshold: 0.6 })
    seen.observe(rank.current)
    return () => seen.disconnect()
  }, [data])
  return (
    <div className="bg-bg text-[15px]">
      <header className="sticky top-0 z-40 bg-navy text-white"><div className="mx-auto flex h-14 max-w-[1240px] items-center justify-between gap-4 px-5 sm:px-8"><Link to="/"><Logo /></Link><nav aria-label="Page" className="hidden gap-7 text-[#b9c5d8] md:flex">{[['#signals', 'How it works'], ['#ranking', 'Ranking'], ['#cost', 'Cost and savings'], ['#roadmap', 'Roadmap']].map(([h, t]) => <a key={h} href={h} className="hover:text-white">{t}</a>)}</nav><Link to="/login" className="inline-flex h-9 items-center rounded-md bg-white px-4 font-medium text-navy hover:bg-[#dfe6f0]">Sign in</Link></div></header>
      <main>
        <Hero />
        <Section tone="white" title="Overdue microloans tripled in nine months" lead="Lenders saw it only once payments had already stopped."><Problem /></Section>
        <Section title="Same borrower, two ways of watching" lead="Overdue-based monitoring waits for a missed EMI. NPAlert reads what comes before it.">
          <div className="thin-scroll relative overflow-x-auto"><table className="w-full min-w-[620px] text-left"><thead><tr className="border-b-2 border-ink"><th scope="col" className="w-[22%] py-3 font-normal text-soft"><span className="sr-only">Question</span></th><th scope="col" className="w-[36%] py-3 pr-6 text-lg font-semibold">Traditional monitoring</th><th scope="col" className="py-3 text-lg font-semibold text-teal-ink">NPAlert</th></tr></thead><tbody>{VERSUS.map(([q, a, b]) => <tr key={q} className="border-b border-line-strong"><th scope="row" className="py-4 pr-4 font-normal text-soft">{q}</th><td className="py-4 pr-6">{a}</td><td className="py-4 font-medium">{b}</td></tr>)}</tbody></table></div>
        </Section>
        <Section tone="navy" title="NPAlert works on the left side of this line" lead="Select a stage to see what each approach does there."><LifecycleExplorer dark /></Section>
        <Section id="signals" tone="white" title="Four kinds of quiet" lead="No single sign means much. Together they come weeks before a missed EMI.">
          <div className="grid grid-cols-1 gap-x-12 gap-y-10 sm:grid-cols-2">{FAMILIES.map((f) => <div key={f.name} className="grid grid-cols-[140px_1fr] items-center gap-5 border-t border-line-strong pt-5"><div aria-hidden className="h-16">{f.strip ? <PayStrip values={f.strip} width={140} height={64} /> : <div className="flex h-full items-end gap-1.5">{f.bars!.map((b, i) => <span key={i} className="flex-1 rounded-t-sm" style={{ height: `${b}px`, background: f.color, opacity: i > 5 ? 1 : 0.4 }} />)}</div>}</div><div><h3 className="text-lg font-semibold">{f.name}</h3><p className="text-soft">{f.text}</p></div></div>)}</div>
          <p className="mt-8 text-xs text-soft">Illustrations of a fictional borrower. Sales and call history are simulated in this prototype.</p>
        </Section>
        <Section title="Every score comes with its reasons" lead="An officer should be able to read them out to a colleague. So should you.">
          {asha ? <div className="grid grid-cols-1 items-start gap-x-14 gap-y-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]"><div><p className="num text-[72px] font-semibold leading-none tracking-[-0.04em]">{pct(asha.p)}</p><p className="mt-1 text-soft">chance that Asha's loan passes 90 days overdue within nine months</p><p className="mt-6 text-lg leading-relaxed">{asha.reasons.filter((r) => r.points > 0).slice(0, 3).map((r) => r.text).join(' ')}</p><p className="mt-5 text-soft">The reasons are SHAP values from our trained LightGBM model. The model learned from simulated loans, so this shows how it explains, not how accurate it would be on real ones.</p></div><div className="rounded-lg border border-line bg-surface p-5 text-[13px]"><Waterfall base={data!.base} p={asha.p} reasons={asha.reasons} dense /></div></div> : <div className="skeleton h-80 rounded-lg" />}
        </Section>
        <Section id="ranking" tone="white" title="Rank by rupees, not by risk" lead="82% risk sounds worse than 71%. But less money is riding on it.">
          <div ref={rank} className="grid grid-cols-1 gap-x-14 gap-y-8 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]"><div>{data ? <RankCompare loans={data.loans as unknown as Loan[]} by={by} settings={SETTINGS} actions={data.actions} /> : <div className="skeleton h-72 rounded-lg" />}</div>
            <div><Tabs label="Rank by" value={by} onChange={(v) => setBy(v as 'risk')} items={[{ id: 'risk', label: 'Rank by risk' }, { id: 'stake', label: 'Rank by rupees at stake' }]} /><p className="mt-5 text-lg leading-relaxed">{by === 'risk' ? 'By risk alone, the first call goes to LOAN 2760.' : 'By rupees at stake, the first call goes to LOAN 4217.'}</p>{asha && <p className="num mt-2 text-lg font-semibold">{inr(asha.owed)} × {pct(asha.p)} = {inr(asha.stake)}</p>}<p className="mt-4 text-soft">It sets the order of work. It is not an expected loss, and it does not promise any recovery.</p></div></div>
        </Section>
        <Section title="From a CSV to a call list in seconds" lead="Export the file you already have. Keep the software you already use.">
          <ol className="grid grid-cols-1 gap-x-3 gap-y-6 sm:grid-cols-4 xl:grid-cols-7">{FLOW.map(([a, b], i) => <li key={a}><span className="block h-1.5 rounded-full bg-teal" style={{ opacity: 0.35 + i * 0.108 }} /><p className="mt-3 font-semibold">{a}</p><p className="text-[13px] text-soft">{b}</p></li>)}</ol>
          <p className="mt-10 max-w-3xl border-t border-line-strong pt-5"><b className="font-semibold">It sits beside your systems.</b> CSV upload works today. Direct links to loan management, core banking and CRM systems are planned. NPAlert only ever reads a copy.</p>
        </Section>
        <Section tone="white" title="The model suggests. A person decides." lead="NPAlert never rejects a loan, never changes terms and never contacts a borrower by itself.">
          {asha && <div className="grid grid-cols-1 items-start gap-x-14 gap-y-8 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]"><div className="rounded-lg border border-line-strong"><div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3"><p className="font-semibold">{data!.actions[asha.action]}</p><Tabs label="Language" value={lang} onChange={(v) => setLang(v as Lang)} items={Object.entries(LANGS).map(([id, label]) => ({ id, label }))} /></div><p lang={lang} className="min-h-40 px-5 py-4 text-base leading-relaxed">{asha.drafts[lang]}</p><div className="flex min-h-15 items-center border-t border-line px-5 py-3">{approved ? <p className="flex items-center gap-2 font-medium text-ok-ink"><Check className="size-4" />Approved by you. In this prototype nothing is sent.</p> : <button type="button" onClick={() => setApproved(true)} className="inline-flex h-9 items-center rounded-md bg-[#067f7c] px-4 font-medium text-white hover:bg-[#056b69]">Approve</button>}</div></div>
            <ul className="space-y-4 text-base"><li><b className="font-semibold">The officer proposes.</b> They can change the action, the language and every word.</li><li><b className="font-semibold">A manager approves, dismisses or escalates.</b> The server refuses any other route.</li><li><b className="font-semibold">Each decision is logged</b> with the person, the time and the model version.</li></ul></div>}
        </Section>
        <Section id="cost" tone="navy" title="₹3 per loan, per month" lead="Move the sliders to test our assumptions against yours."><RoiCalculator dark big /><div className="mt-14"><BusinessModel dark /></div></Section>
        <Section title="Built to run on one laptop, offline" lead="Free, open-source parts. No paid API and no cloud account.">
          <div className="grid grid-cols-1 gap-x-14 gap-y-8 lg:grid-cols-2"><dl className="divide-y divide-line-strong border-y border-line-strong">{[['Checks', 'pandas'], ['Risk model', 'LightGBM'], ['Reasons', 'SHAP'], ['Server', 'Python and FastAPI'], ['Storage', 'SQLite now, PostgreSQL for a pilot'], ['Screens', 'React and TypeScript']].map(([a, b]) => <div key={a} className="flex justify-between gap-6 py-3"><dt className="text-soft">{a}</dt><dd className="font-medium">{b}</dd></div>)}</dl>
            <div><h3 className="text-lg font-semibold">What we cannot promise yet</h3><ul className="mt-3 space-y-3"><li>The model is trained on simulated loans. Real accuracy is unknown, and our goal is an AUC of 0.75 or better.</li><li>The public data we will train on next is not Indian. Each lender's own loans are needed to validate it.</li><li>A model can be wrong or unfair, which is why a person approves every step.</li><li>Floods or policy changes can break predictions, so a lender can pause scoring at any time.</li></ul></div></div>
        </Section>
        <Section id="roadmap" tone="white" title="What happens next"><ol className="grid grid-cols-1 gap-x-8 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">{ROADMAP.map(([when, what, text], i) => <li key={what} className="border-t-2 pt-4" style={{ borderColor: i === 0 ? 'var(--teal)' : 'var(--line-strong)' }}><p className="num text-soft">{when}</p><p className="mt-1 text-lg font-semibold">{what}</p><p className="mt-1 text-soft">{text}</p></li>)}</ol></Section>
        <Section title="Team Byte Blenders" lead="Rizvi College of Engineering, Mumbai. Built for Webathon 3.0, problem statement 44."><ul className="grid grid-cols-2 gap-x-8 gap-y-2 text-lg font-medium lg:grid-cols-4">{['Mohsin Sidhpurwala', 'Sneha Jaiswal', 'Shahid Aamir', 'Zaid WazidAli Shaikh'].map((n) => <li key={n} className="border-t border-line-strong pt-3">{n}</li>)}</ul></Section>
      </main>
      <footer className="bg-navy py-14 text-white"><div className="mx-auto flex max-w-[1240px] flex-wrap items-end justify-between gap-8 px-5 sm:px-8"><div><p className="max-w-xl text-3xl font-semibold leading-tight tracking-[-0.02em]">Predict Earlier. Act Smarter. Prevent NPAs.</p><p className="mt-4 max-w-xl text-[13px] text-[#8495b2]">A student prototype. All borrowers, loans and lenders are fictional. NPAlert has no regulatory approval or certification, and is not ready for live lending.</p></div><Link to="/demo" className={clsx(LINK, 'bg-[#1fb8b3] text-navy hover:bg-[#4fd0cb]')}>Launch Interactive Demo</Link></div></footer>
    </div>
  )
}
