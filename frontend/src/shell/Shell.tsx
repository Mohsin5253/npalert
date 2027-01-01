import clsx from 'clsx'
import { Bell, Building2, CalendarRange, Check, ChevronRight, ChevronsUpDown, LogOut, Menu, Moon, PanelLeft, Play, Search, Sun } from 'lucide-react'
import { DropdownMenu, Popover } from 'radix-ui'
import { Suspense, useEffect, useMemo } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router'
import { api, queryClient, useAction, useCases, useInterventions, useSignals } from '../lib/api'
import { useMe } from '../lib/data'
import { day, loanName, monthLong } from '../lib/format'
import { useOverlay, useUi } from '../lib/store'
import { IconButton, Loading, Notice, Select, Tip } from '../ui/kit'
import { CommandPalette } from './CommandPalette'
import { DrillDrawer } from './DrillDrawer'
import { Logo, Mark } from './Logo'
import { NAV } from './nav'

const MENU = 'anim-pop z-50 min-w-56 rounded-lg border border-line bg-surface p-1 shadow-xl'
const ITEM = 'flex cursor-pointer items-center gap-2 rounded-md px-2.5 py-1.5 outline-none data-[highlighted]:bg-sunken'

function Sidebar({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: () => void }) {
  const me = useMe()
  return (
    <div className="flex h-full flex-col bg-navy text-[#b6c2d6]">
      <Link to="/" className={clsx('flex h-14 shrink-0 items-center text-white', collapsed ? 'justify-center' : 'px-4')} aria-label="NPAlert home">{collapsed ? <Mark /> : <Logo />}</Link>
      <nav aria-label="Main" className="thin-scroll grow overflow-y-auto px-2 pb-4">
        {NAV.map((g) => {
          const items = g.items.filter((i) => !i.needs || me.can(i.needs))
          return (
            <div key={g.group} className="mt-3 first:mt-1">
              {collapsed ? <div className="mx-2 mb-2 h-px bg-white/10" /> : <p className="px-2.5 pb-1 text-xs text-[#8495b2]">{g.group}</p>}
              {items.map(({ to, label, icon: Icon }) => {
                const link = (
                  <NavLink key={to} to={to} onClick={onNavigate} aria-label={label} className={({ isActive }) => clsx('flex h-8 items-center gap-2.5 rounded-md transition-colors', collapsed ? 'justify-center' : 'px-2.5', isActive ? 'bg-[#1a3350] font-medium text-white' : 'hover:bg-white/6 hover:text-white')}>
                    <Icon className="size-4 shrink-0" strokeWidth={1.8} aria-hidden />{!collapsed && <span className="truncate">{label}</span>}
                  </NavLink>
                )
                return collapsed ? <Tip key={to} text={label}><span className="block">{link}</span></Tip> : link
              })}
            </div>
          )
        })}
      </nav>
      <Link to="/demo" className={clsx('m-2 flex h-9 shrink-0 items-center gap-2 rounded-md bg-white/8 font-medium text-white transition-colors hover:bg-white/14', collapsed ? 'justify-center' : 'px-3')} aria-label="Start the jury demo"><Play className="size-3.5 fill-current" aria-hidden />{!collapsed && 'Jury demo'}</Link>
    </div>
  )
}

function OrgSwitcher() {
  const me = useMe()
  const go = useAction((id: number) => { useUi.getState().set({ branch: null }); return api('/auth/org', { method: 'POST', body: { org_id: id } }) })
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild><button type="button" aria-label="Switch organization" className="flex h-8 min-w-0 items-center gap-2 rounded-md px-2 font-medium hover:bg-sunken"><Building2 className="size-4 shrink-0 text-soft" aria-hidden /><span className="truncate">{me.org.name}</span><ChevronsUpDown className="size-3.5 shrink-0 text-faint" aria-hidden /></button></DropdownMenu.Trigger>
      <DropdownMenu.Portal><DropdownMenu.Content align="start" className={MENU}>
        {me.orgs.map((o) => <DropdownMenu.Item key={o.id} className={ITEM} onSelect={() => { if (o.id !== me.org.id) go.mutate(o.id) }}><span className="grow"><span className="block font-medium">{o.name}</span><span className="text-xs text-soft">{o.city}, fictional lender</span></span>{o.id === me.org.id && <Check className="size-4 text-teal-ink" />}</DropdownMenu.Item>)}
        {me.orgs.length === 1 && <p className="px-2.5 py-1.5 text-xs text-soft">Your account belongs to one organization.</p>}
      </DropdownMenu.Content></DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}

