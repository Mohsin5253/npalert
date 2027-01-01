import clsx from 'clsx'
import { ArrowDown, ArrowRight, Pause, Play } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button, Panel, Tabs } from './kit'

/*
 * The system as one picture. The eight steps follow one loan from the CSV to the
 * officer's approval. Each box is a step: the picture shows where it happens and
 * the side panel says what it does and why. Everything stated here matches the code.
 */

interface Step { id: StepId; box: string; sub: string; title: string; what: string; why: string; code: string }
type StepId = 'upload' | 'access' | 'checks' | 'inputs' | 'model' | 'words' | 'store' | 'approve'

const STEPS: readonly Step[] = [
  { id: 'upload', box: 'Upload screen', sub: 'CSV from the lender', title: 'The lender sends a file', what: 'The officer uploads a CSV exported from the software the lender already uses.', why: 'There is nothing to integrate on day one. The screens are built in advance, so the laptop does not need Node.js.', code: 'frontend/src/pages/Import.tsx' },
  { id: 'access', box: 'Login and role check', sub: 'Runs on every request', title: 'The server checks who is asking', what: 'It reads the session cookie, then checks what that role may do and which loans it may see. A field officer sees only their own borrowers.', why: 'A hidden button is not security, so the server refuses the request itself. Passwords are stored as salted scrypt hashes.', code: 'backend/npalert/api.py, auth.py' },
  { id: 'checks', box: 'Row checks', sub: 'pandas', title: 'Bad rows are caught early', what: 'Each row is checked. A broken row is skipped and listed with the reason, and the other rows carry on.', why: 'One typing mistake should not stop a branch. The good rows are saved together or not at all.', code: 'backend/npalert/imports.py' },
  { id: 'inputs', box: '13 inputs', sub: 'per loan', title: 'A loan becomes 13 numbers', what: 'Payment timing, drift towards the due date, other loans, income change, calls answered and more.', why: 'Training, demo data and CSV import use the same function, so the model always reads a loan the same way. Name, gender, age, religion and address are left out.', code: 'backend/npalert/features.py' },
  { id: 'model', box: 'Risk and reasons', sub: 'LightGBM + SHAP', title: 'The model scores and explains', what: 'LightGBM gives the chance of the loan becoming an NPA. SHAP splits that score into reasons. Four more models give the likely range.', why: 'Tree models suit tables of this size and can be explained. A NumPy reader runs the same trees if the LightGBM library is missing.', code: 'backend/npalert/engine.py' },
  { id: 'words', box: 'Action and message', sub: 'Fixed rules', title: 'Numbers become plain words', what: 'Rules turn the signals into sentences and a suggested action. A message is drafted in English, Hindi or Marathi.', why: 'No language model is used. It costs nothing, works offline and gives the same words for the same loan.', code: 'backend/npalert/signals.py, drafts.py' },
  { id: 'store', box: 'SQLite database', sub: 'Loans, scores, cases, audit log', title: 'Everything is recorded', what: 'Loans, scores, signals, cases and an audit log are kept in one database file. Each loan carries its lender’s ID.', why: 'There is nothing to install or pay for. Real borrower data would need encryption and a database built for many users.', code: 'backend/npalert/db.py' },
  { id: 'approve', box: 'Call list and approval', sub: 'A person decides', title: 'A person makes the decision', what: 'The screen lists borrowers by rupees at stake, which is the amount owed multiplied by the risk. A manager or risk officer approves, dismisses or escalates.', why: 'Only one server route can mark an action approved. NPAlert never changes loan terms by itself, and sending is simulated.', code: 'backend/npalert/api.py, decide()' },
]

const BY_ID = Object.fromEntries(STEPS.map((s, i) => [s.id, { ...s, n: i + 1 }])) as Record<StepId, Step & { n: number }>

type Place = 'laptop' | 'online'
const RUNS: Record<Place, { boxes: readonly (readonly [string, string])[]; note: string }> = {
  laptop: { boxes: [['Browser', 'on the same laptop'], ['One Python server', 'screens and API'], ['SQLite file', 'on the laptop']], note: 'No internet needed after the first set-up, and borrower data stays on the machine.' },
  online: { boxes: [['Vercel', 'screens'], ['Render', 'Python API'], ['SQLite copy', 'one per visitor']], note: 'For sharing only. Vercel passes /api calls to Render, which can take a minute to wake up.' },
}

const STEP_MS = 4200

function Box({ id, at, pick }: { id: StepId; at: number; pick: (i: number) => void }) {
  const s = BY_ID[id], on = at === s.n - 1, seen = at > s.n - 1
  return (
    <button type="button" aria-pressed={on} onClick={() => pick(s.n - 1)}
      className={clsx('flex w-full min-w-0 items-start gap-2.5 rounded-lg border px-3 py-2.5 text-left transition-colors', on ? 'border-teal bg-teal-wash ring-2 ring-teal' : seen ? 'border-teal/50 bg-surface' : 'border-line-strong bg-surface hover:bg-sunken')}>
      <span className={clsx('num mt-px grid size-5 shrink-0 place-items-center rounded-full text-[11px] font-semibold', on || seen ? 'bg-teal text-navy' : 'bg-sunken text-soft')}>{s.n}</span>
      <span className="min-w-0"><span className="block text-sm font-semibold leading-snug">{s.box}</span><span className="block text-xs leading-snug text-soft">{s.sub}</span></span>
    </button>
  )
}

