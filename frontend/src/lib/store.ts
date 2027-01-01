import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Loan } from './types'

interface UiState {
  theme: 'light' | 'dark'; collapsed: boolean; branch: number | null; from: number; to: number; seenNotices: string[]; hiddenColumns: Record<string, string[]>
  setTheme: (t: 'light' | 'dark') => void
  set: (patch: Partial<Pick<UiState, 'collapsed' | 'branch' | 'from' | 'to' | 'seenNotices'>>) => void
  setHidden: (table: string, columns: string[]) => void
}

/** Saved in this browser, so filters and theme survive a reload. Months are indexes: 0 = Jan 2026, 11 = Dec 2026. */
export const useUi = create<UiState>()(persist((set) => ({
  theme: 'light', collapsed: false, branch: null, from: 5, to: 11, seenNotices: [], hiddenColumns: {},
  setTheme: (theme) => { document.documentElement.classList.toggle('dark', theme === 'dark'); set({ theme }) },
  set: (patch) => set(patch),
  setHidden: (table, columns) => set((s) => ({ hiddenColumns: { ...s.hiddenColumns, [table]: columns } })),
}), { name: 'npalert-ui' }))

/** Not saved: which chart drill-down, palette or menu is open now. */
export const useOverlay = create<{ drill: { title: string; loans: Loan[] } | null; palette: boolean; mobileNav: boolean }>(() => ({ drill: null, palette: false, mobileNav: false }))
export const openDrill = (title: string, loans: Loan[]) => useOverlay.setState({ drill: { title, loans } })