/** Notices are worked out from live records, so they can never disagree with the pages they link to. */
function useNotices() {
  const me = useMe()
  const { data: signals = [] } = useSignals(), { data: cases = [] } = useCases(), { data: iv } = useInterventions()
  return useMemo(() => {
    const out: { id: string; title: string; text: string; to: string }[] = []
    if (me.settings.scoring_paused) out.push({ id: `paused-${me.settings.pause_reason}`, title: 'Scoring is paused', text: me.settings.pause_reason, to: '/app/monitoring' })
    for (const i of iv?.interventions ?? []) if (i.status === 'proposed' || i.status === 'escalated') out.push({ id: `iv-${i.id}-${i.status}`, title: i.status === 'escalated' ? 'Escalated for a decision' : 'Waiting for approval', text: `${loanName(i.loan_id)}, ${i.name}: ${me.actions[i.action]}`, to: `/app/cases/${i.case_id}` })
    for (const f of iv?.follow_ups ?? []) if (!f.done_at) out.push({ id: `fu-${f.id}`, title: `Follow-up on ${day(f.due_on)}`, text: loanName(f.loan_id), to: `/app/cases/${f.case_id}` })
    const fresh = signals.filter((s) => s.status === 'new')
    if (fresh.length) out.push({ id: `sig-${fresh.length}`, title: `${fresh.length} new warning signals`, text: 'Not acknowledged yet', to: '/app/early-warning' })
    const start = cases.filter((c) => c.stage === 'alert_detected')
    if (start.length) out.push({ id: `case-${start.length}`, title: `${start.length} cases not started`, text: 'Alert detected, no review yet', to: '/app/cases' })
    return out
  }, [me, signals, cases, iv])
}

function Notices() {
  const notices = useNotices()
  const { seenNotices, set } = useUi()
  const unread = notices.filter((n) => !seenNotices.includes(n.id)).length
  return (
    <Popover.Root onOpenChange={(open) => { if (!open) set({ seenNotices: notices.map((n) => n.id) }) }}>
      <Popover.Trigger asChild><button type="button" aria-label={`Notifications, ${unread} unread`} className="relative grid size-8 place-items-center rounded-md text-soft hover:bg-sunken hover:text-ink"><Bell className="size-4" />{unread > 0 && <span className="num absolute -right-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-[#c9281c] px-1 text-[10px] font-semibold text-white">{unread}</span>}</button></Popover.Trigger>
      <Popover.Portal><Popover.Content align="end" sideOffset={6} collisionPadding={8} className={clsx(MENU, 'w-[min(360px,calc(100vw-16px))] p-0')}>
        <p className="border-b border-line px-4 py-2.5 font-semibold">Notifications</p>
        <ul className="thin-scroll max-h-96 overflow-y-auto p-1">
          {notices.map((n) => <li key={n.id}><Popover.Close asChild><Link to={n.to} className="flex gap-2.5 rounded-md px-3 py-2 hover:bg-sunken"><span className={clsx('mt-1.5 size-2 shrink-0 rounded-full', seenNotices.includes(n.id) ? 'bg-line-strong' : 'bg-teal')} /><span><span className="block font-medium">{n.title}</span><span className="text-xs text-soft">{n.text}</span></span></Link></Popover.Close></li>)}
          {!notices.length && <li className="px-4 py-8 text-center text-soft">Nothing needs you right now.</li>}
        </ul>
      </Popover.Content></Popover.Portal>
    </Popover.Root>
  )
}

