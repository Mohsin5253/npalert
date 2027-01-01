import { useState, type FormEvent } from 'react'
import { api, useAction } from '../lib/api'
import { useMe } from '../lib/data'
import { useUi } from '../lib/store'
import { Button, Field, Input, Notice, Overlay, PageHead, Panel, Switch, Tabs } from '../ui/kit'
import { BandLabel } from '../ui/risk'

const SECURITY: [string, string, boolean][] = [
  ['Passwords', 'Stored as salted scrypt hashes', true], ['Sessions', 'HttpOnly, same-site cookies that expire. Only a hash is stored', true], ['Permissions', 'Checked on the server for every request', true], ['Organizations', 'Every query is limited to your organization', true],
  ['Input checks', 'Typed requests, bound SQL parameters, limits on files', true], ['Cross-site requests', 'Blocked by a required header and same-site cookies', true], ['Audit log', 'Written by the server, with no edit or delete in the app', true],
  ['Encryption at rest', 'Needed before real data', false], ['Single sign-on and two-step login', 'Needed before real data', false], ['Automatic deletion', 'The retention period is saved, but nothing is deleted yet', false], ['Independent security test', 'Needed before real data', false],
]

export default function Settings() {
  const me = useMe()
  const { theme, setTheme } = useUi()
  const s = me.settings, edit = me.can('settings')
  const [f, setF] = useState({ emerging: s.bands.emerging, high: s.bands.high, critical: s.bands.critical, sma0: s.stages.sma0, sma1: s.stages.sma1, sma2: s.stages.sma2, mask_names_for_auditors: s.mask_names_for_auditors, retention_months: s.retention_months, review_days: s.review_days })
  const [confirm, setConfirm] = useState(false)
  const save = useAction(() => api('/settings', { method: 'PUT', body: f }), 'Settings saved. Every page now uses them.')
  const reset = useAction(() => api('/demo/reset', { method: 'POST' }), 'Demo data restored')
  const n = (key: keyof typeof f, label: string, min: number, max: number, unit: string) => <Field label={label}>{(id) => <span className="flex items-center gap-2"><Input id={id} type="number" required disabled={!edit} min={min} max={max} className="w-24" value={String(f[key])} onChange={(e) => setF({ ...f, [key]: Number(e.target.value) })} /><span className="text-soft">{unit}</span></span>}</Field>
  const order = f.emerging < f.high && f.high < f.critical && f.sma0 < f.sma1 && f.sma1 < f.sma2
  return (
    <>
      <PageHead title="Settings" note={edit ? `Applies to everyone at ${me.org.name}.` : `Your role (${me.user.role_label}) can read these. The Chief Risk Officer or an administrator can change them.`} />
      <form className="grid grid-cols-1 gap-4 lg:grid-cols-2" onSubmit={(e: FormEvent) => { e.preventDefault(); save.mutate() }}>
        <Panel title="Risk levels" note="The lowest chance of NPA for each level. Changing these re-sorts every page at once."><div className="grid grid-cols-1 gap-4 sm:grid-cols-3">{n('emerging', 'Emerging from', 5, 60, '%')}{n('high', 'High from', 10, 80, '%')}{n('critical', 'Critical from', 20, 95, '%')}</div><div className="mt-4 flex flex-wrap gap-4"><BandLabel band="healthy" /><BandLabel band="emerging" /><BandLabel band="high" /><BandLabel band="critical" /></div></Panel>
        <Panel title="Overdue stages" note="Days past due. The defaults follow the simplified RBI framework in our pitch. Use the rules that apply to your loans."><div className="grid grid-cols-1 gap-4 sm:grid-cols-3">{n('sma0', 'SMA-0 up to', 1, 365, 'days')}{n('sma1', 'SMA-1 up to', 2, 365, 'days')}{n('sma2', 'SMA-2 up to', 3, 365, 'days')}</div><p className="mt-4 text-soft">Beyond that a loan counts as an NPA.</p></Panel>
        <Panel title="Casework and privacy"><div className="space-y-4"><div className="grid grid-cols-1 gap-4 sm:grid-cols-2">{n('review_days', 'Review new cases within', 1, 60, 'days')}{n('retention_months', 'Keep records for', 6, 120, 'months')}</div><div className="flex items-center justify-between gap-4"><span><span className="block font-medium">Mask borrower names for auditors</span><span className="text-soft">The server replaces names before sending them.</span></span><Switch label="Mask borrower names for auditors" disabled={!edit} checked={f.mask_names_for_auditors} onChange={(v) => setF({ ...f, mask_names_for_auditors: v })} /></div></div></Panel>
        <Panel title="On this device"><div className="flex items-center justify-between gap-4"><span><span className="block font-medium">Theme</span><span className="text-soft">Saved in this browser only.</span></span><Tabs label="Theme" value={theme} onChange={(v) => setTheme(v as 'light')} items={[{ id: 'light', label: 'Light' }, { id: 'dark', label: 'Dark' }]} /></div>{me.demo_mode && me.can('reset') && <div className="mt-5 flex items-center justify-between gap-4 border-t border-line pt-4"><span><span className="block font-medium">Reset demo data</span><span className="text-soft">Brings back the original loans, cases and settings.</span></span><Button variant="danger" onClick={() => setConfirm(true)}>Reset</Button></div>}</Panel>
        {edit && <div className="flex flex-wrap items-center gap-3 lg:col-span-2"><Button type="submit" variant="primary" disabled={!order} busy={save.isPending}>Save settings</Button>{!order && <Notice tone="bad">Each level must be higher than the one before it.</Notice>}</div>}
      </form>
      <Panel className="mt-4" title="Security in this build" note="What works today, and what a real deployment still needs. NPAlert has no RBI approval, ISO or SOC 2 certification."><ul className="grid grid-cols-1 gap-x-8 md:grid-cols-2">{SECURITY.map(([a, b, on]) => <li key={a} className="flex items-baseline justify-between gap-4 border-b border-line py-2"><span><span className="font-medium">{a}</span><span className="block text-soft">{b}</span></span><span className={on ? 'shrink-0 font-medium text-ok-ink' : 'shrink-0 text-soft'}>{on ? 'Working' : 'Not yet'}</span></li>)}</ul></Panel>
      <Overlay open={confirm} onClose={() => setConfirm(false)} title="Reset demo data?" footer={<><Button variant="ghost" onClick={() => setConfirm(false)}>Keep my changes</Button><Button variant="danger" busy={reset.isPending} onClick={() => reset.mutate(undefined, { onSuccess: () => { setConfirm(false); window.location.reload() } })}>Reset demo data</Button></>}><p>This removes every case, import, note and setting changed since the demo was installed. You cannot undo it.</p></Overlay>
    </>
  )
}