const Layer = ({ name, tech, children }: { name: string; tech: string; children: React.ReactNode }) => (
  <section aria-label={name} className="rounded-xl border border-line bg-sunken p-3">
    <h2 className="mb-2 flex flex-wrap items-baseline gap-x-2 text-sm font-semibold">{name}<span className="text-xs font-normal text-soft">{tech}</span></h2>
    {children}
  </section>
)

const Link = ({ label }: { label: string }) => <p className="flex items-center justify-center gap-1.5 py-1 text-xs text-soft"><ArrowDown className="size-3.5" aria-hidden />{label}</p>

export function Architecture() {
  const [at, setAt] = useState(0)
  // People who ask for less motion start paused and move through the steps themselves.
  const [playing, setPlaying] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [place, setPlace] = useState<Place>('laptop')

  useEffect(() => {
    if (!playing) return
    if (at >= STEPS.length - 1) { setPlaying(false); return }
    const t = setTimeout(() => setAt(at + 1), STEP_MS)
    return () => clearTimeout(t)
  }, [at, playing])

  const pick = (i: number) => { setPlaying(false); setAt(i) }
  const play = () => { if (!playing && at >= STEPS.length - 1) setAt(0); setPlaying(!playing) }
  const step = STEPS[at]!
  const runs = RUNS[place]

  return (
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)]">
      <div className="min-w-0">
        <Layer name="Browser" tech="React and TypeScript">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2"><Box id="upload" at={at} pick={pick} /><Box id="approve" at={at} pick={pick} /></div>
        </Layer>
        <Link label="The file goes down, and answers come back as JSON" />
        <Layer name="Server" tech="Python and FastAPI">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)]"><Box id="access" at={at} pick={pick} /><Box id="checks" at={at} pick={pick} /><Box id="inputs" at={at} pick={pick} /></div>
          <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_minmax(0,1fr)] sm:items-center">
            <p className={clsx('rounded-lg border border-dashed px-3 py-2 text-xs leading-snug', step.id === 'model' ? 'border-teal text-ink' : 'border-line-strong text-soft')}><b className="font-semibold">Model files,</b> trained once on simulated loans</p>
            <ArrowRight className="size-4 text-soft max-sm:hidden" aria-hidden />
            <Box id="model" at={at} pick={pick} /><Box id="words" at={at} pick={pick} />
          </div>
        </Layer>
        <Link label="Saved and read with bound SQL parameters" />
        <Layer name="Data" tech="one database file">
          <Box id="store" at={at} pick={pick} />
        </Layer>
      </div>

      <div className="min-w-0 space-y-3">
        <Panel>
          <div className="pt-1 lg:min-h-[14.25rem]" aria-live={playing ? 'off' : 'polite'}>
            <p className="num text-xs text-soft">Step {at + 1} of {STEPS.length}</p>
            <h2 className="mt-1 text-xl font-semibold leading-tight tracking-[-0.015em]">{step.title}</h2>
            <p className="mt-2 text-sm leading-relaxed">{step.what}</p>
            <p className="mt-2 text-sm leading-relaxed text-soft"><b className="font-semibold text-ink">Why:</b> {step.why}</p>
            <p className="mt-2 text-xs text-faint [overflow-wrap:anywhere]">Code: {step.code}</p>
          </div>
          <div className="mt-3 flex flex-wrap gap-2 border-t border-line pt-3">
            <Button onClick={play}>{playing ? <Pause className="size-3.5" aria-hidden /> : <Play className="size-3.5" aria-hidden />}{playing ? 'Pause' : 'Play'}</Button>
            <Button disabled={at === 0} onClick={() => pick(at - 1)}>Previous step</Button>
            <Button disabled={at === STEPS.length - 1} onClick={() => pick(at + 1)}>Next step</Button>
          </div>
        </Panel>
        <Panel title="Where it runs" actions={<Tabs label="Where it runs" value={place} onChange={(v) => setPlace(v as Place)} items={[{ id: 'laptop', label: 'Laptop' }, { id: 'online', label: 'Online' }]} />}>
          <ol className="flex flex-wrap items-stretch gap-1.5">
            {runs.boxes.map(([a, b], i) => <li key={a} className="flex min-w-0 flex-1 items-center gap-1.5">{i > 0 && <ArrowRight className="size-3.5 shrink-0 text-soft" aria-hidden />}<span className="min-w-0 flex-1 self-stretch rounded-md bg-navy px-2.5 py-2 text-white dark:bg-navy-2"><span className="block text-xs font-semibold">{a}</span><span className="block text-[11px] leading-snug text-[#a9b7cd]">{b}</span></span></li>)}
          </ol>
          <p className="mt-2.5 text-xs text-soft">{runs.note}</p>
        </Panel>
      </div>
    </div>
  )
}