function ProfileMenu() {
  const me = useMe()
  const navigate = useNavigate()
  const out = useAction(() => api('/auth/logout', { method: 'POST' }))
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild><button type="button" aria-label="Your account" className="grid size-8 place-items-center rounded-full bg-navy-2 text-xs font-semibold text-white dark:bg-line-strong">{me.user.name.split(' ').map((w) => w[0]).slice(0, 2).join('')}</button></DropdownMenu.Trigger>
      <DropdownMenu.Portal><DropdownMenu.Content align="end" sideOffset={6} className={MENU}>
        <div className="px-2.5 py-2"><p className="font-medium">{me.user.name}</p><p className="text-xs text-soft">{me.user.role_label}</p></div><DropdownMenu.Separator className="my-1 h-px bg-line" />
        <DropdownMenu.Item className={ITEM} onSelect={() => navigate('/app/settings')}>Settings</DropdownMenu.Item>
        <DropdownMenu.Item className={ITEM} onSelect={() => navigate('/login?switch=1')}>Switch role</DropdownMenu.Item>
        <DropdownMenu.Item className={ITEM} onSelect={() => out.mutate(undefined, { onSuccess: () => { navigate('/login'); setTimeout(() => queryClient.clear()) } })}><LogOut className="size-3.5" />Sign out</DropdownMenu.Item>
      </DropdownMenu.Content></DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}

/** Pages whose numbers depend on the period. Work queues always show today's position. */
const PERIOD_PAGES = ['/app/command', '/app/analytics', '/app/early-warning', '/app/reports']
const BRANCH_PAGES = [...PERIOD_PAGES, '/app/borrowers', '/app/queue', '/app/cases', '/app/interventions', '/app/quality']

function Filters() {
  const me = useMe()
  const { branch, from, to, set } = useUi()
  const { pathname } = useLocation()
  const scored = me.months.map((m, i) => ({ m, i })).slice(5)
  const showPeriod = PERIOD_PAGES.some((p) => pathname === p), showBranch = BRANCH_PAGES.some((p) => pathname === p)
  if (!showBranch) return null
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select aria-label="Branch" className="w-36" value={branch ?? ''} onChange={(e) => set({ branch: e.target.value ? Number(e.target.value) : null })}><option value="">All branches</option>{me.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select>
      {showPeriod && <div className="flex items-center gap-1.5"><CalendarRange className="size-4 text-faint" aria-hidden />
        <Select aria-label="Compare from" className="w-26" value={from} onChange={(e) => set({ from: Number(e.target.value) })}>{scored.slice(0, -1).map(({ m, i }) => <option key={m} value={i} disabled={i >= to}>{monthLong(m)}</option>)}</Select><span className="text-soft">to</span>
        <Select aria-label="Show position at the end of" className="w-26" value={to} onChange={(e) => set({ to: Number(e.target.value) })}>{scored.slice(1).map(({ m, i }) => <option key={m} value={i} disabled={i <= from}>{monthLong(m)}</option>)}</Select></div>}
    </div>
  )
}

