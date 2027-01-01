import { useQuery } from '@tanstack/react-query'
import { Check, Plus } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { api, useAction } from '../lib/api'
import { useMe } from '../lib/data'
import { num } from '../lib/format'
import type { Role } from '../lib/types'
import { DataTable, type Column } from '../ui/DataTable'
import { Button, Empty, Failed, Field, Input, Loading, Overlay, PageHead, Panel, Select, StatStrip, Tabs, Tag } from '../ui/kit'

interface User { id: number; username: string; name: string; role: Role; branch_id: number | null; active: number; loans: number }
interface AdminData { users: User[]; branches: { id: number; name: string; loans: number }[]; roles: { role: Role; label: string; can: string[] }[]; permissions: Record<string, string> }
const BLANK = { name: '', username: '', role: 'officer' as Role, branch_id: '', password: '' }

export default function Admin() {
  const me = useMe()
  const allowed = me.can('admin')
  const { data, isPending, error, refetch } = useQuery({ queryKey: ['admin'], queryFn: () => api<AdminData>('/admin'), enabled: allowed })
  const [tab, setTab] = useState('users'), [adding, setAdding] = useState(false), [form, setForm] = useState(BLANK), [branch, setBranch] = useState('')
  const patch = useAction(({ id, ...body }: { id: number; role?: Role; branch_id?: number; active?: boolean }) => api(`/admin/users/${id}`, { method: 'PATCH', body }), 'User updated')
  const add = useAction(() => api('/admin/users', { method: 'POST', body: { ...form, branch_id: form.branch_id ? Number(form.branch_id) : null } }), 'User added')
  const addBranch = useAction(() => api('/admin/branches', { method: 'POST', body: { name: branch } }), 'Branch added')
  if (!allowed) return <Empty title="Only administrators can open this page" hint="Switch to the Administrator role from your profile menu to see it." />
  if (isPending) return <Loading />
  if (error) return <Failed error={error} retry={refetch} />
  const label = (r: Role) => data.roles.find((x) => x.role === r)!.label
  const columns: Column<User>[] = [
    { id: 'name', header: 'Name', value: (u) => u.name, cell: (u) => <><span className="block font-medium">{u.name}</span><span className="text-xs text-soft">{u.username}</span></> },
    { id: 'role', header: 'Role', value: (u) => label(u.role), cell: (u) => u.id === me.user.id ? <>{label(u.role)} (you)</> : <Select aria-label={`Role for ${u.name}`} className="w-52" value={u.role} onChange={(e) => patch.mutate({ id: u.id, role: e.target.value as Role })}>{data.roles.map((r) => <option key={r.role} value={r.role}>{r.label}</option>)}</Select> },
    { id: 'branch', header: 'Branch', value: (u) => (u.branch_id ? me.branchName(u.branch_id) : ''), cell: (u) => u.role === 'officer' ? <Select aria-label={`Branch for ${u.name}`} className="w-36" value={u.branch_id ?? ''} onChange={(e) => patch.mutate({ id: u.id, branch_id: Number(e.target.value) })}>{data.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select> : <span className="text-soft">All branches</span> },
    { id: 'loans', header: 'Loans assigned', right: true, value: (u) => u.loans, cell: (u) => num(u.loans) },
    { id: 'active', header: 'Access', value: (u) => u.active, cell: (u) => <span className="flex items-center gap-2"><Tag tone={u.active ? 'ok' : 'plain'}>{u.active ? 'Active' : 'Off'}</Tag>{u.id !== me.user.id && <Button size="sm" variant="ghost" onClick={() => patch.mutate({ id: u.id, active: !u.active })}>{u.active ? 'Turn off' : 'Turn on'}</Button>}</span> },
  ]
  const submit = (e: FormEvent) => { e.preventDefault(); add.mutate(undefined, { onSuccess: () => { setAdding(false); setForm(BLANK) } }) }
  return (
    <>
      <PageHead title="Administration" note={`${me.org.name}, ${me.org.city}. Changes apply at once, and each one is written to the audit log.`} actions={<Tabs label="Section" value={tab} onChange={setTab} items={[{ id: 'users', label: 'Users' }, { id: 'branches', label: 'Branches' }, { id: 'roles', label: 'Roles and permissions' }]} />} />
      <StatStrip className="mb-4 grid-cols-3" items={[{ label: 'Active users', value: num(data.users.filter((u) => u.active).length) }, { label: 'Branches', value: num(data.branches.length) }, { label: 'Loans', value: num(data.branches.reduce((a, b) => a + b.loans, 0)) }]} />
      {tab === 'users' && <Panel flush title="Users" actions={<Button size="sm" variant="primary" onClick={() => setAdding(true)}><Plus className="size-3.5" />Add a user</Button>}><DataTable id="users" columns={columns} rows={data.users} rowKey={(u) => u.id} sort={{ id: 'name', desc: false }} searchText={(u) => `${u.name} ${u.username} ${label(u.role)}`} searchLabel="Search users" /></Panel>}
      {tab === 'branches' && <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]"><Panel flush title="Branches"><DataTable id="branches" rows={data.branches} rowKey={(b) => b.id} sort={{ id: 'loans', desc: true }} columns={[{ id: 'name', header: 'Branch', value: (b) => b.name, cell: (b) => <span className="font-medium">{b.name}</span> }, { id: 'staff', header: 'Field officers', right: true, value: (b) => data.users.filter((u) => u.branch_id === b.id && u.active).length, cell: (b) => data.users.filter((u) => u.branch_id === b.id && u.active).length }, { id: 'loans', header: 'Loans', right: true, value: (b) => b.loans, cell: (b) => num(b.loans) }]} /></Panel>
        <Panel title="Add a branch"><form className="space-y-3" onSubmit={(e) => { e.preventDefault(); addBranch.mutate(undefined, { onSuccess: () => setBranch('') }) }}><Field label="Branch name" hint="Loan files must use this exact name.">{(id) => <Input id={id} required minLength={2} maxLength={60} value={branch} onChange={(e) => setBranch(e.target.value)} />}</Field><Button type="submit" variant="primary" busy={addBranch.isPending}>Add branch</Button></form></Panel></div>}
      {tab === 'roles' && <Panel flush title="Who can do what" note="The server checks these on every request. Hiding a button is never the only protection."><div className="thin-scroll relative overflow-x-auto"><table className="w-full min-w-[860px]"><thead><tr className="border-y border-line bg-sunken text-xs text-soft"><th scope="col" className="px-4 py-2 text-left font-medium">Permission</th>{data.roles.map((r) => <th key={r.role} scope="col" className="px-2 py-2 font-medium">{r.label}</th>)}</tr></thead><tbody>{Object.entries(data.permissions).map(([id, text]) => <tr key={id} className="border-b border-line last:border-0"><th scope="row" className="px-4 py-2 text-left font-normal">{text}</th>{data.roles.map((r) => <td key={r.role} className="text-center">{r.can.includes(id) ? <Check className="inline size-4 text-teal-ink" aria-label="Yes" /> : <span className="text-faint" aria-label="No">·</span>}</td>)}</tr>)}</tbody></table></div><p className="border-t border-line px-4 py-3 text-soft">Field officers also see only the loans assigned to them. Auditors see masked names.</p></Panel>}
      <Overlay open={adding} onClose={() => setAdding(false)} title="Add a user">
        <form className="space-y-3" onSubmit={submit}>
          <Field label="Full name">{(id) => <Input id={id} required minLength={2} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />}</Field>
          <Field label="Username" hint="Lower case letters, digits, dots and dashes.">{(id) => <Input id={id} required pattern="[a-z0-9._\-]{3,40}" autoComplete="off" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value.toLowerCase() })} />}</Field>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2"><Field label="Role">{(id) => <Select id={id} className="w-full" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })}>{data.roles.map((r) => <option key={r.role} value={r.role}>{r.label}</option>)}</Select>}</Field>{form.role === 'officer' && <Field label="Branch">{(id) => <Select id={id} required className="w-full" value={form.branch_id} onChange={(e) => setForm({ ...form, branch_id: e.target.value })}><option value="" disabled>Choose</option>{data.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select>}</Field>}</div>
          <Field label="Temporary password" hint="At least 10 characters. It is stored only as a hash.">{(id) => <Input id={id} type="password" required minLength={10} autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />}</Field>
          <Button type="submit" variant="primary" busy={add.isPending}>Add user</Button>
        </form>
      </Overlay>
    </>
  )
}
