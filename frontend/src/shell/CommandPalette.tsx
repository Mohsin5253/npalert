import { Command } from 'cmdk'
import { Moon, Play, Search } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { usePortfolio } from '../lib/api'
import { useMe } from '../lib/data'
import { inr, loanName, pct } from '../lib/format'
import { bandOf } from '../lib/risk'
import { useOverlay, useUi } from '../lib/store'
import { BandShape } from '../ui/risk'
import { NAV } from './nav'

const ITEM = 'flex cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 data-[selected=true]:bg-sunken'
const GROUP = '[&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:text-soft'

export function CommandPalette() {
  const me = useMe()
  const open = useOverlay((s) => s.palette)
  const { data: loans = [] } = usePortfolio()
  const { theme, setTheme } = useUi()
  const navigate = useNavigate()
  const [q, setQ] = useState('')
  const close = () => { useOverlay.setState({ palette: false }); setQ('') }
  const go = (to: string) => { close(); navigate(to) }
  const words = q.toLowerCase().split(/\s+/).filter(Boolean)
  const match = (t: string) => words.every((w) => t.toLowerCase().includes(w))
  // Searching 1,200 loans by hand keeps typing fast: only the best eight are drawn.
  const found = (words.length ? loans.filter((l) => match(`loan ${l.id} ${l.name} ${l.job} ${me.branchName(l.branch)}`)) : loans.filter((l) => l.dpd === 0)).sort((a, b) => b.stake - a.stake).slice(0, words.length ? 8 : 4)
  const pages = NAV.flatMap((g) => g.items).filter((i) => (!i.needs || me.can(i.needs)) && match(i.label))
  return (
    <Command.Dialog open={open} onOpenChange={(v) => { if (!v) close() }} label="Search" shouldFilter={false} overlayClassName="anim-overlay fixed inset-0 z-50 bg-navy/45 dark:bg-black/60"
      contentClassName="anim-pop fixed inset-x-3 top-[12vh] z-50 mx-auto max-w-xl overflow-hidden rounded-xl border border-line bg-surface shadow-2xl">
      <div className="flex items-center gap-2.5 border-b border-line px-4"><Search className="size-4 text-faint" aria-hidden /><Command.Input value={q} onValueChange={setQ} placeholder="Search a borrower, loan number, branch or page" className="h-12 w-full bg-transparent text-sm outline-none placeholder:text-faint" /></div>
      <Command.List className="thin-scroll max-h-[52vh] overflow-y-auto p-1.5">
        <Command.Empty className="py-10 text-center text-soft">Nothing matches "{q}".</Command.Empty>
        {found.length > 0 && <Command.Group heading={words.length ? 'Loans' : 'Most rupees at stake'} className={GROUP}>{found.map((l) => <Command.Item key={l.id} value={`loan-${l.id}`} onSelect={() => go(`/app/borrowers/${l.id}`)} className={ITEM}><BandShape band={bandOf(l.p, me.settings)} /><span className="font-medium">{l.name}</span><span className="text-soft">{loanName(l.id)}, {me.branchName(l.branch)}</span><span className="num ml-auto text-soft">{l.p == null ? 'NPA' : `${pct(l.p)} of ${inr(l.owed)}`}</span></Command.Item>)}</Command.Group>}
        {pages.length > 0 && <Command.Group heading="Pages" className={GROUP}>{pages.map(({ to, label, icon: Icon }) => <Command.Item key={to} value={to} onSelect={() => go(to)} className={ITEM}><Icon className="size-4 text-soft" aria-hidden />{label}</Command.Item>)}</Command.Group>}
        {(match('start jury demo') || match('switch theme dark light')) && <Command.Group heading="Actions" className={GROUP}>
          {match('start jury demo') && <Command.Item value="demo" onSelect={() => go('/demo')} className={ITEM}><Play className="size-4 text-soft" aria-hidden />Start the jury demo</Command.Item>}
          {match('switch theme dark light') && <Command.Item value="theme" onSelect={() => { setTheme(theme === 'dark' ? 'light' : 'dark'); close() }} className={ITEM}><Moon className="size-4 text-soft" aria-hidden />Switch to {theme === 'dark' ? 'light' : 'dark'} theme</Command.Item>}
        </Command.Group>}
      </Command.List>
    </Command.Dialog>
  )
}