export function Shell() {
  const me = useMe()
  const { collapsed, set, theme, setTheme, branch } = useUi()
  const mobileNav = useOverlay((s) => s.mobileNav)
  const { pathname } = useLocation()
  const current = NAV.flatMap((g) => g.items.map((i) => ({ ...i, group: g.group }))).find((i) => pathname.startsWith(i.to))
  const tail = pathname.split('/')[3]

  useEffect(() => { document.title = current ? `${current.label} | NPAlert` : 'NPAlert' }, [current])
  useEffect(() => { useOverlay.setState({ mobileNav: false, drill: null }); document.getElementById('main')?.scrollTo(0, 0) }, [pathname])
  useEffect(() => { if (branch != null && !me.branches.some((b) => b.id === branch)) set({ branch: null }) }, [branch, me.branches, set])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); useOverlay.setState((s) => ({ palette: !s.palette })) } }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <div className="print-root flex h-dvh">
      <a href="#main" className="sr-only z-[90] rounded-md bg-teal px-3 py-2 text-white focus:not-sr-only focus:fixed focus:left-3 focus:top-3">Skip to content</a>
      <aside className={clsx('no-print hidden shrink-0 transition-[width] duration-200 lg:block', collapsed ? 'w-14' : 'w-58')}><Sidebar collapsed={collapsed} /></aside>
      {mobileNav && <div className="fixed inset-0 z-50 lg:hidden" onKeyDown={(e) => { if (e.key === 'Escape') useOverlay.setState({ mobileNav: false }) }}><button type="button" aria-label="Close menu" className="anim-overlay absolute inset-0 bg-black/50" onClick={() => useOverlay.setState({ mobileNav: false })} /><div className="anim-overlay relative h-full w-64"><Sidebar collapsed={false} onNavigate={() => useOverlay.setState({ mobileNav: false })} /></div></div>}
      <div className="flex min-w-0 grow flex-col">
        <header className="no-print flex h-14 shrink-0 items-center gap-1 border-b border-line bg-surface px-2 sm:px-4">
          <IconButton label="Open menu" className="lg:hidden" onClick={() => useOverlay.setState({ mobileNav: true })}><Menu className="size-4" /></IconButton>
          <IconButton label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} className="max-lg:hidden" onClick={() => set({ collapsed: !collapsed })}><PanelLeft className="size-4" /></IconButton>
          <OrgSwitcher />
          <nav aria-label="Breadcrumb" className="hidden min-w-0 items-center gap-1 text-soft xl:flex"><ChevronRight className="size-3.5 text-faint" aria-hidden />{current && <><span>{current.group}</span><ChevronRight className="size-3.5 text-faint" aria-hidden />{tail ? <Link to={current.to} className="hover:text-ink hover:underline">{current.label}</Link> : <span className="truncate text-ink">{current.label}</span>}{tail && <><ChevronRight className="size-3.5 text-faint" aria-hidden /><span className="text-ink">{pathname.includes('/borrowers/') ? loanName(decodeURIComponent(tail)) : `Case ${tail}`}</span></>}</>}</nav>
          <div className="ml-auto flex items-center gap-1">
            <button type="button" onClick={() => useOverlay.setState({ palette: true })} className="flex h-8 items-center gap-2 rounded-md border border-line-strong px-2.5 text-faint hover:text-ink max-sm:w-8 max-sm:justify-center max-sm:px-0 sm:w-56"><Search className="size-3.5 shrink-0" aria-hidden /><span className="max-sm:sr-only">Search loans or pages</span><kbd className="num ml-auto font-sans text-xs max-sm:hidden">⌘K</kbd></button>
            <IconButton label={theme === 'dark' ? 'Use light theme' : 'Use dark theme'} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>{theme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}</IconButton>
            <Notices /><ProfileMenu />
          </div>
        </header>
        <main id="main" tabIndex={-1} className="print-area thin-scroll min-h-0 grow overflow-y-auto outline-none">
          <div className="mx-auto max-w-[1680px] p-3 sm:p-5">
            {me.settings.scoring_paused && <Notice tone="warn" className="no-print mb-4 flex flex-wrap items-center justify-between gap-2"><span><b>Scoring is paused.</b> Scores shown are from before the pause. Reason: {me.settings.pause_reason}</span>{me.can('model.pause') && <Link to="/app/monitoring" className="font-medium underline">Review</Link>}</Notice>}
            <div className="no-print mb-4 empty:hidden"><Filters /></div>
            <Suspense fallback={<Loading />}><Outlet /></Suspense>
            <p className="mt-8 text-xs text-faint">Prototype. Every borrower, loan and score here is synthetic. Data position: {day(me.as_of)}.{me.sandbox && ' This online copy is private to your browser, and is cleared after two hours without use.'}</p>
          </div>
        </main>
      </div>
      <CommandPalette /><DrillDrawer />
    </div>
  )
}
