import clsx from 'clsx'
import { Download, FileSpreadsheet, UploadCloud } from 'lucide-react'
import { useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { api, queryClient, useAction } from '../lib/api'
import { saveFile, toCsv } from '../lib/csv'
import { useMe } from '../lib/data'
import { dayTime, inr, loanName, num, pct } from '../lib/format'
import type { ImportReport, ImportResult, Upload } from '../lib/types'
import { DataTable } from '../ui/DataTable'
import { Button, Empty, Notice, PageHead, Panel, Select, StatStrip, Tag } from '../ui/kit'
import { Pipeline } from '../ui/Pipeline'

interface Past { id: number; filename: string; rows_total: number; rows_ok: number; rows_bad: number; added: number; updated: number; flagged: number; created_at: string; user: string; report: { issues: ImportReport['issues'] } | null }
const ISSUE_HEAD = ['Row in file', 'Loan', 'Field', 'Value', 'Problem', 'Type']
const issueRows = (issues: ImportReport['issues']) => issues.map((i) => [i.row, i.loan, i.field, i.value, i.problem, i.level === 'error' ? 'Skipped' : 'Warning'])

export const uploadFile = (file: File) => { const form = new FormData(); form.append('file', file); return api<Upload>('/imports', { method: 'POST', form }) }
export async function sampleFile(): Promise<File> {
  const r = await fetch('/api/imports/sample.csv')
  if (!r.ok) throw new Error('The sample file could not be read.')
  return new File([await r.blob()], 'sample_dharavi_december.csv', { type: 'text/csv' })
}

export default function Import() {
  const me = useMe()
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false), [file, setFile] = useState<Upload | null>(null), [mapping, setMapping] = useState<Record<string, string | null>>({})
  const [report, setReport] = useState<ImportReport | null>(null), [result, setResult] = useState<ImportResult | null>(null), [finished, setFinished] = useState(false)
  const history = useQuery({ queryKey: ['imports'], queryFn: async () => (await api<{ imports: Past[] }>('/imports')).imports })
  const reset = () => { setFile(null); setReport(null); setResult(null); setFinished(false) }
  const fail = (e: Error) => { toast.error(e.message) }

  const upload = useAction(async (f: File) => { reset(); const u = await uploadFile(f); setFile(u); setMapping(u.mapping); return u })
  const validate = useAction(async () => { const r = await api<ImportReport>(`/imports/${file!.id}/validate`, { method: 'POST', body: { mapping } }); setReport(r); return r })
  const process = useAction(async () => { const r = await api<ImportResult>(`/imports/${file!.id}/process`, { method: 'POST', body: { mapping } }); setResult(r); return r })
  const allowed = me.can('import')
  const missing = file?.fields.filter((f) => f.required && !mapping[f.field]) ?? []
  const step = !file ? 0 : !report ? 1 : !result ? 2 : 3
  return (
    <>
      <PageHead title="Data Import" note="Export a CSV from the loan system you already use. Nothing gets replaced, and nothing is written back to it." actions={<Button onClick={() => sampleFile().then((f) => f.text()).then((t) => saveFile('sample_dharavi_december.csv', t.replace(/^\uFEFF/, '')), fail)}><Download className="size-3.5" />Sample CSV</Button>} />
      <ol className="mb-4 grid grid-cols-4 gap-2">{['Choose a file', 'Match columns', 'Check rows', 'Score and rank'].map((s, i) => <li key={s} aria-current={i === step ? 'step' : undefined}><span className={clsx('block h-1.5 rounded-full', i <= step ? 'bg-teal' : 'bg-line-strong')} /><span className={clsx('mt-1 block text-xs', i === step ? 'font-semibold' : 'text-soft')}>{s}</span></li>)}</ol>
      {!allowed && <Notice className="mb-4">Your role ({me.user.role_label}) can see past imports but cannot run one.</Notice>}

      {step === 0 && allowed && (
        <div onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) upload.mutate(f) }}
          className={clsx('flex flex-col items-center rounded-lg border-2 border-dashed px-6 py-14 text-center transition-colors', over ? 'border-teal bg-teal-wash' : 'border-line-strong bg-surface')}>
          <UploadCloud className="mb-3 size-8 text-teal" strokeWidth={1.5} aria-hidden /><p className="text-base font-semibold">Drop a loan file here</p><p className="mt-1 text-soft">CSV, up to 5 MB or 20,000 loans. Use synthetic or anonymised data only.</p>
          <div className="mt-4 flex flex-wrap justify-center gap-2"><Button variant="primary" busy={upload.isPending} onClick={() => input.current?.click()}>Choose a file</Button><Button busy={upload.isPending} onClick={() => sampleFile().then((f) => upload.mutate(f), fail)}><FileSpreadsheet className="size-3.5" />Use the sample file</Button></div>
          <input ref={input} type="file" accept=".csv,text/csv" className="hidden" aria-label="Loan file" onChange={(e) => { const f = e.target.files?.[0]; if (f) upload.mutate(f); e.target.value = '' }} />
        </div>
      )}

      {step === 1 && file && (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
          <Panel title="Match your columns" note={`${file.fields.filter((f) => mapping[f.field]).length} of ${file.fields.length} matched by name. Starred ones are required.`}>
            <ul className="thin-scroll -mr-2 max-h-[460px] space-y-1.5 overflow-y-auto pr-2">{file.fields.map((f) => <li key={f.field} className="grid grid-cols-2 items-center gap-3"><label htmlFor={`m-${f.field}`} className={clsx(f.required && !mapping[f.field] && 'font-medium text-critical-ink')}>{f.label}{f.required && ' *'}</label><Select id={`m-${f.field}`} value={mapping[f.field] ?? ''} onChange={(e) => setMapping({ ...mapping, [f.field]: e.target.value || null })}><option value="">Not in this file</option>{file.columns.map((c) => <option key={c}>{c}</option>)}</Select></li>)}</ul>
            <div className="mt-4 flex gap-2"><Button variant="primary" disabled={missing.length > 0} busy={validate.isPending} onClick={() => validate.mutate()}>Check rows</Button><Button variant="ghost" onClick={reset}>Choose another file</Button></div>
            {missing.length > 0 && <p className="mt-2 text-xs text-critical-ink">Still needed: {missing.map((m) => m.label).join(', ')}.</p>}
          </Panel>
          <Panel flush title={file.filename} note={`${num(file.rows)} rows, ${file.columns.length} columns. First ${file.preview.length} rows:`}>
            <div className="thin-scroll relative overflow-x-auto" tabIndex={0} role="region" aria-label="File preview"><table className="w-full whitespace-nowrap text-xs"><thead><tr className="border-y border-line bg-sunken text-left text-soft">{file.columns.map((c) => <th key={c} className="px-3 py-1.5 font-medium">{c}</th>)}</tr></thead><tbody>{file.preview.map((r, i) => <tr key={i} className="border-b border-line last:border-0">{file.columns.map((c) => <td key={c} className="px-3 py-1.5">{r[c] || <span className="text-faint">blank</span>}</td>)}</tr>)}</tbody></table></div>
          </Panel>
        </div>
      )}

      {step === 2 && report && (
        <div className="space-y-4">
          <StatStrip className="grid-cols-2 lg:grid-cols-4" items={[{ label: 'Ready to score', value: num(report.ok), tone: 'text-ok-ink' }, { label: 'Rows to skip', value: num(report.bad), tone: report.bad ? 'text-critical-ink' : undefined, note: `${report.duplicates} ${report.duplicates === 1 ? 'is a duplicate' : 'are duplicates'}` }, { label: 'Warnings', value: num(report.warnings), note: 'Imported, with that value ignored' }, { label: 'Rows in the file', value: num(report.rows) }]} />
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
            <Panel flush title="Problems found" note="Good rows continue. These do not hold them up." actions={report.issues.length > 0 && <Button size="sm" onClick={() => saveFile('import_problems.csv', toCsv(ISSUE_HEAD, issueRows(report.issues)))}><Download className="size-3.5" />Problem list</Button>}>
              <DataTable id="issues" rows={report.issues.map((r, i) => ({ ...r, key: i }))} rowKey={(r) => r.key} pageSize={10} empty={<Empty title="Every row passed" />} columns={[{ id: 'row', header: 'Row', value: (r) => r.row, cell: (r) => r.row }, { id: 'loan', header: 'Loan', value: (r) => r.loan, cell: (r) => r.loan }, { id: 'field', header: 'Field', value: (r) => r.field, cell: (r) => r.field }, { id: 'value', header: 'Value', value: (r) => r.value, cell: (r) => r.value || 'blank' }, { id: 'problem', header: 'Problem', value: (r) => r.problem, cell: (r) => r.problem }, { id: 'level', header: 'Result', value: (r) => r.level, cell: (r) => <Tag tone={r.level === 'error' ? 'bad' : 'warn'}>{r.level === 'error' ? 'Row skipped' : 'Value ignored'}</Tag> }]} />
            </Panel>
            <Panel title="How complete is the data?" note="The model accepts gaps in optional fields. It was trained with them."><ul className="thin-scroll max-h-80 space-y-1.5 overflow-y-auto pr-2">{report.completeness.map((c) => <li key={c.field} className="grid grid-cols-[1fr_90px_40px] items-center gap-3"><span className="truncate">{c.field}</span><span className="h-1.5 rounded-full bg-sunken"><span className="block h-full rounded-full" style={{ width: `${c.filled * 100}%`, background: c.filled >= 0.95 ? 'var(--ok)' : 'var(--emerging)' }} /></span><span className="num text-right text-xs">{c.mapped ? pct(c.filled) : 'None'}</span></li>)}</ul></Panel>
          </div>
          {me.settings.scoring_paused && <Notice tone="warn">Scoring is paused, so this file cannot be processed yet.</Notice>}
          <div className="flex gap-2"><Button variant="primary" size="lg" disabled={!report.ok || me.settings.scoring_paused} busy={process.isPending} onClick={() => process.mutate()}>Score {num(report.ok)} loans</Button><Button size="lg" variant="ghost" onClick={() => setReport(null)}>Back to columns</Button></div>
        </div>
      )}

      {step === 3 && result && file && (
        <div className="space-y-4">
          <Panel title={finished ? 'Done. Every page now uses this file.' : 'Working through the file'} note={`Engine: ${result.engine}`}><Pipeline result={result} filename={file.filename} rows={file.rows} onDone={() => { setFinished(true); void queryClient.invalidateQueries({ queryKey: ['imports'] }) }} /></Panel>
          {finished && <>
            <StatStrip className="grid-cols-2 lg:grid-cols-4" items={[{ label: 'New loans added', value: num(result.added) }, { label: 'Existing loans updated', value: num(result.updated) }, { label: 'Performing loans flagged', value: num(result.flagged) }, { label: 'Rows skipped', value: num(result.report.bad) }]} />
            <Panel flush title="First calls from this file" actions={<Link to="/app/queue"><Button size="sm" variant="primary">Open the action queue</Button></Link>}><ul className="divide-y divide-line border-t border-line">{result.top.map((t, i) => <li key={t.loan}><Link to={`/app/borrowers/${t.loan}`} className="num flex items-center gap-4 px-4 py-2.5 hover:bg-sunken"><span className="text-soft">{i + 1}</span><span className="grow font-medium">{t.name} <span className="font-normal text-soft">{loanName(t.loan)}</span></span><span>{pct(t.p)} of {inr(t.outstanding)}</span><span className="w-20 text-right font-semibold">{inr(t.stake)}</span></Link></li>)}</ul></Panel>
            <Button onClick={reset}>Import another file</Button></>}
        </div>
      )}

      <Panel flush className="mt-4" title="Import history">{history.data?.length ? <DataTable id="imports" rows={history.data} rowKey={(r) => r.id} sort={{ id: 'at', desc: true }} columns={[{ id: 'file', header: 'File', value: (r) => r.filename, cell: (r) => <span className="font-medium">{r.filename}</span> }, { id: 'at', header: 'When', value: (r) => r.created_at, cell: (r) => dayTime(r.created_at) }, { id: 'who', header: 'By', value: (r) => r.user, cell: (r) => r.user }, { id: 'ok', header: 'Imported', right: true, value: (r) => r.rows_ok, cell: (r) => num(r.rows_ok) }, { id: 'bad', header: 'Skipped', right: true, value: (r) => r.rows_bad, cell: (r) => num(r.rows_bad) }, { id: 'added', header: 'New', right: true, value: (r) => r.added, cell: (r) => num(r.added) }, { id: 'flagged', header: 'Flagged', right: true, value: (r) => r.flagged, cell: (r) => num(r.flagged) }, { id: 'report', header: 'Problem list', cell: (r) => r.report?.issues.length ? <Button size="sm" variant="ghost" onClick={() => saveFile(`import_${r.id}_problems.csv`, toCsv(ISSUE_HEAD, issueRows(r.report!.issues)))}><Download className="size-3.5" />Download</Button> : 'None' }]} /> : <Empty title="No files imported yet" hint="The portfolio you see came with the demo. Import the sample file to add 57 loans." />}</Panel>
    </>
  )
}
