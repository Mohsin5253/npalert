import { useMemo } from 'react'
import { usePortfolio, useSession } from './api'
import { snapAll, type Snap } from './risk'
import { useUi } from './store'
import type { Loan, Person, Session } from './types'

/** The signed-in session. Pages under /app only render once it has loaded. */
export function useMe(): Session & { can: (p: string) => boolean; person: (id: number | null | undefined) => Person | undefined; branchName: (id: number) => string } {
  const { data } = useSession()
  return useMemo(() => {
    const s = data as Session
    return {
      ...s, can: (p: string) => s.user.can.includes(p), person: (id) => s.people.find((x) => x.id === id),
      branchName: (id) => s.branches.find((b) => b.id === id)?.name ?? 'Unknown branch',
    }
  }, [data])
}

/** Loans in the chosen branch, plus how they stood at the start and end of the chosen period. */
export function useScope() {
  const me = useMe()
  const { data: all = [], isPending, error, refetch } = usePortfolio()
  const { branch, from, to } = useUi()
  const loans = useMemo(() => (branch == null ? all : all.filter((l) => l.branch === branch)), [all, branch])
  const view = useMemo(() => {
    const months: { index: number; month: string; rows: Snap[] }[] = []
    for (let m = from; m <= to; m++) months.push({ index: m, month: me.months[m], rows: snapAll(loans, m, me.settings) })
    return months
  }, [loans, from, to, me.settings, me.months])
  return { all, loans, months: view, now: view.at(-1)!.rows, before: view[0].rows, isPending, error, refetch, settings: me.settings, me, from, to }
}

export const byId = (loans: Loan[]) => new Map(loans.map((l) => [l.id, l]))
