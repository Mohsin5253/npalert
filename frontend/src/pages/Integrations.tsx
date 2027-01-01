import { Banknote, Database, FileSpreadsheet, Landmark, MessageSquare, PlugZap, Users, Webhook } from 'lucide-react'
import { Link } from 'react-router'
import { Button, PageHead, Panel, Tag } from '../ui/kit'

const ITEMS = [
  { icon: FileSpreadsheet, name: 'CSV files', state: 'Works now', text: 'Upload an export from any loan system. Columns are matched by name, and every row is checked.', to: '/app/import' },
  { icon: Webhook, name: 'REST API', state: 'Works now', text: 'The same local API this app uses, described in OpenAPI format. A lender\'s system could push files to it.', href: '/api/openapi.json' },
  { icon: FileSpreadsheet, name: 'Excel files', state: 'Planned', text: 'For now, save the sheet as CSV first. The columns stay the same.' },
  { icon: Banknote, name: 'Loan management system', state: 'Planned', text: 'A nightly export of EMIs, dues and balances, so nobody uploads by hand.' },
  { icon: Users, name: 'Loan origination system', state: 'Planned', text: 'Application details for new borrowers, so scoring can start from the first EMI.' },
  { icon: Landmark, name: 'Core banking system', state: 'Planned', text: 'Account credits with the borrower\'s consent. This would replace simulated sales data.' },
  { icon: Database, name: 'CRM', state: 'Planned', text: 'Call attempts and answers from the tool officers already use.' },
  { icon: MessageSquare, name: 'SMS and WhatsApp', state: 'Simulated', text: 'Approved messages are written to the case, and nothing is sent. A live gateway charges per message, so it stays out of the free build.' },
]

export default function Integrations() {
  return (
    <>
      <PageHead title="Integrations" note="NPAlert sits beside the software a lender already has. It reads a copy of the data and never writes back." />
      <Panel title="One layer on top, nothing replaced">
        <div className="grid grid-cols-1 items-stretch gap-3 md:grid-cols-[1fr_auto_1.3fr_auto_1fr]">
          <div className="rounded-md bg-sunken p-4"><p className="font-semibold">What the lender has</p><ul className="mt-2 space-y-1 text-soft"><li>Loan management system</li><li>Core banking system</li><li>CRM and call records</li></ul></div>
          <div className="grid place-items-center text-center text-xs text-soft"><span>reads<br />a CSV</span></div>
          <div className="rounded-md border border-teal bg-teal-wash p-4"><p className="font-semibold text-teal-ink">NPAlert</p><p className="mt-2">Checks the file, scores each loan, explains the score, ranks by rupees at stake, and records every human decision.</p></div>
          <div className="grid place-items-center text-center text-xs text-soft"><span>gives<br />a call list</span></div>
          <div className="rounded-md bg-sunken p-4"><p className="font-semibold">Who uses it</p><ul className="mt-2 space-y-1 text-soft"><li>Field officers</li><li>Collection managers</li><li>Chief Risk Officer</li></ul></div>
        </div>
      </Panel>
      <ul className="mt-4 grid grid-cols-1 gap-px overflow-hidden rounded-lg border border-line bg-line md:grid-cols-2">
        {ITEMS.map(({ icon: Icon, name, state, text, to, href }) => <li key={name} className="flex gap-4 bg-surface p-4"><Icon className="mt-0.5 size-5 shrink-0 text-soft" strokeWidth={1.6} aria-hidden /><div className="grow"><p className="flex items-center justify-between gap-3 font-semibold">{name}<Tag tone={state === 'Works now' ? 'ok' : state === 'Simulated' ? 'warn' : 'plain'}>{state}</Tag></p><p className="mt-1 text-soft">{text}</p>{to && <Link to={to} className="mt-2 inline-block"><Button size="sm">Import a CSV</Button></Link>}{href && <a href={href} target="_blank" rel="noreferrer" className="mt-2 inline-block"><Button size="sm" tabIndex={-1}><PlugZap className="size-3.5" />View the API description</Button></a>}</div></li>)}
      </ul>
    </>
  )
}
