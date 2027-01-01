import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router'
import { api } from '../lib/api'
import { useMe } from '../lib/data'
import { actionWord, dayTime, loanName, num } from '../lib/format'
import type { AuditEvent } from '../lib/types'
import { DataTable, type Column } from '../ui/DataTable'
import { Button, Empty, Failed, Input, Loading, PageHead, Panel, Select } from '../ui/kit'

const BLANK = { action: '', actor: '', since: '', until: '', case: '', q: '' }

export default function Audit() {
  const me = useMe()
  const [f, setF] = useState(BLANK)
  const query = new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString()
  const { data, isPending, error, refetch } = useQuery({ queryKey: ['audit', query], queryFn: () => api<{ events: AuditEvent[]; actions: string[]; actors: string[] }>(`/audit?${query}`), enabled: me.can('audit'), placeholderData: (old) => old })
  if (!me.can('audit')) return <Empty title="Your role cannot open the audit log" hint="Ask a Compliance Auditor, the Chief Risk Officer or an administrator." />
  if (isPending) return <Loading />
  if (error) return <Failed error={error} retry={refetch} />
  const put = (k: keyof typeof BLANK) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value })
  const columns: Column<AuditEvent>[] = [
    { id: 'at', header: 'When', value: (e) => e.at, cell: (e) => <span className="whitespace-nowrap">{dayTime(e.at)}</span> },
    { id: 'actor', header: 'Who', value: (e) => e.actor, cell: (e) => <span className="whitespace-nowrap font-medium">{e.actor}</span> },
    { id: 'action', header: 'Action', value: (e) => actionWord(e.action), cell: (e) => <span className="whitespace-nowrap">{actionWord(e.action)}</span> },
    { id: 'detail', header: 'Detail', value: (e) => e.detail, className: 'min-w-64', cell: (e) => <span className="text-soft">{e.detail}</span> },
    { id: 'on', header: 'Record', value: (e) => (e.entity_id ? `${e.entity} ${e.entity_id}` : e.entity), cell: (e) => e.entity === 'case' ? <Link className="whitespace-nowrap font-medium text-teal-ink underline" to={`/app/cases/${e.entity_id}`}>Case {e.entity_id}</Link> : e.entity === 'loan' ? <Link className="whitespace-nowrap font-medium text-teal-ink underline" to={`/app/borrowers/${e.entity_id}`}>{loanName(e.entity_id!)}</Link> : <span className="text-soft">{e.entity[0].toUpperCase() + e.entity.slice(1)}</span> },
    { id: 'model', header: 'Model version', value: (e) => e.model_version ?? '', cell: (e) => <span className="num whitespace-nowrap text-xs text-soft">{e.model_version}</span> },
  ]
  return (
    <>
      <PageHead title="Audit Logs" note="Every import, score, suggestion and human decision, in order. The server writes these entries, and the app has no way to change or delete one." />
      <Panel flush>
        <DataTable id="audit" columns={columns} rows={data.events} rowKey={(e) => e.id} sort={{ id: 'at', desc: true }} pageSize={25} exportName="Audit log"
          filters={<><Input type="search" aria-label="Search details" placeholder="Search details" className="w-44" value={f.q} onChange={put('q')} /><Select aria-label="Action" className="w-44" value={f.action} onChange={put('action')}><option value="">All actions</option>{data.actions.map((a) => <option key={a} value={a}>{actionWord(a)}</option>)}</Select><Select aria-label="Person" className="w-40" value={f.actor} onChange={put('actor')}><option value="">Everyone</option>{data.actors.map((a) => <option key={a}>{a}</option>)}</Select><Input aria-label="Case number" placeholder="Case no." inputMode="numeric" className="w-20" value={f.case} onChange={put('case')} /><label className="flex items-center gap-1.5 text-soft">From<Input type="date" className="w-36" value={f.since} max={f.until || undefined} onChange={put('since')} /></label><label className="flex items-center gap-1.5 text-soft">to<Input type="date" className="w-36" value={f.until} min={f.since || undefined} onChange={put('until')} /></label>{query && <Button size="sm" variant="ghost" onClick={() => setF(BLANK)}>Clear</Button>}</>} />
      </Panel>
      <p className="mt-2 text-xs text-soft">{num(data.events.length)} entries. Entries before today came with the demo data.</p>
    </>
  )
}
