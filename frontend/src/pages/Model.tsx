import { useModel } from '../lib/api'
import { FAMILY, num, pct } from '../lib/format'
import { Trend } from '../ui/charts'
import { Failed, Loading, Notice, PageHead, Panel, StatStrip, Tag } from '../ui/kit'

const STEPS = [['Loan file', 'CSV export'], ['Checks', 'pandas'], ['13 inputs', 'NumPy'], ['Risk model', 'LightGBM'], ['Reasons', 'SHAP'], ['Ranking', 'Owed × risk'], ['Call list', 'React']]
const STACK: [string, string, string][] = [['Python and FastAPI', 'Serves the API and the web app', 'Running'], ['pandas and NumPy', 'Checks files, builds inputs, reads the trees', 'Running'], ['LightGBM', 'Trains the risk model', 'Trained'], ['SHAP', 'Gives the reasons for each score', 'Running'], ['React and TypeScript', 'This interface', 'Running'], ['SQLite', 'Stores the demo data on this laptop', 'Running'], ['Docker', 'Packaging for a pilot', 'Config included'], ['PostgreSQL', 'Replaces SQLite when several branches share one server', 'Planned']]

export default function Model() {
  const { data, isPending, error, refetch } = useModel()
  if (isPending) return <Loading />
  if (error) return <Failed error={error} retry={refetch} />
  const { card } = data, m = card.metrics, most = card.importance[0].value
  return (
    <>
      <PageHead title="Model Intelligence" note="What the model is, what it learned from and how far to trust it." />
      <Notice tone="warn" className="mb-4"><b>Read this first.</b> This model was trained and tested on simulated loans. The results below show that the pipeline works. They say nothing about accuracy on real borrowers.</Notice>
      <Panel title="From loan file to call list"><ol className="grid grid-cols-1 gap-2 sm:grid-cols-4 xl:grid-cols-7">{STEPS.map(([a, b], i) => <li key={a} className="relative rounded-md bg-sunken px-3 py-2.5"><p className="font-semibold">{a}</p><p className="text-xs text-soft">{b}</p>{i < STEPS.length - 1 && <span className="absolute -right-2 top-1/2 z-10 hidden h-px w-2 bg-line-strong xl:block" />}</li>)}</ol><p className="mt-3 text-soft">When officers record outcomes, those become the training data for the next version. That step is planned for the pilot and is done by hand today.</p></Panel>
      <div className="mt-4"><StatStrip className="grid-cols-2 lg:grid-cols-4" items={[
        { label: 'AUC goal on real data', value: '0.75 or better', note: 'Not measured yet. Needs a lender pilot.' }, { label: 'AUC on simulated loans', value: m.auc_performing.toFixed(2), note: 'Loans with nothing overdue, held-out borrowers' },
        { label: 'NPAs caught in the riskiest 10%', value: pct(m.recall_top10_performing), note: 'Recall, simulated, nothing overdue' }, { label: 'Warning before day 90', value: `${m.median_days_to_npa} days`, note: `Median. First missed EMI comes ${m.median_days_to_first_miss} days after the flag.` }]} /></div>
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Panel title="What the model pays attention to" note="Average size of each input's effect (mean absolute SHAP value) on 4,000 held-out loans."><ul className="space-y-1.5">{card.importance.map((f) => <li key={f.feature} className="grid grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_76px] items-center gap-3"><span className="truncate">{f.label}</span><span className="h-2 rounded-r bg-teal" style={{ width: `${Math.max((f.value / most) * 100, 0.6)}%` }} /><span className="text-right text-xs text-soft">{FAMILY[f.family]}</span></li>)}</ul></Panel>
        <Panel title="When it says 40%, do 40% default?" note="Calibration on simulated held-out loans. The closer to the dashed line, the better."><Trend title="Calibration" rows={card.calibration.map((c) => ({ said: pct(c.predicted), observed: c.observed, ideal: c.predicted }))} x="said" series={[{ key: 'observed', label: 'Share that became NPA', color: 'var(--s1)' }, { key: 'ideal', label: 'Perfect match', color: 'var(--line-strong)', dash: true }]} format={(v) => pct(v)} domain={[0, 1]} height={250} /></Panel>
        <Panel title="How it was trained"><dl className="divide-y divide-line">{([['Loans used to train', num(card.rows.train)], ['Loans used to test', num(card.rows.test)], ['Borrowers in both sets', `${card.rows.borrowers_in_both}. Split by borrower, so the test is fair.`], ['Question it answers', `Will this loan pass 90 days overdue in the next ${card.horizon_months} months?`], ['Settings', `${card.params.trees} trees, up to ${card.params.num_leaves} leaves, learning rate ${card.params.learning_rate}`], ['Direction limits', 'A worse input can never lower the score, so reasons always make sense.'], ['Uncertainty', 'Four extra models, trained on resampled borrowers. Their spread is the range shown on each loan.'], ['Trained on', card.trained_on], ['Scoring engine here', data.engine]] as const).map(([k, v]) => <div key={k} className="grid grid-cols-[150px_1fr] gap-3 py-2"><dt className="text-soft">{k}</dt><dd className="num">{v}</dd></div>)}</dl></Panel>
        <div className="flex flex-col gap-4">
          <Panel title="The real training data, planned" note="From our pitch. Not used in this build."><p>The next version trains on Home Credit's public data: about <b className="num font-semibold">307,511</b> loan applications and <b className="num font-semibold">13.6 million</b> instalment records. A top entry on that data scored 0.803 AUC, so 0.75 is a realistic goal and a claim of 95% would be a warning sign.</p><p className="mt-2 text-soft">That data is not Indian and has no daily sales or call history. Each lender's own loans are needed to retrain and validate it.</p></Panel>
          <Panel title="Never used for scoring"><div className="flex flex-wrap gap-1.5">{data.excluded.map((x) => <Tag key={x}>{x}</Tag>)}</div><p className="mt-3 text-soft">These stay out of the inputs. That alone does not prove the model is fair, because other inputs can stand in for them. Model Monitoring compares groups.</p></Panel>
        </div>
        <Panel title="Versions"><ul className="divide-y divide-line">{data.versions.map((v) => <li key={v.version} className="py-2.5"><p className="num flex flex-wrap items-center gap-2 font-medium">{v.version}<Tag tone={v.status === 'active' ? 'ok' : 'plain'}>{v.status === 'active' ? 'In use' : v.status === 'planned' ? 'Planned' : 'Retired'}</Tag><span className="text-xs font-normal text-soft">{v.created_at}</span></p><p className="text-soft">{v.note}</p></li>)}</ul></Panel>
        <Panel title="What it is built with" note="All free and open source. Nothing calls a paid or online service."><ul className="divide-y divide-line">{STACK.map(([a, b, s]) => <li key={a} className="flex items-center justify-between gap-4 py-2"><span><span className="font-medium">{a}</span><span className="block text-xs text-soft">{b}</span></span><Tag tone={s === 'Planned' ? 'plain' : 'teal'}>{s}</Tag></li>)}</ul></Panel>
      </div>
    </>
  )
}
