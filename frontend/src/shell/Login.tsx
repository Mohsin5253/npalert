import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { api, queryClient, useAction } from '../lib/api'
import type { Role, Session } from '../lib/types'
import { Button, Field, Input } from '../ui/kit'
import { PayStrip } from '../ui/risk'
import { Logo } from './Logo'

const ROLES: { role: Role; label: string; text: string }[] = [
  { role: 'cro', label: 'Chief Risk Officer', text: 'Sees everything, approves, pauses the model' },
  { role: 'manager', label: 'Collection Manager', text: 'Assigns cases and approves interventions' },
  { role: 'analyst', label: 'Credit Risk Analyst', text: 'Imports files, investigates, proposes' },
  { role: 'officer', label: 'Field Officer', text: 'Sees only their own borrowers' },
  { role: 'auditor', label: 'Compliance Auditor', text: 'Reads the audit trail, names are masked' },
  { role: 'admin', label: 'Administrator', text: 'Manages users, branches and settings' },
]

export default function Login() {
  const navigate = useNavigate()
  const [form, setForm] = useState({ username: '', password: '' })
  // A new role must never see the last role's cached data, so start from an empty cache.
  const enter = async () => { const session = await api<Session>('/session'); queryClient.clear(); queryClient.setQueryData(['session'], session); navigate(session.user.home) }
  const demo = useAction(async (role: Role) => { await api('/auth/demo', { method: 'POST', body: { role } }) })
  const login = useAction(async () => { await api('/auth/login', { method: 'POST', body: form }) })
  const submit = (e: FormEvent) => { e.preventDefault(); login.mutate(undefined, { onSuccess: enter }) }
  return (
    <main className="grid grid-cols-1 min-h-dvh lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <div className="flex flex-col justify-between gap-10 bg-navy p-6 text-white sm:p-10">
        <Link to="/" className="self-start"><Logo /></Link>
        <div className="dark"><p className="max-w-md text-3xl font-semibold leading-tight tracking-[-0.02em] sm:text-4xl">A loan goes quiet long before it goes bad.</p><div className="mt-8 max-w-full overflow-hidden [&>svg]:h-auto [&>svg]:max-w-full"><PayStrip values={[-7, -6, -7, -6, -5, -6, -5, -4, -3, 0, 0, 0]} width={420} height={110} /></div><p className="mt-3 max-w-sm text-[#a9b7cd]">Each dot is an EMI. The line is its due date. Asha still pays every month, but she no longer pays early.</p></div>
        <p className="text-xs text-[#8495b2]">Prototype with synthetic data. No real borrower is shown.</p>
      </div>
      <div className="flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-lg">
          <h1 className="text-2xl font-semibold tracking-[-0.015em]">Choose a role to explore</h1>
          <p className="mt-1 text-soft">Each role sees different data and can do different things. The server enforces this.</p>
          <div className="mt-5 grid grid-cols-1 gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-2">
            {ROLES.map((r) => <button key={r.role} type="button" disabled={demo.isPending} onClick={() => demo.mutate(r.role, { onSuccess: enter })} className="bg-surface p-4 text-left transition-colors hover:bg-teal-wash disabled:opacity-60"><span className="block text-sm font-semibold">{r.label}</span><span className="text-soft">{r.text}</span></button>)}
          </div>
          <form onSubmit={submit} className="mt-8 border-t border-line pt-5">
            <h2 className="font-semibold">Or sign in with a username</h2>
            <div className="mt-3 grid grid-cols-1 items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
              <Field label="Username">{(id) => <Input id={id} autoComplete="username" required value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} />}</Field>
              <Field label="Password">{(id) => <Input id={id} type="password" autoComplete="current-password" required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />}</Field>
              <Button type="submit" variant="primary" busy={login.isPending}>Sign in</Button>
            </div>
          </form>
        </div>
      </div>
    </main>
  )
}
